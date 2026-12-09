import { type Page, expect, test } from "@playwright/test";
import type { CatalogGame, ContentSource } from "../../src/lib/catalog";
import { type ContentRow, contentEntries, contentRows, contentsAdded } from "../../src/lib/contents";
import { type GameType, type WishItem, createCopy, createGame } from "../../src/lib/model";
import { choosePlatform, seedLibrary } from "./helpers";

/* Al añadir un juego, «¿Tienes también algo de esto?»: lo que trae (los juegos de una colección, su DLC), para marcar. */

const cat = (igdbId: number, title: string, gameType: GameType): CatalogGame => ({
  igdbId,
  title,
  year: null,
  coverUrl: null,
  backdropUrl: null,
  genres: [],
  platforms: [],
  modes: [],
  moods: [],
  lengthHours: null,
  criticRating: null,
  summary: null,
  developer: null,
  franchise: null,
  saga: null,
  gameType,
  baseGame: null,
  releaseDate: null,
  ageRating: null,
});
const row = (igdbId: number, gameType: GameType): ContentRow => ({
  item: cat(igdbId, `Juego ${igdbId}`, gameType),
  group: gameType === "pack" ? "packs" : gameType === "dlc" || gameType === "expansion" ? "historias" : "juegos",
  name: `Juego ${igdbId}`,
  owned: false,
  wish: null,
  checked: true,
});
const wish = (igdbId: number, title: string) => ({ id: `w${igdbId}`, title, igdbId }) as WishItem;

test("en una colección, juegos y DLC marcados, packs desmarcados; lo que tienes, «Ya lo tienes»; lo deseado, con su deseo", () => {
  const bio = { title: "BioShock: The Collection" };
  const items = [
    cat(1, "BioShock Remastered", "remaster"),
    cat(2, "BioShock 2 Remastered", "remaster"),
    cat(3, "BioShock Infinite: The Complete Edition", "edition"),
    cat(4, "Minerva's Den", "dlc"),
    cat(5, "Skins", "pack"),
    cat(9, bio.title, "bundle"),
  ];
  const library = {
    games: [
      { ...createGame({ title: "BioShock Infinite: The Complete Edition" }), igdbId: 3 },
      { ...createGame({ title: bio.title }), igdbId: 9 },
    ],
    wishlist: [wish(2, "BioShock 2 Remastered")],
  };
  const rows = contentRows("coleccion", items, bio, library);
  expect(rows.map((r) => [r.group, r.item.igdbId, r.checked, r.owned])).toEqual([
    ["juegos", 1, true, false],
    ["juegos", 2, true, false],
    ["juegos", 3, false, true],
    ["juegos", 9, false, true],
    ["historias", 4, true, false],
    ["packs", 5, false, false],
  ]);
  expect(rows.find((r) => r.item.igdbId === 2)?.wish?.igdbId).toBe(2);
});

test("en un juego normal, su DLC desmarcado y sin lo que repite su nombre", () => {
  const ak = { title: "Batman: Arkham Knight" };
  const rows = contentRows(
    "juego",
    [cat(11, "Batman: Arkham Knight - A Matter of Family", "dlc"), cat(12, "Batman: Arkham Knight - Batgirl Skin", "pack")],
    ak,
    { games: [], wishlist: [] },
  );
  expect(rows.map((r) => [r.group, r.name, r.checked])).toEqual([
    ["historias", "A Matter of Family", false],
    ["packs", "Batgirl Skin", false],
  ]);
});

test("lo que se guarda: copia en pack en colecciones y ediciones, versionOf en el DLC", () => {
  const copy = { platform: "PS4", format: "digital" as const };
  const col = contentEntries("coleccion", { title: "BioShock: The Collection" }, null, [row(1, "remaster"), row(4, "dlc")], copy);
  expect(col.map((e) => [e.game.versionOf ?? null, e.copy.priceKind, e.copy.bundleWith])).toEqual([
    [null, "pack", "BioShock: The Collection"],
    [null, "pack", "BioShock: The Collection"],
  ]);
  const game = contentEntries("juego", { title: "Batman: Arkham Knight" }, 501, [row(11, "dlc")], copy);
  expect(game[0].game.versionOf).toBe(501);
  expect(game[0].copy.priceKind ?? null).toBeNull();
  const ed = contentEntries("edicion", { title: "Batman: Arkham City - Game of the Year Edition" }, 501, [row(21, "dlc")], copy);
  expect([ed[0].game.versionOf, ed[0].copy.priceKind, ed[0].copy.bundleWith]).toEqual([501, "pack", "Batman: Arkham City - Game of the Year Edition"]);
  expect([...col, ...game, ...ed].every((e) => e.game.status === "pendiente" && e.copy.platform === "PS4" && e.copy.format === "digital")).toBe(true);
});

test("el aviso cuenta juegos y DLC (los packs, como DLC)", () => {
  expect(contentsAdded([row(1, "remaster"), row(2, "main"), row(3, "remaster"), row(4, "pack")], "BioShock: The Collection")).toBe(
    "3 juegos y 1 DLC añadidos a BioShock: The Collection",
  );
  expect(contentsAdded([row(11, "dlc")], "Batman: Arkham Knight")).toBe("1 DLC añadido a Batman: Arkham Knight");
  expect(contentsAdded([row(1, "main")], "X")).toBe("1 juego añadido a X");
  expect(contentsAdded([row(11, "dlc"), row(12, "expansion")], "X")).toBe("2 DLC añadidos a X");
});

/* En pantalla: el cofre de «Añadir juego» pregunta qué más trae, con IGDB simulado. */

const stamp = "2026-12-09T10:00:00.000Z";
const fullWish = (patch: Partial<WishItem>): WishItem => ({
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
const SEARCH = [
  cat(9, "BioShock: The Collection", "bundle"),
  cat(3, "BioShock Infinite: The Complete Edition", "edition"),
  cat(501, "Batman: Arkham Knight", "main"),
  cat(7, "Hades", "main"),
];
const CONTENTS: Record<number, { source: ContentSource; baseIgdbId: number | null; items: CatalogGame[] }> = {
  9: {
    source: "coleccion",
    baseIgdbId: null,
    items: [cat(1, "BioShock Remastered", "remaster"), cat(2, "BioShock 2 Remastered", "remaster"), cat(3, "BioShock Infinite: The Complete Edition", "edition"), cat(5, "BioShock Skins", "pack")],
  },
  501: {
    source: "juego",
    baseIgdbId: 501,
    items: [
      cat(11, "Batman: Arkham Knight - A Matter of Family", "dlc"),
      cat(12, "Batman: Arkham Knight - Season of Infamy", "expansion"),
      cat(13, "Batman: Arkham Knight - Batgirl Skin", "pack"),
      cat(14, "Batman: Arkham Knight - Classic TV Batmobile", "pack"),
      cat(15, "Batman: Arkham Knight - Prestige Pack", "pack"),
    ],
  },
  7: { source: "nada", baseIgdbId: null, items: [] },
};
const infinite = { ...createGame({ title: "BioShock Infinite: The Complete Edition" }), igdbId: 3 };
const deseo = fullWish({ title: "BioShock 2 Remastered", igdbId: 2, platform: "PS4" });

/** IGDB simulado: la búsqueda y lo que trae cada juego; cuenta cuántas veces se pregunta qué trae. */
async function withCatalog(
  page: Page,
  contents: (id: number) => object | Promise<object> = (id) => ({ json: { ok: true, ...CONTENTS[id] } }),
  { wishlist = [] }: { wishlist?: WishItem[] } = {},
) {
  const asked = { count: 0 };
  await page.route("**/api/catalogo?*", (route) => {
    const q = (new URL(route.request().url()).searchParams.get("q") ?? "").toLowerCase();
    return route.fulfill({ json: { ok: true, results: SEARCH.filter((g) => g.title.toLowerCase().includes(q)) } });
  });
  await page.route("**/api/catalogo/contenido?*", async (route) => {
    asked.count++;
    return route.fulfill(await contents(Number(new URL(route.request().url()).searchParams.get("id"))));
  });
  await seedLibrary(page, { games: [infinite], copies: [createCopy(infinite.id, { platform: "PS4", format: "fisico" })], wishlist: [deseo, ...wishlist] });
  await page.goto("/biblioteca?agrupar=ninguno");
  return asked;
}

/** En el cofre, elige un juego de IGDB (o lo escribe a mano) y lo añade en PS4. */
async function addInChest(page: Page, title: string, { pick = true } = {}) {
  await page.getByRole("button", { name: "Añadir juego" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Añadir juego" });
  await dialog.getByLabel("Título").fill(title);
  if (pick) await dialog.getByRole("option", { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).click();
  await choosePlatform(dialog, "PS4");
  await dialog.getByRole("button", { name: /^Añadir (a la biblioteca|copia)$/ }).click();
  await expect(dialog.getByRole("button", { name: "Añadir otro" })).toBeVisible();
  return dialog;
}

const picker = (page: Page) => page.getByRole("region", { name: "¿Tienes también algo de esto?" });

test("al añadir una colección, sus juegos salen marcados y entran dentro de ella", async ({ page }) => {
  await withCatalog(page);
  const dialog = await addInChest(page, "BioShock: The Collection");
  await expect(dialog.getByText("¡Has conseguido BioShock: The Collection!")).toBeVisible();
  const list = picker(page);
  const games = list.getByRole("group", { name: "Juegos que trae" });
  await expect(games.getByRole("checkbox", { name: "BioShock Remastered" })).toBeChecked();
  await expect(games.getByRole("checkbox", { name: "BioShock 2 Remastered" })).toBeChecked();
  await expect(games.getByRole("listitem").filter({ hasText: "BioShock 2 Remastered" })).toContainText("En tus deseos");
  const owned = games.getByRole("listitem").filter({ hasText: "BioShock Infinite" });
  await expect(owned).toContainText("Ya lo tienes");
  await expect(owned.getByRole("checkbox")).toHaveCount(0);
  await list.getByRole("button", { name: "Añadir 2" }).click();
  await expect(page.getByText("2 juegos añadidos a BioShock: The Collection")).toBeVisible();
  await expect(list).toHaveCount(0);

  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(page.getByRole("list", { name: "Juegos" }).getByRole("link", { name: /^BioShock: The Collection/ })).toContainText("+2 juegos");
  await page.goto("/deseos");
  await expect(page.getByText("BioShock 2 Remastered")).toHaveCount(0);
});

test("«Deshacer» quita los juegos y devuelve el deseo", async ({ page }) => {
  await withCatalog(page);
  const dialog = await addInChest(page, "BioShock: The Collection");
  await picker(page).getByRole("button", { name: "Añadir 2" }).click();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(page.getByRole("list", { name: "Juegos" }).getByRole("link", { name: /^BioShock: The Collection/ })).not.toContainText("juego");
  await page.goto("/deseos");
  await expect(page.getByRole("button", { name: "BioShock 2 Remastered", exact: true })).toBeVisible();
});

test("en un juego normal, su DLC sale desmarcado y los packs, plegados", async ({ page }) => {
  await withCatalog(page);
  const dialog = await addInChest(page, "Batman: Arkham Knight");
  const list = picker(page);
  const stories = list.getByRole("group", { name: "Historias y expansiones" });
  await expect(stories.getByRole("checkbox")).toHaveCount(2);
  for (const box of await stories.getByRole("checkbox").all()) await expect(box).not.toBeChecked();
  await expect(list.getByRole("button", { name: "Añadir 0" })).toBeDisabled();
  await expect(list.getByRole("checkbox", { name: "Batgirl Skin" })).toHaveCount(0);
  await list.getByRole("button", { name: "▸ 3 packs más (trajes, mapas)" }).click();
  await expect(list.getByRole("checkbox", { name: "Batgirl Skin" })).toBeVisible();
  await stories.getByRole("checkbox", { name: "A Matter of Family" }).check();
  await list.getByRole("button", { name: "Añadir 1" }).click();
  await expect(page.getByText("1 DLC añadido a Batman: Arkham Knight")).toBeVisible();
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(page.getByRole("list", { name: "Juegos" }).getByRole("link", { name: /^Batman: Arkham Knight/ })).toContainText("+1 DLC");
});

test("«No tengo ninguno» cierra la lista sin añadir", async ({ page }) => {
  await withCatalog(page);
  const dialog = await addInChest(page, "Batman: Arkham Knight");
  await picker(page).getByRole("button", { name: "No tengo ninguno" }).click();
  await expect(picker(page)).toHaveCount(0);
  await expect(dialog.getByRole("heading", { name: "¿Qué has encontrado?" })).toBeVisible();
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(page.getByText("2 títulos · 2 copias")).toBeVisible();
});

test("si IGDB falla o no trae nada, el cofre funciona como siempre", async ({ page }) => {
  let mode: "normal" | "falla" | "tarde" = "normal";
  await withCatalog(page, async (id) => {
    if (mode === "falla") return { status: 502, json: { ok: false, reason: "error", message: "No se pudo consultar el catálogo." } };
    if (mode === "tarde") await new Promise((resolve) => setTimeout(resolve, 1500));
    return { json: { ok: true, ...CONTENTS[id] } };
  });
  let dialog = await addInChest(page, "Hades");
  await page.waitForTimeout(500);
  await expect(picker(page)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cerrar" }).click();

  mode = "falla";
  dialog = await addInChest(page, "Batman: Arkham Knight");
  await page.waitForTimeout(500);
  await expect(picker(page)).toHaveCount(0);
  await expect(page.getByText("No se pudo consultar")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cerrar" }).click();

  // Una respuesta que llega tarde, cuando ya se está añadiendo otro, no abre la lista.
  mode = "tarde";
  dialog = await addInChest(page, "BioShock: The Collection");
  await dialog.getByRole("button", { name: "Añadir otro" }).click();
  await page.waitForTimeout(2000);
  await expect(picker(page)).toHaveCount(0);
  await expect(dialog.getByLabel("Título")).toHaveValue("");
});

test("otra copia de un juego que ya tienes, o un título escrito a mano, no preguntan", async ({ page }) => {
  const asked = await withCatalog(page);
  let dialog = await addInChest(page, "BioShock Infinite: The Complete Edition");
  await expect(dialog.getByText("¡Otra copia de BioShock Infinite: The Complete Edition!")).toBeVisible();
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  dialog = await addInChest(page, "Un juego a mano", { pick: false });
  await page.waitForTimeout(500);
  expect(asked.count).toBe(0);
  await expect(picker(page)).toHaveCount(0);
});

/** En Deseos, «Ya lo tengo» del deseo `title` y «Pasar a la biblioteca». */
async function convertInWishlist(page: Page, title: string) {
  await page.goto("/deseos");
  await page.locator("section[aria-label='Deseos'] > ul > li").filter({ hasText: title }).getByRole("button", { name: "Ya lo tengo" }).click();
  const dialog = page.getByRole("dialog", { name: `Pasar «${title}» a la biblioteca` });
  await dialog.getByRole("button", { name: "Pasar a la biblioteca" }).click();
  return dialog;
}

test("«Ya lo tengo» de un deseo de IGDB pregunta qué más trae", async ({ page }) => {
  await withCatalog(page, undefined, { wishlist: [fullWish({ title: "Batman: Arkham Knight", igdbId: 501, platform: "PS4" })] });
  const dialog = await convertInWishlist(page, "Batman: Arkham Knight");
  const list = dialog.getByRole("region", { name: "¿Tienes también algo de esto?" });
  const dlc = list.getByRole("group", { name: "Historias y expansiones" });
  await expect(dlc).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Pasar a la biblioteca" })).toHaveCount(0);
  await dlc.getByRole("checkbox").first().check();
  // Fuera del cofre conserva su botón amarillo.
  await expect(list.getByRole("button", { name: "Añadir 1" })).toHaveCSS("background-color", "rgb(255, 221, 51)");
  await list.getByRole("button", { name: "Añadir 1" }).click();
  await expect(page.getByText("1 DLC añadido a Batman: Arkham Knight")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("«Batman: Arkham Knight» ya está en tu biblioteca")).toBeVisible();
  await page.goto("/biblioteca?agrupar=ninguno");
  await expect(page.getByRole("list", { name: "Juegos" }).getByRole("link", { name: /^Batman: Arkham Knight/ })).toContainText("+1 DLC");
});

test("«Ya lo tengo» como otra copia de un juego que ya tienes no pregunta", async ({ page }) => {
  const asked = await withCatalog(page, undefined, {
    wishlist: [fullWish({ title: "BioShock Infinite: The Complete Edition", igdbId: 3, platform: "PC" })],
  });
  const dialog = await convertInWishlist(page, "BioShock Infinite: The Complete Edition");
  await expect(page.getByText("«BioShock Infinite: The Complete Edition» ya está en tu biblioteca")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(asked.count).toBe(0);
});

const arkhamWish = () => fullWish({ title: "Batman: Arkham Knight", igdbId: 501, platform: "PS4" });
/** IGDB que no responde en 10 s. */
const slow = () => new Promise<object>((done) => setTimeout(() => done({ json: { ok: true, ...CONTENTS[501] } }), 10_000));

test("en Deseos, si IGDB tarda, el diálogo no se queda esperando", async ({ page }) => {
  await withCatalog(page, slow, { wishlist: [arkhamWish()] });
  const dialog = await convertInWishlist(page, "Batman: Arkham Knight");
  await expect(dialog.getByRole("button", { name: "Pasando…" })).toBeDisabled();
  // Mientras busca, no dice que ya lo tienes (lo acabas de pasar).
  await expect(dialog.getByText(/^Ya tienes/)).toHaveCount(0);
  await expect(dialog).toHaveCount(0, { timeout: 7000 });
});

test("en Deseos, la lista se anuncia y, al terminarla, «Ver ficha» del aviso funciona", async ({ page }) => {
  await withCatalog(page, undefined, { wishlist: [arkhamWish()] });
  const dialog = await convertInWishlist(page, "Batman: Arkham Knight");
  await expect(dialog.getByRole("heading", { name: "¿Tienes también algo de esto?" })).toBeFocused();
  // Mirar la lista con calma (más de lo que dura un aviso) no se lleva el «Ver ficha».
  await page.waitForTimeout(5000);
  await dialog.getByRole("button", { name: "No tengo ninguno" }).click();
  await expect(dialog).toHaveCount(0);
  await page.locator("[data-sonner-toast]").filter({ hasText: "ya está en tu biblioteca" }).getByRole("button", { name: "Ver ficha" }).click();
  await expect(page).toHaveURL(/\/juego\//);
});

test("en el cofre, al cerrar la lista el foco vuelve a «Apuntar detalles»", async ({ page }) => {
  await withCatalog(page);
  await addInChest(page, "Batman: Arkham Knight");
  await picker(page).getByRole("button", { name: "No tengo ninguno" }).click();
  await expect(page.getByRole("button", { name: "Apuntar detalles" })).toBeFocused();
});
