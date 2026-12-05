import { type Page, expect, test } from "@playwright/test";
import { type WishItem, createGame } from "../../src/lib/model";
import { storePrices } from "../../src/lib/price-watch";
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

/** Una biblioteca con un juego y estos deseos, escrita directamente en el navegador. */
async function withWishes(page: Page, wishes: WishItem[]) {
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
    { store: "Epic Games", amount: 19.99, percent: null, date: "2026-12-04" },
    { store: "Steam", amount: 19.99, percent: null, date: "2026-12-04" },
    { store: "Ubisoft", amount: 24.99, percent: null, date: "2026-12-04" },
  ]);
  // Una oferta vigente lleva su descuento.
  const offer = wish({ title: "Rayman", platform: "PC", prices: [price("Steam", 15.99, "2026-12-04", { regular: 19.99, until: "2026-12-10T10:00:00Z" })] });
  expect(storePrices(offer, now)).toEqual([{ store: "Steam", amount: 15.99, percent: 20, date: "2026-12-04" }]);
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
  await expect(pc).toHaveText([/^Steam\s*−20 %\s*15,99\s€$/, /^Epic Games\s*19,99\s€$/, /^Ubisoft\s*19,99\s€$/]);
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
