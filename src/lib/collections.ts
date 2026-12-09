import { byRelease, dlcBases, dlcByGame, isDlc } from "./dlc";
import { type Copy, type Game, normalizeTitle } from "./model";

/*
 * Lo que va dentro de cada juego. El DLC va con su juego (dlc.ts). Y un juego cuyas copias vienen todas «En un pack con»
 * otro juego tuyo va dentro de ese juego, la colección: los de «Kingdom Hearts HD 1.5 + 2.5 Remix», dentro de ella. Sin
 * cadenas: la colección que va dentro de otra no recibe juegos. Si el pack no es un juego tuyo, o el juego tiene una
 * copia comprada aparte, sigue suelto.
 */

export interface Nesting {
  /** Dentro de qué juego va cada uno, por id: su juego si es DLC, o su colección. */
  parent: Map<string, Game>;
  /** El DLC de cada juego, por id del juego (por versionOf y por pack), ordenado por fecha y título. */
  dlc: Map<string, Game[]>;
  /** Los juegos (no DLC) de cada colección, por id de la colección, ordenados por fecha y título. */
  included: Map<string, Game[]>;
}

/** La marca de una colección: «+4 juegos», «+1 juego». */
export function includedMark(n: number): string {
  return `+${n} ${n === 1 ? "juego" : "juegos"}`;
}

export function nesting(games: Game[], copies: Copy[]): Nesting {
  const byTitle = new Map<string, Game>();
  for (const g of games) {
    const key = normalizeTitle(g.title);
    if (!isDlc(g) && !byTitle.has(key)) byTitle.set(key, g);
  }
  const packs = new Map<string, Set<string> | null>();
  for (const c of copies) {
    const had = packs.get(c.gameId);
    if (had === null) continue;
    // Una copia que no es de pack lo deja suelto.
    if (c.priceKind !== "pack" || !c.bundleWith?.trim()) packs.set(c.gameId, null);
    else packs.set(c.gameId, (had ?? new Set()).add(normalizeTitle(c.bundleWith)));
  }
  const hostOf = (g: Game): Game | undefined => {
    const keys = packs.get(g.id);
    if (!keys || keys.size !== 1) return undefined;
    const host = byTitle.get([...keys][0]);
    return host && host.id !== g.id ? host : undefined;
  };

  const bases = dlcBases(games);
  const parent = new Map(bases);
  const dlc = dlcByGame(games);
  const included = new Map<string, Game[]>();
  const add = (map: Map<string, Game[]>, id: string, g: Game) => map.set(id, [...(map.get(id) ?? []), g]);
  for (const g of games) {
    if (bases.has(g.id)) continue;
    const host = hostOf(g);
    if (!host || hostOf(host)) continue;
    parent.set(g.id, host);
    add(isDlc(g) ? dlc : included, host.id, g);
  }
  for (const list of [...dlc.values(), ...included.values()]) list.sort(byRelease);
  return { parent, dlc, included };
}
