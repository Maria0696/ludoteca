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

/** Cuándo sale, en una frase («Sale el 12 mar 2027», «Sale en marzo de 2027»…), y la cuenta atrás si se sabe el día. */
export function launchLabel(launch: string, today: string): { when: string; count: string | null; soon: boolean } {
  if (launch === "pendiente") return { when: "Sin fecha de salida", count: null, soon: false };
  if (DAY.test(launch)) {
    const days = daysBetween(today, launch);
    const count = days <= 0 ? "¡sale hoy!" : days === 1 ? "mañana" : `faltan ${days} días`;
    return { when: `Sale el ${formatDate(launch)}`, count, soon: days <= 7 };
  }
  const year = launch.slice(0, 4);
  const quarter = /-T([1-4])$/.exec(launch);
  if (quarter) return { when: `Sale en el ${QUARTERS[Number(quarter[1]) - 1]} trimestre de ${year}`, count: null, soon: false };
  if (launch.length === 7) return { when: `Sale en ${MONTHS[Number(launch.slice(5, 7)) - 1]} de ${year}`, count: null, soon: false };
  return { when: `Sale en ${year}`, count: null, soon: false };
}

/** Cuántos días hace que salió, si se sabe el día y fue esta semana (hoy, 0); si no, null. */
export function daysSinceLaunch(launch: string | null | undefined, today: string): number | null {
  if (!launch || !DAY.test(launch)) return null;
  const days = daysBetween(launch, today);
  return days >= 0 && days < 7 ? days : null;
}

const samePlatform = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Cuándo sale un deseo según IGDB: en su plataforma, si IGDB la conoce; si no (o es «cualquiera»), cuando salga antes. */
export function launchFor(wish: Pick<WishItem, "platform">, info: LaunchInfo): string | null {
  const platform = wish.platform?.trim();
  if (platform) {
    const key = Object.keys(info.byPlatform).find((p) => samePlatform(p, platform));
    if (key) return info.byPlatform[key];
  }
  return info.any;
}

/** El día de hoy en España, como «AAAA-MM-DD» (en el servidor, que va en UTC). */
export function madridToday(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(now);
}
