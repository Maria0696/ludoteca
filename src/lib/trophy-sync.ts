"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { type Game, type GameAchievements, type Library, newId, nowIso } from "./model";
import type { PsnTitle } from "./trophies";
import { useLibrary } from "./store";

/*
 * Trofeos de PlayStation, en el navegador: la lista de tus juegos con trofeos (para enlazar uno) y traer los trofeos de un
 * juego enlazado. Una vez al día, al abrir la app, vuelve a traer los juegos enlazados que han cambiado en PlayStation
 * desde la última vez (no enlaza juegos nuevos: eso lo haces tú en la ficha). El último fallo (código caducado,
 * PlayStation caído) se recuerda en este navegador para avisar en la ficha, y se borra al traerlos bien.
 */

const ERROR_KEY = "ludoteca:trofeos-error";
const LAST_KEY = "ludoteca:trofeos-mirados";
const EVERY_MS = 24 * 60 * 60 * 1000;
const CHANGE_EVENT = "ludoteca:trofeos-cambiados";
const DOWN = "PlayStation no responde ahora; prueba en un rato.";

export type TrophyActions = Pick<ReturnType<typeof useLibrary>["actions"], "saveAchievements">;
type Failure = { ok: false; reason?: string; message?: string };

function setError(message: string | null) {
  try {
    if (message) window.localStorage.setItem(ERROR_KEY, message);
    else window.localStorage.removeItem(ERROR_KEY);
  } catch {
    // Sin almacenamiento: el aviso se queda en lo que se ve ahora.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Pregunta a una ruta de trofeos; si no contesta o contesta con un fallo, lanza un Error con lo que hay que decir. */
async function call<T>(url: string, body?: unknown): Promise<T> {
  let res: (T & { ok: true }) | Failure;
  try {
    const r = await fetch(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    res = await r.json();
  } catch {
    throw new Error(DOWN);
  }
  if (!res.ok) throw new Error(res.message || DOWN);
  return res;
}

/** Tus juegos con trofeos de PlayStation. Si falla, lo recuerda para avisar; si va bien, borra el aviso que hubiera. */
export async function listPsnTitles(): Promise<PsnTitle[]> {
  try {
    const { titles } = await call<{ titles: PsnTitle[] }>("/api/trofeos/juegos");
    setError(null);
    return titles;
  } catch (e) {
    setError((e as Error).message);
    throw e;
  }
}

/**
 * Trae los trofeos de un juego enlazado (`link`, `"NPWR…:trophy2"`) y los guarda en su fila: la misma si ya tenía logros
 * (a mano o de PlayStation), que se sustituyen. Si falla, lo guardado no se toca.
 */
export async function bringTrophies(
  game: Game,
  link: string,
  rec: GameAchievements | undefined,
  actions: TrophyActions,
  { current }: { current?: () => GameAchievements | undefined } = {},
): Promise<void> {
  try {
    const got = await call<{ total: number; unlocked: number; items: GameAchievements["items"] }>("/api/trofeos", { link });
    // En el repaso: si mientras llegaban lo has enlazado con otro juego, se queda el que elegiste.
    if (current) {
      const now = current();
      if (now?.psnId !== link) return;
      rec = now;
    }
    const stamp = nowIso();
    actions.saveAchievements([
      {
        id: rec?.id ?? newId(),
        gameId: game.id,
        steamAppId: null,
        psnId: link,
        total: got.total,
        unlocked: got.unlocked,
        items: got.items,
        checkedAt: stamp,
        createdAt: rec?.createdAt ?? stamp,
        updatedAt: stamp,
      },
    ]);
    setError(null);
  } catch (e) {
    setError((e as Error).message);
    throw e;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** El último fallo al hablar con PlayStation, o `null` si la última vez fue bien. */
export function usePsnError(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(ERROR_KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
}

/** Los juegos con trofeos de PlayStation enlazados. */
export const psnLinked = (library: Library) => library.achievements.filter((a) => a.psnId);

/**
 * El repaso: pide tu lista de juegos una vez y vuelve a traer, de uno en uno, los enlazados que han cambiado allí desde
 * que se miraron. Uno que ya no sale en la lista se queda como está, y uno que falla no corta el repaso de los demás (el
 * aviso se queda para la ficha). `current` da la biblioteca de ahora, por si cambias un enlace mientras tanto. Se
 * apunta que se ha hecho aunque falle, para no preguntar cada vez que se abre la app.
 */
export async function syncTrophies(library: Library, actions: TrophyActions, current: () => Library = () => library): Promise<void> {
  try {
    const titles = new Map((await listPsnTitles()).map((t) => [t.link, t]));
    let failed: string | null = null;
    for (const rec of psnLinked(library)) {
      const title = titles.get(rec.psnId!);
      const game = library.games.find((g) => g.id === rec.gameId);
      if (!title || !game || new Date(title.updatedAt).getTime() <= new Date(rec.checkedAt).getTime()) continue;
      try {
        await bringTrophies(game, rec.psnId!, rec, actions, { current: () => current().achievements.find((a) => a.gameId === game.id && a.psnId != null) });
      } catch (e) {
        failed = (e as Error).message;
      }
    }
    // Un juego que va bien después de uno que falla no borra el aviso.
    if (failed) setError(failed);
  } catch {
    // El aviso ya está recordado: lo enseña la ficha.
  } finally {
    try {
      window.localStorage.setItem(LAST_KEY, JSON.stringify(new Date().toISOString()));
    } catch {
      // Sin almacenamiento: se repasará la próxima vez.
    }
  }
}

let running: Promise<void> | null = null;

/** Al abrir la app (con la biblioteca cargada y algún juego enlazado), repasa los trofeos si hace más de un día. */
export function TrophyWatch() {
  const { state, library, actions } = useLibrary();
  const linked = psnLinked(library).length > 0;
  // La biblioteca de ahora, para el repaso que ya está en marcha.
  const latest = useRef(library);
  useEffect(() => {
    latest.current = library;
  }, [library]);
  useEffect(() => {
    if (state !== "ready" || !linked || running) return;
    let last: string | null = null;
    try {
      last = JSON.parse(window.localStorage.getItem(LAST_KEY) ?? "null") as string | null;
    } catch {
      last = null;
    }
    if (last && Date.now() - new Date(last).getTime() < EVERY_MS) return;
    running = syncTrophies(library, actions, () => latest.current).finally(() => {
      running = null;
    });
    // Una vez al cargar (o al enlazar el primero): no a cada cambio de la biblioteca.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, linked]);
  return null;
}
