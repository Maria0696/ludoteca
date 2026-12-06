import { expect, test } from "@playwright/test";
import type { PriceRecord, WishItem } from "../../src/lib/model";
import { isGoneStatus, notificationFor, planAlerts } from "../../src/lib/offer-push";
import { EPIC, ESHOP, STEAM, UBISOFT } from "../../src/lib/price-watch";
import { bellState, pushStatusFrom } from "../../src/lib/push-client";
import { openApp, seedDemo } from "./helpers";

/* Notificaciones de ofertas: la tarea de GitHub mira los precios dos veces al día y avisa al móvil. */

const stamp = "2026-11-27T10:00:00.000Z";
const now = new Date(stamp);
const today = "2026-11-27";
const NSUID = "70010000063715";
const APP = 1145350;
let n = 0;
const id = () => `p${++n}`;

const wish = (patch: Partial<WishItem> = {}): WishItem => ({
  id: crypto.randomUUID(),
  title: "Hades II",
  coverUrl: null,
  igdbId: null,
  platform: "Switch",
  priority: "media",
  targetPrice: 22,
  notes: null,
  genres: [],
  prices: [],
  eshopNsuid: NSUID,
  createdAt: stamp,
  updatedAt: stamp,
  ...patch,
});
const seen = (amount: number, patch: Partial<PriceRecord> = {}): PriceRecord => ({
  id: id(),
  amount,
  regular: 24.99,
  until: "2026-11-29T22:59:59Z",
  store: ESHOP,
  date: "2026-11-26",
  ...patch,
});
const eshop = (amount: number, until: string | null = "2026-11-29T22:59:59Z", regular = 24.99) => ({ eshop: { [NSUID]: { amount, regular, until } } });

test("planAlerts: avisa solo de los precios nuevos por debajo del objetivo o en él", () => {
  const w = wish();
  const below = planAlerts([w], eshop(19.99), today, id);
  expect(below.changes).toHaveLength(1);
  expect(below.changes[0].id).toBe(w.id);
  expect(below.changes[0].prices).toHaveLength(1);
  expect(below.notify).toHaveLength(1);
  expect(below.notify[0].record).toMatchObject({ amount: 19.99, store: ESHOP });

  expect(planAlerts([w], eshop(22), today, id).notify).toHaveLength(1);

  const above = planAlerts([w], eshop(22.5), today, id);
  expect(above.changes).toHaveLength(1);
  expect(above.notify).toHaveLength(0);

  const noTarget = planAlerts([wish({ targetPrice: null })], eshop(9.99), today, id);
  expect(noTarget.changes).toHaveLength(1);
  expect(noTarget.notify).toHaveLength(0);
});

test("planAlerts: alargar la oferta no repite el aviso; abaratarla más, sí", () => {
  const w = wish({ prices: [seen(19.99)] });
  const longer = planAlerts([w], eshop(19.99, "2026-12-06T22:59:59Z"), today, id);
  expect(longer.changes).toHaveLength(1);
  expect(longer.notify).toHaveLength(0);

  expect(planAlerts([w], eshop(14.99), today, id).notify).toHaveLength(1);
  // Se acabó la oferta (vuelve a 29,99) y otra vez rebajado: aviso nuevo.
  const back = wish({ prices: [seen(19.99, { date: "2026-11-20" }), seen(29.99, { regular: 29.99, until: null, date: "2026-11-24" })] });
  expect(planAlerts([back], eshop(19.99), today, id).notify).toHaveLength(1);
  // Sin cambios: ni precio nuevo ni aviso.
  const same = planAlerts([w], eshop(19.99), today, id);
  expect(same.changes).toHaveLength(0);
  expect(same.notify).toHaveLength(0);
});

test("planAlerts: si una tienda no responde, no se toca lo suyo", () => {
  const w = wish({ steamAppId: APP, prices: [seen(29.99, { regular: 29.99, until: null })] });
  const res = planAlerts([w], { steam: { [String(APP)]: { amount: 9.99, regular: 19.99, until: null } } }, today, id);
  expect(res.changes).toHaveLength(1);
  const added = res.changes[0].prices.slice(w.prices.length);
  expect(added).toHaveLength(1);
  expect(added[0].store).toBe(STEAM);
  expect(res.changes[0].prices.slice(0, w.prices.length)).toEqual(w.prices);
  expect(res.notify).toHaveLength(1);
  expect(res.notify[0].record.store).toBe(STEAM);
});

test("planAlerts: un deseo con las dos tiendas por debajo se avisa una vez, con la más barata", () => {
  const w = wish({ steamAppId: APP });
  const res = planAlerts([w], { ...eshop(19.99), steam: { [String(APP)]: { amount: 14.99, regular: 29.99, until: null } } }, today, id);
  expect(res.changes[0].prices).toHaveLength(2);
  expect(res.notify).toHaveLength(1);
  expect(res.notify[0].record).toMatchObject({ store: STEAM, amount: 14.99 });
});

test("planAlerts: un deseo de PC enlazado con IsThereAnyDeal avisa con la más barata de Epic y Ubisoft", () => {
  const ITAD = "018d937f-33f0-7200-80fc-87f769196c84";
  const w = wish({ platform: "PC", eshopNsuid: null, itadId: ITAD });
  const res = planAlerts(
    [w],
    { itad: { [ITAD]: { [EPIC]: { amount: 12.49, regular: 24.99, until: "2026-12-04T16:00:00Z" }, [UBISOFT]: { amount: 19.99, regular: 24.99, until: null } } } },
    today,
    id,
  );
  expect(res.changes[0].prices.map((p) => p.store)).toEqual([EPIC, UBISOFT]);
  expect(res.notify).toHaveLength(1);
  expect(res.notify[0].record).toMatchObject({ store: EPIC, amount: 12.49, until: "2026-12-04T16:00:00Z" });
  expect(notificationFor(res.notify, now)!.title).toMatch(/^Hades II: 12,49\s€ en Epic Games$/);
  // Si IsThereAnyDeal no respondió (no viene `itad`), no se apunta nada.
  expect(planAlerts([w], {}, today, id).changes).toHaveLength(0);
});

test("notificationFor: uno, con su tienda, su descuento y hasta cuándo", () => {
  const w = wish();
  const one = notificationFor([{ wish: w, record: seen(19.99) }], now)!;
  expect(one.title).toMatch(/^Hades II: 19,99\s€ en el eShop$/);
  expect(one.body).toMatch(/^Por debajo de tu objetivo \(22,00\s€\) · −20 %, hasta el domingo 29$/);
  expect(one.url).toBe("/deseos");

  expect(notificationFor([{ wish: w, record: seen(22) }], now)!.body).toMatch(/^En tu objetivo \(22,00\s€\)/);

  const steam = notificationFor([{ wish: w, record: seen(9.99, { store: STEAM, regular: 19.99, until: null }) }], now)!;
  expect(steam.title).toMatch(/en Steam$/);
  expect(steam.body).toMatch(/^Por debajo de tu objetivo \(22,00\s€\) · −50 %$/);

  const full = notificationFor([{ wish: w, record: seen(19.99, { regular: 19.99, until: null }) }], now)!;
  expect(full.body).toMatch(/^Por debajo de tu objetivo \(22,00\s€\)$/);
});

test("notificationFor: varios, en una sola", () => {
  const item = (title: string) => ({ wish: wish({ title }), record: seen(9.99) });
  const three = notificationFor([item("Hades II"), item("Celeste"), item("Hollow Knight")], now)!;
  expect(three.title).toBe("3 deseos han bajado de tu objetivo");
  expect(three.body).toBe("Hades II, Celeste y Hollow Knight");
  expect(three.url).toBe("/deseos");
  expect(notificationFor([item("Hades II"), item("Celeste")], now)!.body).toBe("Hades II y Celeste");
  expect(notificationFor([], now)).toBeNull();
});

test("una suscripción caducada se quita; con otros errores, no", () => {
  expect(isGoneStatus(404)).toBe(true);
  expect(isGoneStatus(410)).toBe(true);
  for (const s of [500, 429, 0]) expect(isGoneStatus(s)).toBe(false);
});

test("en modo local no hay avisos que mandar", async ({ request }) => {
  for (const url of ["/api/avisos-ofertas", "/api/avisos-ofertas/prueba"]) {
    const res = await request.post(url, { headers: { Authorization: `Bearer ${"a".repeat(64)}` }, data: { endpoint: "https://example.com/x" } });
    expect(res.status(), url).toBe(404);
    expect(await res.json()).toMatchObject({ ok: false });
  }
});

test("en el iPhone, fuera de la app instalada, se pide abrirla desde su icono", () => {
  const env = { supported: true, ios: false, standalone: false, permission: "default" as NotificationPermission, subscribed: false };
  expect(pushStatusFrom({ ...env, supported: false, ios: true })).toBe("ios-browser");
  expect(pushStatusFrom({ ...env, ios: true, standalone: true })).toBe("off");
  expect(pushStatusFrom({ ...env, ios: true, standalone: true, permission: "granted", subscribed: true })).toBe("on");
  // Bloqueados en los ajustes: aunque quede una suscripción vieja, no llegarán.
  expect(pushStatusFrom({ ...env, permission: "denied", subscribed: true })).toBe("denied");
  expect(pushStatusFrom({ ...env, supported: false })).toBe("unsupported");
  expect(pushStatusFrom(env)).toBe("off");
});

test("la campana de Deseos dice si los avisos están activados y, si no se puede, por qué", () => {
  expect(bellState("off")).toEqual({ pressed: false, label: "Avisos: no", hint: null });
  expect(bellState("on")).toEqual({ pressed: true, label: "Avisos: sí", hint: null });
  expect(bellState("ios-browser")).toEqual({
    pressed: false,
    label: "Avisos: no",
    hint: "Para recibir avisos de ofertas, abre la app desde su icono en la pantalla de inicio.",
  });
  expect(bellState("denied").hint).toBe("Los avisos están bloqueados: permite las notificaciones de la Ludoteca en los ajustes del navegador o del móvil.");
  expect(bellState("unsupported").hint).toBe("Este navegador no puede recibir avisos de ofertas.");
});

test("en modo local, Deseos no ofrece avisos, y los precios se miran con un botón de icono", async ({ page }) => {
  await seedDemo(page);
  await openApp(page, "/deseos");
  await expect(page.getByText("Precios del eShop, Steam, Epic, Ubisoft y EA")).toBeVisible();
  await expect(page.getByText("Avisos de ofertas")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Avisos/ })).toHaveCount(0);
  // Sin enlaces subrayados en la cabecera: «Mirar ahora» es un botón callado con su icono.
  const look = page.getByRole("button", { name: "Mirar ahora" });
  await expect(look).toHaveClass(/(^|\s)btn(\s|$)/);
  await expect(page.locator("header .link-btn")).toHaveCount(0);
});
