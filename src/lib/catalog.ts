import type { LaunchInfo } from "./launch";
import type { GameType, Mood, PlayMode } from "./model";

/** Resultado del catálogo tal como lo usa la app (sin datos propios de IGDB). */
export interface CatalogGame {
  igdbId: number;
  title: string;
  year: number | null;
  coverUrl: string | null;
  /** Ilustración o captura apaisada para los fondos. */
  backdropUrl: string | null;
  genres: string[];
  platforms: string[];
  modes: PlayMode[];
  moods: Mood[];
  /** Horas para terminar la historia principal, si IGDB las tiene. */
  lengthHours: number | null;
  /** Media de la crítica en IGDB, de 0 a 100, si la tiene. */
  criticRating: number | null;
  /** Sinopsis tal como la da IGDB, normalmente en inglés. */
  summary: string | null;
  developer: string | null;
  /** La franquicia: Star Wars. */
  franchise: string | null;
  /** La saga dentro de la franquicia: la serie más concreta de IGDB (Star Wars Jedi dentro de Star Wars). */
  saga: string | null;
  /** Qué es: juego base, DLC, remake… */
  gameType: GameType | null;
  /** De qué juego es, si es DLC, expansión, edición… */
  baseGame: string | null;
  /** Primer lanzamiento, en formato AAAA-MM-DD. */
  releaseDate: string | null;
  /** Por ejemplo, «PEGI 16». */
  ageRating: string | null;
  /** De qué juego de la lista es versión (su número de IGDB; 0, de ninguno), si se sabe. Solo en los de una serie. */
  versionOf?: number | null;
}

/** La ficha de un juego para Lanzamientos: lo del catálogo, más sus capturas, su tráiler y su página en IGDB. */
export interface GameSheet extends CatalogGame {
  /** Capturas en tamaño mediano; cada una, con su versión grande para abrirla aparte. */
  screenshots: { small: string; big: string }[];
  /** El tráiler en YouTube, si IGDB lo tiene. */
  trailerUrl: string | null;
  igdbUrl: string | null;
  /** La descripción en español de su página de Steam, si está allí: mejor que el resumen de IGDB, en inglés. */
  steamSummary: string | null;
}

/** Respuesta de /api/catalogo/ficha. */
export type GameSheetResponse =
  | { ok: true; game: GameSheet }
  | { ok: false; reason: "no-autorizado" | "no-configurado" | "no-encontrado" | "error"; message: string };

export type CatalogResponse =
  | { ok: true; results: CatalogGame[] }
  | { ok: false; reason: "no-configurado" | "no-autorizado" | "error"; message: string };

/**
 * Respuesta de /api/catalogo/series: la saga de cada juego, por su número de IGDB, y sus series que son un solo juego
 * (que no son saga).
 */
export type SeriesResponse =
  | { ok: true; sagas: Record<string, string | null>; single?: Record<string, string[]> }
  | { ok: false; reason: "no-autorizado" | "no-configurado" | "error"; message: string };

/** Respuesta de /api/catalogo/tipos: qué es cada juego y de cuál, por su número de IGDB. */
/** Respuesta de /api/catalogo/lanzamientos: cuándo sale cada juego, por su número de IGDB (ver launch.ts). */
export type LaunchesResponse =
  | { ok: true; launches: Record<string, LaunchInfo> }
  | { ok: false; reason: "no-autorizado" | "no-configurado" | "error"; message: string };

export type TypesResponse =
  | { ok: true; types: Record<string, { gameType: GameType | null; baseGame: string | null }> }
  | { ok: false; reason: "no-autorizado" | "no-configurado" | "error"; message: string };

/**
 * Respuesta de /api/catalogo/versiones: de qué juego es versión cada uno (su número de IGDB; 0, de ninguno) y qué es
 * (juego base, DLC…) y de cuál, y en qué plataformas salió.
 */
export type VersionsResponse =
  | {
      ok: true;
      originals: Record<string, number>;
      types?: Record<string, { gameType: GameType | null; baseGame: string | null }>;
      platforms?: Record<string, string[]>;
    }
  | { ok: false; reason: "no-autorizado" | "no-configurado" | "error"; message: string };

/** Respuesta de /api/catalogo/serie: los juegos de una serie de IGDB. */
export type SeriesGamesResponse =
  | { ok: true; games: CatalogGame[] }
  | { ok: false; reason: "no-autorizado" | "no-configurado" | "error"; message: string };

/** Respuesta de /api/catalogo/versiones-del-juego: las versiones de un juego, él incluido, por fecha. */
export type VersionChoicesResponse =
  | { ok: true; games: CatalogGame[] }
  | { ok: false; reason: "no-autorizado" | "no-configurado" | "error"; message: string };

/** Una colección de IGDB (un recopilatorio) y los juegos que trae, por fecha. */
export type GameCollection = { collection: CatalogGame; games: CatalogGame[] };

/** Respuesta de /api/catalogo/colecciones: las colecciones en que viene un juego. */
export type CollectionsResponse =
  | { ok: true; collections: GameCollection[] }
  | { ok: false; reason: "no-autorizado" | "no-configurado" | "error"; message: string };

/** Qué es un juego para saber qué trae: una colección (sus juegos), una edición o un juego (su DLC), o nada que buscar. */
export type ContentSource = "coleccion" | "edicion" | "juego" | "nada";

/**
 * Respuesta de /api/catalogo/contenido: lo que trae un juego. `baseIgdbId` es el juego de su DLC (él mismo, o el original
 * si es una edición); en una colección, null.
 */
export type ContentsResponse =
  | { ok: true; source: ContentSource; baseIgdbId: number | null; items: CatalogGame[] }
  | { ok: false; reason: "no-autorizado" | "no-configurado" | "error"; message: string };
