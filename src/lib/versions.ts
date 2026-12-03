import { normalizeTitle } from "./model";

/*
 * Versiones del mismo juego (ediciones, remasterizaciones, ports…) en una saga: cada juego una vez, con sus versiones
 * dentro. IGDB relaciona muchas, pero no todas; lo seguro que no relaciona se saca del título.
 */

/** Lo que hace falta de un juego (tuyo, que falta o de IGDB) para saber de cuál es versión. */
export type Versionable = { igdbId?: number | null; title: string; releaseDate?: string | null; versionOf?: number | null };

/**
 * Las palabras que hacen de un título una edición del mismo juego, ya normalizadas. Las plataformas (DS, 3D, Advance…)
 * no están a propósito: con ellas se acierta poco («Rayman 3D» es Rayman 2), y juntar mal esconde un juego.
 */
const EDITION_WORDS = [
  "hd",
  "remastered",
  "remaster",
  "gold",
  "forever",
  "classic",
  "collector",
  "collector s",
  "collectors",
  "edition",
  "deluxe",
  "definitive",
  "complete",
  "goty",
  "game of the year",
  "director s cut",
  "anniversary",
  "ultimate",
  "enhanced",
  "special",
  "platinum",
]
  .map((w) => w.split(" "))
  .sort((a, b) => b.length - a.length);

/** Si las palabras son todas de edición (y hay alguna). */
function onlyEditionWords(words: string[]): boolean {
  if (!words.length) return false;
  for (let i = 0; i < words.length; ) {
    const match = EDITION_WORDS.find((w) => w.every((part, j) => words[i + j] === part));
    if (!match) return false;
    i += match.length;
  }
  return true;
}

/** El título corto: lo de antes de «:» o « - » («Rayman 2: The Great Escape» → «Rayman 2»). */
const shortTitle = (title: string) => title.split(/\s*:\s*|\s+-\s+/)[0];

/**
 * De qué juego de `others` es edición `candidate`, por el título: el mismo título (o su título corto) más solo palabras de
 * edición, y lanzado el mismo día o después. Si encaja con varios, el de título más largo. Ante la duda, null.
 */
export function titleVersionOf(candidate: Versionable, others: Versionable[]): number | null {
  if (!candidate.releaseDate) return null;
  const words = normalizeTitle(candidate.title).split(" ");
  let best: { id: number; length: number } | null = null;
  for (const o of others) {
    if (o === candidate || o.igdbId == null || o.igdbId === candidate.igdbId || !o.releaseDate || o.releaseDate > candidate.releaseDate) continue;
    for (const base of new Set([normalizeTitle(o.title), normalizeTitle(shortTitle(o.title))])) {
      const baseWords = base ? base.split(" ") : [];
      if (!baseWords.length || baseWords.length >= words.length || baseWords.some((w, i) => words[i] !== w)) continue;
      if (onlyEditionWords(words.slice(baseWords.length)) && (!best || base.length > best.length)) best = { id: o.igdbId, length: base.length };
    }
  }
  return best?.id ?? null;
}

/**
 * Una lista (de IGDB) en grupos: cada juego con sus versiones dentro, por fecha. De qué es versión cada uno lo dice
 * `versionOf` si apunta a otro de la lista; si no (null o 0, que en IGDB solo es «no lo sé»), el título. Los
 * principales, en el orden en que llegan; un círculo no agrupa.
 */
export function foldVersions<T extends Versionable>(items: T[]): { lead: T; versions: T[] }[] {
  const byIgdb = new Map<number, T>();
  for (const x of items) if (x.igdbId != null && !byIgdb.has(x.igdbId)) byIgdb.set(x.igdbId, x);
  const parent = new Map<T, T | undefined>();
  for (const x of items) {
    const told = x.versionOf ? byIgdb.get(x.versionOf) : undefined;
    const up = told && told !== x ? told : byIgdb.get(titleVersionOf(x, items) ?? -1);
    parent.set(x, up !== x ? up : undefined);
  }
  const rootOf = (x: T): T => {
    const seen = new Set([x]);
    let at = x;
    for (;;) {
      const up = parent.get(at);
      if (!up) return at;
      if (seen.has(up)) return x;
      seen.add(up);
      at = up;
    }
  };
  const groups = new Map<T, T[]>();
  for (const x of items) if (rootOf(x) === x) groups.set(x, []);
  for (const x of items) {
    const root = rootOf(x);
    if (root !== x) groups.get(root)!.push(x);
  }
  const byDate = (a: T, b: T) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999");
  return [...groups.entries()].map(([lead, versions]) => ({ lead, versions: versions.sort(byDate) }));
}

/**
 * Para «Juntar versiones»: las paradas sueltas de una saga (`versionOf` 0 o sin saber) que, por el título, son una
 * edición de otra parada. Lo ya juntado no se vuelve a sugerir.
 */
export function suggestJoins<T extends Versionable>(stops: T[]): { item: T; leadIgdbId: number }[] {
  return stops.flatMap((item) => {
    if (item.versionOf) return [];
    const leadIgdbId = titleVersionOf(item, stops);
    return leadIgdbId != null ? [{ item, leadIgdbId }] : [];
  });
}
