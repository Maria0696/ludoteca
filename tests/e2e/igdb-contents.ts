import type { CatalogGame, ContentSource } from "../../src/lib/catalog";
import type { GameType, WishItem } from "../../src/lib/model";

/* IGDB simulado para lo que trae un juego: lo comparten los specs del cofre y de la ficha. */

export const cat = (igdbId: number, title: string, gameType: GameType): CatalogGame => ({
  igdbId,
  title,
  year: null,
  coverUrl: null,
  backdropUrl: null,
  genres: [],
  platforms: [],
  modes: [],
  moods: [],
  lengthHours: null,
  criticRating: null,
  summary: null,
  developer: null,
  franchise: null,
  saga: null,
  gameType,
  baseGame: null,
  releaseDate: null,
  ageRating: null,
});

const stamp = "2026-12-09T10:00:00.000Z";
export const fullWish = (patch: Partial<WishItem>): WishItem => ({
  id: crypto.randomUUID(),
  title: "",
  coverUrl: null,
  igdbId: null,
  platform: null,
  priority: "media",
  targetPrice: null,
  notes: null,
  genres: [],
  prices: [],
  createdAt: stamp,
  updatedAt: stamp,
  ...patch,
});

/** Lo que responde `/api/catalogo/contenido` para cada igdbId. */
export const CONTENTS: Record<number, { source: ContentSource; baseIgdbId: number | null; items: CatalogGame[] }> = {
  9: {
    source: "coleccion",
    baseIgdbId: null,
    items: [cat(1, "BioShock Remastered", "remaster"), cat(2, "BioShock 2 Remastered", "remaster"), cat(3, "BioShock Infinite: The Complete Edition", "edition"), cat(5, "BioShock Skins", "pack")],
  },
  501: {
    source: "juego",
    baseIgdbId: 501,
    items: [
      cat(11, "Batman: Arkham Knight - A Matter of Family", "dlc"),
      cat(12, "Batman: Arkham Knight - Season of Infamy", "expansion"),
      cat(13, "Batman: Arkham Knight - Batgirl Skin", "pack"),
      cat(14, "Batman: Arkham Knight - Classic TV Batmobile", "pack"),
      cat(15, "Batman: Arkham Knight - Prestige Pack", "pack"),
    ],
  },
  7: { source: "nada", baseIgdbId: null, items: [] },
};
