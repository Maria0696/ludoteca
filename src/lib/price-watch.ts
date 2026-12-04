import { type PriceRecord, type WishItem, normalizeTitle } from "./model";

/*
 * Precios de la lista de deseos que la app mira sola: el eShop de Nintendo España, la tienda de Steam y, a través de
 * IsThereAnyDeal, Epic Games y Ubisoft. Aquí, la parte sin red: con qué producto enlazar un deseo, qué precios apuntar
 * en su historial, si está en oferta y qué avisos salen en Inicio. Las consultas a las tiendas están en store-prices.ts
 * (servidor).
 */

export const ESHOP = "Nintendo eShop";
export const STEAM = "Steam";
/** Con los mismos nombres que las tiendas de las copias de PC (PC_STORES, en filters.ts). */
export const EPIC = "Epic Games";
export const UBISOFT = "Ubisoft";
/** Las tiendas que se miran en IsThereAnyDeal, por su número allí. */
export const ITAD_SHOPS: Record<number, string> = { 16: EPIC, 62: UBISOFT };

/** Lo que dice una tienda de un juego ahora: lo que cuesta, lo que costaría sin rebaja y hasta cuándo (si lo dice). */
export type Quote = { amount: number; regular: number; until: string | null };
/** Un producto del catálogo del eShop que podría ser el deseo. `amount`, su precio de ahora, si se sabe. */
export type EshopCandidate = { nsuid: string; title: string; platform: string; amount: number | null };
/** Un juego de la tienda de Steam que podría ser el deseo, con su precio de ahora (sin precio, si es gratuito). */
export type SteamCandidate = { appId: number; title: string; amount: number | null };
export type Offer = { store: string; amount: number; regular: number; percent: number; until: string | null };
/**
 * Lo que dijo cada tienda: el eShop por código, Steam por número y las de IsThereAnyDeal por juego (su id allí) y
 * tienda. Si falta una, es que no respondió o no se le preguntó: sus deseos no se tocan.
 */
export type StorePrices = { eshop?: Record<string, Quote>; steam?: Record<string, Quote>; itad?: Record<string, Record<string, Quote>> };
/** Con qué está enlazado un deseo en cada tienda. */
export type StoreLinks = { eshopNsuid?: string | null; steamAppId?: number | null; itadId?: string | null };

/** Los precios de ahora de un deseo, tienda a tienda, según con qué esté enlazado. */
export function quotesFor(link: StoreLinks, prices: StorePrices): { store: string; quote: Quote }[] {
  const eshop = link.eshopNsuid ? prices.eshop?.[link.eshopNsuid] : undefined;
  const steam = link.steamAppId ? prices.steam?.[String(link.steamAppId)] : undefined;
  const itad = link.itadId ? prices.itad?.[link.itadId] : undefined;
  return [
    ...(eshop ? [{ store: ESHOP, quote: eshop }] : []),
    ...(steam ? [{ store: STEAM, quote: steam }] : []),
    ...Object.entries(itad ?? {}).map(([store, quote]) => ({ store, quote })),
  ];
}

/** Las consolas del eShop en las que vale un deseo de cada plataforma: Switch 2 también juega a lo de Switch. */
export const ESHOP_SYSTEMS: Record<string, string[]> = {
  Switch: ["Nintendo Switch"],
  "Switch 2": ["Nintendo Switch 2", "Nintendo Switch"],
};
/** Si un deseo de esta plataforma se puede vigilar en el eShop. */
export const isEshopPlatform = (platform: string | null | undefined): platform is string => platform != null && platform in ESHOP_SYSTEMS;

/** Días naturales entre dos fechas (según la hora local). Aquí y no importado: este módulo lo usan también las rutas. */
function daysBetween(from: Date, to: Date): number {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  return Math.max(0, Math.round(day(to) - day(from)));
}

/** Días que vale un precio sin fecha de fin (Steam no la dice): pasado eso, la oferta puede haber acabado. */
const STEAM_FRESH_DAYS = 2;

/**
 * El producto del eShop con el que enlazar un deseo, solo si no hay dudas: un único producto con el mismo título (sin
 * mayúsculas, tildes ni signos). Con varios iguales (ediciones, paquetes de mejora) o ninguno, `null`: se elige a mano.
 */
export function pickEshop(title: string, candidates: EshopCandidate[]): { nsuid: string } | null {
  const nsuid = uniqueSameTitle(title, candidates, (c) => c.nsuid);
  return nsuid == null ? null : { nsuid };
}

/** Lo mismo en Steam: el juego con el mismo título, si es uno solo (la banda sonora o la demo no cuentan como iguales). */
export function pickSteam(title: string, candidates: SteamCandidate[]): { appId: number } | null {
  const appId = uniqueSameTitle(title, candidates, (c) => c.appId);
  return appId == null ? null : { appId };
}

/** La clave del único candidato con el mismo título (sin mayúsculas, tildes ni signos), o `null` si hay ninguno o varios. */
function uniqueSameTitle<T extends { title: string }, K>(title: string, candidates: T[], key: (c: T) => K): K | null {
  const want = normalizeTitle(title);
  const same = [...new Set(candidates.filter((c) => normalizeTitle(c.title) === want).map(key))];
  return same.length === 1 ? same[0] : null;
}

/** El último precio apuntado de una tienda (por fecha; con la misma fecha, el que se apuntó después). */
function lastOf(wish: WishItem, store: string): PriceRecord | undefined {
  let last: PriceRecord | undefined;
  for (const p of wish.prices) if (p.store === store && (!last || p.date >= last.date)) last = p;
  return last;
}

/**
 * Los precios nuevos que apuntar en el historial de un deseo: uno por tienda, solo si cambia el importe, el precio sin
 * rebaja o el fin de la oferta respecto al último de esa tienda. Así el historial no se llena del mismo precio cada día.
 */
export function newPriceRecords(wish: WishItem, quotes: { store: string; quote: Quote }[], today: string, id: () => string): PriceRecord[] {
  return quotes.flatMap(({ store, quote }) => {
    const last = lastOf(wish, store);
    const same = last && last.amount === quote.amount && (last.regular ?? null) === quote.regular && (last.until ?? null) === quote.until;
    return same ? [] : [{ id: id(), amount: quote.amount, regular: quote.regular, until: quote.until, store, date: today }];
  });
}

/** El descuento de un precio, si es una oferta vigente (hasta su fin, si se sabe; si no, vista hace menos de 2 días). */
function livePercent(p: PriceRecord, now: Date): number | null {
  if (p.regular == null || p.regular <= p.amount) return null;
  const valid = p.until ? new Date(p.until).getTime() > now.getTime() : daysBetween(new Date(`${p.date}T12:00:00`), now) < STEAM_FRESH_DAYS;
  return valid ? Math.round((1 - p.amount / p.regular) * 100) : null;
}

/**
 * El último precio de cada tienda de un deseo, del más barato al más caro, para compararlas de un vistazo. Las tiendas con
 * el mismo importe, el mismo descuento y la misma fecha van juntas (por nombre).
 */
export function storePrices(wish: WishItem, now: Date): { stores: string[]; amount: number; percent: number | null; date: string }[] {
  const groups = new Map<string, { stores: string[]; amount: number; percent: number | null; date: string }>();
  const stores = [...new Set(wish.prices.map((p) => p.store).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b, "es"));
  for (const store of stores) {
    const p = lastOf(wish, store)!;
    const percent = livePercent(p, now);
    const key = `${p.amount}|${percent}|${p.date}`;
    const group = groups.get(key);
    if (group) group.stores.push(store);
    else groups.set(key, { stores: [store], amount: p.amount, percent, date: p.date });
  }
  return [...groups.values()].sort((a, b) => a.amount - b.amount || (a.percent ?? 0) - (b.percent ?? 0) || a.stores[0].localeCompare(b.stores[0], "es"));
}

/**
 * La oferta de ahora de un deseo, si la hay: en cada tienda vigilada, su último precio, si está rebajado y sigue vigente
 * (hasta su fecha de fin, si la tienda la dice; si no, como en Steam, si se vio hace menos de 2 días). Con varias, la
 * más barata.
 */
export function currentOffer(wish: WishItem, now: Date): Offer | null {
  let best: Offer | null = null;
  for (const store of [ESHOP, STEAM, EPIC, UBISOFT]) {
    const p = lastOf(wish, store);
    const percent = p ? livePercent(p, now) : null;
    if (!p || percent == null) continue;
    const offer = { store, amount: p.amount, regular: p.regular!, percent, until: p.until ?? null };
    if (!best || offer.amount < best.amount) best = offer;
  }
  return best;
}

/** Para Inicio: los deseos (propios) en oferta que estén por debajo de su precio objetivo, o en oferta si no lo tienen. */
export function offerAlerts(wishlist: WishItem[], now: Date): { wish: WishItem; offer: Offer }[] {
  return wishlist.flatMap((wish) => {
    if (wish.demo) return [];
    const offer = currentOffer(wish, now);
    if (!offer || (wish.targetPrice != null && offer.amount > wish.targetPrice)) return [];
    return [{ wish, offer }];
  });
}

/** «hasta el domingo 29» si acaba esta semana; si no, «hasta el 12 de diciembre». En hora de Madrid. */
export function untilLabel(until: string, now = new Date()): string {
  const date = new Date(until);
  const part = (opts: Intl.DateTimeFormatOptions) => date.toLocaleDateString("es-ES", { ...opts, timeZone: "Europe/Madrid" });
  const days = (date.getTime() - now.getTime()) / 86_400_000;
  return days < 6 ? `hasta el ${part({ weekday: "long" })} ${part({ day: "numeric" })}` : `hasta el ${part({ day: "numeric", month: "long" })}`;
}

/** La tienda dicha en una frase: «en el eShop», «en Steam». */
export const storeIn = (store: string) => (store === ESHOP ? "en el eShop" : `en ${store}`);

/** Cuántas opciones enseñar para elegir (en el eShop o en Steam). */
const ESHOP_CHOICES = 8;

/**
 * Las opciones para elegir (del eShop o de Steam), de más a menos parecidas: primero las del mismo título y luego las
 * que tienen más palabras del deseo (las tiendas devuelven también juegos parecidos que no son). Como mucho, 8.
 */
export function rankEshop<T extends { title: string }>(title: string, candidates: T[]): T[] {
  const want = normalizeTitle(title);
  const words = want.split(" ").filter(Boolean);
  const score = (c: T) => {
    const t = normalizeTitle(c.title);
    if (t === want) return 0;
    const has = new Set(t.split(" "));
    // 1 si están todas las palabras; más cuantas más falten.
    return 1 + words.filter((w) => !has.has(w)).length / Math.max(1, words.length);
  };
  return candidates
    .map((c, i) => ({ c, i, s: score(c) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .slice(0, ESHOP_CHOICES)
    .map((x) => x.c);
}

/** Cuándo se miraron los precios, como en una conversación: «hace un momento», «hace 3 h», «ayer»… */
export function checkedLabel(iso: string | null, now = new Date()): string {
  if (!iso) return "aún sin mirar";
  const then = new Date(iso);
  const minutes = Math.max(0, Math.floor((now.getTime() - then.getTime()) / 60_000));
  if (minutes < 1) return "hace un momento";
  if (minutes < 60) return `hace ${minutes} min`;
  if (minutes < 24 * 60 && then.getDate() === now.getDate()) return `hace ${Math.floor(minutes / 60)} h`;
  const days = daysBetween(then, now);
  return days <= 1 ? "ayer" : `hace ${days} días`;
}
