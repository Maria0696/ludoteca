import { type Page, expect, test } from "@playwright/test";
import { createBackup, parseBackup } from "../../src/lib/backup";
import { type WishItem, createGame, emptyLibrary } from "../../src/lib/model";
import { EA, EPIC, ESHOP, STEAM, UBISOFT, atHistoryLow, checkedLabel, currentOffer, historyLow, newPriceRecords, priceGauge, offerAlerts, eshopKind, eshopKindLabel, pickEshop, pickSteam, quotesFor, rankEshop, rankEshopOptions } from "../../src/lib/price-watch";
import { libraryFromRows, libraryToRows } from "../../src/lib/repo/supabase";
import { eshopPages, parseEshopEditions, parseEshopPrices, parseEshopSearch, parseItadLookup, parseItadLows, parseItadPrices, parseSteamPrices, parseSteamSearch } from "../../src/lib/store-prices";
import { openApp } from "./helpers";

/* Precios de la lista de deseos: el eShop de Nintendo España, Steam y (por IsThereAnyDeal) Epic y Ubisoft, mirados por la app. */

/** El id de Hades en IsThereAnyDeal (de verdad). */
const ITAD_HADES = "018d937f-33f0-7200-80fc-87f769196c84";

const stamp = "2026-11-27T10:00:00.000Z";
const wish = (patch: Partial<WishItem> = {}): WishItem => ({
  id: crypto.randomUUID(),
  title: "Hades II",
  coverUrl: null,
  igdbId: null,
  platform: "Switch",
  priority: "media",
  targetPrice: null,
  notes: null,
  genres: [],
  prices: [],
  createdAt: stamp,
  updatedAt: stamp,
  ...patch,
});

test("el enlace con cada tienda y el precio normal y fin de oferta se guardan, también en las copias y en la nube", () => {
  const w = wish({
    eshopNsuid: "70010000063715",
    steamAppId: 1145350,
    itadId: ITAD_HADES,
    prices: [{ id: "p1", amount: 19.99, regular: 24.99, until: "2026-11-29T22:59:59Z", store: ESHOP, date: "2026-11-27" }],
  });
  const parsed = parseBackup(JSON.stringify(createBackup({ ...emptyLibrary(), wishlist: [w] })));
  if (!parsed.ok) throw new Error(parsed.errors.join(", "));
  expect(parsed.backup.data.wishlist[0]).toMatchObject({
    eshopNsuid: "70010000063715",
    steamAppId: 1145350,
    itadId: ITAD_HADES,
    prices: [{ regular: 24.99, until: "2026-11-29T22:59:59Z" }],
  });
  const back = libraryFromRows(libraryToRows({ ...emptyLibrary(), wishlist: [w] })).wishlist[0];
  expect(back).toMatchObject({ eshopNsuid: "70010000063715", steamAppId: 1145350, itadId: ITAD_HADES });
});

test("en el eShop se enlaza solo si hay una única coincidencia clara; si no, queda por elegir", () => {
  const one = { nsuid: "70010000000001", title: "HADES II", platform: "Switch", amount: 29.99 };
  expect(pickEshop("Hades II", [one, { nsuid: "70010000000002", title: "Hades", platform: "Switch", amount: 24.5 }])).toEqual({ nsuid: one.nsuid });
  // Sin tildes ni signos también cuenta como el mismo título.
  expect(pickEshop("Pokémon Leyendas: Z-A", [{ ...one, title: "Pokemon Leyendas Z-A" }])).toEqual({ nsuid: one.nsuid });
  // Dos productos con el mismo título (edición normal y otra con el mismo nombre): por elegir.
  expect(pickEshop("Hades II", [one, { ...one, nsuid: "70010000000003" }])).toBeNull();
  // Ninguno igual: por elegir.
  expect(pickEshop("Hades II", [{ ...one, title: "Hades II: Deluxe" }])).toBeNull();
  expect(pickEshop("Hades II", [])).toBeNull();
});

test("al elegir en el eShop, primero las del mismo título, luego las que tienen todas sus palabras; las demás, al final", () => {
  const c = (title: string, nsuid: string) => ({ nsuid, title, platform: "Switch 2", amount: null });
  const ranked = rankEshop("Zelda Tears of the Kingdom Switch 2 Edition", [
    c("Crypt of the NecroDancer: Nintendo Switch Edition", "70010000000001"),
    c("The Legend of Zelda: Tears of the Kingdom", "70010000000002"),
    c("The Legend of Zelda: Tears of the Kingdom – Nintendo Switch 2 Edition", "70010000000003"),
    c("Zelda Tears of the Kingdom Switch 2 Edition", "70010000000004"),
  ]);
  expect(ranked.map((x) => x.nsuid)).toEqual(["70010000000004", "70010000000003", "70010000000002", "70010000000001"]);
  expect(rankEshop("Hades", Array.from({ length: 12 }, (_, i) => c(`Otro ${i}`, String(70010000000100 + i))))).toHaveLength(8);
});

test("un precio se apunta solo si cambia respecto al último de esa tienda", () => {
  const ids = (() => {
    let n = 0;
    return () => `n${++n}`;
  })();
  const w = wish({ prices: [{ id: "a", amount: 24.99, regular: 24.99, until: null, store: ESHOP, date: "2026-11-20" }] });
  // Igual que el último del eShop: nada nuevo. Steam aún no tenía ninguno: se apunta.
  const same = newPriceRecords(w, [{ store: ESHOP, quote: { amount: 24.99, regular: 24.99, until: null } }, { store: STEAM, quote: { amount: 20, regular: 20, until: null } }], "2026-11-27", ids);
  expect(same).toEqual([{ id: "n1", amount: 20, regular: 20, until: null, store: STEAM, date: "2026-11-27" }]);
  // Empieza una oferta: se apunta con su precio normal y su fin.
  const sale = newPriceRecords(w, [{ store: ESHOP, quote: { amount: 19.99, regular: 24.99, until: "2026-11-29T22:59:59Z" } }], "2026-11-27", ids);
  expect(sale).toEqual([{ id: "n2", amount: 19.99, regular: 24.99, until: "2026-11-29T22:59:59Z", store: ESHOP, date: "2026-11-27" }]);
  // Un precio apuntado a mano en otra tienda no cuenta para comparar.
  const manual = wish({ prices: [{ id: "m", amount: 10, store: "Instant Gaming", date: "2026-11-26" }] });
  expect(newPriceRecords(manual, [{ store: STEAM, quote: { amount: 20, regular: 20, until: null } }], "2026-11-27", ids)).toHaveLength(1);
});

test("la oferta vigente: en el eShop hasta su fecha de fin; en Steam, si se vio hace menos de 2 días", () => {
  const now = new Date("2026-11-27T12:00:00Z");
  const eshop = wish({ prices: [{ id: "e", amount: 19.99, regular: 24.99, until: "2026-11-29T22:59:59Z", store: ESHOP, date: "2026-11-27" }] });
  expect(currentOffer(eshop, now)).toEqual({ store: ESHOP, amount: 19.99, regular: 24.99, percent: 20, until: "2026-11-29T22:59:59Z" });
  expect(currentOffer(eshop, new Date("2026-11-30T00:00:00Z"))).toBeNull();
  const steam = wish({ prices: [{ id: "s", amount: 6.12, regular: 24.5, until: null, store: STEAM, date: "2026-11-26" }] });
  expect(currentOffer(steam, now)).toMatchObject({ store: STEAM, amount: 6.12, percent: 75, until: null });
  expect(currentOffer(steam, new Date("2026-11-29T12:00:00Z"))).toBeNull();
  // Si después se vio sin rebaja, ya no hay oferta.
  const ended = wish({ prices: [...eshop.prices, { id: "e2", amount: 24.99, regular: 24.99, until: null, store: ESHOP, date: "2026-11-28" }] });
  expect(currentOffer(ended, new Date("2026-11-28T12:00:00Z"))).toBeNull();
  // Con dos tiendas en oferta, la más barata.
  const both = wish({ prices: [...eshop.prices, ...steam.prices] });
  expect(currentOffer(both, now)?.store).toBe(STEAM);
});

test("Inicio avisa de los deseos en oferta por debajo de su objetivo, o en oferta sin objetivo", () => {
  const now = new Date("2026-11-27T12:00:00Z");
  const sale = [{ id: "e", amount: 19.99, regular: 24.99, until: "2026-11-29T22:59:59Z", store: ESHOP, date: "2026-11-27" }];
  const list = [
    wish({ title: "Sin objetivo", prices: sale }),
    wish({ title: "Por debajo", targetPrice: 20, prices: sale }),
    wish({ title: "Aún caro", targetPrice: 15, prices: sale }),
    wish({ title: "Sin oferta", prices: [{ id: "x", amount: 24.99, regular: 24.99, until: null, store: ESHOP, date: "2026-11-27" }] }),
    wish({ title: "De demostración", demo: true, prices: sale }),
  ];
  expect(offerAlerts(list, now).map((a) => a.wish.title)).toEqual(["Sin objetivo", "Por debajo"]);
});

// Respuestas reales de las tiendas (recortadas), para leerlas sin depender de la red.
const ESHOP_PRICES = {
  prices: [
    { title_id: 70010000063715, sales_status: "onsale", regular_price: { amount: "69,99 €", currency: "EUR", raw_value: "69.99" } },
    {
      title_id: 70010000012345,
      sales_status: "onsale",
      regular_price: { amount: "7,99 €", currency: "EUR", raw_value: "7.99" },
      discount_price: { amount: "1,59 €", currency: "EUR", raw_value: "1.59", start_datetime: "2026-11-17T14:00:00Z", end_datetime: "2026-11-29T22:59:59Z" },
    },
    { title_id: 70010000099999, sales_status: "not_found" },
  ],
};
const STEAM_PRICES = {
  "413150": { success: true, data: { price_overview: { currency: "EUR", initial: 1399, final: 1399, discount_percent: 0 } } },
  "1145360": { success: true, data: { price_overview: { currency: "EUR", initial: 2450, final: 612, discount_percent: 75 } } },
  "570": { success: true, data: [] },
  "1": { success: false },
};
const ESHOP_SEARCH = {
  response: {
    docs: [
      { title: "The Legend of Zelda: Tears of the Kingdom", system_names_txt: ["Nintendo Switch"], nsuid_txt: ["70010000063715"] },
      { title: "The Legend of Zelda: Tears of the Kingdom – Nintendo Switch 2 Edition", system_names_txt: ["Nintendo Switch 2"], nsuid_txt: ["70050000056808", "70010000096822"] },
      { title: "Sin código", system_names_txt: ["Nintendo Switch"] },
    ],
  },
};

test("se leen bien los precios del eShop y de Steam, con la oferta y su fin", () => {
  expect(parseEshopPrices(ESHOP_PRICES)).toEqual({
    "70010000063715": { amount: 69.99, regular: 69.99, until: null },
    "70010000012345": { amount: 1.59, regular: 7.99, until: "2026-11-29T22:59:59Z" },
  });
  // Los gratuitos (sin precio) y los que no existen no vuelven.
  expect(parseSteamPrices(STEAM_PRICES)).toEqual({
    "413150": { amount: 13.99, regular: 13.99, until: null },
    "1145360": { amount: 6.12, regular: 24.5, until: null },
  });
});

test("de IsThereAnyDeal se leen solo Steam, Epic, Ubisoft y EA, en euros, con el fin de la oferta y el más barato de cada una", () => {
  const eur = (amount: number) => ({ amount, amountInt: Math.round(amount * 100), currency: "EUR" });
  const deal = (shop: number, price: number, regular: number, expiry: string | null = null) => ({
    shop: { id: shop, name: "?" },
    price: eur(price),
    regular: eur(regular),
    cut: Math.round((1 - price / regular) * 100),
    voucher: null,
    expiry,
    url: "https://itad.link/x",
  });
  const json = [
    {
      id: ITAD_HADES,
      historyLow: { all: null, y1: null, m3: null },
      deals: [deal(16, 6.12, 24.5, "2026-12-04T16:00:00+01:00"), deal(62, 24.5, 24.5), deal(62, 19.99, 24.5), deal(61, 5, 24.5, "2026-12-08T19:00:00+01:00"), deal(52, 22, 24.5), deal(35, 3, 24.5)],
    },
    // En otra moneda no vale (IsThereAnyDeal da USD si no tiene precios del país).
    { id: "018d937e-fd30-70ab-baba-665d4b44339a", historyLow: {}, deals: [{ ...deal(16, 10, 20), price: { amount: 10, amountInt: 1000, currency: "USD" } }] },
    { id: "018d937f-64af-7039-82ae-70ef8087534d", historyLow: {}, deals: [] },
  ];
  expect(parseItadPrices(json)).toEqual({
    [ITAD_HADES]: {
      [EPIC]: { amount: 6.12, regular: 24.5, until: "2026-12-04T16:00:00+01:00" },
      [UBISOFT]: { amount: 19.99, regular: 24.5, until: null },
      [STEAM]: { amount: 5, regular: 24.5, until: "2026-12-08T19:00:00+01:00" },
      [EA]: { amount: 22, regular: 24.5, until: null },
    },
  });
  expect(parseItadPrices(null)).toEqual({});
  expect(parseItadLookup({ "app/1145360": ITAD_HADES, "app/999999999": null, Rayman: "no-es-un-id" })).toEqual({ "app/1145360": ITAD_HADES });
});

test("los precios de cada deseo se reparten por tienda según con qué esté enlazado", () => {
  const prices = {
    eshop: { "70010000063715": { amount: 20, regular: 20, until: null } },
    steam: { "1145360": { amount: 6, regular: 24, until: null } },
    itad: { [ITAD_HADES]: { [EPIC]: { amount: 5, regular: 24, until: null } } },
  };
  expect(quotesFor({ steamAppId: 1145360, itadId: ITAD_HADES }, prices).map((q) => q.store)).toEqual([STEAM, EPIC]);
  expect(quotesFor({ eshopNsuid: "70010000063715" }, prices).map((q) => q.store)).toEqual([ESHOP]);
  expect(quotesFor({ itadId: ITAD_HADES }, { steam: prices.steam })).toEqual([]);
  // De Steam manda su tienda; IsThereAnyDeal pone hasta cuándo, si dice lo mismo. Sin enlace con Steam, el suyo.
  const steamSale = { amount: 6, regular: 24, until: null };
  const withEnd = { steam: { "1145360": steamSale }, itad: { [ITAD_HADES]: { [STEAM]: { amount: 6, regular: 24, until: "2026-12-08T18:00:00Z" } } } };
  expect(quotesFor({ steamAppId: 1145360, itadId: ITAD_HADES }, withEnd)).toEqual([{ store: STEAM, quote: { ...steamSale, until: "2026-12-08T18:00:00Z" } }]);
  const other = { ...withEnd, itad: { [ITAD_HADES]: { [STEAM]: { amount: 5, regular: 24, until: "2026-12-08T18:00:00Z" } } } };
  expect(quotesFor({ steamAppId: 1145360, itadId: ITAD_HADES }, other)).toEqual([{ store: STEAM, quote: steamSale }]);
  expect(quotesFor({ itadId: ITAD_HADES }, other)).toEqual([{ store: STEAM, quote: { amount: 5, regular: 24, until: "2026-12-08T18:00:00Z" } }]);
  // La oferta de Epic cuenta como las demás, con su fecha de fin.
  const epic = wish({ platform: "PC", prices: [{ id: "x", amount: 6.12, regular: 24.5, until: "2026-12-04T15:00:00Z", store: EPIC, date: "2026-11-27" }] });
  expect(currentOffer(epic, new Date("2026-11-28T12:00:00Z"))).toMatchObject({ store: EPIC, percent: 75 });
  expect(currentOffer(epic, new Date("2026-12-05T12:00:00Z"))).toBeNull();
});

test("del catálogo del eShop sale un candidato por producto y código, de la consola del deseo", () => {
  const switch1 = parseEshopSearch(ESHOP_SEARCH, "Switch");
  expect(switch1.map((c) => c.nsuid)).toEqual(["70010000063715"]);
  // Switch 2 también juega a lo de Switch: salen los dos, y la Switch 2 Edition con sus dos códigos.
  const switch2 = parseEshopSearch(ESHOP_SEARCH, "Switch 2");
  expect(switch2.map((c) => [c.nsuid, c.platform])).toEqual([
    ["70010000063715", "Switch"],
    ["70050000056808", "Switch 2"],
    ["70010000096822", "Switch 2"],
  ]);
});

test("del buscador de Steam salen solo los juegos, con su precio en euros (sin precio, los gratuitos)", () => {
  const json = {
    total: 4,
    items: [
      { type: "app", name: "Hades II", id: 1145350, price: { currency: "EUR", initial: 2899, final: 2029 } },
      { type: "app", name: "Hades II Original Soundtrack", id: 2950840, price: { currency: "EUR", initial: 975, final: 682 } },
      { type: "sub", name: "Hades Bundle", id: 99 },
      { type: "app", name: "Hades Free Demo", id: 7 },
    ],
  };
  expect(parseSteamSearch(json)).toEqual([
    { appId: 1145350, title: "Hades II", amount: 20.29 },
    { appId: 2950840, title: "Hades II Original Soundtrack", amount: 6.82 },
    { appId: 7, title: "Hades Free Demo", amount: null },
  ]);
  expect(parseSteamSearch(null)).toEqual([]);
});

test("en Steam se enlaza solo si hay un único juego con el mismo título; si no, se elige", () => {
  const c = (appId: number, title: string) => ({ appId, title, amount: null });
  expect(pickSteam("Hades II", [c(1145350, "HADES II"), c(2950840, "Hades II Original Soundtrack")])).toEqual({ appId: 1145350 });
  expect(pickSteam("Hades", [c(1, "Hades"), c(2, "Hades")])).toBeNull();
  expect(pickSteam("Hades", [c(2950840, "Hades II Original Soundtrack")])).toBeNull();
  expect(pickSteam("Hades", [])).toBeNull();
});

test("cuándo se miraron los precios, dicho como en una conversación", () => {
  const now = new Date("2026-11-27T12:00:00");
  expect(checkedLabel(null, now)).toBe("aún sin mirar");
  expect(checkedLabel("2026-11-27T11:59:30", now)).toBe("hace un momento");
  expect(checkedLabel("2026-11-27T11:40:00", now)).toBe("hace 20 min");
  expect(checkedLabel("2026-11-27T09:00:00", now)).toBe("hace 3 h");
  expect(checkedLabel("2026-11-26T09:00:00", now)).toBe("ayer");
  expect(checkedLabel("2026-11-23T09:00:00", now)).toBe("hace 4 días");
});

test("las rutas de precios comprueban lo que se les pide y, sin nada que mirar, no salen a las tiendas", async ({ request }) => {
  expect((await request.post("/api/precios", { data: { eshop: ["no-es-un-codigo"] } })).status()).toBe(400);
  expect((await request.post("/api/precios", { data: { itad: ["no-es-un-id"] } })).status()).toBe(400);
  const empty = await request.post("/api/precios", { data: { eshop: [], steam: [] } });
  expect(await empty.json()).toEqual({ ok: true, eshop: {}, steam: {}, itad: {}, lows: {}, failed: [], itadOff: false });
  // Sin la clave de IsThereAnyDeal (como en las pruebas), Epic, Ubisoft y EA no se miran: no es un fallo, pero lo dice.
  const noKey = await request.post("/api/precios", { data: { itad: [ITAD_HADES] } });
  expect(await noKey.json()).toEqual({ ok: true, eshop: {}, steam: {}, itad: {}, lows: {}, failed: [], itadOff: true });
  expect(await (await request.post("/api/precios/itad", { data: { titles: ["Hades"] } })).json()).toMatchObject({ ok: false, reason: "no-configurado" });
  expect((await request.get("/api/precios/eshop?q=a&plataforma=Switch")).status()).toBe(400);
  expect((await request.get("/api/precios/eshop?q=zelda&plataforma=PS5")).status()).toBe(400);
  // Sin claves de IGDB (como en las pruebas), no se puede saber el número de Steam.
  expect(await (await request.post("/api/precios/steam", { data: { igdbIds: [1] } })).json()).toMatchObject({ ok: false, reason: "no-configurado" });
  expect((await request.get("/api/precios/steam/buscar?q=a")).status()).toBe(400);
  expect((await request.get(`/api/precios/steam/buscar?q=${"x".repeat(201)}`)).status()).toBe(400);
});

/**
 * Una biblioteca con un juego y estos deseos, escrita directamente en el navegador (sin abrir la app). Con la biblioteca
 * vacía, Inicio enseña la bienvenida en vez de sus avisos. Borra «precios mirados» (las pruebas lo traen puesto para no
 * preguntar a las tiendas): así la app los mira al abrirse.
 */
async function withWishes(page: Page, wishes: WishItem[]) {
  await page.goto("/offline.html");
  await page.evaluate(() => localStorage.removeItem("ludoteca:precios-mirados"));
  // La pantalla de título, vista «hoy» según el reloj de la prueba (fijado antes): si no, el día real no coincide con el
  // fijado y la pantalla de título tapa Inicio.
  await page.evaluate(() => localStorage.setItem("ludoteca:titulo-visto", new Intl.DateTimeFormat("sv-SE").format(new Date())));
  await page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("ludoteca", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("library");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("library", "readwrite");
          tx.objectStore("library").put(value, "data");
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
    { games: [createGame({ title: "Tunic" })], copies: [], wishlist: wishes, extras: [], wraps: [], format: 2 },
  );
}

const storedWishes = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<WishItem[]>((resolve) => {
        const open = indexedDB.open("ludoteca", 1);
        open.onsuccess = () => {
          const req = open.result.transaction("library", "readonly").objectStore("library").get("data");
          req.onsuccess = () => resolve(req.result.wishlist);
        };
      }),
  );

/** Las rutas de precios, simuladas: qué ofrece el catálogo del eShop y qué cuesta cada código. */
async function fakeStores(
  page: Page,
  candidates: unknown[],
  eshop: Record<string, unknown>,
  extra: {
    steamLinks?: Record<string, number>;
    steam?: Record<string, unknown>;
    steamSearch?: unknown[];
    itadLinks?: { steam?: Record<string, string>; titles?: Record<string, string> };
    itad?: Record<string, unknown>;
    /** El mínimo histórico de IsThereAnyDeal, por juego. */
    lows?: Record<string, unknown>;
    /** Como si faltara la clave de IsThereAnyDeal en el servidor. */
    itadOff?: boolean;
    /** Las tiendas que el servidor dice que no han respondido («eshop», «steam», «itad»). */
    failed?: string[];
  } = {},
) {
  const asked = { eshop: [] as string[], steam: [] as number[], steamSearch: [] as string[], itad: [] as string[], itadLookup: [] as unknown[] };
  await page.route("**/api/precios/itad", (route) => {
    asked.itadLookup.push(route.request().postDataJSON());
    if (extra.itadOff) return route.fulfill({ json: { ok: false, reason: "no-configurado", message: "Falta la clave." } });
    return route.fulfill({ json: { ok: true, steam: extra.itadLinks?.steam ?? {}, titles: extra.itadLinks?.titles ?? {} } });
  });
  await page.route("**/api/precios/steam/buscar?*", (route) => {
    asked.steamSearch.push(new URL(route.request().url()).searchParams.get("q") ?? "");
    return route.fulfill({ json: { ok: true, candidates: extra.steamSearch ?? [] } });
  });
  await page.route("**/api/precios/eshop?*", (route) => route.fulfill({ json: { ok: true, candidates } }));
  await page.route("**/api/precios/steam", (route) => route.fulfill({ json: { ok: true, steam: extra.steamLinks ?? {} } }));
  await page.route("**/api/precios", (route) => {
    const body = route.request().postDataJSON() as { eshop: string[]; steam: number[]; itad: string[] };
    asked.eshop.push(...body.eshop);
    asked.steam.push(...body.steam);
    asked.itad.push(...body.itad);
    return route.fulfill({ json: { ok: true, eshop, steam: extra.steam ?? {}, itad: extra.itad ?? {}, lows: extra.lows ?? {}, failed: extra.failed ?? [], itadOff: Boolean(extra.itadOff) } });
  });
  return asked;
}

const UNTIL = "2026-11-29T22:59:59Z";

test("al abrir la app, un deseo de Switch se enlaza solo con el eShop y su oferta sale en Inicio y en Deseos", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T10:00:00"));
  await withWishes(page, [wish({ title: "Hades II", platform: "Switch" })]);
  const asked = await fakeStores(page, [{ nsuid: "70010000060676", title: "Hades II", platform: "Switch", amount: 23.99 }], {
    "70010000060676": { amount: 23.99, regular: 29.99, until: UNTIL },
  });
  await openApp(page, "/");
  // En Inicio, un cartel: su carátula, el título, el precio de ahora y el de siempre tachado, el descuento y hasta cuándo.
  const notice = page.getByRole("region", { name: "Ofertas en tu lista de deseos" });
  await expect(notice.getByText("¡Oferta!", { exact: true })).toBeVisible();
  const card = notice.getByRole("listitem").filter({ hasText: "Hades II" });
  await expect(card.getByRole("heading", { name: "Hades II" })).toBeVisible();
  await expect(card).toContainText("23,99 €");
  await expect(card.locator("s")).toHaveText(/^29,99\s€$/);
  await expect(card).toContainText("−20 %");
  await expect(card).toContainText("Nintendo eShop · hasta el domingo 29");
  expect(asked.eshop).toEqual(["70010000060676"]);
  await expect.poll(async () => (await storedWishes(page))[0].eshopNsuid).toBe("70010000060676");
  await notice.getByRole("link", { name: "Ver deseos" }).click();
  const item = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Hades II" });
  await expect(item).toContainText("−20 %");
  // Hasta cuándo, en la casilla del eShop.
  await expect(item.locator("[data-store='Nintendo eShop']")).toContainText("hasta el domingo 29");
  await expect(item).toContainText("23,99 €");
});

test("en el eShop se sabe qué es cada opción: su nombre en la ficha del juego o, sin él, lo que dice su código", () => {
  expect(["70010000096822", "70050000056808", "70070000016292"].map(eshopKind)).toEqual(["juego", "extra", "lote"]);
  const zelda = "The Legend of Zelda: Tears of the Kingdom – Nintendo Switch 2 Edition";
  const dance = "Just Dance: Decades of Hits - Nintendo Switch™ 2 Edition";
  const label = (nsuid: string, title: string, edition?: string) => eshopKindLabel({ nsuid, title, edition });
  // Con la ficha: su nombre, salvo si es la consola o el propio juego (eso no dice qué edición es).
  expect(label("70070000039431", dance, "Edición Deluxe")).toBe("Edición Deluxe");
  expect(label("70070000039437", dance, "Ultimate Edition")).toBe("Ultimate Edition");
  expect(label("70070000039425", dance, "Nintendo Switch 2")).toBe("Edición normal");
  expect(label("70050000078443", dance, "Paquete de mejora")).toBe("Solo la mejora, si ya tienes el de Switch");
  expect(label("70010000096822", zelda, "Nintendo Switch 2")).toBe("Juego completo");
  expect(label("70010000052340", "Just Dance®", "Just Dance®")).toBe("Juego completo");
  // Un juego suelto lleva el nombre de la ficha solo si es una edición (la prueba gratuita sale como «Just Dance®»).
  expect(label("70010000133702", "Experiencia gratuita de Just Dance", "Just Dance®")).toBe("Juego completo");
  expect(label("70010000000126", "Mario Kart 8 Deluxe", "Edición normal")).toBe("Edición normal");
  expect(label("70070000016292", "Mario Kart 8 Deluxe", "Mario Kart 8 Deluxe + Pase de pistas extras")).toBe("Mario Kart 8 Deluxe + Pase de pistas extras");
  // Sin ficha: lo que dice el código.
  expect(label("70010000096822", zelda)).toBe("Juego completo");
  expect(label("70050000056808", zelda)).toBe("Solo la mejora, si ya tienes el de Switch");
  expect(label("70050000012345", "Hades II: Pase de expansión")).toBe("Contenido extra");
  expect(label("70070000016292", "Mario Kart 8 Deluxe")).toBe("Lote");

  // A igual parecido: el juego, los lotes de más barato a más caro y la mejora; uno de título más lejano, después.
  const c = (nsuid: string, amount: number | null, title = dance) => ({ nsuid, title, platform: "Switch 2", amount });
  const ranked = rankEshopOptions(dance, [
    c("70050000078443", 0),
    c("70070000039425", 39.99),
    c("70070000039437", 69.99),
    c("70070000039431", 49.99),
    c("70010000133702", 0, "Experiencia gratuita de Just Dance - Nintendo Switch™ 2 Edition"),
    c("70010000000001", 59.99),
  ]);
  expect(ranked.map((x) => x.nsuid)).toEqual(["70010000000001", "70070000039425", "70070000039431", "70070000039437", "70050000078443", "70010000133702"]);
});

test("la ficha del juego en nintendo.es dice cómo se llama cada producto; solo se mira la de los juegos con varios", () => {
  const html = `<script>const na_nsuid_game_bundle = ["70070000039425"];
    const na_nsuid_releasedates = {"70050000078443": ["10-11-2026", "Juego de Nintendo Switch 2", "Paquete de mejora", "nintendoswitch2", "Upgrade pack"], "70070000039431": ["10-11-2026", "Juego de Nintendo Switch 2", "Edición Deluxe", "nintendoswitch2", "Deluxe Edition"]};
    const na_nsuid_trial_dates = {}</script>`;
  expect(parseEshopEditions(html)).toEqual({ "70050000078443": "Paquete de mejora", "70070000039431": "Edición Deluxe" });
  expect(parseEshopEditions("<html>sin nada</html>")).toEqual({});
  expect(parseEshopEditions("const na_nsuid_releasedates = {roto};")).toEqual({});

  const search = {
    response: {
      docs: [
        { title: "Just Dance: Decades of Hits - Nintendo Switch™ 2 Edition", system_names_txt: ["Nintendo Switch 2"], nsuid_txt: ["70050000078443", "70070000039425"], url: "/es-es/Juegos/Nintendo-Switch-2-Edition/Just-Dance-3241134.html" },
        // La misma mejora en la ficha de la prueba gratuita: sale una vez, con el primer título.
        { title: "Experiencia gratuita de Just Dance", system_names_txt: ["Nintendo Switch 2"], nsuid_txt: ["70010000133702", "70050000078443"], url: "https://otra.web/ficha.html" },
        { title: "Hades II", system_names_txt: ["Nintendo Switch 2"], nsuid_txt: ["70010000000001"], url: "/es-es/Juegos/Hades-II.html" },
      ],
    },
  };
  expect(parseEshopSearch(search, "Switch 2").map((c) => [c.nsuid, c.title])).toEqual([
    ["70050000078443", "Just Dance: Decades of Hits - Nintendo Switch™ 2 Edition"],
    ["70070000039425", "Just Dance: Decades of Hits - Nintendo Switch™ 2 Edition"],
    ["70010000133702", "Experiencia gratuita de Just Dance"],
    ["70010000000001", "Hades II"],
  ]);
  // Solo fichas de nintendo.es y de juegos con más de un producto.
  expect(eshopPages(search, "Switch 2")).toEqual(["/es-es/Juegos/Nintendo-Switch-2-Edition/Just-Dance-3241134.html"]);
});

test("si el eShop tiene varias opciones, el deseo queda por elegir y se elige viendo el precio de cada una", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T10:00:00"));
  await withWishes(page, [wish({ title: "Zelda TOTK Switch 2 Edition", platform: "Switch 2" })]);
  const asked = await fakeStores(
    page,
    [
      { nsuid: "70050000056808", title: "Zelda TOTK Switch 2 Edition", platform: "Switch 2", amount: 9.99 },
      { nsuid: "70010000096822", title: "Zelda TOTK Switch 2 Edition", platform: "Switch 2", amount: 79.99 },
    ],
    { "70010000096822": { amount: 79.99, regular: 79.99, until: null } },
  );
  await openApp(page, "/deseos");
  const item = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Zelda" });
  await item.getByRole("button", { name: /^Más acciones de/ }).click();
  await item.getByRole("button", { name: "Elegir en el eShop" }).click();
  const dialog = page.getByRole("dialog", { name: /eShop/ });
  // Dos con el mismo nombre: se distinguen por lo que son, y el juego completo va primero. (El precio lleva un espacio
  // que no se parte entre la cifra y el «€».)
  await expect(dialog.getByRole("list").getByRole("button")).toContainText([
    /Switch 2 · Juego completo · 79,99\s€/,
    /Switch 2 · Solo la mejora, si ya tienes el de Switch · 9,99\s€/,
  ]);
  await dialog.getByRole("button", { name: /79,99\s€/ }).click();
  await expect.poll(async () => (await storedWishes(page))[0].eshopNsuid).toBe("70010000096822");
  await expect(item).toContainText("79,99 €");
  await item.getByRole("button", { name: /^Más acciones de/ }).click();
  // Ya elegido, se puede cambiar.
  await expect(item.getByRole("button", { name: "Elegir en el eShop" })).toHaveCount(0);
  await expect(item.getByRole("button", { name: "Cambiar en el eShop" })).toBeVisible();
  expect(asked.eshop).toContain("70010000096822");
});

test("al mirar, el aviso dice qué deseos quedan por elegir en el eShop y qué tienda no ha respondido", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T10:00:00"));
  await withWishes(page, [wish({ title: "Haunted Paws", platform: "Switch 2" }), wish({ title: "Hades", platform: "PC", steamAppId: 1145360 })]);
  await fakeStores(
    page,
    [
      { nsuid: "70010000000002", title: "Haunted Paws Deluxe", platform: "Switch 2", amount: 19.99 },
      { nsuid: "70010000000003", title: "Haunted Paws Bundle", platform: "Switch 2", amount: 29.99 },
    ],
    {},
    { failed: ["steam"] },
  );
  await openApp(page, "/deseos");
  await page.getByRole("button", { name: "Mirar ahora" }).click();
  await expect(page.getByText("Por elegir en el eShop (en su «⋯»): «Haunted Paws». Steam no ha respondido: se volverá a intentar.")).toBeVisible();
});

test("«Mirar ahora» enlaza también los de PC con Steam, mira sus precios y dice cuándo se miraron", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T10:00:00"));
  await withWishes(page, [wish({ title: "Hades", platform: "PC", igdbId: 113112 })]);
  const asked = await fakeStores(page, [], {}, { steamLinks: { "113112": 1145360 }, steam: { "1145360": { amount: 6.12, regular: 24.5, until: null } } });
  await openApp(page, "/deseos");
  // Al abrir ya los mira (no estaban mirados): luego, a mano.
  const status = page.getByText(/^Precios del eShop, Steam, Epic, Ubisoft y EA:/);
  await expect(status).toContainText("hace un momento");
  await expect(page.getByRole("button", { name: "Buscar en las tiendas" })).toHaveCount(0);
  await page.getByRole("button", { name: "Mirar ahora" }).click();
  const item = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Hades" });
  await expect(item).toContainText("6,12 €");
  await expect(item).toContainText("−75 %");
  expect(asked.steam).toContain(1145360);
  expect((await storedWishes(page))[0].steamAppId).toBe(1145360);
});

test("un deseo de PC se enlaza con IsThereAnyDeal por su número de Steam y enseña la oferta de Epic", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T10:00:00"));
  await withWishes(page, [wish({ title: "Hades", platform: "PC", steamAppId: 1145360 }), wish({ title: "Rayman Legends", platform: "PC" })]);
  const asked = await fakeStores(
    page,
    [],
    {},
    {
      steam: { "1145360": { amount: 24.5, regular: 24.5, until: null } },
      // Hades, por su número de Steam (aunque por título saldría otro); Rayman Legends, sin número, por título.
      itadLinks: { steam: { "1145360": ITAD_HADES }, titles: { Hades: "018d937f-0000-7000-8000-000000000000", "Rayman Legends": "018d937e-fd30-70ab-baba-665d4b44339a" } },
      itad: { [ITAD_HADES]: { [EPIC]: { amount: 6.12, regular: 24.5, until: "2026-12-04T15:00:00Z" } } },
    },
  );
  await openApp(page, "/deseos");
  const item = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Hades" });
  await expect(item).toContainText("6,12 €");
  await expect(item).toContainText("−75 %");
  await expect(item).toContainText("Epic Games");
  expect(asked.itadLookup[0]).toEqual({ steam: [1145360], titles: ["Hades", "Rayman Legends"] });
  await expect.poll(async () => (await storedWishes(page)).map((w) => w.itadId)).toEqual([ITAD_HADES, "018d937e-fd30-70ab-baba-665d4b44339a"]);
  expect(asked.itad).toContain(ITAD_HADES);
  // Sin la mención al pie: la propietaria no la quiere.
  await expect(page.getByRole("link", { name: "IsThereAnyDeal" })).toHaveCount(0);
});

test("sin la clave de IsThereAnyDeal, al mirar los precios avisa de que Epic, Ubisoft y EA no se han mirado", async ({ page }) => {
  await withWishes(page, [wish({ title: "Hades", platform: "PC", steamAppId: 1145360 })]);
  await fakeStores(page, [], {}, { steam: { "1145360": { amount: 24.5, regular: 24.5, until: null } }, itadOff: true });
  await openApp(page, "/deseos");
  await page.getByRole("button", { name: "Mirar ahora" }).click();
  await expect(page.getByText("Epic, Ubisoft y EA no se han mirado: falta la clave de IsThereAnyDeal")).toBeVisible();
  // Steam sí se ha mirado, y nada más falla.
  await expect(page.getByText(/no ha respondido/)).toHaveCount(0);
  expect((await storedWishes(page))[0].itadId ?? null).toBeNull();
});

test("con varias ofertas, Inicio enseña un cartel por cada una, hasta tres, y dice cuántas más hay", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T10:00:00"));
  const offer = (title: string, amount: number, targetPrice: number | null = null) =>
    wish({ title, platform: "PS5", targetPrice, prices: [{ id: crypto.randomUUID(), amount, regular: 40, until: null, store: STEAM, date: "2026-11-27" }] });
  await withWishes(page, [offer("Celeste", 10, 12), offer("Tunic", 20), offer("Hades", 30), offer("Okami HD", 15)]);
  await fakeStores(page, [], {});
  await openApp(page, "/");
  const notice = page.getByRole("region", { name: "Ofertas en tu lista de deseos" });
  await expect(notice.getByText("¡Ofertas!", { exact: true })).toBeVisible();
  await expect(notice.getByRole("listitem")).toHaveCount(3);
  await expect(notice).toContainText("Y 1 más");
  // Con objetivo, lo dice: así se ve por qué sale.
  await expect(notice.getByRole("listitem").filter({ hasText: "Celeste" })).toContainText(/objetivo 12,00\s€/);
  await expect(notice.getByRole("link", { name: "Ver deseos" })).toBeVisible();
});

test("un deseo de PC escrito a mano se enlaza solo con Steam por su título, y sale su precio", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T10:00:00"));
  await withWishes(page, [wish({ title: "Hades II", platform: "PC" })]);
  const asked = await fakeStores(page, [], {}, {
    steamSearch: [
      { appId: 1145350, title: "Hades II", amount: 20.29 },
      { appId: 2950840, title: "Hades II Original Soundtrack", amount: 6.82 },
    ],
    steam: { "1145350": { amount: 20.29, regular: 28.99, until: null } },
  });
  await openApp(page, "/deseos");
  const item = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Hades II" });
  await expect(item).toContainText("20,29 €");
  await expect(item).toContainText("−30 %");
  expect(asked.steamSearch).toEqual(["Hades II"]);
  expect(asked.steam).toContain(1145350);
  await expect.poll(async () => (await storedWishes(page))[0].steamAppId).toBe(1145350);
  await item.getByRole("button", { name: /^Más acciones de/ }).click();
  await expect(item.getByRole("button", { name: "Elegir en Steam" })).toHaveCount(0);
  await expect(item.getByRole("button", { name: "Cambiar en Steam" })).toBeVisible();
});

test("si Steam no tiene un único juego con ese título, se elige viendo el precio de cada uno", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T10:00:00"));
  await withWishes(page, [wish({ title: "Hades Ultimate", platform: "PC" })]);
  const asked = await fakeStores(page, [], {}, {
    steamSearch: [
      { appId: 1145360, title: "Hades", amount: 6.12 },
      { appId: 1145350, title: "Hades II", amount: 20.29 },
      { appId: 7, title: "Hades Free Demo", amount: null },
    ],
    steam: { "1145360": { amount: 6.12, regular: 24.5, until: null } },
  });
  await openApp(page, "/deseos");
  const item = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Hades Ultimate" });
  await item.getByRole("button", { name: /^Más acciones de/ }).click();
  await item.getByRole("button", { name: "Elegir en Steam" }).click();
  const dialog = page.getByRole("dialog", { name: /Steam/ });
  await expect(dialog.getByRole("list").getByRole("button")).toContainText([/Hades\s*6,12\s€/, /Hades II\s*20,29\s€/, /Hades Free Demo\s*sin precio/]);
  // Si el título del deseo no es el de Steam, se puede buscar con otras palabras.
  await expect(dialog.getByRole("searchbox", { name: "Buscar en Steam" })).toHaveValue("Hades Ultimate");
  await dialog.getByRole("searchbox", { name: "Buscar en Steam" }).fill("Hades");
  await dialog.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect.poll(() => asked.steamSearch.at(-1)).toBe("Hades");
  await dialog.getByRole("button", { name: /^Hades\s*6,12/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(item).toContainText("6,12 €");
  await expect.poll(async () => (await storedWishes(page))[0].steamAppId).toBe(1145360);
  await item.getByRole("button", { name: /^Más acciones de/ }).click();
  await expect(item.getByRole("button", { name: "Elegir en Steam" })).toHaveCount(0);
  await expect(item.getByRole("button", { name: "Cambiar en Steam" })).toBeVisible();
  expect(asked.steam).toContain(1145360);
});

test("ya enlazado con Steam, se cambia de juego: se borran sus precios de antes, se enlaza otra vez IsThereAnyDeal y se puede deshacer", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T10:00:00"));
  const SOUNDTRACK_ITAD = "018d937f-0000-7000-8000-000000000002";
  await withWishes(page, [
    wish({
      title: "Hades II",
      platform: "PC",
      steamAppId: 2950840,
      itadId: SOUNDTRACK_ITAD,
      prices: [
        { id: "p1", amount: 6.82, regular: null, until: null, store: STEAM, date: "2026-11-20" },
        { id: "p2", amount: 4.99, regular: null, until: null, store: EPIC, date: "2026-11-20" },
        { id: "p3", amount: 18, regular: null, until: null, store: "Fnac", date: "2026-11-21" },
      ],
    }),
  ]);
  const asked = await fakeStores(page, [], {}, {
    steamSearch: [
      { appId: 1145350, title: "Hades II", amount: 20.29 },
      { appId: 2950840, title: "Hades II Original Soundtrack", amount: 6.82 },
    ],
    steam: { "1145350": { amount: 20.29, regular: 28.99, until: null } },
    itadLinks: { steam: { "1145350": ITAD_HADES } },
  });
  await openApp(page, "/deseos");
  const item = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Hades II" });
  await item.getByRole("button", { name: /^Más acciones de/ }).click();
  await expect(item.getByRole("button", { name: "Elegir en Steam" })).toHaveCount(0);
  await item.getByRole("button", { name: "Cambiar en Steam" }).click();
  const dialog = page.getByRole("dialog", { name: "Cambiar «Hades II» en Steam" });
  // El de ahora, marcado.
  const now = dialog.getByRole("button", { name: /Soundtrack/ });
  await expect(now).toHaveAttribute("aria-current", "true");
  await expect(now).toContainText("el que se vigila ahora");
  await dialog.getByRole("button", { name: /^Hades II\s*20,29/ }).click();
  await expect(dialog).toHaveCount(0);
  // Los de Steam y Epic eran de la banda sonora: fuera. Lo apuntado a mano en otra tienda se queda.
  await expect.poll(async () => (await storedWishes(page))[0].prices.map((p) => `${p.store} ${p.amount}`)).toEqual(["Fnac 18", "Steam 20.29"]);
  expect((await storedWishes(page))[0]).toMatchObject({ steamAppId: 1145350, itadId: ITAD_HADES });
  expect(asked.itadLookup).toContainEqual({ steam: [1145350], titles: [] });
  await expect(item).toContainText("20,29 €");

  // «Deshacer» lo deja como estaba, con sus precios.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(async () => (await storedWishes(page))[0].steamAppId).toBe(2950840);
  expect((await storedWishes(page))[0]).toMatchObject({ itadId: SOUNDTRACK_ITAD, prices: [{ id: "p1" }, { id: "p2" }, { id: "p3" }] });
});

test("ya enlazado con el eShop, se cambia de producto y los precios del anterior se borran", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T10:00:00"));
  await withWishes(page, [
    wish({
      title: "Zelda TOTK Switch 2 Edition",
      platform: "Switch 2",
      eshopNsuid: "70050000056808",
      prices: [{ id: "p1", amount: 9.99, regular: 9.99, until: null, store: ESHOP, date: "2026-11-20" }],
    }),
  ]);
  const asked = await fakeStores(
    page,
    [
      { nsuid: "70050000056808", title: "Zelda TOTK Switch 2 Edition", platform: "Switch 2", amount: 9.99 },
      { nsuid: "70010000096822", title: "Zelda TOTK Switch 2 Edition", platform: "Switch 2", amount: 79.99 },
    ],
    { "70010000096822": { amount: 69.99, regular: 79.99, until: UNTIL } },
  );
  await openApp(page, "/deseos");
  const item = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Zelda" });
  await item.getByRole("button", { name: /^Más acciones de/ }).click();
  await item.getByRole("button", { name: "Cambiar en el eShop" }).click();
  const dialog = page.getByRole("dialog", { name: "Cambiar «Zelda TOTK Switch 2 Edition» en el eShop" });
  await expect(dialog.getByRole("button", { name: /Solo la mejora/ })).toHaveAttribute("aria-current", "true");
  await dialog.getByRole("button", { name: /79,99\s€/ }).click();
  await expect.poll(async () => (await storedWishes(page))[0].prices.map((p) => `${p.store} ${p.amount}`)).toEqual([`${ESHOP} 69.99`]);
  expect((await storedWishes(page))[0].eshopNsuid).toBe("70010000096822");
  expect(asked.eshop).toContain("70010000096822");
});

test("el mínimo histórico de IsThereAnyDeal: solo Steam, Epic y Ubisoft, en euros, el más bajo de las tres", () => {
  const low = (shop: number, amount: number, timestamp: string, currency = "EUR") => ({ shop: { id: shop }, price: { amount, currency }, regular: { amount: 59.99, currency }, cut: 80, timestamp });
  expect(
    parseItadLows([
      { id: ITAD_HADES, lows: [low(61, 14.99, "2025-03-20T17:00:00+01:00"), low(16, 12, "2025-06-01T10:00:00+02:00"), low(35, 5, "2024-01-01T00:00:00Z")] },
      { id: "otro", lows: [low(61, 9.99, "2025-01-01T00:00:00Z", "USD")] },
      { id: "nada", lows: [] },
    ]),
  ).toEqual({ [ITAD_HADES]: { amount: 12, store: EPIC, date: "2025-06-01" } });
  expect(parseItadLows({ error: true })).toEqual({});
});

test("el mínimo de un deseo: el de IsThereAnyDeal o, sin él, el visto por la app (si lleva más de un día)", () => {
  const p = (amount: number, store: string | null, date: string, regular: number | null = null) => ({ id: crypto.randomUUID(), amount, regular, until: null, store, date });
  const pc = wish({ platform: "PC", prices: [p(30, STEAM, "2026-11-27")] });
  expect(historyLow(pc, { amount: 12, store: STEAM, date: "2025-03-20" })).toEqual({ amount: 12, store: STEAM, date: "2025-03-20", source: "itad", since: null });
  // Si la app vio menos que IsThereAnyDeal, manda lo visto.
  expect(historyLow(wish({ prices: [p(10, EPIC, "2026-11-20")] }), { amount: 12, store: STEAM, date: "2025-03-20" })).toMatchObject({ amount: 10, store: EPIC, source: "itad" });
  // El eShop: lo visto por la app desde el primer día; lo apuntado a mano en otra tienda no cuenta.
  const sw = wish({ prices: [p(39.99, ESHOP, "2026-11-20"), p(29.99, ESHOP, "2026-11-25"), p(9, "Amazon", "2026-11-21"), p(34.99, ESHOP, "2026-11-27")] });
  expect(historyLow(sw)).toEqual({ amount: 29.99, store: ESHOP, date: "2026-11-25", source: "app", since: "2026-11-20" });
  // Con un solo día visto, nada que decir.
  expect(historyLow(wish({ prices: [p(39.99, ESHOP, "2026-11-27")] }))).toBeNull();
  expect(historyLow(wish())).toBeNull();
});

test("en mínimo: la oferta de ahora iguala o baja el mínimo; sin oferta, no", () => {
  const now = new Date("2026-11-27T12:00:00Z");
  const p = (amount: number, date: string, regular: number | null = null, store = ESHOP) => ({ id: crypto.randomUUID(), amount, regular, until: "2026-12-10T00:00:00Z", store, date });
  const sw = wish({ prices: [p(39.99, "2026-11-20", 39.99), p(29.99, "2026-11-27", 39.99)] });
  expect(atHistoryLow(sw, historyLow(sw), now)).toBe(true);
  const worse = wish({ prices: [p(19.99, "2026-11-01", 39.99), p(29.99, "2026-11-27", 39.99)] });
  expect(atHistoryLow(worse, historyLow(worse), now)).toBe(false);
  const pc = wish({ platform: "PC", prices: [p(14.99, "2026-11-27", 59.99, STEAM)] });
  expect(atHistoryLow(pc, historyLow(pc, { amount: 14.99, store: STEAM, date: "2025-03-20" }), now)).toBe(true);
  expect(atHistoryLow(pc, historyLow(pc, { amount: 12, store: STEAM, date: "2025-03-20" }), now)).toBe(false);
  // Sin oferta (a precio normal), aunque sea el más bajo, no.
  const full = wish({ prices: [p(59.99, "2026-11-20", 59.99, STEAM), p(59.99, "2026-11-27", 59.99, STEAM)] });
  expect(atHistoryLow(full, historyLow(full, { amount: 59.99, store: STEAM, date: "2024-01-01" }), now)).toBe(false);
});

test("en Deseos sale el mínimo: el histórico en los de PC y el visto por la app en los de Switch", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T10:00:00"));
  const rec = (amount: number, date: string, regular: number) => ({ id: crypto.randomUUID(), amount, regular, until: null, store: ESHOP, date });
  await withWishes(page, [
    wish({ title: "Red Dead Redemption 2", platform: "PC", steamAppId: 1174180, itadId: ITAD_HADES }),
    wish({ title: "Hades II", platform: "Switch", eshopNsuid: "70010000060676", prices: [rec(29.99, "2026-11-10", 29.99), rec(24.99, "2026-11-20", 29.99), rec(27.99, "2026-11-25", 29.99)] }),
  ]);
  await fakeStores(page, [], {}, {
    steam: { "1174180": { amount: 59.99, regular: 59.99, until: null } },
    lows: { [ITAD_HADES]: { amount: 12, store: STEAM, date: "2025-03-20" } },
  });
  await openApp(page, "/deseos");
  await page.getByRole("button", { name: "Mirar ahora" }).click();
  const list = page.getByRole("region", { name: "Deseos" });
  const rdr = list.getByRole("listitem").filter({ hasText: "Red Dead" });
  await expect(rdr).toContainText("mínimo 12,00 €");
  await expect(rdr).toContainText("normal 59,99 €");
  await expect(rdr.getByRole("img", { name: /mínimo histórico, 12,00 € en Steam \(20 mar 2025\)/ })).toBeVisible();
  const hades = list.getByRole("listitem").filter({ hasText: "Hades II" });
  await expect(hades).toContainText("mín. visto 24,99 €");
  await expect(hades).toContainText("normal 29,99 €");
  await expect(hades.getByRole("img", { name: /mínimo visto, 24,99 € en el eShop \(desde 10 nov 2026\)/ })).toBeVisible();
});

test("si la oferta de ahora es el mínimo histórico, lo dice bien claro", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T10:00:00"));
  await withWishes(page, [wish({ title: "Red Dead Redemption 2", platform: "PC", steamAppId: 1174180, itadId: ITAD_HADES })]);
  await fakeStores(page, [], {}, {
    steam: { "1174180": { amount: 12, regular: 59.99, until: null } },
    lows: { [ITAD_HADES]: { amount: 12, store: STEAM, date: "2025-03-20" } },
  });
  await openApp(page, "/deseos");
  await page.getByRole("button", { name: "Mirar ahora" }).click();
  const item = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Red Dead" });
  await expect(item).toContainText("¡en su mínimo!");
  await expect(item).not.toContainText("mínimo 12,00 €");
});

test("la barra de precio: el de ahora entre el mínimo y el normal; sin mínimo, o si el normal no lo pasa, no hay barra", () => {
  const now = new Date("2026-11-27T12:00:00Z");
  const p = (amount: number, regular: number | null, store: string) => ({ id: crypto.randomUUID(), amount, regular, until: null, store, date: "2026-11-27" });
  const pc = wish({ platform: "PC", prices: [p(19.99, 29.99, EPIC), p(19.99, 29.99, STEAM)] });
  const low = historyLow(pc, { amount: 11.99, store: EPIC, date: "2026-09-17" });
  const gauge = priceGauge(pc, low, now)!;
  expect(gauge).toMatchObject({ amount: 19.99, regular: 29.99 });
  expect(gauge.position).toBeCloseTo(8 / 18);
  expect(priceGauge(pc, null, now)).toBeNull();
  const flat = wish({ platform: "PC", prices: [p(11.99, null, STEAM)] });
  expect(priceGauge(flat, historyLow(flat, { amount: 11.99, store: STEAM, date: "2026-09-17" }), now)).toBeNull();
});
