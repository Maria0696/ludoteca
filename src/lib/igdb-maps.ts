import { isUpcoming } from "./launch";
import type { GameType, Mood, PlayMode } from "./model";
import type { UpcomingGame } from "./releases";

/*
 * Tablas del catálogo de IGDB compartidas por el servidor y el navegador:
 * géneros, plataformas, modos y ganas de jugar.
 */

export const GENRES_ES: Record<string, string> = {
  "Role-playing (RPG)": "Rol",
  Adventure: "Aventura",
  Platform: "Plataformas",
  Puzzle: "Puzles",
  Shooter: "Disparos",
  Strategy: "Estrategia",
  Simulator: "Simulación",
  Racing: "Carreras",
  Sport: "Deportes",
  Fighting: "Lucha",
  "Hack and slash/Beat 'em up": "Acción",
  Indie: "Independiente",
  Arcade: "Arcade",
  "Turn-based strategy (TBS)": "Estrategia por turnos",
  "Real Time Strategy (RTS)": "Estrategia en tiempo real",
  Tactical: "Táctico",
  "Visual Novel": "Novela visual",
  "Card & Board Game": "Cartas y tablero",
  Music: "Música",
  "Point-and-click": "Aventura gráfica",
  MOBA: "MOBA",
  Pinball: "Pinball",
  Quiz: "Preguntas",
};

/** Abreviaturas y nombres del catálogo, traducidos a las consolas de la Ludoteca. */
export const PLATFORM_NAMES: Record<string, string> = {
  PS5: "PS5",
  PS4: "PS4",
  PS3: "PS3",
  PS2: "PS2",
  PS1: "PS1",
  PlayStation: "PS1",
  "PlayStation 2": "PS2",
  "PlayStation 3": "PS3",
  "PlayStation 4": "PS4",
  "PlayStation 5": "PS5",
  Vita: "PS Vita",
  "PlayStation Vita": "PS Vita",
  PSP: "PSP",
  "PlayStation Portable": "PSP",
  PSVR: "PS VR",
  "PlayStation VR": "PS VR",
  PSVR2: "PS VR2",
  "PlayStation VR2": "PS VR2",
  "Series X|S": "Xbox Series",
  "Xbox Series X|S": "Xbox Series",
  XONE: "Xbox Series",
  "Xbox One": "Xbox Series",
  X360: "Xbox 360",
  "Xbox 360": "Xbox 360",
  XBOX: "Xbox",
  Xbox: "Xbox",
  Switch: "Switch",
  "Switch 2": "Switch 2",
  NSW: "Switch",
  NSW2: "Switch 2",
  "Nintendo Switch": "Switch",
  "Nintendo Switch 2": "Switch 2",
  WiiU: "Wii U",
  "Wii U": "Wii U",
  Wii: "Wii",
  NGC: "GameCube",
  "Nintendo GameCube": "GameCube",
  N64: "N64",
  "Nintendo 64": "N64",
  SNES: "SNES",
  "Super Nintendo Entertainment System": "SNES",
  NES: "NES",
  "Nintendo Entertainment System": "NES",
  "3DS": "3DS",
  "Nintendo 3DS": "3DS",
  NDS: "DS",
  "Nintendo DS": "DS",
  GBA: "GBA",
  "Game Boy Advance": "GBA",
  GB: "Game Boy",
  "Game Boy": "Game Boy",
  PC: "PC",
  "PC (Microsoft Windows)": "PC",
  "Steam Deck": "PC",
  "Oculus Rift": "Oculus Rift",
  "Oculus Quest": "Meta Quest",
  "Meta Quest 2": "Meta Quest",
  "Meta Quest 3": "Meta Quest",
  DC: "Dreamcast",
  Dreamcast: "Dreamcast",
  "Sega Mega Drive/Genesis": "Mega Drive",
};

/** Modos de juego del catálogo (en inglés) a los de la Ludoteca. */
export function mapModes(names: string[]): PlayMode[] {
  const out = new Set<PlayMode>();
  for (const name of names) {
    if (name === "Single player") out.add("solo");
    if (name === "Co-operative") out.add("coop_online");
    if (name === "Split screen") out.add("coop_local");
    if (name === "Multiplayer" || name === "Battle Royale") out.add("competitivo");
  }
  return [...out];
}

/** Ganas de jugar que sugieren los géneros y temas del catálogo (en inglés). */
export function guessMoods(list: string[]): Mood[] {
  const names = new Set(list);
  const out = new Set<Mood>();
  if (names.has("Action") || names.has("Shooter") || names.has("Fighting") || names.has("Hack and slash/Beat 'em up")) out.add("accion");
  if (names.has("Drama") || names.has("Mystery") || names.has("Visual Novel") || names.has("Role-playing (RPG)")) out.add("historia");
  if (names.has("Simulator") || names.has("Sandbox") || names.has("Puzzle")) out.add("tranquila");
  if (names.has("Arcade") || names.has("Party") || names.has("Racing")) out.add("rapida");
  return [...out];
}

/**
 * Un juego de una serie de IGDB: su número o, si IGDB lo despliega, también los juegos que son él mismo
 * (remakes, remasters, ports, versiones y contenido descargable).
 */
export type IgdbSeriesGame =
  | number
  | { id: number; remakes?: number[]; remasters?: number[]; ports?: number[]; version_parent?: number; parent_game?: number };
export type IgdbCollection = { name: string; games?: IgdbSeriesGame[] };

/**
 * Si la serie es un solo juego: el original con sus remakes, remasters, ports, versiones y contenido (Ocarina of Time
 * y su remake). Una secuela no lo es, aunque la serie se llame como el primero (Hades y Hades II).
 */
export function isSingleGame(c: IgdbCollection): boolean {
  const games = c.games ?? [];
  if (games.length < 2 || games.some((g) => typeof g === "number")) return false;
  const root = new Map<number, number>();
  for (const g of games) if (typeof g !== "number") root.set(g.id, g.id);
  const find = (id: number): number => (root.get(id) === id ? id : find(root.get(id)!));
  for (const g of games) {
    if (typeof g === "number") continue;
    const same = [...(g.remakes ?? []), ...(g.remasters ?? []), ...(g.ports ?? []), g.version_parent, g.parent_game];
    for (const other of same) if (other != null && root.has(other)) root.set(find(other), find(g.id));
  }
  return new Set([...root.keys()].map(find)).size === 1;
}

/**
 * La saga de un juego entre sus series de IGDB: la que no se llama como su franquicia y, de esas, la de menos juegos
 * (Star Wars Jedi mejor que Star Wars). Las que son un solo juego no cuentan. Si todas se llaman como la franquicia,
 * esa; si solo hay de un solo juego, la franquicia; sin series, ninguna.
 */
export function pickSeries(collections: IgdbCollection[] | undefined, brand: string | null): string | null {
  if (!collections?.length) return null;
  const real = collections.filter((c) => !isSingleGame(c));
  const same = (name: string) => brand != null && name.trim().toLowerCase() === brand.trim().toLowerCase();
  const own = real.filter((c) => !same(c.name)).sort((a, b) => (a.games?.length ?? Infinity) - (b.games?.length ?? Infinity));
  return (own[0] ?? real[0])?.name ?? brand;
}

/**
 * La saga de un juego de IGDB. La franquicia que se descarta es solo la «franchise»: si IGDB no la tiene,
 * la serie amplia no se toma por franquicia (si no, «Star Wars» saldría como saga y «Star Wars Jedi» como franquicia).
 */
type IgdbSeriesInfo = { franchise?: { name: string }; franchises?: { name: string }[]; collections?: IgdbCollection[] };
type IgdbSeriesGameInfo = IgdbSeriesInfo & { version_parent?: IgdbSeriesInfo; parent_game?: IgdbSeriesInfo };
export function seriesForIgdbGame(g: IgdbSeriesGameInfo): string | null {
  const own = (x: IgdbSeriesInfo | undefined) => (x ? pickSeries(x.collections, x.franchise?.name ?? x.franchises?.[0]?.name ?? null) : null);
  // Las ediciones y versiones no suelen tener serie en IGDB: la tiene su juego original.
  return own(g) ?? own(g.version_parent) ?? own(g.parent_game);
}

/** Las series del juego (y de su original) que son un solo juego: si alguna se puso como saga, sobra. */
export function singleGameSeries(g: IgdbSeriesGameInfo): string[] {
  const all = [g, g.version_parent, g.parent_game].flatMap((x) => x?.collections ?? []);
  return [...new Set(all.filter(isSingleGame).map((c) => c.name))];
}

const SAME_GAME = ["remakes", "remasters", "ports", "version_parent", "parent_game"].map((f) => `collections.games.${f}`);
const SERIES = ["franchise.name", "franchises.name", "collections.name", ...SAME_GAME];
const parents = (fields: string[]) => [...fields, ...fields.map((f) => `version_parent.${f}`), ...fields.map((f) => `parent_game.${f}`)];
/** Los campos de IGDB para elegir la saga: los del juego y, por si no tiene, los de su original. */
export const SERIES_FIELDS = parents(SERIES).join(",");
/** Por si IGDB no acepta tanto: sin saber qué juegos de la serie son el mismo. */
export const SIMPLE_SERIES_FIELDS = parents(["franchise.name", "franchises.name", "collections.name", "collections.games"]).join(",");
export const OWN_SERIES_FIELDS = "franchise.name,franchises.name,collections.name,collections.games";

/** Los tipos de juego de IGDB (`game_type`), por su número. */
const IGDB_GAME_TYPES: Record<number, GameType> = {
  0: "main",
  1: "dlc",
  2: "expansion",
  3: "bundle",
  4: "standalone_expansion",
  5: "mod",
  6: "episode",
  7: "season",
  8: "remake",
  9: "remaster",
  10: "expanded",
  11: "port",
  12: "fork",
  13: "pack",
  14: "update",
};
type IgdbTypeInfo = { game_type?: number; version_parent?: { name?: string } | null; parent_game?: { name?: string } | null };

/** Qué es un juego de IGDB. Una versión de otro (Definitive, GOTY…) es una «edición», diga lo que diga su tipo. */
export function gameTypeOf(g: IgdbTypeInfo): GameType | null {
  if (g.version_parent) return "edition";
  return g.game_type != null ? (IGDB_GAME_TYPES[g.game_type] ?? null) : null;
}

/** De qué juego es: el original de una edición, o el juego de un DLC o una expansión. */
export function baseGameOf(g: IgdbTypeInfo): string | null {
  return g.version_parent?.name ?? g.parent_game?.name ?? null;
}

/** Lo justo para saber qué es un juego de IGDB y de cuál. */
export const TYPE_FIELDS = "game_type,version_parent.name,parent_game.name";


/** Un juego de IGDB con sus versiones: rehechos, remasterizados, ports y versiones ampliadas. */
export type IgdbVersionParent = { id: number; remakes?: number[]; remasters?: number[]; ports?: number[]; expanded_games?: number[] };

/**
 * De qué juego es versión cada uno de `ids` (0 si de ninguno): una edición, el de su `version_parent`; un remake,
 * remaster, port o versión ampliada, el juego que lo tiene en `remakes`, `remasters`, `ports` o `expanded_games`.
 */
export function originalsFrom(ids: number[], parents: IgdbVersionParent[], own: { id: number; version_parent?: { id: number } | null }[]): Record<string, number> {
  const wanted = new Set(ids);
  const out: Record<string, number> = Object.fromEntries(ids.map((id) => [String(id), 0]));
  for (const p of parents) {
    for (const v of [...(p.remakes ?? []), ...(p.remasters ?? []), ...(p.ports ?? []), ...(p.expanded_games ?? [])]) {
      if (wanted.has(v) && v !== p.id) out[String(v)] = p.id;
    }
  }
  for (const g of own) if (wanted.has(g.id) && g.version_parent?.id) out[String(g.id)] = g.version_parent.id;
  return out;
}

/** Una fecha de salida de IGDB: su día (en segundos), con qué precisión se sabe, dónde y en qué plataforma. */
export type IgdbReleaseDate = {
  date?: number;
  y?: number;
  m?: number;
  /** El formato de antes (0 día, 1 mes, 2 año, 3-6 trimestre, 7 por anunciar); IGDB lo cambia por `date_format`. */
  category?: number;
  date_format?: { format?: string };
  /** La región de antes (1 Europa, 8 todo el mundo); IGDB la cambia por `release_region`. */
  region?: number;
  release_region?: { region?: string };
  platform?: { abbreviation?: string; name?: string };
};
export type IgdbLaunchGame = { first_release_date?: number; game_status?: { status?: string }; release_dates?: IgdbReleaseDate[] };

/** Lo que pedir a IGDB para saber cuándo sale un juego. */
export const LAUNCH_FIELDS =
  "first_release_date,game_status.status,release_dates.date,release_dates.y,release_dates.m,release_dates.date_format.format,release_dates.release_region.region,release_dates.platform.abbreviation,release_dates.platform.name";
/** Lo mismo con el formato y la región de antes, por si IGDB aún solo da esos. */
export const LAUNCH_FIELDS_OLD = `${LAUNCH_FIELDS},release_dates.category,release_dates.region`;

const isoDay = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);
const FORMAT_BY_CATEGORY = ["YYYYMMMMDD", "YYYYMMMM", "YYYY", "YYYYQ1", "YYYYQ2", "YYYYQ3", "YYYYQ4", "TBD"];

/** Una fecha de IGDB como la guarda la Ludoteca (ver LAUNCH_PATTERN); sin nada que sirva, null. */
export function launchOfRelease(r: IgdbReleaseDate): string | null {
  const format = r.date_format?.format ?? (r.category != null ? FORMAT_BY_CATEGORY[r.category] : undefined);
  const year = r.y ?? (r.date != null ? new Date(r.date * 1000).getUTCFullYear() : undefined);
  if (format === "TBD") return "pendiente";
  const quarter = /^YYYYQ([1-4])$/.exec(format ?? "");
  if (quarter && year) return `${year}-T${quarter[1]}`;
  if (format === "YYYY" && year) return String(year);
  if (format === "YYYYMMMM" && year && (r.m ?? (r.date != null ? new Date(r.date * 1000).getUTCMonth() + 1 : undefined))) {
    const month = r.m ?? new Date(r.date! * 1000).getUTCMonth() + 1;
    return `${year}-${String(month).padStart(2, "0")}`;
  }
  if (r.date != null) return isoDay(r.date);
  return year ? String(year) : null;
}

/** El fin del periodo de una fecha de la Ludoteca, para quedarse con la que sale antes (sin fecha, la última). */
function launchOrder(launch: string): string {
  if (launch === "pendiente") return "9999";
  if (/^\d{4}-\d{2}-\d{2}$/.test(launch)) return launch;
  const year = launch.slice(0, 4);
  const quarter = /-T([1-4])$/.exec(launch);
  const month = quarter ? Number(quarter[1]) * 3 : launch.length === 7 ? Number(launch.slice(5, 7)) : 12;
  return `${year}-${String(month).padStart(2, "0")}-99`;
}
const earliest = (list: string[]) => list.reduce<string | null>((best, l) => (best == null || launchOrder(l) < launchOrder(best) ? l : best), null);

const EUROPE = /europe|worldwide/i;

/**
 * Cuándo sale un juego de IGDB, en general y en cada plataforma: la fecha que antes llegue (de Europa o de todo el
 * mundo, si las hay; en cada plataforma, si ella las tiene: una que solo tiene fecha de Japón no se queda sin la suya). Cancelado, nada. Sin fechas: el día de su primer lanzamiento, si lo tiene; si está anunciado o en
 * desarrollo, «pendiente»; si no, nada (puede ser un juego antiguo sin fecha).
 */
export function launchesFrom(g: IgdbLaunchGame): { any: string | null; byPlatform: Record<string, string | null> } {
  const status = g.game_status?.status ?? "";
  if (/cancel/i.test(status)) return { any: null, byPlatform: {} };
  const dates = g.release_dates ?? [];
  const isEurope = (r: IgdbReleaseDate) => EUROPE.test(r.release_region?.region ?? "") || r.region === 1 || r.region === 8;
  const nameOf = (r: IgdbReleaseDate) =>
    (r.platform ? (PLATFORM_NAMES[r.platform.abbreviation ?? ""] ?? PLATFORM_NAMES[r.platform.name ?? ""] ?? r.platform.abbreviation ?? r.platform.name) : undefined) ?? "";
  const launches = (list: IgdbReleaseDate[]) => list.flatMap((r) => launchOfRelease(r) ?? []);
  /** Las fechas de Europa (o de todo el mundo), si hay alguna; si no, las de cualquier sitio. */
  const preferEurope = (list: IgdbReleaseDate[]) => {
    const eu = launches(list.filter(isEurope));
    return eu.length ? eu : launches(list);
  };
  // Cada plataforma, con sus fechas de Europa si las tiene; si no, con las de cualquier sitio.
  const byPlatform: Record<string, IgdbReleaseDate[]> = {};
  for (const r of dates) (byPlatform[nameOf(r)] ??= []).push(r);
  const platforms = Object.fromEntries(
    Object.entries(byPlatform).flatMap(([name, list]) => {
      const own = preferEurope(list);
      return name && own.length ? [[name, earliest(own)]] : [];
    }),
  );
  const all = earliest(preferEurope(dates));
  if (all) return { any: all, byPlatform: platforms };
  if (g.first_release_date != null) return { any: isoDay(g.first_release_date), byPlatform: platforms };
  return { any: /alpha|beta|rumou?red/i.test(status) ? "pendiente" : null, byPlatform: platforms };
}

/** Un juego de IGDB que sale pronto, con lo justo para Lanzamientos. */
export type IgdbUpcoming = IgdbLaunchGame & { id: number; name: string; hypes?: number; game_type?: number; cover?: { image_id: string } };

/**
 * Un juego de IGDB para Lanzamientos: cuándo sale en cada una de estas plataformas en que aún no ha salido (un día de
 * hoy en adelante, o un mes, trimestre o año sin terminar; sin fecha, no). Si no sale en ninguna, null.
 */
export function upcomingFrom(g: IgdbUpcoming, platforms: Set<string>, today: string): UpcomingGame | null {
  const ahead = (launch: string | null): launch is string =>
    launch != null && launch !== "pendiente" && (launch.length === 10 ? launch >= today : isUpcoming(launch, today));
  const launches = Object.fromEntries(Object.entries(launchesFrom(g).byPlatform).filter(([p, l]) => platforms.has(p) && ahead(l)));
  if (!Object.keys(launches).length) return null;
  return {
    igdbId: g.id,
    title: g.name,
    coverUrl: g.cover ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${g.cover.image_id}.jpg` : null,
    hypes: g.hypes ?? 0,
    // Expansión (2) o expansión independiente (4).
    expansion: g.game_type === 2 || g.game_type === 4,
    launches: launches as Record<string, string>,
  };
}

/** Una fecha de salida de IGDB pedida suelta (a `release_dates`), con su juego. */
export type IgdbReleaseRow = IgdbReleaseDate & { game?: { id: number; name?: string; hypes?: number; game_type?: number; cover?: { image_id: string } } };

/** Las fechas de salida sueltas, juntas por juego (en el orden en que aparece cada uno): para `upcomingFrom`. */
export function gamesFromReleaseRows(rows: IgdbReleaseRow[]): IgdbUpcoming[] {
  const games = new Map<number, IgdbUpcoming>();
  for (const { game, ...release } of rows) {
    if (!game?.name) continue;
    const g = games.get(game.id) ?? { id: game.id, name: game.name, hypes: game.hypes, game_type: game.game_type, cover: game.cover, release_dates: [] };
    g.release_dates!.push(release);
    games.set(game.id, g);
  }
  return [...games.values()];
}
