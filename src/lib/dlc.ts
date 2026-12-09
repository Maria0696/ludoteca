import type { Game, GameType } from "./model";

/*
 * El contenido descargable (DLC, expansiones y packs) que tienes de un juego que también tienes va dentro de ese juego:
 * en la Biblioteca no tiene tarjeta propia ni cuenta como título; se ve en la ficha del juego. El de un juego que no
 * tienes sigue suelto, como cualquier otro.
 */

export const DLC_TYPES: readonly GameType[] = ["dlc", "expansion", "pack"];

export function isDlc(game: Pick<Game, "gameType">): boolean {
  return game.gameType != null && DLC_TYPES.includes(game.gameType);
}

// Si hay varias ediciones del mismo original, el DLC va con la más cercana a él.
const RANK: Partial<Record<GameType, number>> = { main: 0, edition: 1, bundle: 2, remaster: 3, expanded: 4, port: 5 };
const rank = (g: Game) => (g.gameType ? (RANK[g.gameType] ?? 9) : 9);

/**
 * El juego de cada DLC que tienes, por el id del DLC. Su juego es el de su `versionOf` en IGDB o, si ese no lo tienes,
 * una edición tuya del mismo original (los DLC de Arkham City van con tu «Arkham City - Game of the Year Edition»).
 */
export function dlcBases(games: Game[]): Map<string, Game> {
  const byIgdb = new Map<number, Game>();
  const byOriginal = new Map<number, Game>();
  for (const g of games) {
    if (isDlc(g)) continue;
    if (g.igdbId != null && !byIgdb.has(g.igdbId)) byIgdb.set(g.igdbId, g);
    if (g.versionOf) {
      const had = byOriginal.get(g.versionOf);
      if (!had || rank(g) < rank(had)) byOriginal.set(g.versionOf, g);
    }
  }
  const bases = new Map<string, Game>();
  for (const d of games) {
    if (!isDlc(d) || !d.versionOf) continue;
    const base = byIgdb.get(d.versionOf) ?? byOriginal.get(d.versionOf);
    if (base) bases.set(d.id, base);
  }
  return bases;
}

/** Por fecha de salida y, sin ella, por título: el orden de lo que va dentro de un juego. */
export function byRelease(a: Game, b: Game): number {
  const key = (g: Game) => `${g.releaseDate ?? "9999"}|${g.title}`;
  return key(a).localeCompare(key(b), "es");
}

/** Los DLC de cada juego, por el id del juego: por fecha de salida y, sin ella, por título. */
export function dlcByGame(games: Game[]): Map<string, Game[]> {
  const byId = new Map(games.map((g) => [g.id, g]));
  const byGame = new Map<string, Game[]>();
  for (const [id, base] of dlcBases(games)) byGame.set(base.id, [...(byGame.get(base.id) ?? []), byId.get(id)!]);
  for (const list of byGame.values()) list.sort(byRelease);
  return byGame;
}

/**
 * El nombre del DLC sin la parte que repite su juego: «Resident Evil 7: Biohazard - Not A Hero» en «Resident Evil 7:
 * Biohazard» es «Not A Hero». Se corta por el último « - » o «: » cuyo lado izquierdo empiece el título del juego.
 */
export function dlcName(title: string, gameTitle: string): string {
  const game = gameTitle.toLowerCase();
  for (let i = title.length - 1; i > 0; i--) {
    const sep = title.startsWith(" - ", i) ? 3 : title.startsWith(": ", i) ? 2 : 0;
    if (sep && game.startsWith(title.slice(0, i).toLowerCase()) && title.slice(i + sep).trim()) return title.slice(i + sep).trim();
  }
  return title;
}
