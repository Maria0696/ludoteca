import { type Page, expect, test } from "@playwright/test";
import { createDemoLibrary } from "../../src/lib/demo";
import { FORMAT } from "../../src/lib/repo/local";
import { openApp } from "./helpers";

/** La demostración con cinco deseos de oferta hoy (los de demostración no avisan: estos van como si fueran tuyos). */
async function seedWithOffers(page: Page) {
  // Sin tiendas de verdad: los precios ya están apuntados.
  await page.route("**/api/precios**", (route) => route.abort());
  await page.goto("/offline.html");
  await page.evaluate(() => localStorage.setItem("ludoteca:titulo-visto", new Intl.DateTimeFormat("sv-SE").format(new Date())));
  const library = createDemoLibrary();
  const today = new Intl.DateTimeFormat("sv-SE").format(new Date());
  const titles = ["Hollow Knight: Silksong", "Split Fiction", "Okami HD", "Pentiment", "Tunic"];
  library.wishlist = titles.map((title, i) => ({
    ...library.wishlist[i % library.wishlist.length],
    id: crypto.randomUUID(),
    title,
    demo: false,
    targetPrice: null,
    prices: [{ id: crypto.randomUUID(), amount: 10 + i, regular: 40, until: null, store: "Steam", date: today }],
  }));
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
    { ...library, format: FORMAT },
  );
}

const pageOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("en el móvil, las ofertas del Inicio van en una tira que se desliza y no se comen la pantalla", async ({ page }) => {
  await seedWithOffers(page);
  await openApp(page, "/");
  const notice = page.getByRole("region", { name: "Ofertas en tu lista de deseos" });
  await expect(notice.getByText("¡5 ofertas!", { exact: true })).toBeVisible();
  const offers = notice.getByRole("listitem");
  await expect(offers).toHaveCount(3);
  // Las tres en una sola fila, que se desliza de lado.
  const tops = await offers.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  expect(await offers.first().evaluate((el) => el.closest("ul")!.parentElement!.scrollWidth - el.closest("ul")!.parentElement!.clientWidth)).toBeGreaterThan(0);
  // La tira entera, poco más que una tarjeta de alto.
  expect((await notice.boundingBox())!.height).toBeLessThanOrEqual(160);
  // El título y el precio de ahora, con su descuento.
  await expect(offers.first()).toContainText("Hollow Knight: Silksong");
  await expect(offers.first()).toContainText("10,00 €");
  await expect(offers.first()).toContainText("−75 %");
  // Al final de la tira, cuántas más hay; arriba, el camino a Deseos.
  await expect(notice.getByRole("link", { name: "Y 2 más" })).toHaveAttribute("href", "/deseos");
  await expect(notice.getByRole("link", { name: "Ver deseos" })).toBeInViewport({ ratio: 1 });
  // Las partidas se empiezan a ver en la primera pantalla.
  await expect(page.getByRole("heading", { name: "Partidas guardadas" })).toBeInViewport();
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
});

test("en el móvil, el menú del Inicio es una fila de pestañas que se desliza, y la elegida queda a la vista", async ({ page }) => {
  await seedWithOffers(page);
  await openApp(page, "/");
  const menu = page.getByRole("group", { name: "Menú principal" });
  const options = menu.getByRole("button");
  await expect(options).toHaveCount(5);
  // Las cinco en una sola fila: no se parten en varias.
  const tops = await options.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  expect(await menu.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0);
  await menu.getByRole("button", { name: "Estadísticas" }).click();
  await expect(page.getByRole("heading", { name: "Tu colección" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Estadísticas" })).toBeInViewport({ ratio: 1 });
  await menu.getByRole("button", { name: "Continuar" }).click();
  await expect(menu.getByRole("button", { name: "Continuar" })).toBeInViewport({ ratio: 1 });
  // Los datos de cada partida guardada, a 18 px o más.
  const detail = page.getByRole("group", { name: "Partidas guardadas" }).getByRole("button").first().locator("small");
  expect(await detail.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18);
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
});

test("en el móvil, «He jugado hoy» y «Ver ficha» van justo debajo de la partida elegida, sin tapar ninguna", async ({ page }) => {
  await seedWithOffers(page);
  await openApp(page, "/");
  const slots = page.getByRole("group", { name: "Partidas guardadas" }).getByRole("button");
  const count = await slots.count();
  expect(count).toBeGreaterThan(1);
  const nav = page.getByRole("navigation", { name: "Principal" }).last();
  // De abajo arriba: al elegir una de más arriba, nada sube para hacer sitio y sus botones caerían tras la barra.
  for (const index of [count - 1, 1, 0]) {
    // Como al bajar con el dedo: la partida, justo encima de la barra inferior.
    const navTop = (await nav.boundingBox())!.y;
    await slots.nth(index).evaluate((el, top) => window.scrollBy(0, el.getBoundingClientRect().bottom - (top - 4)), navTop);
    await slots.nth(index).click();
    await expect(slots.nth(index)).toHaveAttribute("aria-pressed", "true");
    const action = page.getByRole("button", { name: /^(He jugado hoy|Retomar)$/ });
    const sheet = page.getByRole("link", { name: "Ver ficha" });
    // Medidos a la vez: mientras la página baja sola, dos medidas por separado no casan.
    const gaps = await slots
      .nth(index)
      .evaluate((el, targets) => targets.map((t) => t!.getBoundingClientRect().top - el.getBoundingClientRect().bottom), [await action.elementHandle(), await sheet.elementHandle()]);
    for (const gap of gaps) {
      expect(gap, `partida ${index + 1}: debajo de ella`).toBeGreaterThanOrEqual(0);
      expect(gap, `partida ${index + 1}: pegado a ella`).toBeLessThanOrEqual(24);
    }
    // Si al elegirla quedaban tras la barra inferior, la página baja sola hasta ellos.
    await expect
      .poll(async () => (await nav.boundingBox())!.y - ((await action.boundingBox())!.y + (await action.boundingBox())!.height), {
        message: `partida ${index + 1}: sus botones, por encima de la barra inferior`,
      })
      .toBeGreaterThanOrEqual(0);
    await expect(action).toBeInViewport({ ratio: 1 });
    // La siguiente partida empieza después de los botones.
    if (index < count - 1) {
      const next = (await slots.nth(index + 1).boundingBox())!;
      const box = (await action.boundingBox())!;
      expect(next.y, `partida ${index + 2}: después de los botones`).toBeGreaterThanOrEqual(box.y + box.height);
    }
  }
});
