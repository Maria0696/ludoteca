import { nesting } from "./collections";
import { type Copy, type Format, type Game, type GameStatus, type Library, normalizeTitle } from "./model";

export const SORTS = ["anadido", "titulo", "valoracion", "jugado"] as const;
export type SortKey = (typeof SORTS)[number];

export const SORT_LABEL: Record<SortKey, string> = {
  anadido: "Añadidos recientemente",
  titulo: "Título (A–Z)",
  valoracion: "Mejor valorados",
  jugado: "Jugados recientemente",
};

export interface LibraryFilters {
  q: string;
  platforms: string[];
  formats: Format[];
  /** Tiendas de las copias (Steam, Epic Games…). */
  stores: string[];
  genres: string[];
  statuses: GameStatus[];
  favorites: boolean;
}

export const EMPTY_FILTERS: LibraryFilters = {
  q: "",
  platforms: [],
  formats: [],
  stores: [],
  genres: [],
  statuses: [],
  favorites: false,
};

export interface LibraryEntry {
  game: Game;
  copies: Copy[];
  /** Su contenido descargable: va dentro del juego, sin tarjeta propia. */
  dlc: Game[];
  /** Si es una colección, los juegos que vienen en ella: van dentro, sin tarjeta propia. */
  included: Game[];
}

export function activeFilterCount(f: LibraryFilters): number {
  return f.platforms.length + f.formats.length + f.stores.length + f.genres.length + f.statuses.length + (f.favorites ? 1 : 0);
}

/**
 * Una entrada por juego, con lo que va dentro de él. Con `collections: false` los juegos de una colección siguen siendo
 * entradas propias (Inicio los ve como juegos: se juegan uno a uno); el DLC va dentro siempre.
 */
export function buildEntries(library: Library, { collections = true }: { collections?: boolean } = {}): LibraryEntry[] {
  const byGame = new Map<string, Copy[]>();
  for (const c of library.copies) {
    const list = byGame.get(c.gameId);
    if (list) list.push(c);
    else byGame.set(c.gameId, [c]);
  }
  // Lo que va dentro de un juego (su DLC, los juegos de una colección) no es una entrada: va en la de ese juego.
  const n = nesting(library.games, library.copies);
  const inDlc = new Set([...n.dlc.values()].flat().map((g) => g.id));
  const inside = (g: Game) => (collections ? n.parent.has(g.id) : inDlc.has(g.id));
  return library.games
    .filter((g) => !inside(g))
    .map((game) => ({ game, copies: byGame.get(game.id) ?? [], dlc: n.dlc.get(game.id) ?? [], included: (collections && n.included.get(game.id)) || [] }));
}

export function filterEntries(entries: LibraryEntry[], f: LibraryFilters): LibraryEntry[] {
  const q = normalizeTitle(f.q);
  return entries.filter(({ game, copies, dlc, included }) => {
    // Buscar un DLC («Not A Hero») encuentra su juego; uno de una colección («Re:Chain»), su colección.
    if (q && ![game, ...dlc, ...included].some((g) => normalizeTitle(g.title).includes(q))) return false;
    if (f.statuses.length && !f.statuses.includes(game.status)) return false;
    if (f.favorites && !game.favorite) return false;
    if (f.platforms.length && !copies.some((c) => f.platforms.includes(c.platform))) return false;
    if (f.formats.length && !copies.some((c) => f.formats.includes(c.format))) return false;
    if (f.stores.length && !copies.some((c) => f.stores.includes(storeOf(c)))) return false;
    if (f.genres.length && !game.genres.some((g) => f.genres.includes(g))) return false;
    return true;
  });
}

const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

export function sortEntries(entries: LibraryEntry[], sort: SortKey): LibraryEntry[] {
  const list = [...entries];
  const byTitle = (a: LibraryEntry, b: LibraryEntry) => collator.compare(a.game.title, b.game.title);
  switch (sort) {
    case "titulo":
      return list.sort(byTitle);
    case "anadido":
      return list.sort((a, b) => b.game.createdAt.localeCompare(a.game.createdAt) || byTitle(a, b));
    case "valoracion":
      return list.sort((a, b) => nullsLast(a.game.rating, b.game.rating) || byTitle(a, b));
    case "jugado":
      return list.sort(
        (a, b) => nullsLastStr(a.game.lastPlayedAt, b.game.lastPlayedAt) || byTitle(a, b),
      );
  }
}

function nullsLast(a: number | null | undefined, b: number | null | undefined): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return b - a;
}

function nullsLastStr(a: string | null | undefined, b: string | null | undefined): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return b.localeCompare(a);
}

/** Tienda de una copia, sin espacios de más; vacía si no tiene. */
export function storeOf(copy: Copy): string {
  return copy.store?.trim() ?? "";
}

/** Tiendas de PC que se ofrecen como filtro (dentro de la pestaña PC). */
export const PC_STORES = ["EA", "Epic Games", "Steam", "Ubisoft"];

/** Valores presentes en la colección, para ofrecer solo filtros que devuelven algo. */
export function facetValues(entries: LibraryEntry[]) {
  const platforms = new Map<string, number>();
  const genres = new Map<string, number>();
  const stores = new Map<string, number>();
  for (const { game, copies } of entries) {
    for (const p of new Set(copies.map((c) => c.platform))) platforms.set(p, (platforms.get(p) ?? 0) + 1);
    const pcStores = copies.filter((c) => c.platform === "PC").map(storeOf).filter((st) => PC_STORES.includes(st));
    for (const st of new Set(pcStores)) stores.set(st, (stores.get(st) ?? 0) + 1);
    for (const g of game.genres) genres.set(g, (genres.get(g) ?? 0) + 1);
  }
  const sorted = (m: Map<string, number>) =>
    [...m.entries()].sort((a, b) => b[1] - a[1] || collator.compare(a[0], b[0])).map(([value, count]) => ({ value, count }));
  return { platforms: sorted(platforms), genres: sorted(genres), stores: sorted(stores) };
}

/** Busca un juego existente con el mismo título normalizado. */
export function findSameTitle(library: Library, title: string, exceptId?: string): Game | undefined {
  const n = normalizeTitle(title);
  if (!n) return undefined;
  return library.games.find((g) => g.id !== exceptId && normalizeTitle(g.title) === n);
}
