import { type Page, expect, test } from "@playwright/test";
import { formatMoney } from "../../src/lib/format";
import { addDays, historySeries, historySummary, historyWindow, priceOn, segments } from "../../src/lib/price-history";
import { EPIC, ESHOP, STEAM } from "../../src/lib/price-watch";
import { type WishItem, createGame } from "../../src/lib/model";
import { fetchItadHistory, itadSince, parseItadHistory } from "../../src/lib/store-prices";
import { openApp } from "./helpers";

/* La gráfica de «Precios registrados»: el historial de IsThereAnyDeal junto a lo apuntado, una gráfica por tienda. */

const stamp = "2026-11-27T10:00:00.000Z";
const wish = (patch: Partial<WishItem> = {}): WishItem => ({
  id: crypto.randomUUID(),
  title: "Cyberpunk 2077",
  coverUrl: null,
  igdbId: null,
  platform: "PC",
  priority: "media",
  targetPrice: null,
  notes: null,
  genres: [],
  prices: [],
  createdAt: stamp,
  updatedAt: stamp,
  ...patch,
});
const ITAD_ID = "018d937f-33f0-7200-80fc-87f769196c84";

test("del historial de IsThereAnyDeal: Steam, Epic y Ubisoft en euros, por orden y con el día de España", () => {
  const deal = (amount: number, currency = "EUR") => ({ price: { amount, currency }, regular: { amount: 59.99, currency }, cut: 0 });
  expect(
    parseItadHistory([
      { timestamp: "2026-07-09T17:00:00+00:00", shop: { id: 61, name: "Steam" }, deal: deal(59.99) },
      // A las 23:30 en UTC ya es el día siguiente en España.
      { timestamp: "2026-06-24T23:30:00+00:00", shop: { id: 61, name: "Steam" }, deal: deal(23.99) },
      { timestamp: "2026-02-10T17:00:00+00:00", shop: { id: 16, name: "Epic Game Store" }, deal: deal(29.99) },
      // Otra tienda, otra moneda o sin precio (dejó de venderse): fuera.
      { timestamp: "2026-03-01T10:00:00+00:00", shop: { id: 35, name: "GOG" }, deal: deal(9.99) },
      { timestamp: "2026-03-01T10:00:00+00:00", shop: { id: 62, name: "Ubisoft Store" }, deal: deal(49.99, "USD") },
      { timestamp: "2026-04-01T10:00:00+00:00", shop: { id: 62, name: "Ubisoft Store" }, deal: null },
      { timestamp: "no es una fecha", shop: { id: 61 }, deal: deal(1) },
    ]),
  ).toEqual({
    [EPIC]: [{ date: "2026-02-10", amount: 29.99 }],
    [STEAM]: [
      { date: "2026-06-25", amount: 23.99 },
      { date: "2026-07-09", amount: 59.99 },
    ],
  });
  expect(parseItadHistory(null)).toEqual({});
});

test("las series juntan IsThereAnyDeal y lo apuntado: sin repetir, con el fin de cada oferta y en el mismo orden", () => {
  const today = "2026-12-04";
  const series = historySeries(
    {
      prices: [
        // Igual que lo que ya sabe IsThereAnyDeal: no es un cambio.
        { id: "a", amount: 29.99, regular: 59.99, until: null, store: STEAM, date: "2026-11-27" },
        // Una oferta del eShop que acabó el 29 nov a medianoche: desde el 30, su precio normal.
        { id: "b", amount: 15.99, regular: 19.99, until: "2026-11-29T22:59:59Z", store: ESHOP, date: "2026-11-20" },
        // Una oferta de Epic que acaba, pero antes se apuntó otro precio: manda lo apuntado.
        { id: "c", amount: 35.99, regular: 59.99, until: "2026-12-10T22:59:59Z", store: EPIC, date: "2026-11-01" },
        { id: "d", amount: 29.99, regular: 59.99, until: "2026-12-20T22:59:59Z", store: EPIC, date: "2026-11-27" },
        // A mano, en una tienda que no se vigila; dos el mismo día: vale el último.
        { id: "e", amount: 39.99, store: "Game", date: "2026-10-01" },
        { id: "f", amount: 34.99, store: "Game", date: "2026-10-01" },
        { id: "g", amount: 9.99, store: null, date: "2026-09-01" },
      ],
    },
    { [STEAM]: [{ date: "2026-06-25", amount: 23.99 }, { date: "2026-07-09", amount: 59.99 }, { date: "2026-11-27", amount: 29.99 }] },
    today,
  );
  expect(series.map((s) => s.store)).toEqual([STEAM, EPIC, ESHOP, "Game", "Sin tienda"]);
  expect(series[0].points).toEqual([
    { date: "2026-06-25", amount: 23.99 },
    { date: "2026-07-09", amount: 59.99 },
    { date: "2026-11-27", amount: 29.99 },
  ]);
  expect(series[1].points).toEqual([
    { date: "2026-11-01", amount: 35.99 },
    { date: "2026-11-27", amount: 29.99 },
  ]);
  expect(series[2].points).toEqual([
    { date: "2026-11-20", amount: 15.99 },
    { date: "2026-11-30", amount: 19.99 },
  ]);
  expect(series[3].points).toEqual([{ date: "2026-10-01", amount: 34.99 }]);

  // El precio de cada día y los tramos del periodo (empiezan con el precio que ya tenía).
  expect(priceOn(series[0].points, "2026-07-01")).toBe(23.99);
  expect(priceOn(series[0].points, "2026-01-01")).toBeNull();
  expect(segments(series[0].points, "2026-07-01", today)).toEqual([
    { start: "2026-07-01", end: "2026-07-09", amount: 23.99 },
    { start: "2026-07-09", end: "2026-11-27", amount: 59.99 },
    { start: "2026-11-27", end: today, amount: 29.99 },
  ]);
  expect(historySummary(series.slice(0, 2), "2026-07-01", today)).toEqual({ now: 29.99, low: { amount: 23.99, store: STEAM, date: "2026-07-01" } });
});

test("el periodo: con más de 100 días se elige 3 meses o 1 año; si no, todo lo visto y al menos una semana", () => {
  const today = "2026-12-04";
  const long = [{ store: STEAM, points: [{ date: "2025-01-01", amount: 59.99 }] }];
  expect(historyWindow(long, today, "1a")).toEqual({ from: addDays(today, -365), long: true });
  expect(historyWindow(long, today, "3m")).toEqual({ from: addDays(today, -91), long: true });
  expect(historyWindow([{ store: ESHOP, points: [{ date: "2026-11-27", amount: 19.99 }] }], today, "1a")).toEqual({ from: "2026-11-27", long: false });
  expect(historyWindow([{ store: ESHOP, points: [{ date: "2026-12-03", amount: 19.99 }] }], today, "1a")).toEqual({ from: "2026-11-28", long: false });
  expect(historyWindow([], today, "1a")).toBeNull();
});

/** Estos deseos, escritos en el navegador antes de abrir la app; las tiendas de verdad no se tocan. */
async function withWishes(page: Page, wishes: WishItem[]) {
  await page.route("**/api/precios", (route) => route.fulfill({ json: { ok: false, reason: "prueba", message: "Sin tiendas en las pruebas." } }));
  await page.goto("/offline.html");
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

const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date());
const shortDate = (day: string) => {
  const [, m, d] = day.split("-");
  return `${Number(d)} ${["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][Number(m) - 1]}`;
};

async function openHistory(page: Page, title: string) {
  const item = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: title });
  await item.getByRole("button", { name: /^Más acciones de/ }).click();
  await item.getByRole("button", { name: `Precios registrados de ${title}` }).click();
  return page.getByRole("dialog", { name: `Precios registrados de «${title}»` });
}

test("en un deseo de PC, la gráfica trae el historial de IsThereAnyDeal: una por tienda, con el periodo y el precio de cada día", async ({ page }) => {
  const t = today();
  const lowDay = addDays(t, -200);
  await withWishes(page, [
    wish({ itadId: ITAD_ID, targetPrice: 25, prices: [{ id: "p1", amount: 29.99, regular: 59.99, until: null, store: STEAM, date: addDays(t, -3) }] }),
  ]);
  const asked: unknown[] = [];
  await page.route("**/api/precios/historial", (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        ok: true,
        history: {
          [STEAM]: [
            { date: addDays(t, -500), amount: 59.99 },
            { date: lowDay, amount: 23.99 },
            { date: addDays(t, -186), amount: 59.99 },
            { date: addDays(t, -3), amount: 29.99 },
          ],
          [EPIC]: [
            { date: addDays(t, -500), amount: 59.99 },
            { date: addDays(t, -60), amount: 35.99 },
            { date: addDays(t, -50), amount: 59.99 },
          ],
        },
      },
    });
  });
  await openApp(page, "/deseos");
  const dialog = await openHistory(page, "Cyberpunk 2077");
  await expect.poll(() => asked).toEqual([{ itadId: ITAD_ID }]);
  await expect(dialog.getByText(/^Hoy/)).toHaveText(`Hoy ${formatMoney(29.99)} · lo más bajo en un año: ${formatMoney(23.99)} (Steam, ${shortDate(lowDay)})`);
  const steam = dialog.getByRole("img", { name: /^Steam:/ });
  const epic = dialog.getByRole("img", { name: /^Epic Games:/ });
  await expect(steam).toHaveAccessibleName(new RegExp(`hoy ${formatMoney(29.99)}; lo más bajo, ${formatMoney(23.99)}`));
  await expect(epic).toBeVisible();
  // Una encima de otra, con el mismo ancho (el mismo calendario); medidas cuando el diálogo ha acabado de abrirse.
  await expect(async () => {
    const [a, b] = [(await steam.boundingBox())!, (await epic.boundingBox())!];
    expect(b.y).toBeGreaterThan(a.y + a.height - 1);
    expect(Math.abs(a.width - b.width)).toBeLessThan(1);
    expect(Math.abs(a.x - b.x)).toBeLessThan(1);
  }).toPass();

  // En 3 meses, la rebaja de hace 200 días ya no está.
  await dialog.getByRole("button", { name: "3 meses" }).click();
  await expect(dialog.getByRole("button", { name: "3 meses" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByText(/^Hoy/)).toContainText(`lo más bajo en 3 meses: ${formatMoney(29.99)}`);

  // Al pasar por encima (o con las flechas), el precio de ese día.
  await epic.hover({ position: { x: 5, y: 40 } });
  await expect(dialog.getByRole("status")).toContainText(formatMoney(59.99));
  await expect(dialog.getByRole("status")).toContainText("Epic Games");
  await page.mouse.move(0, 0);
  await steam.focus();
  await expect(dialog.getByRole("status")).toContainText(formatMoney(29.99));
  // Hacia atrás, de cambio en cambio: el día que bajó (29,99) y, antes, el principio del periodo (59,99).
  await page.keyboard.press("ArrowLeft");
  await expect(dialog.getByRole("status")).toContainText(formatMoney(29.99));
  await page.keyboard.press("ArrowLeft");
  await expect(dialog.getByRole("status")).toContainText(formatMoney(59.99));

  // La lista de siempre sigue debajo.
  await expect(dialog.getByText("Apuntados por la app y a mano")).toBeVisible();
  await expect(dialog.getByRole("listitem")).toHaveCount(1);
});

test("en un deseo del eShop, la gráfica es lo apuntado (sin periodo ni IsThereAnyDeal), y se ve sin lo que se quita", async ({ page }) => {
  const t = today();
  await withWishes(page, [
    wish({
      title: "Hollow Knight: Silksong",
      platform: "Switch",
      prices: [
        { id: "e1", amount: 19.99, regular: 19.99, until: null, store: ESHOP, date: addDays(t, -7) },
        { id: "e2", amount: 15.99, regular: 19.99, until: null, store: ESHOP, date: addDays(t, -2) },
        { id: "m1", amount: 17.5, store: "Game", date: addDays(t, -4) },
      ],
    }),
  ]);
  let asked = 0;
  await page.route("**/api/precios/historial", (route) => {
    asked++;
    return route.fulfill({ json: { ok: false } });
  });
  await openApp(page, "/deseos");
  const dialog = await openHistory(page, "Hollow Knight: Silksong");
  await expect(dialog.getByRole("img", { name: /^Nintendo eShop:/ })).toBeVisible();
  await expect(dialog.getByRole("img", { name: /^Game:/ })).toBeVisible();
  await expect(dialog.getByText(/^Hoy/)).toHaveText(`Hoy ${formatMoney(15.99)} · lo más bajo visto: ${formatMoney(15.99)} (eShop, ${shortDate(addDays(t, -2))})`);
  await expect(dialog.getByRole("group", { name: "Periodo" })).toHaveCount(0);
  // Al quitar el precio a mano, su gráfica se va.
  await dialog.getByRole("button", { name: /^Quitar el precio de 17,50\s€/ }).click();
  await expect(dialog.getByRole("img", { name: /^Game:/ })).toHaveCount(0);
  expect(asked).toBe(0);
});

test("si de ninguna tienda se sabe nada antes de hoy, no hay gráfica (solo la lista)", async ({ page }) => {
  const t = today();
  await withWishes(page, [
    wish({
      title: "Rayman",
      itadId: ITAD_ID,
      prices: [
        { id: "s", amount: 19.99, regular: 19.99, until: null, store: STEAM, date: t },
        { id: "e", amount: 19.99, regular: 19.99, until: null, store: EPIC, date: t },
      ],
    }),
  ]);
  // IsThereAnyDeal no contesta: solo queda lo de hoy.
  await page.route("**/api/precios/historial", (route) => route.fulfill({ status: 502, json: { ok: false, reason: "sin-respuesta", message: "No." } }));
  await openApp(page, "/deseos");
  const dialog = await openHistory(page, "Rayman");
  await expect(dialog.getByRole("listitem")).toHaveCount(2);
  await expect(dialog.getByRole("img")).toHaveCount(0);
  await expect(dialog.getByText(/^Hoy/)).toHaveCount(0);
});

test("a IsThereAnyDeal se le pide el historial desde una fecha sin milésimas y con «+00:00» (con «.123Z» contesta 400)", () => {
  expect(itadSince(new Date("2024-12-04T19:20:05.123Z"))).toBe("2024-12-04T19:20:05+00:00");
  expect(new URLSearchParams({ since: itadSince(new Date("2024-12-04T19:20:05.000Z")) }).toString()).toBe("since=2024-12-04T19%3A20%3A05%2B00%3A00");
});

test("si IsThereAnyDeal no acepta la fecha, se le vuelve a pedir sin ella (sus últimos 3 meses)", async () => {
  const asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    if (url.includes("since=")) return new Response(JSON.stringify({ status_code: 400, reason_phrase: "Invalid 'since' format" }), { status: 400 });
    return new Response(JSON.stringify([{ timestamp: "2026-11-27T10:00:00+00:00", shop: { id: 61 }, deal: { price: { amount: 29.99, currency: "EUR" } } }]));
  }) as typeof fetch;
  try {
    expect(await fetchItadHistory(ITAD_ID, new Date("2024-12-04T00:00:00Z"), "clave")).toEqual({ [STEAM]: [{ date: "2026-11-27", amount: 29.99 }] });
  } finally {
    globalThis.fetch = real;
  }
  expect(asked).toHaveLength(2);
  expect(asked[0]).toContain("since=2024-12-04T00%3A00%3A00%2B00%3A00");
  expect(asked[1]).not.toContain("since=");
  expect(asked[1]).toContain("shops=16%2C52%2C61%2C62");
});
