import type { Library, PlayRecord } from "./model";

/*
 * Las sumas del historial de partidas: las de un juego, las horas de cada mes y las del año. Cada partida cuenta entera
 * en el mes (y el año) del día en que empezó, en hora de aquí, aunque acabe al día siguiente. `timeZone` es para las
 * pruebas; sin él, la del navegador.
 */

const formats = new Map<string, Intl.DateTimeFormat>();

/** «2026-12»: el mes en que empezó, en hora de aquí. */
export function localMonth(iso: string, timeZone?: string): string {
  const key = timeZone ?? "";
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone });
    formats.set(key, format);
  }
  const parts = format.formatToParts(new Date(iso));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}`;
}

/** Las partidas de un juego, de la más nueva a la más vieja. */
export function playsOfGame(plays: PlayRecord[], gameId: string): PlayRecord[] {
  return plays.filter((p) => p.gameId === gameId).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

/** Un mes: sus minutos jugados y el juego al que más se jugó (si se jugó). */
export type MonthHours = { month: string; minutes: number; top: { gameId: string; title: string; minutes: number } | null };

/** Los `months` meses hasta el de `today`, del más viejo al de ahora, también los que no tienen partidas. */
export function hoursByMonth(library: Library, today: Date, months = 12, timeZone?: string): MonthHours[] {
  const [year, month] = localMonth(today.toISOString(), timeZone).split("-").map(Number);
  const keys = Array.from({ length: months }, (_, i) => {
    const index = year * 12 + (month - 1) - (months - 1 - i);
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
  });
  const byMonth = new Map(keys.map((k) => [k, new Map<string, number>()]));
  for (const p of library.plays) {
    const games = byMonth.get(localMonth(p.startedAt, timeZone));
    if (games) games.set(p.gameId, (games.get(p.gameId) ?? 0) + p.minutes);
  }
  const titles = new Map(library.games.map((g) => [g.id, g.title]));
  return keys.map((key) => {
    const games = [...byMonth.get(key)!];
    const minutes = games.reduce((sum, [, m]) => sum + m, 0);
    const best = games.reduce<[string, number] | null>((b, g) => (!b || g[1] > b[1] ? g : b), null);
    return { month: key, minutes, top: best ? { gameId: best[0], title: titles.get(best[0]) ?? "Juego borrado", minutes: best[1] } : null };
  });
}

/** Las horas de un año y su mejor mes (0 = enero), o `null` si no hubo partidas. */
export function yearPlays(plays: PlayRecord[], year: number, timeZone?: string): { minutes: number; bestMonth: number | null } {
  const byMonth = new Array<number>(12).fill(0);
  for (const p of plays) {
    const [y, m] = localMonth(p.startedAt, timeZone).split("-").map(Number);
    if (y === year) byMonth[m - 1] += p.minutes;
  }
  const minutes = byMonth.reduce((a, b) => a + b, 0);
  return { minutes, bestMonth: minutes ? byMonth.indexOf(Math.max(...byMonth)) : null };
}
