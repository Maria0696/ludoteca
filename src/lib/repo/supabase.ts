import type { SupabaseClient } from "@supabase/supabase-js";
import { achievementPlatform } from "../achievements";
import { type Copy, type Game, type GameAchievements, type Library, type PlayRecord, type SagaExtra, type WishItem, type YearWrap, emptySettings } from "../model";
import type { Changes, Repository } from "./types";

/*
 * Modo sincronizado: tablas de Supabase protegidas con seguridad por filas.
 * Las columnas usan snake_case; aquí se traducen al modelo de la app.
 */

type Row = Record<string, unknown>;

const gameCols: [keyof Game, string][] = [
  ["id", "id"], ["title", "title"], ["coverUrl", "cover_url"], ["backdropUrl", "backdrop_url"], ["igdbId", "igdb_id"], ["steamAppId", "steam_app_id"], ["genres", "genres"],
  ["tags", "tags"], ["status", "status"], ["completed100", "completed_100"], ["endless", "endless"], ["favorite", "favorite"],
  ["rating", "rating"], ["metacritic", "metacritic"], ["criticRating", "critic_rating"], ["summary", "summary"], ["developer", "developer"], ["franchise", "franchise"], ["saga", "saga"], ["sagaOrder", "saga_order"], ["sagaHidden", "saga_hidden"], ["gameType", "game_type"], ["baseGame", "base_game"], ["sagaRole", "saga_role"], ["versionOf", "version_of"], ["platforms", "platforms"],
  ["releaseDate", "release_date"], ["ageRating", "age_rating"], ["hoursPlayed", "hours_played"], ["notes", "notes"], ["startedAt", "started_at"],
  ["finishedAt", "finished_at"], ["pastRuns", "past_runs"], ["lastPlayedAt", "last_played_at"], ["modes", "modes"], ["moods", "moods"],
  ["sessionMinutes", "session_minutes"], ["lengthHours", "length_hours"], ["demo", "demo"],
  ["createdAt", "created_at"], ["updatedAt", "updated_at"],
];

const copyCols: [keyof Copy, string][] = [
  ["id", "id"], ["gameId", "game_id"], ["platform", "platform"], ["edition", "edition"], ["format", "format"],
  ["availability", "availability"], ["subscriptionService", "subscription_service"], ["acquiredAt", "acquired_at"],
  ["pricePaid", "price_paid"], ["priceKind", "price_kind"], ["bundleWith", "bundle_with"], ["store", "store"], ["hasCase", "has_case"], ["hasFullArtwork", "has_full_artwork"],
  ["artworkUrl", "artwork_url"], ["shelfLocation", "shelf_location"],
  ["lentTo", "lent_to"], ["lentAt", "lent_at"], ["demo", "demo"], ["createdAt", "created_at"], ["updatedAt", "updated_at"],
];

const wishCols: [keyof WishItem, string][] = [
  ["id", "id"], ["title", "title"], ["coverUrl", "cover_url"], ["igdbId", "igdb_id"], ["platform", "platform"],
  ["priority", "priority"], ["targetPrice", "target_price"], ["notes", "notes"], ["genres", "genres"],
  ["prices", "prices"], ["eshopNsuid", "eshop_nsuid"], ["steamAppId", "steam_app_id"], ["itadId", "itad_id"], ["launch", "launch"], ["launchBefore", "launch_before"], ["launchChangedOn", "launch_changed_on"],
  ["hiddenStores", "hidden_stores"], ["demo", "demo"], ["createdAt", "created_at"], ["updatedAt", "updated_at"],
];

const extraCols: [keyof SagaExtra, string][] = [
  ["id", "id"], ["saga", "saga"], ["igdbId", "igdb_id"], ["title", "title"], ["coverUrl", "cover_url"],
  ["releaseDate", "release_date"], ["sagaOrder", "saga_order"], ["hidden", "hidden"], ["gameType", "game_type"], ["sagaRole", "saga_role"], ["versionOf", "version_of"], ["platforms", "platforms"], ["demo", "demo"], ["createdAt", "created_at"], ["updatedAt", "updated_at"],
];

const wrapCols: [keyof YearWrap, string][] = [
  ["id", "id"], ["year", "year"], ["data", "data"], ["frozenAt", "frozen_at"], ["createdAt", "created_at"], ["updatedAt", "updated_at"],
];

const achievementCols: [keyof GameAchievements, string][] = [
  ["id", "id"], ["gameId", "game_id"], ["steamAppId", "steam_app_id"], ["psnId", "psn_id"], ["total", "total"], ["unlocked", "unlocked"], ["items", "items"],
  ["checkedAt", "checked_at"], ["createdAt", "created_at"], ["updatedAt", "updated_at"],
];

const playCols: [keyof PlayRecord, string][] = [
  ["id", "id"], ["gameId", "game_id"], ["startedAt", "started_at"], ["minutes", "minutes"], ["createdAt", "created_at"],
];

/**
 * Sin una tabla nueva (juegos de saga que no tienes, 0012; años del Anuario, 0017; logros y ajustes, 0021; partidas,
 * 0032), la biblioteca carga igual.
 */
const missingTable = (error: { code?: string; message?: string } | null) =>
  Boolean(error && (error.code === "42P01" || error.code === "PGRST205" || /saga_extras|year_wraps|achievements|user_settings|play_sessions/.test(error.message ?? "")));

const NUMERIC = new Set(["rating", "hours_played", "length_hours", "price_paid", "target_price"]);

function toRow<T>(item: T, cols: [keyof T, string][]): Row {
  const row: Row = {};
  for (const [key, col] of cols) {
    const value = item[key];
    row[col] = value === undefined ? null : value;
  }
  for (const flag of ["demo", "saga_hidden", "hidden"]) if (flag in row && row[flag] == null) row[flag] = false;
  return row;
}

function fromRow<T>(row: Row, cols: [keyof T, string][]): T {
  const out: Record<string, unknown> = {};
  for (const [key, col] of cols) {
    let value = row[col];
    if (value != null && NUMERIC.has(col)) value = Number(value);
    out[key as string] = value;
  }
  return out as T;
}

export class SupabaseRepository implements Repository {
  readonly mode = "supabase" as const;
  constructor(private readonly db: SupabaseClient) {}

  async load(): Promise<Library> {
    const [games, copies, wishlist, extras, wraps, achievements, settings, plays] = await Promise.all([
      this.db.from("games").select("*"),
      this.db.from("copies").select("*"),
      this.db.from("wishlist").select("*"),
      this.db.from("saga_extras").select("*"),
      this.db.from("year_wraps").select("*"),
      this.db.from("achievements").select("*"),
      this.db.from("user_settings").select("*"),
      this.db.from("play_sessions").select("*"),
    ]);
    for (const r of [games, copies, wishlist]) if (r.error) throw new Error(r.error.message);
    for (const r of [extras, wraps, achievements, settings, plays]) if (r.error && !missingTable(r.error)) throw new Error(r.error.message);
    return libraryFromRows({
      games: games.data ?? [],
      copies: copies.data ?? [],
      wishlist: wishlist.data ?? [],
      saga_extras: extras.error ? [] : (extras.data ?? []),
      year_wraps: wraps.error ? [] : (wraps.data ?? []),
      achievements: achievements.error ? [] : (achievements.data ?? []),
      user_settings: settings.error ? [] : (settings.data ?? []),
      play_sessions: plays.error ? [] : (plays.data ?? []),
    });
  }

  async save(changes: Changes): Promise<void> {
    // Los juegos van primero: las copias dependen de ellos.
    if (changes.games?.length) await this.upsert("games", changes.games.map((g) => toRow(g, gameCols)));
    // Los logros que cambian de plataforma (mismo id) se actualizan en su sitio, en un solo paso: si algo falla, siguen
    // como estaban. Antes sobra el que ya era de esa plataforma en ese juego, porque el que llega lo sustituye.
    const moved = new Set(changes.achievementsMoved ?? []);
    const sets = changes.achievements ?? [];
    for (const a of sets.filter((x) => moved.has(x.id))) {
      const { error } = await this.db.from("achievements").delete().eq("game_id", a.gameId).eq("platform", achievementPlatform(a)).neq("id", a.id);
      if (error) throw new Error(error.message);
    }
    const inPlace = sets.filter((a) => moved.has(a.id));
    if (inPlace.length) await this.upsert("achievements", inPlace.map((a) => toRow(a, achievementCols)));
    const rest = sets.filter((a) => !moved.has(a.id));
    await Promise.all([
      changes.copies?.length ? this.upsert("copies", changes.copies.map((c) => toRow(c, copyCols))) : null,
      changes.wishlist?.length ? this.upsert("wishlist", changes.wishlist.map((w) => toRow(w, wishCols))) : null,
      changes.extras?.length ? this.upsert("saga_extras", changes.extras.map((x) => toRow(x, extraCols))) : null,
      changes.wraps?.length ? this.upsert("year_wraps", changes.wraps.map((w) => toRow(w, wrapCols)), "owner_id,year") : null,
      rest.length ? this.upsert("achievements", rest.map((a) => toRow(a, achievementCols)), "game_id,platform") : null,
      changes.plays?.length ? this.upsert("play_sessions", changes.plays.map((p) => toRow(p, playCols))) : null,
      changes.settings ? this.upsert("user_settings", [{ steam_id: changes.settings.steamId, updated_at: new Date().toISOString() }], "owner_id") : null,
    ]);
  }

  private async upsert(table: string, rows: Row[], onConflict = "id") {
    const { error } = await this.db.from(table).upsert(rows, { onConflict });
    if (error) throw new Error(error.message);
  }

  private async remove(table: string, column: string, value: string | boolean) {
    const { error } = await this.db.from(table).delete().eq(column, value);
    if (error) throw new Error(error.message);
  }

  deleteGame(id: string) {
    return this.remove("games", "id", id);
  }

  deleteCopy(id: string) {
    return this.remove("copies", "id", id);
  }
  deleteWish(id: string) {
    return this.remove("wishlist", "id", id);
  }

  deleteExtra(id: string) {
    return this.remove("saga_extras", "id", id);
  }

  deletePlay(id: string) {
    return this.remove("play_sessions", "id", id);
  }

  async deleteAllGames() {
    // Las copias se borran en cascada con su juego. Supabase exige un filtro para borrar.
    const games = await this.db.from("games").delete().not("id", "is", null);
    if (games.error) throw new Error(games.error.message);
    const extras = await this.db.from("saga_extras").delete().not("id", "is", null);
    if (extras.error && !missingTable(extras.error)) throw new Error(extras.error.message);
  }

  async deleteDemo() {
    await this.remove("copies", "demo", true);
    await this.remove("games", "demo", true);
    await this.remove("wishlist", "demo", true);
    const extras = await this.db.from("saga_extras").delete().eq("demo", true);
    if (extras.error && !missingTable(extras.error)) throw new Error(extras.error.message);
  }
}

/** Las filas de cada tabla, como las devuelve Supabase (también la función de las copias automáticas). */
export type LibraryRows = {
  games?: Row[];
  copies?: Row[];
  wishlist?: Row[];
  saga_extras?: Row[];
  year_wraps?: Row[];
  achievements?: Row[];
  user_settings?: Row[];
  play_sessions?: Row[];
};

/** De filas de Supabase a la biblioteca de la app. Lo usan la carga normal y la copia automática. */
export function libraryFromRows(rows: LibraryRows): Library {
  return {
    // Juegos sin vueltas guardadas: sin vueltas anteriores. (Guardar necesita la columna past_runs: migración 0010.)
    games: (rows.games ?? []).map((r) => fromRow<Game>(r, gameCols)).map((g) => ({ ...g, pastRuns: g.pastRuns ?? [], saga: g.saga ?? null, sagaOrder: g.sagaOrder ?? null })),
    copies: (rows.copies ?? []).map((r) => fromRow<Copy>(r, copyCols)),
    wishlist: (rows.wishlist ?? []).map((r) => fromRow<WishItem>(r, wishCols)),
    extras: (rows.saga_extras ?? []).map((r) => fromRow<SagaExtra>(r, extraCols)),
    wraps: (rows.year_wraps ?? []).map((r) => fromRow<YearWrap>(r, wrapCols)),
    // Sin enlace con PlayStation (los de Steam y los apuntados a mano), sin `psnId`: como antes de la migración 0029.
    achievements: (rows.achievements ?? []).map((r) => fromRow<GameAchievements>(r, achievementCols)).map(({ psnId, ...a }) => (psnId == null ? a : { ...a, psnId })),
    plays: (rows.play_sessions ?? []).map((r) => fromRow<PlayRecord>(r, playCols)),
    settings: { ...emptySettings(), steamId: (rows.user_settings?.[0]?.steam_id as string | null | undefined) ?? null },
  };
}

/** De la biblioteca a filas de Supabase (lo contrario de `libraryFromRows`; para las pruebas). */
export function libraryToRows(library: Library): Required<LibraryRows> {
  return {
    games: library.games.map((g) => toRow(g, gameCols)),
    copies: library.copies.map((c) => toRow(c, copyCols)),
    wishlist: library.wishlist.map((w) => toRow(w, wishCols)),
    saga_extras: library.extras.map((x) => toRow(x, extraCols)),
    year_wraps: library.wraps.map((w) => toRow(w, wrapCols)),
    achievements: library.achievements.map((a) => toRow(a, achievementCols)),
    user_settings: [{ steam_id: library.settings.steamId }],
    play_sessions: library.plays.map((p) => toRow(p, playCols)),
  };
}
