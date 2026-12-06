import { type Page, expect, test } from "@playwright/test";
import { type WishItem, createGame } from "../../src/lib/model";
import { ESHOP, STEAM, isPsStore, isPsStorePlatform, psStoreSearchUrl } from "../../src/lib/price-watch";
import { storeFormat, storeLink } from "../../src/lib/store-links";
import { openApp } from "./helpers";

/*
 * Deseos: los atajos de precio sobre la lista («En oferta», «En tu objetivo», «En su mínimo»), ordenar por descuento y los
 * precios registrados, aparte de «Editar».
 */

const stamp = "2026-11-27T10:00:00.000Z";
const UNTIL = "2099-12-31T22:59:59Z";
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
const price = (store: string, amount: number, regular?: number) => ({
  id: crypto.randomUUID(),
  amount,
  store,
  date: new Intl.DateTimeFormat("sv-SE").format(new Date()),
  ...(regular ? { regular, until: UNTIL } : {}),
});

/** Estos deseos (y el mínimo de IsThereAnyDeal de alguno), escritos en el navegador antes de abrir la app. */
async function withWishes(page: Page, wishes: WishItem[], lows: Record<string, unknown> = {}) {
  // Que no se pregunte a ninguna tienda de verdad.
  await page.route("**/api/precios**", (route) => route.fulfill({ json: { ok: false, reason: "prueba", message: "Sin tiendas en las pruebas." } }));
  await page.goto("/offline.html");
  await page.evaluate((value) => localStorage.setItem("ludoteca:minimos-historicos", JSON.stringify(value)), lows);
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

const titles = (page: Page) => page.getByRole("region", { name: "Deseos" }).locator("strong[class*=title]");
const lens = (page: Page, name: string) => page.getByRole("group", { name: "Ver por precio" }).getByRole("button", { name: new RegExp(`^${name}`) });

test("los atajos cuentan juegos y filtran la lista; «Mayor descuento» ordena por el descuento de ahora", async ({ page }) => {
  await withWishes(
    page,
    [
      // En oferta, en su objetivo y en su mínimo.
      wish({ title: "Celeste", targetPrice: 5, itadId: "itad-celeste", prices: [price(ESHOP, 4.99, 19.99)] }),
      // En oferta y en su objetivo.
      wish({ title: "Hollow Knight", targetPrice: 18, prices: [price(ESHOP, 15.99, 19.99)] }),
      // Solo en oferta.
      wish({ title: "Cyberpunk 2077", platform: "PC", prices: [price(STEAM, 29.99, 59.99)] }),
      // Nada: al precio de siempre y por encima de su objetivo.
      wish({ title: "Baldur's Gate 3", platform: "PC", targetPrice: 40, prices: [price(STEAM, 59.99)] }),
      // Un juego en dos plataformas, en oferta solo en una: cuenta una vez.
      wish({ title: "Stardew Valley", prices: [price(ESHOP, 13.99)] }),
      wish({ title: "Stardew Valley", platform: "PC", prices: [price(STEAM, 6.99, 13.99)] }),
      // Aún no ha salido: va en «Próximamente», sin atajos.
      wish({ title: "God of War Laufey", platform: "PS5", launch: "2099-05-20" }),
    ],
    { "itad-celeste": { amount: 4.99, store: ESHOP, date: "2026-01-02" } },
  );
  await openApp(page, "/deseos");

  await expect(lens(page, "Todos")).toHaveAttribute("aria-pressed", "true");
  await expect(lens(page, "Todos")).toContainText("5");
  await expect(lens(page, "En oferta")).toContainText("4");
  await expect(lens(page, "En tu objetivo")).toContainText("2");
  await expect(lens(page, "En su mínimo")).toContainText("1");

  await lens(page, "En su mínimo").click();
  await expect(lens(page, "En su mínimo")).toHaveAttribute("aria-pressed", "true");
  await expect(titles(page)).toHaveText(["Celeste"]);

  await lens(page, "En tu objetivo").click();
  await expect(titles(page)).toHaveText(["Celeste", "Hollow Knight"]);

  await lens(page, "En oferta").click();
  await expect(titles(page)).toHaveText(["Celeste", "Cyberpunk 2077", "Hollow Knight", "Stardew Valley"]);

  // Del descuento mayor al menor (a igual descuento, por título); los que no están en oferta, al final.
  await lens(page, "Todos").click();
  await page.getByRole("combobox").filter({ hasText: "Título (A–Z)" }).selectOption({ label: "Mayor descuento" });
  await expect(titles(page)).toHaveText(["Celeste", "Cyberpunk 2077", "Stardew Valley", "Hollow Knight", "Baldur's Gate 3"]);

  // Con la búsqueda, los atajos cuentan solo lo que queda; uno sin juegos no se puede elegir.
  await page.getByRole("searchbox", { name: "Buscar en la lista de deseos" }).fill("Baldur");
  await expect(lens(page, "Todos")).toContainText("1");
  await expect(lens(page, "En oferta")).toBeDisabled();
  await page.getByRole("searchbox", { name: "Buscar en la lista de deseos" }).fill("");

  // En «Próximamente» no hay atajos de precio.
  await page.getByRole("tab", { name: /Próximamente/ }).click();
  await expect(page.getByRole("group", { name: "Ver por precio" })).toHaveCount(0);
  await expect(titles(page)).toHaveText(["God of War Laufey"]);
});

test("si el atajo elegido se queda sin juegos, lo dice y deja volver a todos", async ({ page }) => {
  // La oferta de Celeste acaba en unos segundos.
  const soon = new Date(Date.now() + 4000).toISOString();
  await withWishes(page, [
    wish({ title: "Celeste", prices: [{ ...price(ESHOP, 4.99, 19.99), until: soon }] }),
    wish({ title: "Hollow Knight", prices: [price(ESHOP, 19.99)] }),
  ]);
  await openApp(page, "/deseos");
  await lens(page, "En oferta").click();
  await expect(titles(page)).toHaveText(["Celeste"]);
  // Se ha terminado la oferta: al volver a pintar la lista (aquí, al ordenar), ya no está.
  await page.waitForTimeout(4500);
  await page.getByRole("combobox").filter({ hasText: "Título (A–Z)" }).selectOption({ label: "Prioridad" });
  await expect(page.getByRole("heading", { name: "Ningún deseo está en oferta ahora mismo." })).toBeVisible();
  await page.getByRole("button", { name: "Ver todos" }).click();
  await expect(titles(page)).toHaveText(["Celeste", "Hollow Knight"]);
});

test("los precios registrados van aparte, en el «⋯» bajo «Precio»; «Editar» es solo el juego", async ({ page }) => {
  await withWishes(page, [
    wish({
      title: "Celeste",
      prices: [
        { id: "p1", amount: 19.99, store: "Game", date: "2026-11-02" },
        { id: "p2", amount: 14.99, store: "Game", date: "2026-11-20" },
      ],
    }),
    wish({ title: "Hollow Knight" }),
  ]);
  await openApp(page, "/deseos");
  const item = (title: string) => page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: title });
  // Sin precios, no hay nada que ver.
  await item("Hollow Knight").getByRole("button", { name: /^Más acciones de/ }).click();
  await expect(item("Hollow Knight").getByRole("button", { name: /^Precios registrados/ })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await item("Celeste").getByRole("button", { name: /^Más acciones de/ }).click();
  const menu = item("Celeste").getByRole("button", { name: /^(Precio|Precios registrados de|Editar|Quitar)/ });
  await expect(menu).toHaveText(["Precio", "Precios registrados", "Editar", "Quitar"]);
  await item("Celeste").getByRole("button", { name: "Precios registrados de Celeste" }).click();
  const dialog = page.getByRole("dialog", { name: "Precios registrados de «Celeste»" });
  // Del más reciente al más antiguo.
  await expect(dialog.getByRole("listitem")).toHaveText([/14,99\s€\s*Game · 20 nov 2026/, /19,99\s€\s*Game · 2 nov 2026/]);
  await dialog.getByRole("button", { name: /^Quitar el precio de 19,99\s€/ }).click();
  await expect(dialog.getByRole("listitem")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await storedPrices(page)).map((p) => p.id)).toEqual(["p2"]);

  // «Editar» ya no enseña los precios.
  await item("Celeste").getByRole("button", { name: /^Más acciones de/ }).click();
  await item("Celeste").getByRole("button", { name: "Editar Celeste" }).click();
  const editor = page.getByRole("dialog", { name: "Editar «Celeste»" });
  await expect(editor).toBeVisible();
  await expect(editor.getByText("Precios registrados")).toHaveCount(0);
  await editor.getByRole("button", { name: "Guardar" }).click();
  // Guardar el juego no toca sus precios.
  await expect.poll(async () => (await storedPrices(page)).map((p) => p.id)).toEqual(["p2"]);
});

const storedPrices = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ id: string }[]>((resolve) => {
        const open = indexedDB.open("ludoteca", 1);
        open.onsuccess = () => {
          const req = open.result.transaction("library", "readonly").objectStore("library").get("data");
          req.onsuccess = () => resolve(req.result.wishlist.find((w: { title: string }) => w.title === "Celeste").prices);
        };
      }),
  );

test("al editar un deseo, el catálogo no se abre solo con el título que ya tiene; al escribir otro, sí", async ({ page }) => {
  await withWishes(page, [wish({ title: "Celeste", igdbId: 1 })]);
  const asked: string[] = [];
  await page.route("**/api/catalogo?*", (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("q") ?? "");
    return route.fulfill({ json: { ok: true, results: [{ igdbId: 2, title: "Celeste 64", year: 2019, coverUrl: null, platforms: [], genres: [] }] } });
  });
  await openApp(page, "/deseos");
  const item = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Celeste" });
  await item.getByRole("button", { name: /^Más acciones de/ }).click();
  await item.getByRole("button", { name: "Editar Celeste" }).click();
  const editor = page.getByRole("dialog", { name: "Editar «Celeste»" });
  const title = editor.getByRole("combobox", { name: "Título" });
  await expect(title).toHaveValue("Celeste");
  await page.waitForTimeout(800);
  expect(asked).toEqual([]);
  await expect(title).toHaveAttribute("aria-expanded", "false");
  await title.fill("Celeste 6");
  await expect(title).toHaveAttribute("aria-expanded", "true");
  expect(asked).toEqual(["Celeste 6"]);
});

test("en los deseos de PlayStation, la PS Store se abre desde la tira: su casilla, si tiene precio; si no, una de puntos", async ({ page }) => {
  expect(["PS5", " ps4 ", "PS VR2"].map(isPsStorePlatform)).toEqual([true, true, true]);
  expect(["PC", "Switch", "PS3", null].map(isPsStorePlatform)).toEqual([false, false, false, false]);
  expect(["PlayStation Store", "ps store", "PSN Store", "PlayStation", "Game", null].map(isPsStore)).toEqual([true, true, true, true, false, false]);
  expect(psStoreSearchUrl(" Astro Bot ")).toBe("https://store.playstation.com/es-es/search/Astro%20Bot");

  await withWishes(page, [
    wish({ title: "Astro Bot", platform: "PS5", prices: [price("Game", 49.99)] }),
    wish({ title: "It Takes Two", platform: "PS5" }),
    wish({ title: "Stardew Valley", platform: "PS5", prices: [price("PlayStation Store", 13.99)] }),
    wish({ title: "Stardew Valley", platform: "PC", prices: [price(STEAM, 6.99)] }),
    wish({ title: "Hades II", platform: "Switch" }),
  ]);
  await openApp(page, "/deseos");
  const deseos = page.getByRole("region", { name: "Deseos" });
  // Sin precio de la PS Store (con otro precio o sin ninguno): la casilla de puntos.
  const astro = deseos.getByRole("link", { name: "Mirar el precio de Astro Bot en la PlayStation Store" });
  await expect(astro).toHaveAttribute("href", "https://store.playstation.com/es-es/search/Astro%20Bot");
  await expect(astro).toHaveAttribute("target", "_blank");
  await expect(deseos.getByRole("link", { name: "Mirar el precio de It Takes Two en la PlayStation Store" })).toBeVisible();
  // Con el precio apuntado: su casilla abre la tienda, y no hay casilla de puntos.
  await expect(deseos.getByRole("link", { name: /^PlayStation Store, 13,99\s€: ver Stardew Valley en PlayStation Store$/ })).toHaveAttribute(
    "href",
    "https://store.playstation.com/es-es/search/Stardew%20Valley",
  );
  await expect(deseos.getByRole("link", { name: /Stardew Valley en (la )?PlayStation Store/ })).toHaveCount(1);
  // Ni en PC ni en Switch.
  await expect(deseos.getByRole("link", { name: /PlayStation Store/ })).toHaveCount(3);
  // En Switch, sus tiendas (para ir a mirar, que no tiene precio), sin PlayStation Store.
  await expect(deseos.getByRole("link", { name: /^Mirar el precio de Hades II/ })).toHaveText([/Nintendo eShop/, /Game/, /CEX/]);
});

test("cada casilla de precio lleva a su tienda: a la ficha si se sabe (Steam, eShop); si no, a buscar el título; las que no conoce, a ningún sitio", async ({ page }) => {
  const w = { title: "It Takes Two", steamAppId: null, eshopNsuid: null };
  expect(storeLink("Steam", { ...w, steamAppId: 1426210 })).toBe("https://store.steampowered.com/app/1426210/");
  expect(storeLink("Steam", w)).toBe("https://store.steampowered.com/search/?term=It%20Takes%20Two");
  expect(storeLink(ESHOP, { ...w, eshopNsuid: "70010000096822" })).toBe("https://ec.nintendo.com/ES/es/titles/70010000096822");
  expect(storeLink(ESHOP, { ...w, eshopNsuid: "70070000039425" })).toBe("https://ec.nintendo.com/ES/es/bundles/70070000039425");
  // De una mejora a Switch 2, a buscar el juego.
  expect(storeLink(ESHOP, { ...w, eshopNsuid: "70050000056808" })).toBe("https://www.nintendo.com/es-es/Buscar/Buscar-299117.html?q=It%20Takes%20Two");
  expect(storeLink("Epic Games", w)).toBe("https://store.epicgames.com/es-ES/browse?q=It%20Takes%20Two&sortBy=relevancy&sortDir=DESC");
  expect(storeLink("Instant Gaming", w)).toBe("https://www.instant-gaming.com/es/busquedas/?query=It%20Takes%20Two");
  expect(storeLink(" game ", w)).toBe("https://www.game.es/buscar/It%20Takes%20Two");
  expect(storeLink("CeX", w)).toBe("https://es.webuy.com/search?stext=It%20Takes%20Two");
  expect(storeLink("PlayStation", w)).toBe("https://store.playstation.com/es-es/search/It%20Takes%20Two");
  expect(storeLink("Tienda de la esquina", w)).toBeNull();
  expect(storeLink(null, w)).toBeNull();

  await withWishes(page, [
    wish({ title: "It Takes Two", platform: "PC", steamAppId: 1426210, prices: [price("Epic Games", 39.99), price(STEAM, 39.99)] }),
    wish({ title: "Orbitals", platform: "Switch 2", prices: [price(ESHOP, 39.99), price("Game", 49.99), price("Tienda de la esquina", 45)] }),
  ]);
  await openApp(page, "/deseos");
  const deseos = page.getByRole("region", { name: "Deseos" });
  await expect(deseos.getByRole("link", { name: /^Steam, 39,99\s€: ver It Takes Two en Steam$/ })).toHaveAttribute("href", "https://store.steampowered.com/app/1426210/");
  await expect(deseos.getByRole("link", { name: /^Epic Games, 39,99\s€/ })).toHaveAttribute("target", "_blank");
  await expect(deseos.getByRole("link", { name: /^Game, 49,99\s€: ver Orbitals en Game$/ })).toHaveAttribute("href", "https://www.game.es/buscar/Orbitals");
  await expect(deseos.getByRole("link", { name: /^Nintendo eShop, 39,99\s€/ })).toBeVisible();
  // Una tienda que la app no conoce: su casilla, sin enlace.
  await expect(deseos.getByRole("link", { name: /Tienda de la esquina/ })).toHaveCount(0);
  await expect(deseos.getByText("Tienda de la esquina")).toBeVisible();
});

test("«Ya lo tengo» propone la tienda más barata, con su precio, y el formato según la tienda (hasta que lo eliges)", async ({ page }) => {
  expect(["Steam", "Nintendo eShop", "eShop", "PlayStation", "Instant Gaming", "Epic Games", "EA"].map(storeFormat)).toEqual(Array(7).fill("digital"));
  expect(["Game", "CEX", "Amazon", "Wallapop", "Tienda de la esquina", "", null].map(storeFormat)).toEqual(Array(7).fill("fisico"));

  await withWishes(page, [wish({ title: "Just Dance: Decades of Hits", platform: "Switch 2", prices: [price(ESHOP, 39.99), price("Game", 29.95), price("Instant Gaming", 22.99)] })]);
  await openApp(page, "/deseos");
  await page.getByRole("button", { name: "Ya lo tengo" }).click();
  const dialog = page.getByRole("dialog", { name: "Pasar «Just Dance: Decades of Hits» a la biblioteca" });
  await expect(dialog.getByLabel("Tienda")).toHaveValue("Instant Gaming");
  await expect(dialog.getByLabel("Precio pagado (€)")).toHaveValue("22,99");
  await expect(dialog.getByText("La más barata de tu lista. Cámbiala si lo compraste en otra.")).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "Digital" })).toHaveAttribute("aria-checked", "true");
  // Al cambiar la tienda, el formato la sigue…
  await dialog.getByLabel("Tienda").fill("Game");
  await expect(dialog.getByRole("radio", { name: "Físico" })).toHaveAttribute("aria-checked", "true");
  // …salvo que lo hayas elegido tú.
  await dialog.getByRole("radio", { name: "Digital" }).click();
  await dialog.getByLabel("Tienda").fill("CEX");
  await expect(dialog.getByRole("radio", { name: "Digital" })).toHaveAttribute("aria-checked", "true");
});
