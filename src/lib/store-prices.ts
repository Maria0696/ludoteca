import { madridToday } from "./launch";
import type { PricePoint } from "./price-history";
import { ESHOP_SYSTEMS, type EshopCandidate, ITAD_PRICE_SHOPS, LOW_SHOPS, type Quote, type SteamCandidate, type StoreLow } from "./price-watch";

/*
 * Consultas a las tiendas, desde el servidor (el navegador no puede preguntarles directamente). Todo en euros y en
 * España:
 * - eShop de Nintendo: el catálogo de Nintendo Europa y su precio por código (no son oficiales: los usa la comunidad).
 * - Steam: el precio de cada juego en su tienda (y su descripción en español, para la ficha de Lanzamientos).
 * - Epic Games y Ubisoft, que no dejan preguntar sus precios: a través de IsThereAnyDeal (api.isthereanydeal.com), con
 *   la clave ITAD_API_KEY. Sus condiciones permiten el uso personal y piden no cambiar los precios.
 * Solo IsThereAnyDeal necesita clave.
 */

const ESHOP_SEARCH = "https://searching.nintendo-europe.com/es/select";
/** Las fichas de los juegos en nintendo.es (el buscador da la ruta de cada una). */
const NINTENDO_SITE = "https://www.nintendo.com";
const ESHOP_PRICE = "https://api.ec.nintendo.com/v1/price";
const STEAM_PRICE = "https://store.steampowered.com/api/appdetails";
const STEAM_SEARCH = "https://store.steampowered.com/api/storesearch/";
/** El eShop da hasta 50 precios por consulta; a Steam se le piden menos para no pasarse de su límite. */
const ESHOP_BATCH = 50;
const STEAM_BATCH = 25;

const SYSTEM_PLATFORM: Record<string, string> = { "Nintendo Switch": "Switch", "Nintendo Switch 2": "Switch 2" };

type EshopPrice = {
  title_id?: number | string;
  sales_status?: string;
  regular_price?: { raw_value?: string };
  discount_price?: { raw_value?: string; end_datetime?: string };
};

/** Precios del eShop por código. Los que no están a la venta o sin precio no vuelven. */
export function parseEshopPrices(json: unknown): Record<string, Quote> {
  const out: Record<string, Quote> = {};
  for (const p of ((json as { prices?: EshopPrice[] })?.prices ?? [])) {
    const regular = Number(p.regular_price?.raw_value);
    if (p.title_id == null || p.sales_status !== "onsale" || !Number.isFinite(regular)) continue;
    const sale = Number(p.discount_price?.raw_value);
    out[String(p.title_id)] = Number.isFinite(sale) ? { amount: sale, regular, until: p.discount_price?.end_datetime ?? null } : { amount: regular, regular, until: null };
  }
  return out;
}

type SteamEntry = { success?: boolean; data?: { price_overview?: { initial?: number; final?: number } } | unknown[] };

/** Precios de Steam por número de juego, en euros (Steam los da en céntimos). Los gratuitos no tienen precio y no vuelven. */
export function parseSteamPrices(json: unknown): Record<string, Quote> {
  const out: Record<string, Quote> = {};
  for (const [id, entry] of Object.entries((json ?? {}) as Record<string, SteamEntry>)) {
    const price = entry?.success && !Array.isArray(entry.data) ? entry.data?.price_overview : undefined;
    if (price?.final == null || price.initial == null) continue;
    out[id] = { amount: price.final / 100, regular: price.initial / 100, until: null };
  }
  return out;
}

type SteamSearchItem = { type?: string; name?: string; id?: number; price?: { final?: number } };

/** Del buscador de la tienda de Steam, los juegos (no los paquetes), con su precio en euros; los gratuitos, sin precio. */
export function parseSteamSearch(json: unknown): SteamCandidate[] {
  return ((json as { items?: SteamSearchItem[] } | null)?.items ?? []).flatMap((item) =>
    item.type === "app" && item.name && Number.isInteger(item.id) && item.id! > 0
      ? [{ appId: item.id!, title: item.name, amount: typeof item.price?.final === "number" ? item.price.final / 100 : null }]
      : [],
  );
}

type EshopDoc = { title?: string; system_names_txt?: string[]; nsuid_txt?: string[]; url?: string };

/** Del catálogo, un candidato por producto y código, solo de las consolas en que vale un deseo de `platform`. */
export function parseEshopSearch(json: unknown, platform: string): EshopCandidate[] {
  const systems = ESHOP_SYSTEMS[platform] ?? [];
  const seen = new Set<string>();
  return eshopDocs(json).flatMap((doc) => {
    const system = doc.system_names_txt?.find((s) => systems.includes(s));
    if (!doc.title || !system) return [];
    // Un mismo producto puede salir en dos fichas (la mejora de un juego, también en la de su prueba gratuita): una vez.
    const nsuids = (doc.nsuid_txt ?? []).filter((n) => /^\d{14}$/.test(n) && !seen.has(n));
    nsuids.forEach((n) => seen.add(n));
    return nsuids.map((nsuid) => ({ nsuid, title: doc.title!, platform: SYSTEM_PLATFORM[system], amount: null }));
  });
}

const eshopDocs = (json: unknown) => (json as { response?: { docs?: EshopDoc[] } })?.response?.docs ?? [];

/** Las fichas de nintendo.es que mirar para saber qué es cada producto: las de los juegos con más de uno. */
export function eshopPages(json: unknown, platform: string): string[] {
  const systems = ESHOP_SYSTEMS[platform] ?? [];
  return eshopDocs(json)
    .filter((d) => d.system_names_txt?.some((s) => systems.includes(s)) && (d.nsuid_txt?.length ?? 0) > 1 && /^\/es-es\/[^?#]+\.html$/.test(d.url ?? ""))
    .map((d) => d.url!);
}

/**
 * De la ficha de un juego en nintendo.es, el nombre de cada producto: `{ nsuid: «Edición Deluxe» }`. La ficha lo trae en
 * `na_nsuid_releasedates` (código → [fecha, tipo, nombre, …]).
 */
export function parseEshopEditions(html: string): Record<string, string> {
  const raw = html.match(/na_nsuid_releasedates\s*=\s*(\{[^;]*\})\s*;/)?.[1];
  if (!raw) return {};
  try {
    const out: Record<string, string> = {};
    for (const [nsuid, info] of Object.entries(JSON.parse(raw) as Record<string, unknown>)) {
      const name = Array.isArray(info) ? info[2] : null;
      if (/^\d{14}$/.test(nsuid) && typeof name === "string" && name.trim()) out[nsuid] = name.trim();
    }
    return out;
  } catch {
    return {};
  }
}

type ItadAmount = { amount?: number; currency?: string };
type ItadDeal = { shop?: { id?: number }; price?: ItadAmount; regular?: ItadAmount; expiry?: string | null };

/**
 * Precios de IsThereAnyDeal por juego (su id allí) y tienda, solo de Steam, Epic Games, Ubisoft y EA y en euros. Si una
 * tienda aparece varias veces, el precio más barato. Los juegos que no están en ninguna no vuelven.
 */
export function parseItadPrices(json: unknown): Record<string, Record<string, Quote>> {
  const out: Record<string, Record<string, Quote>> = {};
  for (const game of Array.isArray(json) ? (json as { id?: string; deals?: ItadDeal[] }[]) : []) {
    if (typeof game?.id !== "string") continue;
    for (const deal of game.deals ?? []) {
      const store = deal.shop?.id != null ? ITAD_PRICE_SHOPS[deal.shop.id] : undefined;
      const amount = deal.price?.amount;
      const regular = deal.regular?.amount;
      if (!store || deal.price?.currency !== "EUR" || deal.regular?.currency !== "EUR" || typeof amount !== "number" || typeof regular !== "number") continue;
      const prices = (out[game.id] ??= {});
      if (!prices[store] || amount < prices[store].amount) prices[store] = { amount, regular, until: deal.expiry ?? null };
    }
  }
  return out;
}

/**
 * El mínimo histórico de IsThereAnyDeal por juego (su id allí), solo de Steam, Epic Games y Ubisoft y en euros: el más
 * bajo de las tres, con su tienda y su fecha. Los juegos sin mínimo en ninguna no vuelven.
 */
export function parseItadLows(json: unknown): Record<string, StoreLow> {
  const out: Record<string, StoreLow> = {};
  type Low = { shop?: { id?: number }; price?: ItadAmount; timestamp?: string };
  for (const game of Array.isArray(json) ? (json as { id?: string; lows?: Low[] }[]) : []) {
    if (typeof game?.id !== "string") continue;
    for (const low of game.lows ?? []) {
      const store = low.shop?.id != null ? LOW_SHOPS[low.shop.id] : undefined;
      const amount = low.price?.amount;
      const date = low.timestamp?.slice(0, 10);
      if (!store || low.price?.currency !== "EUR" || typeof amount !== "number" || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      if (!out[game.id] || amount < out[game.id].amount) out[game.id] = { amount, store, date };
    }
  }
  return out;
}

/**
 * El historial de precios de IsThereAnyDeal de un juego: cada cambio de precio en Steam, Epic Games y Ubisoft, en euros,
 * como `{ tienda: [{ date, amount }] }` del más antiguo al más nuevo (el día, en España). Los momentos en que una tienda
 * dejó de venderlo no cuentan.
 */
export function parseItadHistory(json: unknown): Record<string, PricePoint[]> {
  type Entry = { timestamp?: string; shop?: { id?: number }; deal?: { price?: ItadAmount } | null };
  const out: Record<string, PricePoint[]> = {};
  const entries = (Array.isArray(json) ? (json as Entry[]) : []).filter((e) => typeof e?.timestamp === "string" && !Number.isNaN(Date.parse(e.timestamp)));
  entries.sort((a, b) => Date.parse(a.timestamp!) - Date.parse(b.timestamp!));
  for (const e of entries) {
    const store = e.shop?.id != null ? LOW_SHOPS[e.shop.id] : undefined;
    const amount = e.deal?.price?.amount;
    if (!store || e.deal?.price?.currency !== "EUR" || typeof amount !== "number" || amount < 0) continue;
    (out[store] ??= []).push({ date: madridToday(new Date(e.timestamp!)), amount });
  }
  return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Del buscador de IsThereAnyDeal por códigos de tienda o por títulos, los que ha encontrado: `{ lo pedido: id }`. */
export function parseItadLookup(json: unknown): Record<string, string> {
  return Object.fromEntries(Object.entries((json ?? {}) as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string" && UUID.test(e[1])));
}

/** Con `body`, un POST en JSON; sin él, un GET (con las cabeceras que se den). */
async function getJson(url: string, init?: { body?: unknown; headers?: Record<string, string> }): Promise<unknown> {
  const post = init?.body !== undefined;
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    ...(post ? { method: "POST", body: JSON.stringify(init.body) } : {}),
    headers: { Accept: "application/json", ...(post ? { "Content-Type": "application/json" } : {}), ...init?.headers },
  });
  if (!res.ok) throw new Error(`La tienda respondió ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  return res.json();
}

function batches<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function fetchEshopPrices(nsuids: string[]): Promise<Record<string, Quote>> {
  const out: Record<string, Quote> = {};
  for (const part of batches([...new Set(nsuids)], ESHOP_BATCH)) {
    Object.assign(out, parseEshopPrices(await getJson(`${ESHOP_PRICE}?country=ES&lang=es&ids=${part.join(",")}`)));
  }
  return out;
}

export async function fetchSteamPrices(appIds: number[]): Promise<Record<string, Quote>> {
  const out: Record<string, Quote> = {};
  for (const part of batches([...new Set(appIds)], STEAM_BATCH)) {
    Object.assign(out, parseSteamPrices(await getJson(`${STEAM_PRICE}?appids=${part.join(",")}&cc=es&filters=price_overview`)));
  }
  return out;
}

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };

/** La descripción corta de un juego en Steam, en texto (sin etiquetas ni entidades de HTML); si no la tiene, null. */
export function parseSteamSummary(json: unknown, appId: number): string | null {
  const entry = (json as Record<string, { success?: boolean; data?: { short_description?: string } }> | null)?.[String(appId)];
  const html = entry?.success ? entry.data?.short_description : undefined;
  if (!html) return null;
  const text = html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#\d+|[a-z]+);/gi, (all, name: string) => (name.startsWith("#") ? String.fromCodePoint(Number(name.slice(1))) : (ENTITIES[name.toLowerCase()] ?? all)))
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, 2000) : null;
}

/** La descripción corta en español de un juego de Steam, por su número. */
export async function fetchSteamSummary(appId: number): Promise<string | null> {
  return parseSteamSummary(await getJson(`${STEAM_PRICE}?appids=${appId}&l=spanish&cc=es&filters=basic`), appId);
}

const ITAD = "https://api.isthereanydeal.com";
/** El número de Steam en IsThereAnyDeal. */
const ITAD_STEAM = 61;
/** IsThereAnyDeal da hasta 200 precios por consulta. */
const ITAD_BATCH = 200;

/** La clave de IsThereAnyDeal, si está puesta. Sin ella no se pregunta allí nada (ni siquiera lo que no la pide). */
export const itadKey = () => process.env.ITAD_API_KEY || null;

/** Precios de ahora en Epic Games y Ubisoft (España, en euros) por juego de IsThereAnyDeal. */
export async function fetchItadPrices(ids: string[], key: string): Promise<Record<string, Record<string, Quote>>> {
  const out: Record<string, Record<string, Quote>> = {};
  const shops = Object.keys(ITAD_PRICE_SHOPS).join(",");
  for (const part of batches([...new Set(ids)], ITAD_BATCH)) {
    Object.assign(out, parseItadPrices(await getJson(`${ITAD}/games/prices/v3?country=ES&shops=${shops}`, { body: part, headers: { "ITAD-API-Key": key } })));
  }
  return out;
}

/** El mínimo histórico en Steam, Epic Games y Ubisoft (España, en euros) por juego de IsThereAnyDeal. */
export async function fetchItadLows(ids: string[], key: string): Promise<Record<string, StoreLow>> {
  const out: Record<string, StoreLow> = {};
  const shops = Object.keys(LOW_SHOPS).join(",");
  for (const part of batches([...new Set(ids)], ITAD_BATCH)) {
    Object.assign(out, parseItadLows(await getJson(`${ITAD}/games/storelow/v2?country=ES&shops=${shops}`, { body: part, headers: { "ITAD-API-Key": key } })));
  }
  return out;
}

/**
 * Una fecha como la quiere IsThereAnyDeal en `since` (y como escribe las suyas): sin milésimas y con «+00:00»; con
 * «.123Z» contesta 400, «Invalid 'since' format».
 */
export const itadSince = (date: Date) => date.toISOString().replace(/\.\d{3}Z$/, "+00:00");

/**
 * Los cambios de precio de un juego de IsThereAnyDeal en Steam, Epic Games y Ubisoft (España, en euros) desde `since`.
 * Si no acepta la fecha (400), sin ella: lo suyo por defecto, los últimos 3 meses, mejor que nada.
 */
export async function fetchItadHistory(id: string, since: Date, key: string): Promise<Record<string, PricePoint[]>> {
  const shops = Object.keys(LOW_SHOPS).join(",");
  const ask = (params: URLSearchParams) => getJson(`${ITAD}/games/history/v2?${params}`, { headers: { "ITAD-API-Key": key } });
  try {
    return parseItadHistory(await ask(new URLSearchParams({ id, country: "ES", shops, since: itadSince(since) })));
  } catch (e) {
    if (!(e as Error).message.startsWith("La tienda respondió 400")) throw e;
    console.error("historial de IsThereAnyDeal: no acepta la fecha; sin ella.", (e as Error).message);
    return parseItadHistory(await ask(new URLSearchParams({ id, country: "ES", shops })));
  }
}

/**
 * Los juegos de IsThereAnyDeal que corresponden a estos números de Steam y a estos títulos (solo los títulos que
 * coinciden tal cual, con algún retoque suyo). Lo que no encuentra no vuelve.
 */
export async function lookupItad(steam: number[], titles: string[], key: string): Promise<{ steam: Record<string, string>; titles: Record<string, string> }> {
  const headers = { "ITAD-API-Key": key };
  const [bySteam, byTitle] = await Promise.all([
    Promise.all(batches([...new Set(steam)], ITAD_BATCH).map((part) => getJson(`${ITAD}/lookup/id/shop/${ITAD_STEAM}/v1`, { body: part.map((id) => `app/${id}`), headers }))),
    Promise.all(batches([...new Set(titles)], ITAD_BATCH).map((part) => getJson(`${ITAD}/lookup/id/title/v1`, { body: part, headers }))),
  ]);
  const steamOut: Record<string, string> = {};
  for (const [app, id] of Object.entries(Object.assign({}, ...bySteam.map(parseItadLookup)) as Record<string, string>)) steamOut[app.replace(/^app\//, "")] = id;
  return { steam: steamOut, titles: Object.assign({}, ...byTitle.map(parseItadLookup)) };
}

/** Productos del eShop que podrían ser este título en esta plataforma, con su precio de ahora para poder elegir. */
export async function searchEshop(title: string, platform: string): Promise<EshopCandidate[]> {
  const params = new URLSearchParams({ q: title, fq: "type:GAME", rows: "12", wt: "json", fl: "title,nsuid_txt,system_names_txt,url" });
  const json = await getJson(`${ESHOP_SEARCH}?${params}`);
  const candidates = parseEshopSearch(json, platform);
  if (!candidates.length) return [];
  const [prices, editions] = await Promise.all([
    fetchEshopPrices(candidates.map((c) => c.nsuid)).catch((): Record<string, Quote> => ({})),
    fetchEshopEditions(eshopPages(json, platform)),
  ]);
  return candidates.map((c) => ({ ...c, amount: prices[c.nsuid]?.amount ?? null, edition: editions[c.nsuid] ?? null }));
}

/**
 * Cómo se llama cada producto de las fichas de nintendo.es (las de los juegos con varios: ediciones, lotes, mejoras).
 * Si una ficha no responde, sin nombres: se elige igual, con lo que dice el código.
 */
async function fetchEshopEditions(pages: string[]): Promise<Record<string, string>> {
  const read = async (path: string) => {
    const res = await fetch(`${NINTENDO_SITE}${path}`, { cache: "no-store", signal: AbortSignal.timeout(5_000) });
    return res.ok ? parseEshopEditions(await res.text()) : {};
  };
  const found = await Promise.all(pages.map((p) => read(p).catch(() => ({}))));
  return Object.assign({}, ...found);
}

/** Juegos de la tienda de Steam (España, en euros) que podrían ser este título, con su precio de ahora. */
export async function searchSteam(title: string): Promise<SteamCandidate[]> {
  const params = new URLSearchParams({ term: title, l: "spanish", cc: "ES" });
  return parseSteamSearch(await getJson(`${STEAM_SEARCH}?${params}`));
}
