import type { CatalogGame, ContentSource } from "./catalog";
import { dlcName } from "./dlc";
import type { Copy, Format, Game, GameType, Library, NewCopyInput, NewGameInput, WishItem } from "./model";

/*
 * Al añadir un juego, «¿Tienes también algo de esto?»: lo que trae según IGDB (los juegos de una colección, el DLC de un
 * juego), para marcar. Lo marcado entra de forma que la Biblioteca lo meta dentro de su tarjeta: lo de una colección,
 * «En un pack con» ella; el DLC, con su juego por `versionOf`.
 */

/** Lo que no trae nada dentro: no se pregunta qué trae. */
const NO_CONTENTS: GameType[] = ["dlc", "expansion", "pack", "update"];

/** Si puede traer algo dentro (DLC, juegos): todo menos un DLC, una expansión, un pack o una actualización. */
export const mayContain = (game: Pick<Game, "gameType">): boolean => !(game.gameType && NO_CONTENTS.includes(game.gameType));

/** Si en la ficha se puede preguntar qué trae: de IGDB, que pueda traer algo y con una copia donde guardarlo. */
export function canAskContents(game: Game, copies: Copy[]): boolean {
  return game.igdbId != null && mayContain(game) && copies.length > 0;
}

/** Un juego del catálogo, como juego nuevo de tu biblioteca (pendiente). */
export const catalogGameInput = (c: CatalogGame): NewGameInput => ({
  title: c.title,
  status: "pendiente",
  igdbId: c.igdbId,
  coverUrl: c.coverUrl,
  backdropUrl: c.backdropUrl,
  genres: c.genres,
  modes: c.modes,
  moods: c.moods,
  lengthHours: c.lengthHours,
  criticRating: c.criticRating,
  summary: c.summary,
  developer: c.developer,
  franchise: c.franchise,
  saga: c.saga,
  gameType: c.gameType,
  baseGame: c.baseGame,
  platforms: c.platforms,
  releaseDate: c.releaseDate,
  ageRating: c.ageRating,
});

export type ContentGroup = "juegos" | "historias" | "packs";

export interface ContentRow {
  item: CatalogGame;
  group: ContentGroup;
  /** El nombre que se ve: el del DLC, sin lo que repite su juego. */
  name: string;
  owned: boolean;
  wish: WishItem | null;
  /** Si sale marcado de entrada. */
  checked: boolean;
}

const GROUP_ORDER: ContentGroup[] = ["juegos", "historias", "packs"];

const groupOf = (item: CatalogGame): ContentGroup =>
  item.gameType === "pack" ? "packs" : item.gameType === "dlc" || item.gameType === "expansion" ? "historias" : "juegos";

/**
 * Las filas de la lista, por grupo («Juegos que trae», «Historias y expansiones», packs). En una colección salen marcados
 * sus juegos y su DLC; en un juego o una edición, nada (no se sabe qué DLC compraste).
 */
export function contentRows(
  source: ContentSource,
  items: CatalogGame[],
  host: Pick<Game, "title">,
  library: { games: Pick<Game, "igdbId">[]; wishlist: Pick<Library, "wishlist">["wishlist"] },
): ContentRow[] {
  const owned = new Set(library.games.flatMap((g) => (g.igdbId != null ? [g.igdbId] : [])));
  const rows = items.map((item): ContentRow => {
    const group = groupOf(item);
    const have = owned.has(item.igdbId);
    return {
      item,
      group,
      name: group === "juegos" ? item.title : dlcName(item.title, host.title),
      owned: have,
      wish: library.wishlist.find((w) => w.igdbId === item.igdbId) ?? null,
      checked: source === "coleccion" && group !== "packs" && !have,
    };
  });
  return GROUP_ORDER.flatMap((g) => rows.filter((r) => r.group === g));
}

/** Lo que se guarda por cada fila marcada: el juego, pendiente, y su copia en la plataforma y el formato del juego añadido. */
export function contentEntries(
  source: ContentSource,
  host: Pick<Game, "title">,
  baseIgdbId: number | null,
  rows: ContentRow[],
  copy: { platform: string; format: Format; store?: string | null },
): { game: NewGameInput; copy: NewCopyInput }[] {
  // Lo de una colección y el DLC de una edición vienen con ella; el DLC de un juego normal se compró aparte.
  const pack = source === "coleccion" || source === "edicion";
  return rows.map((r) => ({
    game: { ...catalogGameInput(r.item), versionOf: source === "coleccion" || r.group === "juegos" ? null : baseIgdbId },
    copy: { ...copy, ...(pack ? { priceKind: "pack" as const, bundleWith: host.title } : {}) },
  }));
}

/** «3 juegos y 1 DLC añadidos a …», «1 DLC añadido a …»: los packs cuentan como DLC. */
export function contentsAdded(rows: ContentRow[], hostTitle: string): string {
  const games = rows.filter((r) => r.group === "juegos").length;
  const dlc = rows.length - games;
  const parts = [games ? `${games} ${games === 1 ? "juego" : "juegos"}` : "", dlc ? `${dlc} DLC` : ""].filter(Boolean);
  return `${parts.join(" y ")} ${rows.length === 1 ? "añadido" : "añadidos"} a ${hostTitle}`;
}
