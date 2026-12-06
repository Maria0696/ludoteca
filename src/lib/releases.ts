import { isUpcoming, launchSortKey } from "./launch";
import type { WishItem } from "./model";

/*
 * Lanzamientos: lo que sale en los próximos meses en tus plataformas, según IGDB. Aquí, sin React ni red, lo que se
 * comparte con el servidor (qué plataformas y con qué números de IGDB) y cómo se ordena y se filtra en la pantalla.
 */

/** Las plataformas que se pueden mirar, con los nombres de la Ludoteca y sus números en IGDB. */
export const RELEASE_PLATFORMS: Record<string, number[]> = {
  PC: [6],
  PS5: [167],
  PS4: [48],
  "Switch 2": [508],
  Switch: [130],
  "Xbox Series": [169, 49],
  "Meta Quest": [384, 386, 471],
  "PS VR2": [390],
};
export const RELEASE_PLATFORM_NAMES = Object.keys(RELEASE_PLATFORMS);

/** Las de realidad virtual: van aparte, así que de entrada no se ven (se encienden con su botón). */
export const VR_PLATFORMS = ["Meta Quest", "PS VR2"];

/** Lo que dura la ventana de lanzamientos: unos seis meses desde hoy. */
export const RELEASE_WINDOW_DAYS = 183;

/** «Los más esperados»: los que sigue al menos esta gente en IGDB antes de salir. */
export const HYPED = 15;
/** «Muy esperado», en la fila. */
export const VERY_HYPED = 60;

/** Un juego que sale pronto, según IGDB. */
export interface UpcomingGame {
  igdbId: number;
  title: string;
  coverUrl: string | null;
  /** Cuánta gente lo sigue en IGDB antes de salir. */
  hypes: number;
  /** Si es una expansión de otro juego. */
  expansion: boolean;
  /** Cuándo sale en cada plataforma (ver LAUNCH_PATTERN): solo las que aún no han salido. */
  launches: Record<string, string>;
}

/** Respuesta de /api/catalogo/proximos. */
export type UpcomingResponse =
  | { ok: true; games: UpcomingGame[] }
  | { ok: false; reason: "no-autorizado" | "no-configurado" | "error"; message: string };

/** Una salida: un juego, en un día (o un mes, un trimestre, un año), en unas plataformas. */
export interface Release {
  game: UpcomingGame;
  launch: string;
  platforms: string[];
  /** El deseo de tu lista que es este juego, si lo hay. */
  wish: WishItem | null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (launch: string) => DAY.test(launch);

const plain = (title: string) =>
  title
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** El deseo que es este juego: el enlazado con él en IGDB o, si no hay, uno con el mismo título. */
export function wishFor(game: Pick<UpcomingGame, "igdbId" | "title">, wishlist: WishItem[]): WishItem | null {
  const title = plain(game.title);
  return wishlist.find((w) => w.igdbId === game.igdbId) ?? wishlist.find((w) => w.igdbId == null && plain(w.title) === title) ?? null;
}

/** Las plataformas tuyas que se pueden mirar, de la que más juegos tiene a la que menos. */
export function yourPlatforms(copies: { platform: string }[]): string[] {
  const count = new Map<string, number>();
  for (const c of copies) {
    const name = RELEASE_PLATFORM_NAMES.find((p) => p.toLowerCase() === c.platform.trim().toLowerCase());
    if (name) count.set(name, (count.get(name) ?? 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || RELEASE_PLATFORM_NAMES.indexOf(a[0]) - RELEASE_PLATFORM_NAMES.indexOf(b[0])).map(([p]) => p);
}

/** Si aún sale: un día de hoy en adelante; un mes, trimestre o año que no ha terminado. Sin fecha («pendiente»), no. */
const stillAhead = (launch: string, today: string) => launch !== "pendiente" && (isDay(launch) ? launch >= today : isUpcoming(launch, today));

export interface ReleaseFilter {
  /** Las plataformas que se ven. */
  platforms: string[];
  /** Todos, o solo los más esperados (y tus deseos). */
  all: boolean;
  onlyWishes: boolean;
  wishlist: WishItem[];
  today: string;
}

/**
 * Las salidas que se ven, de la primera a la última: cada juego, una vez por cada fecha en que sale en las plataformas
 * que se ven (en PC el 7 y en PS5 el 20, dos veces). En el mismo día, primero tus deseos y luego los más seguidos.
 */
export function releasesOf(games: UpcomingGame[], filter: ReleaseFilter): Release[] {
  const shown = new Set(filter.platforms);
  const out: Release[] = [];
  for (const game of games) {
    const wish = wishFor(game, filter.wishlist);
    if (filter.onlyWishes && !wish) continue;
    if (!filter.all && game.hypes < HYPED && !wish) continue;
    const byLaunch = new Map<string, string[]>();
    for (const [platform, launch] of Object.entries(game.launches)) {
      if (!shown.has(platform) || !stillAhead(launch, filter.today)) continue;
      byLaunch.set(launch, [...(byLaunch.get(launch) ?? []), platform]);
    }
    for (const [launch, platforms] of byLaunch) {
      platforms.sort((a, b) => RELEASE_PLATFORM_NAMES.indexOf(a) - RELEASE_PLATFORM_NAMES.indexOf(b));
      out.push({ game, launch, platforms, wish });
    }
  }
  return out.sort(
    (a, b) =>
      launchSortKey(a.launch).localeCompare(launchSortKey(b.launch)) ||
      Number(isDay(b.launch)) - Number(isDay(a.launch)) ||
      Number(b.wish != null) - Number(a.wish != null) ||
      b.game.hypes - a.game.hypes ||
      a.game.title.localeCompare(b.game.title),
  );
}

/** Las salidas de cada día («AAAA-MM-DD»), en orden. */
export function byDay(releases: Release[]): [string, Release[]][] {
  const days = new Map<string, Release[]>();
  for (const r of releases) if (isDay(r.launch)) days.set(r.launch, [...(days.get(r.launch) ?? []), r]);
  return [...days.entries()];
}

/** Los meses («AAAA-MM») del de hoy al de la última salida con día; sin ninguna, el de hoy. */
export function monthsOf(releases: Release[], today: string): string[] {
  const last = releases.filter((r) => isDay(r.launch)).reduce((max, r) => (r.launch > max ? r.launch : max), today);
  const months: string[] = [];
  let [y, m] = today.slice(0, 7).split("-").map(Number);
  const end = last.slice(0, 7);
  for (;;) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    months.push(key);
    if (key >= end) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

/** Las casillas de un mes («AAAA-MM») de lunes a domingo: antes del día 1, huecos (null); luego, cada día. */
export function monthCells(month: string): (string | null)[] {
  const [y, m] = month.split("-").map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
}
