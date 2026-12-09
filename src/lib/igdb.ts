import "server-only";
import type { CatalogGame, ContentSource, GameCollection, GameSheet } from "./catalog";
import type { LaunchInfo } from "./launch";
import type { GameType } from "./model";
import { RELEASE_PLATFORMS, RELEASE_WINDOW_DAYS, type UpcomingGame } from "./releases";
import { fetchSteamSummary } from "./store-prices";
import {
  GENRES_ES,
  type IgdbCollection,
  OWN_SERIES_FIELDS,
  PLATFORM_NAMES,
  SERIES_FIELDS,
  SIMPLE_SERIES_FIELDS,
  TYPE_FIELDS,
  type IgdbLaunchGame,
  type IgdbReleaseRow,
  type IgdbUpcoming,
  type IgdbVersionParent,
  LAUNCH_FIELDS,
  LAUNCH_FIELDS_OLD,
  baseGameOf,
  launchesFrom,
  upcomingFrom,
  gameTypeOf,
  gamesFromReleaseRows,
  guessMoods,
  mapModes,
  originalsFrom,
  seriesForIgdbGame,
  singleGameSeries,
} from "./igdb-maps";

/*
 * Consultas al catálogo de IGDB (gratuito para uso no comercial con una
 * aplicación de Twitch). Las claves viven solo en el servidor; el navegador
 * nunca las ve.
 */

const clientId = process.env.IGDB_CLIENT_ID;
const clientSecret = process.env.IGDB_CLIENT_SECRET;

export const igdbConfigured = Boolean(clientId && clientSecret);

let token: { value: string; expiresAt: number } | null = null;

async function getToken(): Promise<string> {
  if (token && token.expiresAt > Date.now() + 60_000) return token.value;
  const url = new URL("https://id.twitch.tv/oauth2/token");
  url.searchParams.set("client_id", clientId!);
  url.searchParams.set("client_secret", clientSecret!);
  url.searchParams.set("grant_type", "client_credentials");
  const res = await fetch(url, { method: "POST", cache: "no-store" });
  if (!res.ok) throw new Error(`Twitch rechazó las credenciales (${res.status}).`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return token.value;
}

async function igdb<T>(endpoint: string, body: string, retried = false): Promise<T> {
  const res = await fetch(`https://api.igdb.com/v4/${endpoint}`, {
    method: "POST",
    headers: { "Client-ID": clientId!, Authorization: `Bearer ${await getToken()}`, Accept: "application/json" },
    body,
    cache: "no-store",
  });
  if (res.status === 401) token = null;
  // IGDB admite 4 peticiones por segundo: al pasarse, se espera y se repite una vez.
  if (res.status === 429 && !retried) {
    await new Promise((resolve) => setTimeout(resolve, 1100));
    return igdb(endpoint, body, true);
  }
  if (!res.ok) throw new Error(`IGDB respondió ${res.status}.`);
  return (await res.json()) as T;
}

interface IgdbGame {
  id: number;
  name: string;
  first_release_date?: number;
  cover?: { image_id: string };
  artworks?: { image_id: string }[];
  screenshots?: { image_id: string }[];
  genres?: { name: string }[];
  themes?: { name: string }[];
  platforms?: { abbreviation?: string; name: string }[];
  game_modes?: { name: string }[];
  aggregated_rating?: number;
  summary?: string;
  franchise?: { name: string };
  franchises?: { name: string }[];
  collections?: IgdbCollection[];
  version_parent?: Pick<IgdbGame, "franchise" | "franchises" | "collections"> & { name?: string };
  parent_game?: Pick<IgdbGame, "franchise" | "franchises" | "collections"> & { name?: string };
  game_type?: number;
  involved_companies?: { developer?: boolean; company?: { name: string } }[];
  age_ratings?: { organization?: { name: string }; rating_category?: { rating: string } }[];
}

const BASE_FIELDS = `name,first_release_date,cover.image_id,artworks.image_id,screenshots.image_id,genres.name,themes.name,platforms.abbreviation,platforms.name,game_modes.name,aggregated_rating,${TYPE_FIELDS}`;
const DETAIL_FIELDS = `summary,${SERIES_FIELDS},involved_companies.developer,involved_companies.company.name,age_ratings.organization.name,age_ratings.rating_category.rating`;

const PEGI_AGES: Record<string, string> = { Three: "3", Seven: "7", Twelve: "12", Sixteen: "16", Eighteen: "18" };

function pegiRating(ratings: IgdbGame["age_ratings"] = []): string | null {
  const rating = ratings.find((r) => /pegi/i.test(r.organization?.name ?? ""))?.rating_category?.rating;
  if (!rating) return null;
  const age = rating.match(/\d+/)?.[0] ?? PEGI_AGES[rating];
  return age ? `PEGI ${age}` : null;
}

/**
 * Pide juegos al catálogo. `query` recibe los campos y devuelve la consulta completa.
 * Con `requireTimes`, un fallo al pedir la duración es un error y no «no la tiene».
 */
export async function fetchCatalogGames(query: (fields: string) => string, options: { requireTimes?: boolean } = {}): Promise<CatalogGame[]> {
  // Si IGDB rechaza los detalles, la búsqueda sigue funcionando con lo básico.
  const games = await igdb<IgdbGame[]>("games", query(`${BASE_FIELDS},${DETAIL_FIELDS}`)).catch(() => igdb<IgdbGame[]>("games", query(BASE_FIELDS)));
  const ids = games.map((g) => g.id);
  const times = ids.length
    ? await igdb<{ game_id: number; normally?: number; hastily?: number; completely?: number }[]>(
        "game_time_to_beats",
        `fields game_id,normally,hastily,completely; where game_id = (${ids.join(",")}); limit ${ids.length};`,
      ).catch((e: unknown) => {
        if (options.requireTimes) throw e;
        return [];
      })
    : [];
  const timeById = new Map(times.map((t) => [t.game_id, t.normally ?? t.hastily ?? t.completely ?? null]));

  return games.map((g) => {
    const seconds = timeById.get(g.id);
    const art = g.artworks?.[0]?.image_id ?? g.screenshots?.[0]?.image_id;
    const critics = g.aggregated_rating;
    return {
      igdbId: g.id,
      title: g.name,
      year: g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null,
      coverUrl: g.cover ? `https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${g.cover.image_id}.jpg` : null,
      backdropUrl: art ? `https://images.igdb.com/igdb/image/upload/t_1080p/${art}.jpg` : null,
      genres: [...new Set((g.genres ?? []).map((x) => GENRES_ES[x.name] ?? x.name))],
      platforms: platformNames(g.platforms),
      modes: mapModes((g.game_modes ?? []).map((x) => x.name)),
      moods: guessMoods([...(g.genres ?? []), ...(g.themes ?? [])].map((x) => x.name)),
      lengthHours: seconds ? Math.round((seconds / 3600) * 2) / 2 : null,
      // Un valor fuera de escala impediría guardar el juego: mejor sin nota.
      criticRating: critics != null && critics >= 0 && critics <= 100 ? Math.round(critics) : null,
      summary: g.summary?.trim().slice(0, 2000) || null,
      developer: (g.involved_companies ?? []).flatMap((c) => (c.developer && c.company ? [c.company.name] : [])).join(", ").slice(0, 2000) || null,
      franchise: franchiseOf(g),
      saga: seriesForIgdbGame(g),
      gameType: gameTypeOf(g),
      baseGame: baseGameOf(g),
      releaseDate: g.first_release_date ? new Date(g.first_release_date * 1000).toISOString().slice(0, 10) : null,
      ageRating: pegiRating(g.age_ratings),
    };
  });
}

type IgdbExtras = {
  url?: string;
  videos?: { video_id?: string; name?: string }[];
  screenshots?: { image_id: string }[];
  external_games?: { uid?: string; external_game_source?: number }[];
};

/** Su número de Steam (la tienda 1 de IGDB), si lo tiene. */
const steamIdOf = (extra: IgdbExtras) => {
  const appId = Number(extra.external_games?.find((e) => e.external_game_source === 1)?.uid);
  return Number.isInteger(appId) && appId > 0 ? appId : null;
};

/**
 * La ficha de un juego para Lanzamientos: lo del catálogo, más hasta seis capturas, el tráiler (el que se llame así o,
 * si no, el primer vídeo), su página en IGDB y, si está en Steam, su descripción en español de allí. Si IGDB no tiene
 * ese juego, null.
 */
export async function gameSheet(id: number): Promise<GameSheet | null> {
  const [games, extras] = await Promise.all([
    fetchCatalogGames((fields) => `fields ${fields}; where id = ${id}; limit 1;`),
    igdb<IgdbExtras[]>("games", `fields url,videos.video_id,videos.name,screenshots.image_id,external_games.uid,external_games.external_game_source; where id = ${id}; limit 1;`).catch(() => []),
  ]);
  const game = games[0];
  if (!game) return null;
  const extra = extras[0] ?? {};
  const videos = (extra.videos ?? []).filter((v) => v.video_id);
  const trailer = videos.find((v) => /trailer|tráiler/i.test(v.name ?? "")) ?? videos[0];
  const appId = steamIdOf(extra);
  // Sin Steam, o si no responde, se queda el resumen de IGDB.
  const steamSummary = appId ? await fetchSteamSummary(appId).catch(() => null) : null;
  const image = (size: string, imageId: string) => `https://images.igdb.com/igdb/image/upload/${size}/${imageId}.jpg`;
  return {
    ...game,
    screenshots: (extra.screenshots ?? []).slice(0, 6).map((s) => ({ small: image("t_screenshot_med", s.image_id), big: image("t_1080p", s.image_id) })),
    trailerUrl: trailer ? `https://www.youtube.com/watch?v=${encodeURIComponent(trailer.video_id!)}` : null,
    igdbUrl: extra.url?.startsWith("https://www.igdb.com/") ? extra.url : null,
    steamSummary,
  };
}

/** Las plataformas de IGDB con los nombres de la Ludoteca, sin repetir. */
const platformNames = (list: IgdbGame["platforms"] = []) =>
  [...new Set(list.map((p) => PLATFORM_NAMES[p.abbreviation ?? ""] ?? PLATFORM_NAMES[p.name] ?? p.abbreviation ?? p.name))];

const franchiseOf = (g: IgdbGame) => g.franchise?.name ?? g.franchises?.[0]?.name ?? g.collections?.[0]?.name ?? null;

/**
 * La saga de cada juego de IGDB, por su número, y las series suyas que son un solo juego (para limpiar las que ya se
 * pusieron): solo lo necesario para elegirla.
 */
export async function seriesByIgdbIds(ids: number[]): Promise<{ sagas: Record<string, string | null>; single?: Record<string, string[]> }> {
  const query = (fields: string) => `fields ${fields}; where id = (${ids.join(",")}); limit ${ids.length};`;
  const full = await igdb<IgdbGame[]>("games", query(SERIES_FIELDS)).catch(() => null);
  const sagas = (games: IgdbGame[]) => Object.fromEntries(games.map((g) => [String(g.id), seriesForIgdbGame(g)]));
  if (full) return { sagas: sagas(full), single: Object.fromEntries(full.map((g) => [String(g.id), singleGameSeries(g)])) };
  // Si IGDB no acepta tanto detalle, con menos (sin el juego original, si hace falta) y sin saber qué series son un solo juego.
  const games = await igdb<IgdbGame[]>("games", query(SIMPLE_SERIES_FIELDS)).catch(() => igdb<IgdbGame[]>("games", query(OWN_SERIES_FIELDS)));
  return { sagas: sagas(games) };
}

/**
 * De qué juego es versión cada uno, por su número de IGDB (0 si de ninguno): una edición, el de su `version_parent`;
 * un remake, remaster, port o versión ampliada, el juego que lo tiene en `remakes`, `remasters`, `ports` o
 * `expanded_games`. Y, de paso, qué es cada uno y de cuál, y en qué plataformas salió. Para el mapa de su saga.
 */
export async function originalsByIgdbIds(ids: number[]): Promise<{
  originals: Record<string, number>;
  types: Record<string, { gameType: GameType | null; baseGame: string | null }>;
  platforms: Record<string, string[]>;
}> {
  const list = ids.join(",");
  type Own = {
    id: number;
    game_type?: number;
    version_parent?: { id: number; name?: string } | null;
    parent_game?: { name?: string } | null;
    platforms?: IgdbGame["platforms"];
  };
  const [own, parents] = await Promise.all([
    igdb<Own[]>("games", `fields version_parent,platforms.abbreviation,platforms.name,${TYPE_FIELDS}; where id = (${list}); limit ${ids.length};`),
    versionParents(list),
  ]);
  const out = originalsFrom(ids, parents, own);
  const types = Object.fromEntries(own.map((g) => [String(g.id), { gameType: gameTypeOf(g), baseGame: baseGameOf(g) }]));
  const platforms = Object.fromEntries(own.map((g) => [String(g.id), platformNames(g.platforms)]));
  return { originals: out, types, platforms };
}

/** Los juegos que tienen como versión (rehecho, remasterizado, port o ampliado) alguno de estos (`1,2,3`). */
const versionParents = (list: string) =>
  igdb<IgdbVersionParent[]>(
    "games",
    `fields remakes,remasters,ports,expanded_games; where remakes = (${list}) | remasters = (${list}) | ports = (${list}) | expanded_games = (${list}); limit 500;`,
  );

/** Qué es cada juego de IGDB y de cuál, por su número: para completar el tipo de los que ya tienes. */
export async function typesByIgdbIds(ids: number[]): Promise<Record<string, { gameType: GameType | null; baseGame: string | null }>> {
  const games = await igdb<IgdbGame[]>("games", `fields ${TYPE_FIELDS}; where id = (${ids.join(",")}); limit ${ids.length};`);
  return Object.fromEntries(games.map((g) => [String(g.id), { gameType: gameTypeOf(g), baseGame: baseGameOf(g) }]));
}

/**
 * Cuándo sale cada juego de IGDB, por su número, en general y en cada plataforma (ver `launchesFrom`). Primero con el
 * formato y la región de antes, que IGDB aún da; si ya no los acepta, sin ellos.
 */
export async function launchesByIgdbIds(ids: number[]): Promise<Record<string, LaunchInfo>> {
  const query = (fields: string) => `fields ${fields}; where id = (${ids.join(",")}); limit ${ids.length};`;
  const games = await igdb<(IgdbLaunchGame & { id: number })[]>("games", query(LAUNCH_FIELDS_OLD)).catch(() =>
    igdb<(IgdbLaunchGame & { id: number })[]>("games", query(LAUNCH_FIELDS)),
  );
  return Object.fromEntries(games.map((g) => [String(g.id), launchesFrom(g)]));
}

/**
 * Los juegos de una serie de IGDB, por su nombre: los principales, rehechos, remasterizados, ampliados y ports (sin
 * ediciones ni contenidos descargables), por fecha, y de cuál de ellos es versión cada uno (`versionOf`, 0 si de
 * ninguno), para plegarlos. Si IGDB no acepta el filtro de tipo, se piden todos; si no da las versiones, van sin ellas.
 */
export async function gamesOfSeries(name: string): Promise<CatalogGame[]> {
  const quoted = name.replace(/\\/g, "").replace(/"/g, '\\"');
  const found = await igdb<{ name: string; games?: number[] }[]>("collections", `fields name,games; where name ~ "${quoted}"; limit 10;`);
  const series = found.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase()) ?? found[0];
  const ids = (series?.games ?? []).slice(0, 100);
  if (!ids.length) return [];
  const where = `where id = (${ids.join(",")}) & version_parent = null`;
  const games = await fetchCatalogGames((fields) => `fields ${fields}; ${where} & game_type = (0,8,9,10,11); limit ${ids.length};`).catch(() =>
    fetchCatalogGames((fields) => `fields ${fields}; ${where}; limit ${ids.length};`),
  );
  const listed = games.map((g) => g.igdbId);
  const originals = listed.length ? await versionParents(listed.join(",")).then((parents) => originalsFrom(listed, parents, [])).catch(() => null) : null;
  if (originals) for (const g of games) g.versionOf = originals[String(g.igdbId)] ?? 0;
  return games.sort((a, b) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999"));
}

interface SteamLink {
  game: number;
  uid: string;
}

/** Busca en IGDB los juegos con estos números de Steam. Los que no estén, no vuelven. */
export async function catalogBySteamIds(appIds: number[]): Promise<Record<number, CatalogGame>> {
  const uids = appIds.map((id) => `"${id}"`).join(",");
  const links = (field: string) => igdb<SteamLink[]>("external_games", `fields game,uid; where ${field} = 1 & uid = (${uids}); limit 500;`);
  // `category` está en desuso, pero sigue siendo la referencia documentada de Steam (1).
  let found = await links("external_game_source").catch((): SteamLink[] => []);
  if (!found.length) found = await links("category");
  if (!found.length) return {};

  const ids = [...new Set(found.map((l) => l.game))];
  const games = await fetchCatalogGames((fields) => `fields ${fields}; where id = (${ids.join(",")}); limit ${ids.length};`);
  const byId = new Map(games.map((g) => [g.igdbId, g]));
  const out: Record<number, CatalogGame> = {};
  for (const { uid, game } of found) {
    const match = byId.get(game);
    if (match) out[Number(uid)] = match;
  }
  return out;
}

/** El número de Steam de cada juego de IGDB que esté en Steam (para mirar su precio). Los que no, no vuelven. */
export async function steamIdsByIgdbIds(igdbIds: number[]): Promise<Record<number, number>> {
  const ids = [...new Set(igdbIds)].slice(0, 500);
  if (!ids.length) return {};
  const links = (field: string) => igdb<SteamLink[]>("external_games", `fields game,uid; where ${field} = 1 & game = (${ids.join(",")}); limit 500;`);
  // `category` está en desuso, pero sigue siendo la referencia documentada de Steam (1).
  let found = await links("external_game_source").catch((): SteamLink[] => []);
  if (!found.length) found = await links("category");
  const out: Record<number, number> = {};
  for (const { game, uid } of found) {
    const appId = Number(uid);
    // Si un juego tiene varios números (ediciones), se queda el primero.
    if (Number.isInteger(appId) && appId > 0 && !(game in out)) out[game] = appId;
  }
  return out;
}

/**
 * Lo que sale en los próximos seis meses en estas plataformas (con los nombres de la Ludoteca), según IGDB: lo que
 * sigue algo de gente antes de salir (sin contenido erótico), y además estos juegos (tus deseos), los siga quien los
 * siga. De cada uno, cuándo sale en cada una de esas plataformas, si aún no ha salido en ella.
 */
export async function upcomingGames(platforms: string[], wishIds: number[], today: string, everything = false): Promise<UpcomingGame[]> {
  const ids = [...new Set(platforms.flatMap((p) => RELEASE_PLATFORMS[p] ?? []))];
  if (!ids.length) return [];
  const from = Math.floor(Date.parse(`${today}T00:00:00Z`) / 1000);
  const to = from + RELEASE_WINDOW_DAYS * 86_400;
  // Juegos, expansiones, rehechos, remasterizados, versiones ampliadas y ports; sin DLC sueltos, lotes ni episodios.
  const where = `release_dates.date >= ${from} & release_dates.date < ${to} & release_dates.platform = (${ids.join(",")}) & hypes >= 5 & game_type = (2,0,4,8,9,10,11) & themes != (42)`;
  const ask = (fields: string, query: string) => igdb<IgdbUpcoming[]>("games", `fields name,hypes,game_type,cover.image_id,${fields}; ${query}`);
  const both = (query: string) => ask(LAUNCH_FIELDS_OLD, query).catch(() => ask(LAUNCH_FIELDS, query));
  const wanted = [...new Set(wishIds)].slice(0, 200);
  const [found, wished, rest] = await Promise.all([
    both(`where ${where}; sort hypes desc; limit 400;`),
    wanted.length ? both(`where id = (${wanted.join(",")}); limit ${wanted.length};`) : Promise.resolve([]),
    everything ? everyDatedRelease(ids, from, to) : Promise.resolve([]),
  ]);
  const shown = new Set(platforms);
  const seen = new Set<number>();
  return [...found, ...wished, ...rest].flatMap((g) => {
    if (seen.has(g.id)) return [];
    seen.add(g.id);
    return upcomingFrom(g, shown, today) ?? [];
  });
}

/**
 * Todo lo que sale con día en estas plataformas (sus números de IGDB) entre estas dos fechas (en segundos), lo siga
 * quien lo siga: se pide fecha a fecha (de 500 en 500, hasta 3000) y se junta por juego. Sin contenido erótico.
 */
async function everyDatedRelease(platformIds: number[], from: number, to: number): Promise<IgdbUpcoming[]> {
  const fields =
    "date,y,m,date_format.format,release_region.region,platform.abbreviation,platform.name,game.name,game.hypes,game.game_type,game.cover.image_id";
  const where = `date >= ${from} & date < ${to} & platform = (${platformIds.join(",")}) & date_format = 0 & game.game_type = (2,0,4,8,9,10,11) & game.themes != (42)`;
  const rows: IgdbReleaseRow[] = [];
  for (let offset = 0; offset < 3000; offset += 500) {
    const page = await igdb<IgdbReleaseRow[]>("release_dates", `fields ${fields}; where ${where}; sort date asc; limit 500; offset ${offset};`);
    rows.push(...page);
    if (page.length < 500) break;
  }
  return gamesFromReleaseRows(rows);
}

/**
 * Las versiones de un juego de IGDB, él incluido: el original (si este es una versión suya) y lo que IGDB relaciona
 * con él como edición, remake, remaster, port o versión ampliada. Para «Cambiar de versión»; por fecha de salida.
 */
export async function gameVersions(id: number): Promise<CatalogGame[]> {
  type Links = IgdbVersionParent & { version_parent?: number | null };
  const LINKS = "fields version_parent,remakes,remasters,ports,expanded_games;";
  const linked = (g: Links | undefined) => [...(g?.remakes ?? []), ...(g?.remasters ?? []), ...(g?.ports ?? []), ...(g?.expanded_games ?? [])];
  const [own] = await igdb<Links[]>("games", `${LINKS} where id = ${id}; limit 1;`);
  if (!own) return [];
  // El original: el de su `version_parent` (una edición) o el que lo tiene como remake, remaster, port o ampliado.
  const root = own.version_parent ?? (await versionParents(String(id)))[0]?.id ?? id;
  const [rootLinks, editions] = await Promise.all([
    root === id ? Promise.resolve([own]) : igdb<Links[]>("games", `${LINKS} where id = ${root}; limit 1;`),
    igdb<{ id: number }[]>("games", `fields id; where version_parent = ${root}; limit 50;`),
  ]);
  const ids = [...new Set([root, id, ...linked(rootLinks[0]), ...linked(own), ...editions.map((g) => g.id)])].slice(0, 60);
  const games = await fetchCatalogGames((fields) => `fields ${fields}; where id = (${ids.join(",")}); limit ${ids.length};`);
  return games.sort((a, b) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999") || a.title.localeCompare(b.title, "es"));
}

const byRelease = (a: CatalogGame, b: CatalogGame) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999") || a.title.localeCompare(b.title, "es");

/**
 * Las colecciones de IGDB (recopilatorios) en que viene un juego, cada una con los juegos que trae. Si trae otra
 * colección (un «todo en uno»), cuentan los juegos de esa. Para «Lo tengo en una colección», en Sagas.
 */
/** Lo que trae cada colección de IGDB, por su número: si trae otra colección (un «todo en uno»), lo de esa. */
async function bundleContents(bundleIds: number[]): Promise<Map<number, number[]>> {
  type Bundled = { id: number; bundles?: number[]; game_type?: number };
  const inside = await igdb<Bundled[]>("games", `fields bundles,game_type; where bundles = (${bundleIds.join(",")}); limit 200;`);
  // Lo que trae una colección que viene dentro de otra (el tipo 3 de IGDB es «colección»).
  const nestedIds = inside.filter((g) => g.game_type === 3).map((g) => g.id);
  const nested = nestedIds.length ? await igdb<Bundled[]>("games", `fields bundles; where bundles = (${nestedIds.join(",")}); limit 200;`) : [];
  const of = (bundle: number): number[] =>
    inside
      .filter((g) => g.bundles?.includes(bundle))
      .flatMap((g) => (g.game_type === 3 ? nested.filter((n) => n.bundles?.includes(g.id)).map((n) => n.id) : [g.id]));
  return new Map(bundleIds.map((b) => [b, [...new Set(of(b))]]));
}

export async function collectionsWith(id: number): Promise<GameCollection[]> {
  const [own] = await igdb<{ bundles?: number[] }[]>("games", `fields bundles; where id = ${id}; limit 1;`);
  const bundleIds = (own?.bundles ?? []).slice(0, 10);
  if (!bundleIds.length) return [];
  const contents = await bundleContents(bundleIds);
  const ids = [...new Set([...bundleIds, ...[...contents.values()].flat()])].slice(0, 100);
  const games = await fetchCatalogGames((fields) => `fields ${fields}; where id = (${ids.join(",")}); limit ${ids.length};`);
  const byId = new Map(games.map((g) => [g.igdbId, g]));
  // La más reciente primero: suele ser la que se vende hoy.
  return bundleIds
    .flatMap((b) => {
      const collection = byId.get(b);
      const list = (contents.get(b) ?? []).flatMap((g) => byId.get(g) ?? []).sort(byRelease);
      return collection && list.some((g) => g.igdbId === id) ? [{ collection, games: list }] : [];
    })
    .sort((a, b) => (b.collection.releaseDate ?? "").localeCompare(a.collection.releaseDate ?? ""));
}

/** Tipos de IGDB que no traen nada: DLC, expansión, pack y actualización. */
const NO_CONTENTS = [1, 2, 13, 14];
const MAX_CONTENTS = 60;

/**
 * Lo que trae un juego de IGDB, para «¿Tienes también algo de esto?» al añadirlo: una colección, sus juegos (y su DLC y
 * packs); una edición, el DLC de su original; cualquier otro juego, su DLC (DLC, expansiones y packs).
 */
export async function contentsOf(id: number): Promise<{ source: ContentSource; baseIgdbId: number | null; items: CatalogGame[] }> {
  const [own] = await igdb<{ game_type?: number; version_parent?: number }[]>("games", `fields game_type,version_parent; where id = ${id}; limit 1;`);
  if (!own || (own.game_type != null && NO_CONTENTS.includes(own.game_type))) return { source: "nada", baseIgdbId: null, items: [] };
  const fetchAll = async (ids: number[]) =>
    ids.length ? (await fetchCatalogGames((fields) => `fields ${fields}; where id = (${ids.join(",")}); limit ${ids.length};`)).sort(byRelease) : [];
  if (own.game_type === 3) {
    const ids = ((await bundleContents([id])).get(id) ?? []).slice(0, MAX_CONTENTS);
    return { source: "coleccion", baseIgdbId: null, items: await fetchAll(ids) };
  }
  const base = own.version_parent ?? id;
  const dlc = await igdb<{ id: number }[]>("games", `fields id; where parent_game = ${base} & game_type = (1,2,13); limit ${MAX_CONTENTS};`);
  return { source: own.version_parent ? "edicion" : "juego", baseIgdbId: base, items: await fetchAll(dlc.map((g) => g.id)) };
}
