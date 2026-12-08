import { formatDate } from "./format";
import type { WishItem } from "./model";

/*
 * Los deseos que aún no han salido: cuándo sale cada uno (ver LAUNCH_PATTERN en model.ts), si ya está a la venta, en qué
 * orden van y cómo se dice. Sin React ni red; las fechas, como «AAAA-MM-DD» del día de hoy en España.
 */

/** Lo que se sabe de cuándo sale un juego, según IGDB: en general y en cada plataforma (con los nombres de la Ludoteca). */
export type LaunchInfo = { any: string | null; byPlatform: Record<string, string | null> };

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const QUARTERS = ["primer", "segundo", "tercer", "cuarto"];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const lastDayOf = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** El último día en que puede salir: el día mismo, o el fin de su mes, trimestre o año; sin fecha, ninguno. */
export function launchEnd(launch: string): string | null {
  if (launch === "pendiente") return null;
  if (DAY.test(launch)) return launch;
  const year = Number(launch.slice(0, 4));
  const quarter = /-T([1-4])$/.exec(launch);
  const month = quarter ? Number(quarter[1]) * 3 : launch.length === 7 ? Number(launch.slice(5, 7)) : 12;
  return `${year}-${String(month).padStart(2, "0")}-${String(lastDayOf(year, month)).padStart(2, "0")}`;
}

/** El primer día en que puede salir: el día mismo, o el principio de su mes, trimestre o año; sin fecha, ninguno. */
export function launchStart(launch: string): string | null {
  if (launch === "pendiente") return null;
  if (DAY.test(launch)) return launch;
  const quarter = /-T([1-4])$/.exec(launch);
  const month = quarter ? (Number(quarter[1]) - 1) * 3 + 1 : launch.length === 7 ? Number(launch.slice(5, 7)) : 1;
  return `${launch.slice(0, 4)}-${String(month).padStart(2, "0")}-01`;
}

/**
 * Cómo se ha movido una fecha de salida: «late» si ahora sale después de lo que se esperaba (empieza cuando ya habría
 * acabado), «early» si antes. Concretarla dentro del mismo plazo («2027» → «12 mar 2027»), o sin fecha antes o ahora, no
 * cuenta: null.
 */
export function launchShift(before: string | null | undefined, after: string | null | undefined): "late" | "early" | null {
  if (!before || !after) return null;
  const [oldStart, oldEnd, newStart, newEnd] = [launchStart(before), launchEnd(before), launchStart(after), launchEnd(after)];
  if (!oldStart || !oldEnd || !newStart || !newEnd) return null;
  if (newStart > oldEnd) return "late";
  if (newEnd < oldStart) return "early";
  return null;
}

/** Lo que se cambia en un deseo al ponerle la fecha nueva de IGDB: si se ha movido, también la de antes y el día. */
export function launchPatch(wish: Pick<WishItem, "launch">, launch: string | null, today: string): Partial<WishItem> {
  return launchShift(wish.launch, launch) ? { launch, launchBefore: wish.launch, launchChangedOn: today } : { launch };
}

/** Cuántos días se dice «se retrasa» o «se adelanta» desde que cambió la fecha. */
export const SHIFT_DAYS = 30;

/** Si su fecha se ha movido hace poco (y aún no ha salido): hacia dónde y cuál era. */
export function recentShift(wish: Pick<WishItem, "launch" | "launchBefore" | "launchChangedOn">, today: string): { kind: "late" | "early"; before: string } | null {
  const { launch, launchBefore: before, launchChangedOn: on } = wish;
  if (!launch || !before || !on || daysBetween(on, today) > SHIFT_DAYS || !isUpcoming(launch, today)) return null;
  const kind = launchShift(before, launch);
  return kind ? { kind, before } : null;
}

/** Si aún no ha salido: el día es de mañana en adelante, o su mes, trimestre o año no ha terminado; sin fecha, tampoco. */
export function isUpcoming(launch: string | null | undefined, today: string): boolean {
  if (!launch) return false;
  const end = launchEnd(launch);
  if (end == null) return true;
  return DAY.test(launch) ? launch > today : end >= today;
}

/** Para ordenar los que van a salir: del que sale antes al que no tiene fecha; un año, tras los días de ese año. */
export const launchSortKey = (launch: string | null | undefined) => (launch ? (launchEnd(launch) ?? "9999-99-99") : "9999-99-99");

/** Los días de `from` a `to` (dos fechas «AAAA-MM-DD»). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Cuándo sale, en corto: «12 mar 2027», «marzo de 2027», «cuarto trimestre de 2026», «2027». */
export const launchShort = (launch: string, today: string) => launchLabel(launch, today).when.replace(/^Sale (en )?(el )?/, "");

/**
 * Cuándo sale, en una frase («Sale el 12 mar 2027», «Sale en marzo de 2027»…), y lo que se dice junto a su hoja de
 * calendario: si se sabe el día, cuánto falta («Faltan 98 días», «Mañana»); si no, lo que se sabe («Sale en 2027, aún
 * sin día», «Aún sin fecha»). `exact`, si se sabe el día; `soon`, si es esta semana.
 */
export function launchLabel(launch: string, today: string): { when: string; count: string; exact: boolean; soon: boolean } {
  if (launch === "pendiente") return { when: "Sin fecha de salida", count: "Aún sin fecha", exact: false, soon: false };
  if (DAY.test(launch)) {
    const days = daysBetween(today, launch);
    const count = days <= 0 ? "¡Sale hoy!" : days === 1 ? "Mañana" : `Faltan ${days} días`;
    return { when: `Sale el ${formatDate(launch)}`, count, exact: true, soon: days <= 7 };
  }
  const year = launch.slice(0, 4);
  const quarter = /-T([1-4])$/.exec(launch);
  const when = quarter
    ? `Sale en el ${QUARTERS[Number(quarter[1]) - 1]} trimestre de ${year}`
    : launch.length === 7
      ? `Sale en ${MONTHS[Number(launch.slice(5, 7)) - 1]} de ${year}`
      : `Sale en ${year}`;
  return { when, count: `${when}, aún sin día`, exact: false, soon: false };
}

const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/**
 * La hoja de calendario: arriba, abajo y en grande. Un día: el mes, el día y el año. Si no se sabe el día: el año y el
 * mes («mar») o el trimestre («T1»), o «año» y el año; sin fecha, «¿?».
 */
export function launchTile(launch: string): { top: string; main: string; bottom: string } {
  if (launch === "pendiente") return { top: "fecha", main: "¿?", bottom: "sin fecha" };
  const year = launch.slice(0, 4);
  if (DAY.test(launch)) return { top: MONTHS_SHORT[Number(launch.slice(5, 7)) - 1], main: String(Number(launch.slice(8, 10))), bottom: year };
  const quarter = /-T([1-4])$/.exec(launch);
  if (quarter) return { top: year, main: `T${quarter[1]}`, bottom: "sin día" };
  if (launch.length === 7) return { top: year, main: MONTHS_SHORT[Number(launch.slice(5, 7)) - 1], bottom: "sin día" };
  return { top: "año", main: year, bottom: "sin día" };
}

/** Cuántos días hace que salió, si se sabe el día y fue esta semana (hoy, 0); si no, null. */
export function daysSinceLaunch(launch: string | null | undefined, today: string): number | null {
  if (!launch || !DAY.test(launch)) return null;
  const days = daysBetween(launch, today);
  return days >= 0 && days < 7 ? days : null;
}

const samePlatform = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Consolas que juegan a los juegos de otra: un juego de Switch se juega en Switch 2, y uno de PS4 en PS5. */
const PLAYS: Record<string, string[]> = { "switch 2": ["Switch"], ps5: ["PS4"] };

/**
 * Cuándo sale un deseo según IGDB: en su plataforma, si IGDB la conoce. Si no, la de la consola anterior que la juega
 * (un juego de Switch, en Switch 2); si tampoco, «pendiente»: IGDB aún no da esa versión (un port anunciado sin fecha),
 * y no vale la fecha de otra plataforma. Sin plataforma («cualquiera») o sin fechas por plataforma, cuando salga antes.
 */
export function launchFor(wish: Pick<WishItem, "platform">, info: LaunchInfo): string | null {
  const platform = wish.platform?.trim();
  const known = Object.keys(info.byPlatform);
  if (!platform || !known.length) return info.any;
  const key = known.find((p) => samePlatform(p, platform));
  if (key) return info.byPlatform[key];
  const older = known.filter((p) => (PLAYS[platform.toLowerCase()] ?? []).some((o) => samePlatform(o, p)));
  if (older.length) return info.byPlatform[older[0]];
  return "pendiente";
}

/** El día de hoy en España, como «AAAA-MM-DD» (en el servidor, que va en UTC). */
export function madridToday(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(now);
}
