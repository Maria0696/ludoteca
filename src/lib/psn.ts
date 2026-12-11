import "server-only";
import {
  exchangeAccessCodeForAuthTokens,
  exchangeNpssoForAccessCode,
  exchangeRefreshTokenForAuthTokens,
  getTitleTrophies,
  getUserTitles,
  getUserTrophiesEarnedForTitle,
} from "psn-api";
import type { Achievement } from "./model";
import { type PsnTitle, mergeTrophies, npssoRejected, toPsnTitle } from "./trophies";

/*
 * Trofeos de PlayStation, en el servidor: con el código de la sesión de la dueña (PSN_NPSSO) se saca un permiso de
 * PlayStation, y con él su lista de juegos con trofeos y los trofeos de uno (en español). El permiso dura una hora y se
 * guarda en memoria mientras el servidor siga vivo; el código dura unos dos meses y, si PlayStation lo rechaza, se avisa.
 */

/** PlayStation ya no acepta el código: hay que sacar uno nuevo. */
export class PsnExpired extends Error {}

type Auth = { accessToken: string };
type Cached = { npsso: string; accessToken: string; until: number; refreshToken: string | null; refreshUntil: number };
let cache: Cached | null = null;

const remember = (npsso: string, t: { accessToken?: string; expiresIn?: number; refreshToken?: string; refreshTokenExpiresIn?: number }): Auth => {
  if (!t.accessToken) throw new PsnExpired("PlayStation no dio permiso.");
  const now = Date.now();
  cache = {
    npsso,
    accessToken: t.accessToken,
    until: now + Math.max(0, (t.expiresIn ?? 0) - 60) * 1000,
    refreshToken: t.refreshToken ?? null,
    refreshUntil: now + Math.max(0, (t.refreshTokenExpiresIn ?? 0) - 60) * 1000,
  };
  return { accessToken: t.accessToken };
};

/** El permiso para preguntar a PlayStation: el de memoria si sigue vivo; si no, se renueva o se saca del código. */
export async function psnAuth(npsso: string): Promise<Auth> {
  const now = Date.now();
  if (cache?.npsso === npsso && now < cache.until) return { accessToken: cache.accessToken };
  if (cache?.npsso === npsso && cache.refreshToken && now < cache.refreshUntil) {
    try {
      return remember(npsso, await exchangeRefreshTokenForAuthTokens(cache.refreshToken));
    } catch {
      // Si no se puede renovar, se prueba con el código.
    }
  }
  cache = null;
  let code: string;
  try {
    code = await exchangeNpssoForAccessCode(npsso);
  } catch (e) {
    // Solo si PlayStation rechaza el código; sin conexión o con PlayStation caído, es que no responde.
    if (npssoRejected(e)) throw new PsnExpired("PlayStation rechaza el código.");
    throw e;
  }
  return remember(npsso, await exchangeAccessCodeForAuthTokens(code));
}

/**
 * Pregunta a PlayStation con permiso. Si falla con un permiso guardado (puede haberse anulado antes de tiempo), se
 * olvida y se prueba una vez más con uno nuevo; si vuelve a fallar, es que PlayStation falla.
 */
async function withAuth<T>(npsso: string, ask: (auth: Auth) => Promise<T>): Promise<T> {
  const wasCached = cache?.npsso === npsso && Date.now() < cache.until;
  try {
    return await ask(await psnAuth(npsso));
  } catch (e) {
    if (e instanceof PsnExpired || !wasCached) throw e;
    cache = null;
    return ask(await psnAuth(npsso));
  }
}

/** Tus juegos con trofeos (solo los que has abierto alguna vez), de 800 en 800. */
export function fetchPsnTitles(npsso: string): Promise<PsnTitle[]> {
  return withAuth(npsso, async (auth) => {
    const titles: PsnTitle[] = [];
    let offset: number | undefined = 0;
    while (offset != null) {
      const page = await getUserTitles(auth, "me", { limit: 800, offset });
      titles.push(...page.trophyTitles.map(toPsnTitle));
      offset = page.nextOffset != null && page.nextOffset > offset ? page.nextOffset : undefined;
    }
    return titles;
  });
}

/** Los trofeos de un juego (`"NPWR…:trophy2"`), con su texto en español, juntos con los tuyos. */
export function fetchPsnTrophies(npsso: string, link: string): Promise<{ total: number; unlocked: number; items: Achievement[] }> {
  const [id, service] = link.split(":") as [string, "trophy" | "trophy2"];
  return withAuth(npsso, async (auth) => {
    const [defs, mine] = await Promise.all([
      getTitleTrophies(auth, id, "all", { npServiceName: service, headerOverrides: { "Accept-Language": "es-ES" } }),
      getUserTrophiesEarnedForTitle(auth, "me", id, "all", { npServiceName: service }),
    ]);
    return mergeTrophies(defs.trophies, mine.trophies);
  });
}

/** Lo que dicen las rutas cuando no pueden traer nada. */
export const PSN_MESSAGE = {
  "no-configurado": "Falta el código de PlayStation (PSN_NPSSO) en el servidor.",
  caducado:
    "El código de PlayStation ha caducado. Saca uno nuevo (entra en playstation.com y abre ca.account.sony.com/api/v1/ssocookie) y cámbialo en Vercel, en PSN_NPSSO.",
  falla: "PlayStation no responde ahora; prueba en un rato.",
} as const;

/** La respuesta de una ruta cuando PlayStation no da los trofeos: sin código, código caducado o PlayStation caído. */
export function psnFailure(e: unknown): { body: { ok: false; reason: "caducado" | "falla"; message: string }; status: number } {
  if (e instanceof PsnExpired) return { body: { ok: false, reason: "caducado", message: PSN_MESSAGE.caducado }, status: 200 };
  return { body: { ok: false, reason: "falla", message: PSN_MESSAGE.falla }, status: 502 };
}
