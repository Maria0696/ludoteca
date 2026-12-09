import { type Page, expect, test } from "@playwright/test";
import { type Copy, type Game, type WishItem, createCopy, createGame } from "../../src/lib/model";
import { historyLow, newPriceRecords, storePrices, visiblePrices } from "../../src/lib/price-watch";
import { sameStore, storeWhere, storesToLook } from "../../src/lib/store-links";
import { isWishedPlatform, platformWish, wishedPlatforms } from "../../src/lib/wish-groups";
import { openApp } from "./helpers";

/* La lista de deseos: un mismo juego deseado en varias plataformas sale en una sola tarjeta, con una fila por plataforma. */

const stamp = "2026-11-27T10:00:00.000Z";
const wish = (patch: Partial<WishItem>): WishItem => ({
  id: crypto.randomUUID(),
  title: "",
  coverUrl: null,
  igdbId: null,
  platform: null,
  priority: "media",
  targetPrice: null,
  notes: null,
  genres: [],
  prices: [],
  createdAt: stamp,
  updatedAt: stamp,
  ...patch,
});

/** Una biblioteca con un juego (o estos juegos y copias) y estos deseos, escrita directamente en el navegador. */
async function withWishes(page: Page, wishes: WishItem[], own: { games: Game[]; copies: Copy[] } = { games: [createGame({ title: "Tunic" })], copies: [] }) {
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
    { games: own.games, copies: own.copies, wishlist: wishes, extras: [], wraps: [], format: 2 },
  );
}

/** Las tarjetas de la lista (sin contar las filas de dentro). */
const cards = (page: Page) => page.locator("section[aria-label='Deseos'] > ul > li");

test("un juego deseado en varias plataformas sale en una sola tarjeta, con una fila por plataforma y su precio", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-27T12:00:00"));
  await withWishes(page, [
    wish({ title: "007 First Light", platform: "PS5", igdbId: 999 }),
    // Mismo juego (mismo de IGDB) aunque el título se escriba distinto.
    wish({ title: "007: First Light", platform: "PC", igdbId: 999, prices: [{ id: "p", amount: 34.99, regular: 69.98, until: null, store: "Steam", date: "2026-11-27" }] }),
    wish({ title: "Hades II", platform: "Switch" }),
  ]);
  await openApp(page, "/deseos");
  // La cabecera cuenta juegos, no entradas.
  await expect(page.getByText("2 juegos", { exact: true })).toBeVisible();
  await expect(cards(page)).toHaveCount(2);

  const card = cards(page).filter({ hasText: "First Light" });
  const rows = card.getByRole("list", { name: "Plataformas de 007 First Light" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "PC" })).toContainText("34,99");
  await expect(rows.filter({ hasText: "PC" })).toContainText("−50 %");
  // Sin precio en PS5: en vez de «sin precio visto», la casilla para ir a mirarlo a la PlayStation Store.
  await expect(rows.filter({ hasText: "PS5" }).getByRole("link", { name: /^Mirar el precio de .* en la PlayStation Store$/ })).toBeVisible();
  // Cada plataforma, con sus botones.
  await expect(card.getByRole("button", { name: "Ya lo tengo" })).toHaveCount(2);
  await expect(card.getByRole("button", { name: /^Más acciones de/ })).toHaveCount(2);

  // Con el filtro de plataforma, solo la fila de esa plataforma.
  await page.getByRole("combobox").filter({ hasText: "Todas las plataformas" }).selectOption("PC");
  await expect(cards(page)).toHaveCount(1);
  await expect(card.getByRole("button", { name: "Ya lo tengo" })).toHaveCount(1);
  await page.getByRole("combobox").filter({ hasText: "PC" }).first().selectOption("");

  // Si queda una sola plataforma, la tarjeta vuelve a ser la de siempre.
  await card.getByRole("button", { name: "Más acciones de 007 First Light (PS5)" }).click();
  await card.getByRole("button", { name: "Quitar 007 First Light (PS5) de la lista" }).click();
  await expect(card.getByRole("list", { name: /^Plataformas de/ })).toHaveCount(0);
  await expect(card).toContainText("34,99");
});

test("otra plataforma de un deseo copia título, carátula, IGDB, géneros y prioridad; no notas, precios ni tiendas", () => {
  const ps5 = wish({
    title: "God of War Laufey", platform: "PS5", priority: "alta", notes: "edición física",
    prices: [{ id: "p", amount: 79.99, regular: null, until: null, store: "Game", date: "2026-12-04" }], eshopNsuid: null,
  });
  const sw = wish({ title: "God of War: Laufey", platform: "Switch", igdbId: 77, coverUrl: "c.jpg", genres: ["Acción"], steamAppId: 5, priority: "baja" });
  expect(platformWish([ps5, sw], "PC", 30)).toEqual({ title: "God of War Laufey", platform: "PC", targetPrice: 30, coverUrl: "c.jpg", igdbId: 77, genres: ["Acción"], priority: "alta", launch: null });
  // La fecha de salida, la más tardía: si en alguna aún no ha salido, el nuevo tampoco (hasta que IGDB diga la suya).
  expect(platformWish([{ ...ps5, launch: "2027" }, { ...sw, launch: "2027-03-12" }], "PC", null).launch).toBe("2027");
  expect(platformWish([{ ...ps5, launch: "2020-05-01" }, sw], "PC", null).launch).toBe("2020-05-01");
  expect(wishedPlatforms([ps5, sw])).toEqual(["PS5", "Switch"]);
  expect(isWishedPlatform([ps5, sw], " ps5 ")).toBe(true);
  expect(isWishedPlatform([ps5, sw], "PC")).toBe(false);
  expect(wishedPlatforms([wish({ title: "Hollow Knight", platform: null })])).toEqual([]);
});

test("«+ Plataforma» desea el juego en otra plataforma sin rellenarlo todo", async ({ page }) => {
  await withWishes(page, [wish({ title: "God of War Laufey", platform: "PS5", igdbId: 77, priority: "alta", notes: "edición física" })]);
  await openApp(page, "/deseos");
  await addPlatform(page, "God of War Laufey");
  const dialog = page.getByRole("dialog", { name: "Otra plataforma para «God of War Laufey»" });
  // La que ya deseas, desactivada.
  await expect(dialog.locator('option[value="PS5"]')).toBeDisabled();
  await dialog.getByRole("button", { name: "Añadir plataforma" }).click();
  await expect(dialog.getByText("Elige una plataforma.")).toBeVisible();
  await dialog.getByLabel("Plataforma").selectOption("PC");
  await dialog.getByLabel("Precio objetivo (€)").fill("29,99");
  await dialog.getByRole("button", { name: "Añadir plataforma" }).click();
  await expect(page.getByText("God of War Laufey: añadido para PC")).toBeVisible();
  // En la misma tarjeta, con la prioridad del que ya tenías y sin sus notas.
  await expect(cards(page)).toHaveCount(1);
  const rows = page.getByRole("list", { name: "Plataformas de God of War Laufey" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  const pc = rows.filter({ hasText: "PC" });
  await expect(pc).toContainText("Objetivo 29,99 €");
  // La prioridad del que ya tenías: compartida, una sola vez, junto al título.
  await expect(cards(page).getByText("prioridad alta", { exact: true })).toHaveCount(1);
  await expect(pc).not.toContainText("prioridad");
  await expect(pc).not.toContainText("edición física");
});

test("con prioridades distintas por plataforma, cada fila dice la suya y el título ninguna", async ({ page }) => {
  await withWishes(page, [
    wish({ title: "Laufey", platform: "PS5", priority: "alta", igdbId: 77 }),
    wish({ title: "Laufey", platform: "PC", priority: "baja", igdbId: 77 }),
  ]);
  await openApp(page, "/deseos");
  const rows = page.getByRole("list", { name: "Plataformas de Laufey" }).getByRole("listitem");
  await expect(rows.filter({ hasText: "PS5" })).toContainText("prioridad alta");
  await expect(rows.filter({ hasText: "PC" })).toContainText("prioridad baja");
  await expect(cards(page).getByText(/^prioridad/)).toHaveCount(2);
});

test("las plataformas no distinguen mayúsculas: «ps5» guardado desactiva «PS5», y «pc» escrito con «Otra…» se guarda como «PC»", async ({ page }) => {
  await withWishes(page, [wish({ title: "Laufey", platform: "ps5" })]);
  await openApp(page, "/deseos");
  await addPlatform(page, "Laufey");
  const dialog = page.getByRole("dialog", { name: "Otra plataforma para «Laufey»" });
  await expect(dialog.locator('option[value="PS5"]')).toBeDisabled();
  await dialog.getByLabel("Plataforma").selectOption("__otra__");
  await dialog.getByLabel("Plataforma").fill("pc");
  await expect(dialog.getByLabel("Plataforma")).toHaveValue("PC");
  await dialog.getByRole("button", { name: "Añadir plataforma" }).click();
  await expect(page.getByText("Laufey: añadido para PC")).toBeVisible();
  // Con «PC» bien escrito, sale la opción de vigilarlo en Steam.
  const pc = page.getByRole("list", { name: "Plataformas de Laufey" }).getByRole("listitem").filter({ hasText: /^PC/ });
  await expect(pc).toHaveCount(1);
});

test("con «Otra…», una plataforma ya deseada se rechaza; y «Cualquier plataforma» también admite otra", async ({ page }) => {
  await withWishes(page, [wish({ title: "Celeste", platform: "PC" }), wish({ title: "Hollow Knight", platform: null })]);
  await openApp(page, "/deseos");
  await addPlatform(page, "Celeste");
  const dialog = page.getByRole("dialog", { name: "Otra plataforma para «Celeste»" });
  await dialog.getByLabel("Plataforma").selectOption("__otra__");
  await dialog.getByLabel("Plataforma").fill(" pc ");
  await dialog.getByRole("button", { name: "Añadir plataforma" }).click();
  await expect(dialog.getByText("Ya lo deseas en PC.")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(cards(page).filter({ hasText: "Celeste" }).getByRole("button", { name: "Ya lo tengo" })).toHaveCount(1);

  await addPlatform(page, "Hollow Knight");
  const second = page.getByRole("dialog", { name: "Otra plataforma para «Hollow Knight»" });
  await second.getByLabel("Plataforma").selectOption("Switch");
  await second.getByRole("button", { name: "Añadir plataforma" }).click();
  const rows = page.getByRole("list", { name: "Plataformas de Hollow Knight" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Cualquier plataforma" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "Switch" })).toHaveCount(1);
});

const price = (store: string, amount: number, date: string, extra: { regular?: number; until?: string } = {}) => ({
  id: crypto.randomUUID(),
  store,
  amount,
  date,
  ...extra,
});

test("los precios de cada tienda: el último de cada una, de la más barata a la más cara (empate, por nombre)", () => {
  const now = new Date("2026-12-04T12:00:00Z");
  const pc = wish({
    title: "Rayman",
    platform: "PC",
    prices: [price("Steam", 29.99, "2026-11-20"), price("Ubisoft", 24.99, "2026-12-04"), price("Steam", 19.99, "2026-12-04"), price("Epic Games", 19.99, "2026-12-04")],
  });
  expect(storePrices(pc, now)).toEqual([
    { store: "Epic Games", amount: 19.99, percent: null, until: null, date: "2026-12-04" },
    { store: "Steam", amount: 19.99, percent: null, until: null, date: "2026-12-04" },
    { store: "Ubisoft", amount: 24.99, percent: null, until: null, date: "2026-12-04" },
  ]);
  // Las tiendas ocultas no cuentan.
  expect(storePrices({ ...pc, hiddenStores: ["epic games", "Ubisoft"] }, now).map((s) => s.store)).toEqual(["Steam"]);
  // Una oferta vigente lleva su descuento y hasta cuándo dura.
  const offer = wish({ title: "Rayman", platform: "PC", prices: [price("Steam", 15.99, "2026-12-04", { regular: 19.99, until: "2026-12-10T10:00:00Z" })] });
  expect(storePrices(offer, now)).toEqual([{ store: "Steam", amount: 15.99, percent: 20, until: "2026-12-10T10:00:00Z", date: "2026-12-04" }]);
});

test("el precio es una tira con una casilla por tienda; la más barata, marcada solo si lo es de verdad", async ({ page }) => {
  const today = new Date().toISOString().slice(0, 10);
  const until = new Date(Date.now() + 5 * 86400000).toISOString();
  await withWishes(page, [
    wish({
      title: "Rayman",
      platform: "PC",
      targetPrice: 15,
      prices: [price("Epic Games", 19.99, today), price("Ubisoft", 19.99, today), price("Steam", 15.99, today, { regular: 19.99, until })],
    }),
    wish({ title: "Rayman", platform: "Switch", prices: [price("Nintendo eShop", 19.99, today)] }),
    wish({ title: "Celeste", platform: "PC", prices: [price("Steam", 19.99, today), price("Epic Games", 19.99, today), price("Ubisoft", 19.99, today)] }),
  ]);
  await openApp(page, "/deseos");
  const rows = page.getByRole("list", { name: "Plataformas de Rayman" }).getByRole("listitem");
  const pc = rows.filter({ hasText: /^PC/ }).locator("[data-store]");
  // La oferta, con hasta cuándo dura dentro de su casilla.
  await expect(pc).toHaveText([/^Steam\s*−20 %\s*15,99\s€\s*hasta el \S+ \d+$/, /^Epic Games\s*19,99\s€$/, /^Ubisoft\s*19,99\s€$/]);
  await expect(rows.filter({ hasText: /^PC/ })).not.toContainText("oferta hasta");
  await expect(rows.filter({ hasText: /^PC/ }).locator("[data-store][data-best]")).toHaveText(/^Steam/);
  await expect(rows.filter({ hasText: /^PC/ })).toContainText("objetivo 15,00 € · 0,99 € por encima");
  await expect(rows.filter({ hasText: /^Switch/ }).locator("[data-store]")).toHaveText([/^Nintendo eShop\s*19,99\s€$/]);
  // Las tres al mismo precio: ninguna marcada.
  const celeste = cards(page).filter({ hasText: "Celeste" });
  await expect(celeste.locator("[data-store]")).toHaveCount(3);
  await expect(celeste.locator("[data-store][data-best]")).toHaveCount(0);
});



test("la tira no se sale: cada casilla cabe su tienda y su fecha, en el ordenador y en el móvil", async ({ page }) => {
  const today = new Date().toISOString().slice(0, 10);
  await withWishes(page, [
    wish({ title: "Celeste", platform: "PC", targetPrice: 20, prices: [price("Steam", 19.99, today), price("Epic Games", 19.99, today), price("Ubisoft", 19.99, today), price("Game", 24.95, "2026-11-12")] }),
  ]);
  await openApp(page, "/deseos");
  const fits = () =>
    page.locator("[data-store]").evaluateAll((cells) => cells.every((c) => [...c.querySelectorAll("*")].every((e) => e.getBoundingClientRect().right <= c.getBoundingClientRect().right + 0.5)));
  for (const width of [1440, 1210, 360]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await fits(), `a ${width} px`).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("la prioridad, en una pastilla a la derecha del título (la alta, en oro), y «Otra plataforma» en el «⋯» del juego", async ({ page }) => {
  await withWishes(page, [
    wish({ title: "Rayman", platform: "PC", priority: "media", igdbId: 5 }),
    wish({ title: "Rayman", platform: "Switch", priority: "media", igdbId: 5 }),
    wish({ title: "Hades II", platform: "Switch 2", priority: "alta" }),
  ]);
  await openApp(page, "/deseos");
  for (const title of ["Rayman", "Hades II"]) {
    const card = cards(page).filter({ hasText: title });
    const have = (await card.getByRole("button", { name: "Ya lo tengo" }).last().boundingBox())!;
    const pillBox = (await card.locator("[data-priority]").boundingBox())!;
    // «⋯», a la derecha del todo (en la columna de los «⋯» de las plataformas) y la pastilla, justo antes.
    const more = card.getByRole("button", { name: `Opciones de «${title}»` });
    const moreBox = (await more.boundingBox())!;
    const rowMore = (await card.getByRole("button", { name: /^Más acciones de/ }).last().boundingBox())!;
    expect(Math.abs(moreBox.x + moreBox.width - (rowMore.x + rowMore.width))).toBeLessThan(2);
    expect(have.x + have.width).toBeLessThanOrEqual(rowMore.x);
    expect(pillBox.x + pillBox.width).toBeLessThanOrEqual(moreBox.x);
    expect(Math.abs(pillBox.y + pillBox.height / 2 - (moreBox.y + moreBox.height / 2))).toBeLessThan(4);
    // Sin fila suelta al pie: «Otra plataforma», en el menú de «⋯», que sale debajo y pegado a la derecha.
    const add = card.getByRole("button", { name: `Añadir otra plataforma a «${title}»` });
    await expect(add).toBeHidden();
    const before = (await card.boundingBox())!;
    await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    const addBox = (await add.boundingBox())!;
    expect(addBox.y).toBeGreaterThanOrEqual(moreBox.y + moreBox.height);
    expect(addBox.y).toBeLessThan(moreBox.y + moreBox.height + 24);
    expect(addBox.x + addBox.width).toBeLessThanOrEqual(moreBox.x + moreBox.width + 2);
    await expect(add).toHaveText(/Otra plataforma/);
    // Por encima de la tarjeta: no la estira.
    expect((await card.boundingBox())!.height).toBe(before.height);
    await page.keyboard.press("Escape");
    await expect(add).toBeHidden();
    await expect(more).toBeFocused();
  }
  const color = (title: string) => cards(page).filter({ hasText: title }).locator("[data-priority]").evaluate((el) => getComputedStyle(el).color);
  expect(await color("Hades II")).toBe("rgb(255, 215, 106)");
  expect(await color("Rayman")).not.toBe("rgb(255, 215, 106)");
});

/** «Otra plataforma» está en el «⋯» del juego. */
async function addPlatform(page: Page, title: string) {
  await page.getByRole("button", { name: `Opciones de «${title}»` }).click();
  await page.getByRole("button", { name: `Añadir otra plataforma a «${title}»` }).click();
}

test("las tiendas de cada plataforma: las que no tienen precio, para ir a mirar; las ocultas, ni se ven ni se apuntan", () => {
  // La misma tienda con otro nombre cuenta como la misma.
  expect(sameStore("PS Store", "PlayStation Store")).toBe(true);
  expect(sameStore("eShop", "Nintendo eShop")).toBe(true);
  expect(sameStore("Steam", "Epic Games")).toBe(false);
  expect(storeWhere("Nintendo eShop")).toBe("en el eShop");
  expect(storeWhere("PS Store")).toBe("en la PlayStation Store");
  expect(storeWhere("CEX")).toBe("en CEX");
  // En PC, Steam e Instant Gaming siempre; Epic, Ubisoft y EA, solo si tienen precio.
  expect(storesToLook({ platform: "PC" }, [])).toEqual(["Steam", "Instant Gaming"]);
  expect(storesToLook({ platform: "PC" }, ["Steam", "Epic Games"])).toEqual(["Instant Gaming"]);
  expect(storesToLook({ platform: "PS5" }, ["PS Store"])).toEqual(["Game", "CEX"]);
  expect(storesToLook({ platform: "Switch 2", hiddenStores: ["CEX", "game"] }, [])).toEqual(["Nintendo eShop"]);
  expect(storesToLook({ platform: "Wii" }, [])).toEqual([]);
  expect(storesToLook({ platform: null }, [])).toEqual([]);

  // Lo que dicen las tiendas ocultas no se apunta; lo demás, sí.
  const quote = (amount: number) => ({ amount, regular: amount, until: null });
  const hidden = wish({ title: "Hades", platform: "PC", hiddenStores: ["Epic Games"] });
  const records = newPriceRecords(hidden, [{ store: "Steam", quote: quote(20) }, { store: "Epic Games", quote: quote(15) }], "2026-12-06", () => "id");
  expect(records.map((r) => r.store)).toEqual(["Steam"]);
  // Y el mínimo de IsThereAnyDeal de una tienda oculta no cuenta.
  const seen = wish({ title: "Hades", platform: "PC", hiddenStores: ["Epic Games"], prices: [price("Steam", 20, "2026-12-01"), price("Steam", 18, "2026-12-05"), price("Epic Games", 5, "2026-12-05")] });
  expect(historyLow(seen, { amount: 4, store: "Epic Games", date: "2025-01-01" })).toMatchObject({ amount: 18, store: "Steam", source: "app" });
  expect(visiblePrices(seen).map((p) => p.store)).toEqual(["Steam", "Steam"]);
});

test("en «Tiendas» se apagan las tiendas de un deseo: dejan de salir en su tira, y el «⋯» dice cuántas hay ocultas", async ({ page }) => {
  const today = new Date().toISOString().slice(0, 10);
  await withWishes(page, [
    wish({ title: "Absolum", platform: "PC", prices: [price("Steam", 24.99, today), price("Epic Games", 19.99, today)] }),
    wish({ title: "Absolum", platform: "Switch 2", prices: [price("Nintendo eShop", 14.99, today)] }),
  ]);
  await openApp(page, "/deseos");
  const rows = page.getByRole("list", { name: "Plataformas de Absolum" }).getByRole("listitem");
  const pc = rows.filter({ hasText: /^PC/ });
  // Las tiendas de PC sin precio, para ir a mirar: Instant Gaming (Steam ya lo tiene).
  const ig = pc.getByRole("link", { name: "Mirar el precio de Absolum en Instant Gaming" });
  await expect(ig).toHaveAttribute("href", "https://www.instant-gaming.com/es/busquedas/?query=Absolum");
  await expect(ig).toHaveAttribute("target", "_blank");
  await expect(rows.filter({ hasText: /^Switch 2/ }).locator("[data-look]")).toHaveText([/Game/, /CEX/]);

  // Solo Steam en PC: se apaga Epic Games.
  await page.getByRole("button", { name: "Más acciones de Absolum (PC)" }).first().click();
  await page.getByRole("button", { name: "Tiendas de Absolum (PC)" }).filter({ visible: true }).click();
  const dialog = page.getByRole("dialog", { name: "Tiendas de «Absolum» en PC" });
  await expect(dialog.getByRole("checkbox")).toHaveCount(3);
  await expect(dialog.getByRole("checkbox", { name: /Epic Games/ })).toBeChecked();
  await dialog.getByRole("checkbox", { name: /Epic Games/ }).uncheck();
  await dialog.getByRole("checkbox", { name: /Instant Gaming/ }).uncheck();
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toHaveCount(0);

  await expect(pc.locator("[data-store]")).toHaveText([/^Steam/]);
  await expect(pc.locator("[data-look]")).toHaveCount(0);
  // En la fila no se dice nada; en el «⋯», «Tiendas · 2 ocultas», y desde ahí se vuelven a encender.
  await expect(pc.getByText(/oculta/).filter({ visible: true })).toHaveCount(0);
  // Los tres puntos de su «⋯», en oro (y lo dicen).
  const pcMore = page.getByRole("button", { name: "Más acciones de Absolum (PC) (tiendas: 2 ocultas)" }).filter({ visible: true });
  await expect(pcMore).toHaveCSS("color", "rgb(255, 215, 106)");
  await expect(page.getByRole("button", { name: "Más acciones de Absolum (Switch 2)", exact: true }).filter({ visible: true })).not.toHaveCSS("color", "rgb(255, 215, 106)");
  await page.getByRole("button", { name: "Más acciones de Absolum (PC)" }).first().click();
  const stores = page.getByRole("button", { name: "Tiendas de Absolum (PC) (2 ocultas)" }).filter({ visible: true });
  await expect(stores).toHaveText(/^Tiendas\s*· 2 ocultas$/);
  await stores.click();
  await dialog.getByRole("checkbox", { name: /Epic Games/ }).check();
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(pc.locator("[data-store]")).toHaveText([/^Epic Games/, /^Steam/]);
  await page.getByRole("button", { name: "Más acciones de Absolum (PC)" }).first().click();
  await expect(page.getByRole("button", { name: "Tiendas de Absolum (PC) (1 oculta)" }).filter({ visible: true })).toHaveText(/^Tiendas\s*· 1 oculta$/);
  // La otra plataforma, sin tocar.
  await expect(rows.filter({ hasText: /^Switch 2/ }).locator("[data-store]")).toHaveText([/^Nintendo eShop/]);
});

test("si ya tienes el juego en otra plataforma, su carátula lo dice (una franja con ✓ y sus plataformas) y lleva a su ficha", async ({ page }) => {
  // Por IGDB, aunque el título se escriba distinto; y, sin IGDB, por el título.
  const hades = { ...createGame({ title: "Hades" }), igdbId: 113112 };
  const celeste = createGame({ title: "Celeste" });
  const copies = [createCopy(hades.id, { platform: "Switch", format: "fisico" }), createCopy(hades.id, { platform: "PS4", format: "digital" }), createCopy(celeste.id, { platform: "PC", format: "digital" })];
  await withWishes(
    page,
    [
      wish({ title: "Hades (2018)", platform: "PC", igdbId: 113112 }),
      wish({ title: "Celeste", platform: "Switch" }),
      wish({ title: "Tunic", platform: "PC" }),
    ],
    { games: [hades, celeste], copies },
  );
  await openApp(page, "/deseos");
  const tag = cards(page).filter({ hasText: "Hades (2018)" }).getByRole("link", { name: "Lo tienes en PS4 y Switch" });
  await expect(tag).toHaveAttribute("href", `/juego/${hades.id}`);
  // Una plataforma por línea (la carátula es estrecha).
  await expect(tag.locator("span")).toHaveText(["✓", "PS4", "Switch"]);
  await expect(cards(page).filter({ hasText: "Celeste" }).getByRole("link", { name: "Lo tienes en PC" })).toBeVisible();
  // El que no tienes, sin etiqueta.
  await expect(cards(page).filter({ hasText: "Tunic" }).getByRole("link", { name: /^Lo tienes/ })).toHaveCount(0);
  await tag.click();
  await expect(page).toHaveURL(new RegExp(`/juego/${hades.id}$`));
});

test("al tocar un deseo se abre su ficha de IGDB: cuándo sale en tus plataformas o cuándo salió, y sin «+ Deseo»", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-06T10:00:00"));
  const sheetOf = (igdbId: number, title: string, releaseDate: string | null) => ({
    igdbId,
    title,
    year: null,
    coverUrl: null,
    backdropUrl: null,
    genres: ["Aventura"],
    platforms: ["PS5", "PC"],
    modes: ["solo"],
    moods: [],
    lengthHours: null,
    criticRating: null,
    summary: "An English summary.",
    developer: "Estudio Uno",
    franchise: null,
    saga: null,
    gameType: null,
    baseGame: null,
    releaseDate,
    ageRating: "PEGI 12",
    screenshots: [],
    trailerUrl: null,
    igdbUrl: `https://www.igdb.com/games/juego-${igdbId}`,
    steamSummary: "Un resumen en español.",
  });
  const asked: string[] = [];
  await page.route("**/api/catalogo/ficha?*", (route) => {
    const id = new URL(route.request().url()).searchParams.get("id")!;
    asked.push(id);
    return route.fulfill({ json: { ok: true, game: id === "41" ? sheetOf(41, "Silver Palace", null) : sheetOf(42, "Hades II", "2025-09-25") } });
  });
  await withWishes(page, [
    wish({ title: "Silver Palace", platform: "PS5", igdbId: 41, launch: "2027-03-14" }),
    wish({ title: "Silver Palace", platform: "PC", igdbId: 41, launch: "2027" }),
    wish({ title: "Hades II", platform: "Switch", igdbId: 42 }),
    wish({ title: "Sin enlazar", platform: "PC" }),
  ]);
  await openApp(page, "/deseos");

  // A la venta: cuándo salió.
  await page.getByRole("button", { name: "Hades II", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "Hades II" });
  await expect(dialog.getByText("Estudio Uno")).toBeVisible();
  await expect(dialog.getByText(/^Salió el 25/)).toBeVisible();
  await expect(dialog.getByRole("list", { name: "Cuándo sale" })).toHaveCount(0);
  await expect(dialog.getByText("Un resumen en español.")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "IGDB" })).toHaveAttribute("href", "https://www.igdb.com/games/juego-42");
  await expect(dialog.getByRole("button", { name: "Deseo" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Un deseo sin enlazar con IGDB no abre nada.
  await expect(page.getByRole("button", { name: "Sin enlazar", exact: true })).toHaveCount(0);

  // Próximamente: cuándo sale en cada plataforma deseada.
  await page.getByRole("tab", { name: /Próximamente/ }).click();
  await page.getByRole("button", { name: "Silver Palace", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Silver Palace" });
  await expect(dialog.getByRole("list", { name: "Cuándo sale" }).getByRole("listitem")).toHaveText(["PS5 · 14 mar 2027", "PC · 2027"]);
  await expect(dialog.getByText(/^Salió/)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(dialog).toBeHidden();
  expect(asked).toEqual(["42", "41"]);
});

test("al apuntar un precio, la tienda se elige de una lista fija, por orden alfabético (sin las ya usadas), o se escribe con «Otra…»", async ({ page }) => {
  await withWishes(page, [
    wish({ title: "Captain Toad: Treasure Tracker", platform: "Switch" }),
    wish({ title: "Okami HD", platform: "PS4", prices: [{ id: "p", amount: 9.99, regular: null, until: null, store: "Tienda de la esquina", date: "2026-11-20" }] }),
  ]);
  await openApp(page, "/deseos");
  const open = async () => {
    await page.getByRole("button", { name: "Más acciones de Captain Toad: Treasure Tracker" }).filter({ visible: true }).click();
    await page.getByRole("button", { name: "Precio", exact: true }).filter({ visible: true }).click();
    return page.getByRole("dialog", { name: "Precio de «Captain Toad: Treasure Tracker»" });
  };
  let dialog = await open();
  const store = dialog.getByLabel("Tienda");
  await expect(store.getByRole("option")).toHaveText([
    "Sin indicar", "CEX", "EA", "Epic Games", "Game", "Instant Gaming", "Meta Store", "Nintendo eShop", "PlayStation Store", "Steam", "Ubisoft", "Otra…",
  ]);
  await expect(store).toHaveValue("");
  await expect(dialog.getByLabel("Nombre de la tienda")).toHaveCount(0);
  await dialog.getByLabel("Precio (€)").fill("24,99");
  await store.selectOption("Game");
  await dialog.getByRole("button", { name: "Registrar precio" }).click();
  await expect(dialog).toBeHidden();

  // «Otra…»: aparece un campo para escribirla.
  dialog = await open();
  await dialog.getByLabel("Precio (€)").fill("19,50");
  await dialog.getByLabel("Tienda").selectOption("Otra…");
  await expect(dialog.getByLabel("Nombre de la tienda")).toBeFocused();
  await dialog.getByLabel("Nombre de la tienda").fill("  Wallapop ");
  await dialog.getByRole("button", { name: "Registrar precio" }).click();
  await expect(dialog).toBeHidden();

  const saved = await page.evaluate(
    () =>
      new Promise<{ title: string; prices: { store: string | null; amount: number }[] }[]>((resolve) => {
        const req = indexedDB.open("ludoteca", 1);
        req.onsuccess = () => {
          const get = req.result.transaction("library", "readonly").objectStore("library").get("data");
          get.onsuccess = () => resolve(get.result.wishlist);
        };
      }),
  );
  expect(saved.find((w) => w.title.startsWith("Captain"))!.prices.map((p) => [p.store, p.amount])).toEqual([
    ["Game", 24.99],
    ["Wallapop", 19.5],
  ]);
});

test("entre juegos de Deseos, una línea gruesa crema; entre plataformas, a trazos", async ({ page }) => {
  await withWishes(page, [wish({ title: "God of War Laufey", platform: "PS5" }), wish({ title: "God of War Laufey", platform: "PC" }), wish({ title: "Tunic", platform: "Switch" })]);
  await openApp(page, "/deseos");
  const card = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ has: page.getByRole("list", { name: "Plataformas de God of War Laufey" }) });
  const line = await card.evaluate((el) => {
    const probe = document.createElement("i");
    probe.style.color = "var(--paper)";
    el.append(probe);
    const paper = getComputedStyle(probe).color;
    probe.remove();
    return { width: getComputedStyle(el).borderBottomWidth, color: getComputedStyle(el).borderBottomColor, paper };
  });
  expect(line.width).toBe("4px");
  expect(line.color).toBe(line.paper);
  const rows = page.getByRole("list", { name: "Plataformas de God of War Laufey" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  expect(await rows.nth(1).evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("dashed");
});
