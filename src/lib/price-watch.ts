import { type PriceRecord, type WishItem, normalizeTitle } from "./model";

/*
 * Precios de la lista de deseos que la app mira sola: el eShop de Nintendo España, la tienda de Steam y, a través de
 * IsThereAnyDeal, Epic Games, Ubisoft y EA (y cuándo acaban las ofertas de Steam, que Steam no lo dice). Aquí, la parte sin red: con qué producto enlazar un deseo, qué precios apuntar
 * en su historial, si está en oferta y qué avisos salen en Inicio. Las consultas a las tiendas están en store-prices.ts
 * (servidor).
 */

export const ESHOP = "Nintendo eShop";
export const STEAM = "Steam";
/** Con los mismos nombres que las tiendas de las copias de PC (PC_STORES, en filters.ts). */
export const EPIC = "Epic Games";
export const UBISOFT = "Ubisoft";
export const EA = "EA";
/** Las tiendas que se miran en IsThereAnyDeal, por su número allí. */
export const ITAD_SHOPS: Record<number, string> = { 16: EPIC, 62: UBISOFT, 52: EA };
/** Las tiendas vigiladas de las que IsThereAnyDeal sabe el mínimo histórico (el eShop no lo sigue), por su número allí. */
export const LOW_SHOPS: Record<number, string> = { 61: STEAM, ...ITAD_SHOPS };
/**
 * Los precios que se piden a IsThereAnyDeal: los de sus tiendas y también el de Steam, que trae hasta cuándo dura la
 * oferta (la tienda de Steam no lo dice). El de Steam solo pone la fecha; el precio sigue siendo el de Steam.
 */
export const ITAD_PRICE_SHOPS: Record<number, string> = { 61: STEAM, ...ITAD_SHOPS };
/** Las tiendas que vigila la app: solo sus precios cuentan para el mínimo. */
const WATCHED = [ESHOP, STEAM, EPIC, UBISOFT, EA];

/** Si una tienda está entre las ocultas de un deseo (sin mayúsculas ni espacios de más). */
export const isHiddenStore = (wish: Pick<WishItem, "hiddenStores">, store: string | null | undefined) =>
  store != null && (wish.hiddenStores ?? []).some((h) => h.trim().toLowerCase() === store.trim().toLowerCase());
/** Los precios de un deseo sin los de las tiendas que ha ocultado: lo único que se enseña y se compara. */
export const visiblePrices = (wish: WishItem): PriceRecord[] => (wish.hiddenStores?.length ? wish.prices.filter((p) => !isHiddenStore(wish, p.store)) : wish.prices);

/** El precio más bajo de un juego en las tiendas vigiladas, en cuál y cuándo (AAAA-MM-DD). */
export type StoreLow = { amount: number; store: string; date: string };
/**
 * El mínimo de un deseo: el histórico de IsThereAnyDeal (`itad`) o, si no lo hay (el eShop, o un deseo sin enlazar
 * allí), el más bajo que ha visto la app (`app`), desde `since`.
 */
export type HistoryLow = StoreLow & { source: "itad" | "app"; since: string | null };

/** Lo que dice una tienda de un juego ahora: lo que cuesta, lo que costaría sin rebaja y hasta cuándo (si lo dice). */
export type Quote = { amount: number; regular: number; until: string | null };
/**
 * Un producto del catálogo del eShop que podría ser el deseo. `amount`, su precio de ahora, si se sabe; `edition`, cómo
 * llama la ficha del juego en nintendo.es a ese producto («Edición Deluxe», «Paquete de mejora»…), si se sabe.
 */
export type EshopCandidate = { nsuid: string; title: string; platform: string; amount: number | null; edition?: string | null };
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
  const { [STEAM]: steamItad, ...itad } = (link.itadId ? prices.itad?.[link.itadId] : undefined) ?? {};
  // De Steam manda su propia tienda; IsThereAnyDeal solo pone hasta cuándo, si dice el mismo precio. Sin la de Steam
  // (un deseo que no se ha enlazado allí), su precio, el de IsThereAnyDeal.
  const steamQuote = steam ? { ...steam, until: steam.until ?? (steamItad && steamItad.amount === steam.amount ? steamItad.until : null) } : steamItad;
  return [
    ...(eshop ? [{ store: ESHOP, quote: eshop }] : []),
    ...(steamQuote ? [{ store: STEAM, quote: steamQuote }] : []),
    ...Object.entries(itad).map(([store, quote]) => ({ store, quote })),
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
export function uniqueSameTitle<T extends { title: string }, K>(title: string, candidates: T[], key: (c: T) => K): K | null {
  const want = normalizeTitle(title);
  const same = [...new Set(candidates.filter((c) => normalizeTitle(c.title) === want).map(key))];
  return same.length === 1 ? same[0] : null;
}

/** El último precio apuntado de una tienda (por fecha; con la misma fecha, el que se apuntó después). */
function lastOf(wish: WishItem, store: string): PriceRecord | undefined {
  let last: PriceRecord | undefined;
  for (const p of visiblePrices(wish)) if (p.store === store && (!last || p.date >= last.date)) last = p;
  return last;
}

/**
 * Los precios nuevos que apuntar en el historial de un deseo: uno por tienda, solo si cambia el importe, el precio sin
 * rebaja o el fin de la oferta respecto al último de esa tienda. Así el historial no se llena del mismo precio cada día.
 */
export function newPriceRecords(wish: WishItem, quotes: { store: string; quote: Quote }[], today: string, id: () => string): PriceRecord[] {
  return quotes.flatMap(({ store, quote }) => {
    // Las tiendas que ha ocultado no se apuntan: así no vuelven a salir.
    if (isHiddenStore(wish, store)) return [];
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
 * El mínimo de un deseo (ver `HistoryLow`), contando solo las tiendas vigiladas. Lo visto por la app solo cuenta si
 * lleva más de un día mirando: con un solo día, el mínimo es el precio de hoy y no dice nada.
 */
export function historyLow(wish: WishItem, itadLow?: StoreLow | null): HistoryLow | null {
  // Si el mínimo de IsThereAnyDeal es de una tienda oculta, no cuenta: se queda lo visto por la app.
  if (isHiddenStore(wish, itadLow?.store)) itadLow = null;
  const seen = visiblePrices(wish).filter((p) => p.store && WATCHED.includes(p.store));
  const own = seen.reduce<PriceRecord | undefined>((b, p) => (!b || p.amount < b.amount || (p.amount === b.amount && p.date < b.date) ? p : b), undefined);
  if (itadLow) {
    // Si la app vio algo más barato (IsThereAnyDeal pudo perderse un día), manda lo visto.
    const low = own && own.amount < itadLow.amount ? { amount: own.amount, store: own.store!, date: own.date } : itadLow;
    return { ...low, source: "itad", since: null };
  }
  if (!own || new Set(seen.map((p) => p.date)).size < 2) return null;
  const since = seen.reduce((first, p) => (p.date < first ? p.date : first), seen[0].date);
  return { amount: own.amount, store: own.store!, date: own.date, source: "app", since };
}

/**
 * Si la oferta de ahora está en el mínimo: igual o por debajo del histórico de IsThereAnyDeal o, con lo visto por la
 * app, de todo lo visto antes. Sin oferta, no (un precio que nunca baja no es una ocasión).
 */
export function atHistoryLow(wish: WishItem, low: HistoryLow | null, now: Date): boolean {
  const offer = currentOffer(wish, now);
  if (!offer || !low) return false;
  if (low.source === "itad") return offer.amount <= low.amount;
  const since = lastOf(wish, offer.store)!.date;
  const before = visiblePrices(wish).filter((p) => p.store && WATCHED.includes(p.store) && p.date < since);
  return before.length > 0 && before.every((p) => offer.amount <= p.amount);
}

/**
 * Para la barra de precio: el precio de ahora (el más barato), el normal (el más alto sin rebaja de las últimas de
 * cada tienda) y dónde queda el de ahora entre el mínimo (0) y el normal (1). Sin mínimo, o si el normal no pasa del
 * mínimo, no hay barra.
 */
export function priceGauge(wish: WishItem, low: HistoryLow | null, now: Date): { amount: number; regular: number; position: number } | null {
  const stores = storePrices(wish, now);
  if (!low || !stores.length) return null;
  const amount = stores[0].amount;
  const regular = Math.max(...stores.map((s) => lastOf(wish, s.store)?.regular ?? s.amount));
  if (regular <= low.amount) return null;
  return { amount, regular, position: Math.min(1, Math.max(0, (amount - low.amount) / (regular - low.amount))) };
}

/**
 * El último precio de cada tienda de un deseo (sin las ocultas), de la más barata a la más cara (empate: por nombre),
 * para compararlas; con su descuento y hasta cuándo dura, si es una oferta vigente.
 */
export function storePrices(wish: WishItem, now: Date): { store: string; amount: number; percent: number | null; until: string | null; date: string }[] {
  const stores = [...new Set(visiblePrices(wish).map((p) => p.store).filter((s): s is string => !!s))];
  return stores
    .map((store) => {
      const p = lastOf(wish, store)!;
      const percent = livePercent(p, now);
      return { store, amount: p.amount, percent, until: percent != null ? (p.until ?? null) : null, date: p.date };
    })
    .sort((a, b) => a.amount - b.amount || a.store.localeCompare(b.store, "es"));
}

/**
 * La oferta de ahora de un deseo, si la hay: en cada tienda vigilada, su último precio, si está rebajado y sigue vigente
 * (hasta su fecha de fin, si la tienda la dice; si no, como en Steam, si se vio hace menos de 2 días). Con varias, la
 * más barata.
 */
export function currentOffer(wish: WishItem, now: Date): Offer | null {
  let best: Offer | null = null;
  for (const store of WATCHED) {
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

/**
 * La PlayStation Store no se vigila (sus condiciones prohíben mirarla con un programa): en los deseos de PlayStation, la
 * app solo enlaza con su búsqueda, para mirar el precio y apuntarlo a mano.
 */
const PS_STORE_PLATFORMS = ["ps5", "ps4", "ps vr2", "ps vr"];
export const isPsStorePlatform = (platform: string | null | undefined) => PS_STORE_PLATFORMS.includes(platform?.trim().toLowerCase() ?? "");
/** Si una tienda apuntada a mano es la PlayStation Store («PlayStation Store», «PS Store», «PlayStation»…). */
export const isPsStore = (store: string | null | undefined) => /^(playstation|psn?)(\s*store)?$/i.test(store?.trim() ?? "");
/** La búsqueda de un título en la PlayStation Store de España. */
export const psStoreSearchUrl = (title: string) => `https://store.playstation.com/es-es/search/${encodeURIComponent(title.trim())}`;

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

/**
 * Qué es un producto del eShop, por el principio de su código (nsuid): 7001, un juego; 7005, contenido extra (entre ellos,
 * los paquetes de mejora «Nintendo Switch 2 Edition», que se llaman igual que el juego); 7007, un lote de varios.
 */
export type EshopKind = "juego" | "extra" | "lote";
export function eshopKind(nsuid: string): EshopKind {
  if (nsuid.startsWith("7005")) return "extra";
  if (nsuid.startsWith("7007")) return "lote";
  return "juego";
}

/**
 * Lo que es cada opción del eShop, dicho para elegir: así se distinguen dos con el mismo nombre. Si se sabe cómo la llama
 * su ficha («Edición Deluxe», «Mario Kart 8 Deluxe + Pase de pistas extras»), eso; si no, lo que dice su código.
 */
export function eshopKindLabel(option: { nsuid: string; title: string; edition?: string | null }): string {
  const kind = eshopKind(option.nsuid);
  const edition = option.edition?.trim() ?? "";
  if (kind === "extra" && (/^paquete de mejora$/i.test(edition) || (!edition && /switch\W*2\W+edition/i.test(option.title)))) {
    return "Solo la mejora, si ya tienes el de Switch";
  }
  // La ficha a veces llama al producto como la consola o como el juego: eso no dice qué edición es.
  // De un juego suelto, solo si es una edición («Edición normal»): a veces es el nombre de otro juego.
  const says =
    edition &&
    !/^nintendo switch( 2)?$/i.test(edition) &&
    normalizeTitle(edition) !== normalizeTitle(option.title) &&
    (kind !== "juego" || /edici[oó]n|edition/i.test(edition));
  if (says) return edition;
  if (kind === "juego") return "Juego completo";
  if (kind === "lote") return edition ? "Edición normal" : "Lote";
  return "Contenido extra";
}

/**
 * Las opciones del eShop para elegir. A igual parecido con el título: los juegos completos, luego los lotes (ediciones con
 * más cosas) y luego el contenido extra; y dentro de cada uno, de más barato a más caro.
 */
export function rankEshopOptions<T extends { title: string; nsuid: string; amount: number | null }>(title: string, candidates: T[]): T[] {
  const order: Record<EshopKind, number> = { juego: 0, lote: 1, extra: 2 };
  const cost = (c: T) => c.amount ?? Number.POSITIVE_INFINITY;
  const sorted = candidates
    .map((c, i) => ({ c, i }))
    .sort((a, b) => order[eshopKind(a.c.nsuid)] - order[eshopKind(b.c.nsuid)] || cost(a.c) - cost(b.c) || a.i - b.i);
  return rankEshop(
    title,
    sorted.map((x) => x.c),
  );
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
