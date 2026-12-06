import { daysBetween, madridToday } from "./launch";
import type { WishItem } from "./model";
import { EPIC, ESHOP, STEAM, UBISOFT } from "./price-watch";

/*
 * La gráfica de «Precios registrados»: lo que se sabe del precio de un deseo en cada tienda a lo largo del tiempo. Junta
 * el historial de IsThereAnyDeal (Steam, Epic, Ubisoft y EA) con lo apuntado por la app y a mano. Sin React ni red; los días,
 * como «AAAA-MM-DD» en España.
 */

/** Un cambio de precio: desde ese día, ese importe. */
export type PricePoint = { date: string; amount: number };
/** Los cambios de precio de una tienda, del más antiguo al más nuevo y sin repetir importe seguido. */
export type StoreSeries = { store: string; points: PricePoint[] };
/** Un tramo con el mismo precio: de `start` (incluido) a `end`. */
export type PriceSegment = { start: string; end: string; amount: number };

const ORDER = [STEAM, EPIC, UBISOFT, ESHOP];
const NO_STORE = "Sin tienda";

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Las series de cada tienda. Una oferta apuntada por la app con su fecha de fin vuelve a su precio normal ese día, si
 * antes no se apuntó otro precio. Las tiendas vigiladas van primero y siempre en el mismo orden (y con el mismo color).
 */
export function historySeries(wish: Pick<WishItem, "prices">, itad: Record<string, PricePoint[]> | null, today: string): StoreSeries[] {
  const byStore = new Map<string, PricePoint[]>();
  const add = (store: string, p: PricePoint) => {
    if (p.date > today) return;
    const list = byStore.get(store) ?? [];
    list.push(p);
    byStore.set(store, list);
  };
  for (const [store, points] of Object.entries(itad ?? {})) for (const p of points) add(store, p);
  const own = [...wish.prices].sort((a, b) => a.date.localeCompare(b.date));
  own.forEach((p, i) => {
    const store = p.store ?? NO_STORE;
    add(store, { date: p.date, amount: p.amount });
    if (p.regular == null || !p.until || p.regular <= p.amount) return;
    // El día siguiente al último de la oferta (en España), ya sin rebaja.
    const back = madridToday(new Date(Date.parse(p.until) + 1000));
    const next = own.slice(i + 1).find((q) => (q.store ?? NO_STORE) === store);
    if (!next || next.date > back) add(store, { date: back, amount: p.regular });
  });
  const rank = (s: string) => (ORDER.includes(s) ? ORDER.indexOf(s) : ORDER.length);
  return [...byStore.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, "es"))
    .map(([store, list]) => {
      const sorted = list.map((p, i) => ({ p, i })).sort((a, b) => a.p.date.localeCompare(b.p.date) || a.i - b.i).map(({ p }) => p);
      // Un día con varios precios se queda con el último; un precio igual al anterior no es un cambio.
      const points: PricePoint[] = [];
      for (const p of sorted) {
        if (points.length && points.at(-1)!.date === p.date) points.pop();
        if (!points.length || points.at(-1)!.amount !== p.amount) points.push(p);
      }
      return { store, points };
    });
}

/** El precio de una tienda un día (el del último cambio hasta ese día), o null si aún no se sabía. */
export function priceOn(points: PricePoint[], day: string): number | null {
  let v: number | null = null;
  for (const p of points) if (p.date <= day) v = p.amount;
  return v;
}

/** Los tramos de una tienda de `from` a hoy; empieza en `from` si ya se sabía su precio, o en su primer cambio. */
export function segments(points: PricePoint[], from: string, today: string): PriceSegment[] {
  const start = priceOn(points, from);
  const list = (start != null ? [{ date: from, amount: start }] : []).concat(points.filter((p) => p.date > from && p.date <= today));
  return list.map((p, i) => ({ start: p.date, end: list[i + 1]?.date ?? today, amount: p.amount }));
}

/** Con más de 100 días de historial se puede elegir el periodo (3 meses o 1 año); si no, se enseña todo, al menos una semana. */
export function historyWindow(series: StoreSeries[], today: string, range: "3m" | "1a"): { from: string; long: boolean } | null {
  const first = series.flatMap((s) => s.points.map((p) => p.date)).sort()[0];
  if (!first) return null;
  const long = daysBetween(first, today) > 100;
  if (long) return { from: addDays(today, range === "3m" ? -91 : -365), long };
  const week = addDays(today, -6);
  return { from: first < week ? first : week, long };
}

/** La frase de arriba: el precio de hoy (el más barato) y el más bajo del periodo, con su tienda y su día. */
export function historySummary(series: StoreSeries[], from: string, today: string): { now: number | null; low: { amount: number; store: string; date: string } | null } {
  const nows = series.map((s) => priceOn(s.points, today)).filter((v): v is number => v != null);
  let low: { amount: number; store: string; date: string } | null = null;
  for (const s of series) for (const seg of segments(s.points, from, today)) if (!low || seg.amount < low.amount) low = { amount: seg.amount, store: s.store, date: seg.start };
  return { now: nows.length ? Math.min(...nows) : null, low };
}
