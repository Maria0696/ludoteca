import { type Achievement, type Copy, type TrophyType, normalizeTitle } from "./model";
import { uniqueSameTitle } from "./price-watch";

/*
 * Trofeos de PlayStation: la parte sin red. Cómo se juntan lo que PlayStation dice del juego (los trofeos, en español) y
 * lo tuyo (cuáles tienes, cuándo y su rareza), cómo se enlaza un juego de la biblioteca con uno de tu lista de trofeos y
 * el resumen por tipos. Las consultas están en psn.ts (servidor) y la sincronización en trophy-sync.ts (navegador).
 */

export const TROPHY_LABEL: Record<TrophyType, string> = { bronce: "Bronce", plata: "Plata", oro: "Oro", platino: "Platino" };

/** Las plataformas con trofeos: PSP, PS2 y PS1 no tienen. */
export const PSN_PLATFORMS = ["PS5", "PS4", "PS3", "PS Vita", "PS VR2", "PS VR"];

/** Si el juego tiene alguna copia (no de prueba) en una plataforma con trofeos. */
export const hasTrophies = (copies: Copy[]): boolean => copies.some((c) => !c.demo && PSN_PLATFORMS.includes(c.platform));

/** Un juego de tu lista de trofeos de PlayStation. `link` es `"NPWR…:trophy2"`, lo que se guarda como `psnId`. */
export type PsnTitle = { link: string; name: string; icon: string | null; platform: string; total: number; earned: number; updatedAt: string };

type Counts = { bronze: number; silver: number; gold: number; platinum: number };
const sum = (c: Counts) => c.bronze + c.silver + c.gold + c.platinum;

/** Un juego de la lista de PlayStation (`getUserTitles`), con lo que hace falta para elegirlo y saber si ha cambiado. */
export function toPsnTitle(t: {
  npCommunicationId: string;
  npServiceName: string;
  trophyTitleName: string;
  trophyTitleIconUrl?: string | null;
  trophyTitlePlatform: string;
  definedTrophies: Counts;
  earnedTrophies: Counts;
  lastUpdatedDateTime: string;
}): PsnTitle {
  return {
    link: `${t.npCommunicationId}:${t.npServiceName}`,
    name: t.trophyTitleName,
    icon: t.trophyTitleIconUrl || null,
    platform: t.trophyTitlePlatform,
    total: sum(t.definedTrophies),
    earned: sum(t.earnedTrophies),
    updatedAt: t.lastUpdatedDateTime,
  };
}

/** Un trofeo tal como lo define el juego (`getTitleTrophies`, en español). */
export type PsnDef = {
  trophyId: number;
  trophyHidden: boolean;
  trophyType: "bronze" | "silver" | "gold" | "platinum";
  trophyName?: string;
  trophyDetail?: string;
  trophyIconUrl?: string;
};
/** Lo tuyo de un trofeo (`getUserTrophiesEarnedForTitle`): si lo tienes, cuándo y cuánta gente lo tiene. */
export type PsnEarned = { trophyId: number; earned?: boolean; earnedDateTime?: string; trophyEarnedRate?: string };

const TYPE: Record<PsnDef["trophyType"], TrophyType> = { bronze: "bronce", silver: "plata", gold: "oro", platinum: "platino" };
const text = (s: string | undefined | null) => (s && s.trim() ? s.trim() : null);

/** Los trofeos de un juego: mandan las definiciones (todos, en su orden); uno que no está entre los tuyos no lo tienes. */
export function mergeTrophies(defs: PsnDef[], mine: PsnEarned[]): { total: number; unlocked: number; items: Achievement[] } {
  const byId = new Map(mine.map((m) => [m.trophyId, m]));
  const items = defs.map((d): Achievement => {
    const m = byId.get(d.trophyId);
    const rate = m?.trophyEarnedRate != null ? Number.parseFloat(m.trophyEarnedRate) : Number.NaN;
    return {
      api: String(d.trophyId),
      name: text(d.trophyName) ?? `Trofeo ${d.trophyId}`,
      description: text(d.trophyDetail),
      hidden: d.trophyHidden,
      percent: Number.isFinite(rate) ? rate : null,
      unlockedAt: m?.earned && m.earnedDateTime ? m.earnedDateTime : null,
      icon: text(d.trophyIconUrl),
      type: TYPE[d.trophyType],
    };
  });
  return { total: items.length, unlocked: items.filter((i) => i.unlockedAt).length, items };
}

/** Cómo llama PlayStation a cada plataforma, cuando no es como en la biblioteca. */
const PSN_NAME: Record<string, string> = { PSVITA: "PS Vita", VITA: "PS Vita", PSVR: "PS VR", PSVR2: "PS VR2" };

/** Las plataformas de un juego de PlayStation, con su nombre de la biblioteca: «PS3,PSVITA» → PS3 y PS Vita. */
export const psnPlatforms = (raw: string): string[] =>
  raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => PSN_NAME[p.toUpperCase()] ?? p);

/** Para enseñar: «PS3 / PS Vita». */
export const psnPlatformLabel = (raw: string) => psnPlatforms(raw).join(" / ");

/** Dónde guarda PlayStation los trofeos de cada plataforma: los de PS VR2 van en PS5 y los de PS VR, en PS4. */
const TROPHIES_ON: Record<string, string[]> = { "PS VR2": ["PS VR2", "PS5"], "PS VR": ["PS VR", "PS4"] };
const samePlatform = (psn: string, ours: string) => psnPlatforms(psn).some((p) => (TROPHIES_ON[ours] ?? [ours]).includes(p));

/**
 * Si un fallo al canjear el código es que PlayStation lo rechaza (caducado o no válido) y no otra cosa (sin conexión,
 * PlayStation caído): psn-api lo dice con un mensaje que habla del NPSSO.
 */
export const npssoRejected = (e: unknown): boolean => e instanceof Error && !(e instanceof TypeError) && /NPSSO/i.test(e.message);

/**
 * El juego de PlayStation con el que enlazar uno de la biblioteca, solo si no hay dudas: el único con el mismo título o,
 * si hay varios iguales (PS4 y PS5), el único de la plataforma de tus copias. Si no, `null`: se elige a mano.
 */
export function pickPsn(title: string, titles: PsnTitle[], platforms: string[]): PsnTitle | null {
  const link = uniqueSameTitle(title, titles.map((t) => ({ title: t.name, link: t.link })), (t) => t.link);
  if (link != null) return titles.find((t) => t.link === link) ?? null;
  const want = normalizeTitle(title);
  const same = titles.filter((t) => normalizeTitle(t.name) === want && platforms.some((p) => samePlatform(t.platform, p)));
  return same.length === 1 ? same[0] : null;
}

/** La lista para elegir: primero los parecidos (un título contiene al otro) y luego los demás, cada grupo por nombre. */
export function rankPsn(title: string, titles: PsnTitle[]): PsnTitle[] {
  const want = normalizeTitle(title);
  const like = (t: PsnTitle) => {
    const n = normalizeTitle(t.name);
    return want !== "" && (n.includes(want) || want.includes(n));
  };
  const byName = (a: PsnTitle, b: PsnTitle) => a.name.localeCompare(b.name, "es");
  return [...titles.filter(like).sort(byName), ...titles.filter((t) => !like(t)).sort(byName)];
}

const ORDER: TrophyType[] = ["platino", "oro", "plata", "bronce"];

/** Cuántos tienes de cada tipo, de platino a bronce, sin los tipos que el juego no tiene. Vacío si no son trofeos. */
export function trophySummary(items: Achievement[]): { type: TrophyType; got: number; total: number }[] {
  return ORDER.map((type) => {
    const of = items.filter((i) => i.type === type);
    return { type, got: of.filter((i) => i.unlockedAt).length, total: of.length };
  }).filter((s) => s.total > 0);
}
