import type { Copy, Game, GameAchievements, Library, PlayRecord, SagaExtra, Settings, WishItem, YearWrap } from "../model";

export type StorageMode = "local" | "supabase";

export interface Changes {
  games?: Game[];
  copies?: Copy[];
  wishlist?: WishItem[];
  extras?: SagaExtra[];
  /** Años del Anuario congelados: uno por año (si ya está, se sustituye). */
  wraps?: YearWrap[];
  /** Logros: uno por juego y plataforma (Steam, PlayStation o a mano; si ya está, se sustituye). */
  achievements?: GameAchievements[];
  /** Conjuntos de logros de `achievements` que cambian de plataforma (mismo id): se actualizan en su sitio. */
  achievementsMoved?: string[];
  /** Partidas cronometradas (si ya está, se sustituye). */
  plays?: PlayRecord[];
  /** Si viene, sustituye los ajustes (el perfil de Steam). */
  settings?: Settings;
}

/**
 * Persistencia de la biblioteca. La interfaz trabaja con el estado completo
 * en memoria; cada implementación guarda los cambios en su almacén.
 */
export interface Repository {
  readonly mode: StorageMode;
  load(): Promise<Library>;
  save(changes: Changes): Promise<void>;
  deleteGame(id: string): Promise<void>;
  deleteCopy(id: string): Promise<void>;
  deleteWish(id: string): Promise<void>;
  deleteExtra(id: string): Promise<void>;
  deletePlay(id: string): Promise<void>;
  /** Borra todos los juegos, sus copias, sus partidas y los juegos de saga que no tienes; los deseos no se tocan. */
  deleteAllGames(): Promise<void>;
  /** Elimina todos los registros marcados como demostración. */
  deleteDemo(): Promise<void>;
}
