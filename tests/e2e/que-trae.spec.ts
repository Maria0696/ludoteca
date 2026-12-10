import { type Locator, type Page, expect, test } from "@playwright/test";
import { canAskContents } from "../../src/lib/contents";
import { type Copy, type Game, type GameType, type WishItem, copyLabels, createCopy, createGame } from "../../src/lib/model";
import { seedLibrary } from "./helpers";
import { CONTENTS, cat, fullWish } from "./igdb-contents";

/* En la ficha, «¿Qué trae?»: lo que trae un juego que ya tienes, de IGDB, para marcar lo que tengas. */

const game = (title: string, igdbId: number | null, gameType: GameType | null = null, patch: Partial<Game> = {}): Game => ({
  ...createGame({ title }),
  igdbId,
  gameType,
  ...patch,
});
const ps4 = (g: Game): Copy => createCopy(g.id, { platform: "PS4", format: "fisico" });

test("solo se pregunta por juegos de IGDB que pueden traer algo", () => {
  const one = (g: Game) => [ps4(g)];
  for (const type of [null, "main", "bundle", "edition"] as const) {
    const g = game("X", 1, type);
    expect(canAskContents(g, one(g))).toBe(true);
  }
  const noIgdb = game("X", null);
  expect(canAskContents(noIgdb, one(noIgdb))).toBe(false);
  for (const type of ["dlc", "expansion", "pack", "update"] as const) {
    const g = game("X", 1, type);
    expect(canAskContents(g, one(g))).toBe(false);
  }
  expect(canAskContents(game("X", 1), [])).toBe(false);
});

/* En pantalla, con IGDB simulado. */

const arkham = game("Batman: Arkham Knight", 501, "main");
const family = game("Batman: Arkham Knight - A Matter of Family", 11, "dlc", { versionOf: 501 });

/** Siembra la biblioteca, simula lo que trae cada juego y abre la ficha de `open`. Cuenta las peticiones. */
async function onDetail(
  page: Page,
  {
    games,
    copies,
    wishlist = [],
    open,
    contents = (id) => ({ json: { ok: true, ...CONTENTS[id] } }),
  }: { games: Game[]; copies: Copy[]; wishlist?: WishItem[]; open: Game; contents?: (id: number) => object | Promise<object> },
) {
  const asked = { count: 0 };
  await page.route("**/api/catalogo/contenido?*", async (route) => {
    asked.count++;
    return route.fulfill(await contents(Number(new URL(route.request().url()).searchParams.get("id"))));
  });
  await seedLibrary(page, { games, copies, wishlist });
  await page.goto(`/juego/${open.id}`);
  await expect(page.getByRole("heading", { level: 1, name: open.title })).toBeVisible();
  return asked;
}

const dlcWindow = (page: Page) => page.getByRole("region", { name: "Contenido" });
const sheet = (page: Page, title: string) => page.getByRole("dialog", { name: `¿Qué trae «${title}»?` });

test("en la ficha, «¿Qué trae?» abre la lista y añade el DLC dentro del juego", async ({ page }) => {
  await onDetail(page, { games: [arkham, family], copies: [ps4(arkham), ps4(family)], open: arkham });
  await dlcWindow(page).getByRole("button", { name: "¿Qué trae?" }).click();
  const dialog = sheet(page, "Batman: Arkham Knight");
  const list = dialog.getByRole("region", { name: "¿Tienes también algo de esto?" });
  await expect(list.getByRole("listitem").filter({ hasText: "A Matter of Family" })).toContainText("Ya lo tienes");
  await list.getByRole("checkbox", { name: "Season of Infamy" }).check();
  await list.getByRole("button", { name: "Añadir 1" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("1 DLC añadido a Batman: Arkham Knight")).toBeVisible();
  await expect(dlcWindow(page)).toContainText("2 DLC");
  await expect(dlcWindow(page)).toContainText("Season of Infamy");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(dlcWindow(page)).toContainText("1 DLC");
});

test("cerrar la hoja con la X no añade nada", async ({ page }) => {
  await onDetail(page, { games: [arkham, family], copies: [ps4(arkham), ps4(family)], open: arkham });
  await dlcWindow(page).getByRole("button", { name: "¿Qué trae?" }).click();
  const dialog = sheet(page, "Batman: Arkham Knight");
  await dialog.getByRole("checkbox", { name: "Season of Infamy" }).check();
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(dlcWindow(page)).toContainText("1 DLC");
  await expect(dlcWindow(page).getByRole("list", { name: "DLC", exact: true })).not.toContainText("Season of Infamy");
  await expect(dlcWindow(page).getByRole("list", { name: "No lo tienes" })).toContainText("Season of Infamy");
});

test("un DLC no tiene ventana de DLC; un juego sin IGDB, sí, para añadirlo a mano", async ({ page }) => {
  const loose = game("Juego sin IGDB", null);
  await onDetail(page, { games: [arkham, family, loose], copies: [ps4(arkham), ps4(family), ps4(loose)], open: family });
  await expect(page.getByRole("button", { name: "¿Qué trae?" })).toHaveCount(0);
  await expect(dlcWindow(page)).toHaveCount(0);
  await page.goto(`/juego/${loose.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Juego sin IGDB" })).toBeVisible();
  await expect(dlcWindow(page)).toContainText("Ninguno apuntado. Añade a mano lo que tengas.");
  await expect(dlcWindow(page).getByRole("button", { name: "¿Qué trae?" })).toHaveCount(0);
  await expect(dlcWindow(page).getByRole("button", { name: "Añadir a mano" })).toBeVisible();
});

test("la ventana enseña sola lo que trae según IGDB: lo tuyo con su estado y lo demás, «No lo tienes»", async ({ page }) => {
  const wish = fullWish({ title: "Batman: Arkham Knight - Season of Infamy", igdbId: 12 });
  await onDetail(page, { games: [arkham, family], copies: [ps4(arkham), ps4(family)], wishlist: [wish], open: arkham });
  const win = dlcWindow(page);
  await expect(win.getByText("Tienes 1 DLC de 2 · 0 superados")).toBeVisible();
  await expect(win.getByRole("list", { name: "DLC", exact: true }).getByRole("combobox", { name: `Estado de ${family.title}` })).toBeVisible();
  // Lo que no tienes, sin estado; si lo deseas, lo dice.
  const missing = win.getByRole("list", { name: "No lo tienes" }).getByRole("listitem");
  await expect(missing).toHaveCount(1);
  await expect(missing).toContainText("Season of Infamy · expansión");
  await expect(missing).toContainText("En tus deseos");
  await expect(missing.getByRole("combobox")).toHaveCount(0);
  // Los packs (trajes, extras), plegados.
  await expect(win.getByRole("list", { name: "Packs que no tienes" })).toHaveCount(0);
  await win.getByRole("button", { name: "Ver los 3 packs (trajes, extras)" }).click();
  const packs = win.getByRole("list", { name: "Packs que no tienes" }).getByRole("listitem");
  await expect(packs).toHaveCount(3);
  await expect(packs.first()).toContainText("No lo tienes");
  await win.getByRole("button", { name: "Ocultar los packs" }).click();
  await expect(packs).toHaveCount(0);
});

test("lo de IGDB se pregunta una vez y se recuerda; «¿Qué trae?» lo pone al día", async ({ page }) => {
  const extra = cat(16, "Batman: Arkham Knight - Nueva historia", "dlc");
  let withExtra = false;
  const asked = await onDetail(page, {
    games: [arkham],
    copies: [ps4(arkham)],
    open: arkham,
    contents: (id) =>
      new Promise((done) => setTimeout(() => done({ json: { ok: true, ...CONTENTS[id], items: [...CONTENTS[id].items, ...(withExtra ? [extra] : [])] } }), 800)),
  });
  const win = dlcWindow(page);
  await expect(win).toContainText("Mirando en IGDB qué tiene…");
  await expect(win.getByText("No tienes ninguno de los 2 DLC.")).toBeVisible();
  await page.reload();
  await expect(win.getByText("No tienes ninguno de los 2 DLC.")).toBeVisible();
  expect(asked.count).toBe(1);

  withExtra = true;
  await askIn(page).click();
  await sheet(page, "Batman: Arkham Knight").getByRole("button", { name: "No tengo ninguno" }).click();
  await expect(win.getByText("No tienes ninguno de los 3 DLC.")).toBeVisible();
  await expect(win.getByRole("list", { name: "No lo tienes" })).toContainText("Nueva historia");
  expect(asked.count).toBe(2);
});

test("«Añadir a mano» apunta un DLC que IGDB no tiene dentro del juego; «Deshacer» lo quita", async ({ page }) => {
  await onDetail(page, { games: [arkham], copies: [ps4(arkham)], open: arkham });
  const win = dlcWindow(page);
  await win.getByRole("button", { name: "Añadir a mano" }).click();
  const dialog = page.getByRole("dialog", { name: "Añadir a «Batman: Arkham Knight»" });
  await expect(dialog.getByLabel("Nombre")).toBeFocused();
  await dialog.getByRole("button", { name: "Añadir", exact: true }).click();
  await expect(dialog.getByText("Escribe su nombre.")).toBeVisible();
  await dialog.getByLabel("Nombre").fill("Misión de un fan");
  await dialog.getByRole("radiogroup", { name: "Qué es" }).getByRole("radio", { name: "Expansión" }).click();
  await dialog.getByRole("button", { name: "Añadir", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("«Misión de un fan» añadido a Batman: Arkham Knight")).toBeVisible();
  await expect(win.getByText("Tienes 1 DLC de 3 · 0 superados")).toBeVisible();
  const own = win.getByRole("list", { name: "DLC", exact: true });
  await expect(own).toContainText("Misión de un fan · expansión");
  await expect(win.getByRole("button", { name: "Añadir a mano" })).toBeFocused();

  // Va dentro del juego: su ficha vuelve a él, con su copia en la misma plataforma.
  await own.getByRole("link", { name: "Misión de un fan" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Misión de un fan" })).toBeVisible();
  await expect(page.getByRole("link", { name: `DLC de «${arkham.title}»` })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tus copias" })).toContainText("PS4");
  await page.goBack();
  await win.getByRole("button", { name: "Añadir a mano" }).click();
  await dialog.getByLabel("Nombre").fill("Otra cosa");
  await dialog.getByRole("button", { name: "Añadir", exact: true }).click();
  await expect(own).toContainText("Otra cosa · DLC");
  await page.getByRole("listitem").filter({ hasText: "«Otra cosa» añadido" }).getByRole("button", { name: "Deshacer" }).click();
  await expect(own).not.toContainText("Otra cosa");
});

test("las copias se distinguen al elegir: si coinciden, con su tienda; si aun así, con su puesto", () => {
  const g = game("X", 1);
  const pc = (store: string | null) => createCopy(g.id, { platform: "PC", format: "digital", store });
  const ps = ps4(g);
  const [steam, epic, a, b] = [pc("Steam"), pc("Epic Games"), pc(null), pc(null)];
  const labels = copyLabels([ps, steam, epic, a, b]);
  expect([ps, steam, epic, a, b].map((c) => labels.get(c.id))).toEqual([
    "PS4 · Físico",
    "PC · Digital · Steam",
    "PC · Digital · Epic Games",
    "PC · Digital · 1.ª copia",
    "PC · Digital · 2.ª copia",
  ]);
});

test("«Añadir a mano» con dos copias de PC en digital: se ve en cuál entra", async ({ page }) => {
  const steam = createCopy(arkham.id, { platform: "PC", format: "digital", store: "Steam" });
  const epic = createCopy(arkham.id, { platform: "PC", format: "digital", store: "Epic Games" });
  await onDetail(page, { games: [arkham], copies: [steam, epic], open: arkham });
  await dlcWindow(page).getByRole("button", { name: "Añadir a mano" }).click();
  const dialog = page.getByRole("dialog", { name: "Añadir a «Batman: Arkham Knight»" });
  const into = dialog.getByRole("radiogroup", { name: "Entra en" });
  await expect(into.getByRole("radio")).toHaveText(["PC · Digital · Steam", "PC · Digital · Epic Games"]);
  await into.getByRole("radio", { name: "PC · Digital · Epic Games" }).click();
  await dialog.getByLabel("Nombre").fill("Misión de un fan");
  await dialog.getByRole("button", { name: "Añadir", exact: true }).click();
  await dlcWindow(page).getByRole("list", { name: "DLC", exact: true }).getByRole("link", { name: "Misión de un fan" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Misión de un fan" })).toBeVisible();
  await page.getByRole("region", { name: "Tus copias" }).getByRole("button", { name: /^PC Digital/ }).click();
  await expect(page.getByRole("region", { name: "Tus copias" }).getByRole("button", { name: /^Tienda: Epic Games/ })).toBeVisible();
});

test("sin IGDB o en una colección, lo añadido a mano va «En un pack con» el juego", async ({ page }) => {
  const loose = game("Juego sin IGDB", null);
  const bioshock = game("BioShock: The Collection", 9, "bundle");
  await onDetail(page, { games: [loose, bioshock], copies: [ps4(loose), ps4(bioshock)], open: loose });
  await dlcWindow(page).getByRole("button", { name: "Añadir a mano" }).click();
  const dialog = page.getByRole("dialog", { name: "Añadir a «Juego sin IGDB»" });
  await dialog.getByLabel("Nombre").fill("Capítulo extra");
  await dialog.getByRole("button", { name: "Añadir", exact: true }).click();
  await expect(dlcWindow(page).getByRole("list", { name: "DLC", exact: true })).toContainText("Capítulo extra");

  // En una colección se puede apuntar un juego: entra en «Juegos».
  await page.goto(`/juego/${bioshock.id}`);
  const inc = page.getByRole("region", { name: "Juegos" });
  await page.getByRole("button", { name: "Añadir a mano" }).click();
  const more = page.getByRole("dialog", { name: "Añadir a «BioShock: The Collection»" });
  await expect(more.getByRole("radiogroup", { name: "Qué es" }).getByRole("radio", { name: "Juego" })).toHaveAttribute("aria-checked", "true");
  await more.getByLabel("Nombre").fill("BioShock 2: Minerva's Den");
  await more.getByRole("button", { name: "Añadir", exact: true }).click();
  const list = inc.getByRole("list", { name: "Juegos" });
  await expect(list).toContainText("BioShock 2: Minerva's Den");
  await list.getByRole("link", { name: "BioShock 2: Minerva's Den" }).click();
  await expect(page.getByRole("link", { name: `En «${bioshock.title}»` })).toBeVisible();
});

test("en un juego que no es colección también se apunta un juego que trae dentro: entra en «Juegos»", async ({ page }) => {
  const ac3 = game("Assassin's Creed III Remastered", 7, "main");
  await onDetail(page, { games: [ac3], copies: [ps4(ac3)], open: ac3 });
  await dlcWindow(page).getByRole("button", { name: "Añadir a mano" }).click();
  const dialog = page.getByRole("dialog", { name: `Añadir a «${ac3.title}»` });
  const kinds = dialog.getByRole("radiogroup", { name: "Qué es" }).getByRole("radio");
  await expect(kinds).toHaveText(["DLC", "Expansión", "Juego"]);
  await kinds.filter({ hasText: "Juego" }).click();
  await dialog.getByLabel("Nombre").fill("Assassin's Creed Liberation Remastered");
  await dialog.getByRole("button", { name: "Añadir", exact: true }).click();
  const list = page.getByRole("region", { name: "Juegos" }).getByRole("list", { name: "Juegos" });
  await expect(list).toContainText("Assassin's Creed Liberation Remastered");
  await list.getByRole("link", { name: "Assassin's Creed Liberation Remastered" }).click();
  await expect(page.getByRole("link", { name: `En «${ac3.title}»` })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tus copias" })).toContainText("PS4");

  // La papelera lo borra de la biblioteca; «Deshacer» lo devuelve.
  await page.goBack();
  await list.getByRole("button", { name: "Borrar «Assassin's Creed Liberation Remastered»" }).click();
  await expect(page.getByText("«Assassin's Creed Liberation Remastered» eliminado de la biblioteca")).toBeVisible();
  await expect(page.getByRole("region", { name: "Juegos" })).toHaveCount(0);
  await page.getByRole("listitem").filter({ hasText: "eliminado de la biblioteca" }).getByRole("button", { name: "Deshacer" }).click();
  await expect(list.getByRole("link", { name: "Assassin's Creed Liberation Remastered" })).toBeVisible();
});

const askIn = (page: Page, region = "Contenido") => page.getByRole("region", { name: region }).getByRole("button", { name: "¿Qué trae?" });

test("si no hay nada que añadir, la hoja lo dice", async ({ page }) => {
  const hades = game("Hades", 7, "main");
  // Lo que trae Arkham, todo ya en la biblioteca.
  const owned = CONTENTS[501].items.map((c) => game(c.title, c.igdbId, c.gameType ?? null, { versionOf: 501 }));
  let broken = false;
  await onDetail(page, {
    games: [hades, arkham, ...owned],
    copies: [ps4(hades), ps4(arkham), ...owned.map(ps4)],
    open: hades,
    contents: (id) => (broken ? { status: 502, json: { ok: false, reason: "error", message: "x" } } : { json: { ok: true, ...CONTENTS[id] } }),
  });
  const cases: [Game, string, () => void][] = [
    [hades, "IGDB no tiene nada más de este juego.", () => {}],
    [arkham, "Ya tienes todo lo que trae según IGDB.", () => {}],
    [hades, "IGDB no responde ahora; prueba en un rato.", () => (broken = true)],
  ];
  for (const [g, message, before] of cases) {
    before();
    await page.goto(`/juego/${g.id}`);
    await askIn(page).click();
    const dialog = sheet(page, g.title);
    await expect(dialog).toContainText(message);
    await dialog.getByRole("button", { name: "Cerrar" }).last().click();
    await expect(dialog).toHaveCount(0);
  }
});

test("mientras busca, el botón dice «Buscando…» y no abre dos hojas", async ({ page }) => {
  const asked = await onDetail(page, {
    games: [arkham],
    copies: [ps4(arkham)],
    open: arkham,
    contents: (id) => new Promise((done) => setTimeout(() => done({ json: { ok: true, ...CONTENTS[id] } }), 1500)),
  });
  await askIn(page).click();
  const busy = page.getByRole("region", { name: "Contenido" }).getByRole("button", { name: "Buscando…" });
  await expect(busy).toBeDisabled();
  await busy.click({ force: true });
  await expect(sheet(page, "Batman: Arkham Knight")).toHaveCount(1);
  // Una pregunta al abrir la ficha (la lista de la ventana) y otra al pedirlo: no dos.
  expect(asked.count).toBe(2);
  await sheet(page, "Batman: Arkham Knight").getByRole("button", { name: "No tengo ninguno" }).click();

  // Si sales de la ficha mientras busca, la respuesta tardía no abre nada.
  await askIn(page).click();
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Biblioteca" }).click();
  await page.waitForTimeout(2000);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("con varias copias, eliges en cuál entra", async ({ page }) => {
  const pc = createCopy(arkham.id, { platform: "PC", format: "digital" });
  await onDetail(page, { games: [arkham], copies: [ps4(arkham), pc], open: arkham });
  await page.getByRole("region", { name: "Tus copias" }).getByRole("button", { name: /^PC Digital/ }).click();
  await askIn(page).click();
  const dialog = sheet(page, "Batman: Arkham Knight");
  await expect(dialog.getByRole("radiogroup", { name: "Entra en" }).getByRole("radio", { name: "PC · Digital" })).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("checkbox", { name: "Season of Infamy" }).check();
  await dialog.getByRole("button", { name: "Añadir 1" }).click();
  await page.getByRole("region", { name: "Contenido" }).getByRole("link", { name: /Season of Infamy/ }).click();
  await expect(page.getByRole("region", { name: "Tus copias" })).toContainText("PC");
});

test("con una sola copia no hay que elegir", async ({ page }) => {
  await onDetail(page, { games: [arkham], copies: [ps4(arkham)], open: arkham });
  await askIn(page).click();
  await expect(sheet(page, "Batman: Arkham Knight").getByRole("region", { name: "¿Tienes también algo de esto?" })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "Entra en" })).toHaveCount(0);
});

test("en una colección, sus juegos van en «Juegos» y los botones, una vez, arriba de «Contenido»", async ({ page }) => {
  const bioshock = game("BioShock: The Collection", 9, "bundle");
  await onDetail(page, { games: [bioshock], copies: [ps4(bioshock)], open: bioshock });
  // Lo que trae según IGDB: sus juegos, en «Juegos»; sus packs, en «DLC».
  await expect(page.getByRole("region", { name: "Juegos" })).toContainText("No tienes ninguno de los 3 juegos.");
  await expect(page.getByRole("button", { name: "¿Qué trae?" })).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Juegos" }).getByRole("button", { name: "¿Qué trae?" })).toHaveCount(0);
  await askIn(page).click();
  const dialog = sheet(page, "BioShock: The Collection");
  await expect(dialog.getByRole("checkbox", { name: "BioShock Remastered" })).toBeChecked();
  await dialog.getByRole("button", { name: "Añadir 3" }).click();
  await expect(page.getByRole("region", { name: "Juegos" })).toContainText("BioShock Remastered");
});

test("en el móvil, el botón se ve también con la ventana plegada y no tapa «Ocultar» ni «Mostrar»", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await onDetail(page, { games: [arkham, family], copies: [ps4(arkham), ps4(family)], open: arkham });
  const win = page.getByRole("region", { name: "Contenido" });
  const ask = askIn(page);
  const overlap = async (toggle: Locator) => {
    await expect(toggle).toBeVisible();
    await expect(ask).toBeVisible();
    const a = (await ask.boundingBox())!;
    const t = (await toggle.boundingBox())!;
    return a.x < t.x + t.width && t.x < a.x + a.width && a.y < t.y + t.height && t.y < a.y + a.height;
  };
  // Llega abierta; plegada, el botón sigue a la vista.
  expect(await overlap(win.getByRole("button", { name: "Ocultar Contenido" }))).toBe(false);
  await win.getByRole("button", { name: "Ocultar Contenido" }).click();
  expect(await overlap(win.getByRole("button", { name: "Mostrar Contenido" }))).toBe(false);
  await expect(win.getByText(/0 superados/)).toBeHidden();
});

/** ¿Se pisan el botón «¿Qué trae?» y el de plegar de su ventana? */
async function overlapsToggle(page: Page, region: string) {
  const win = page.getByRole("region", { name: region });
  const toggle = win.getByRole("button", { name: new RegExp(`^(Mostrar|Ocultar) ${region}$`) });
  await expect(toggle).toBeVisible();
  const a = (await askIn(page, region).boundingBox())!;
  const t = (await toggle.boundingBox())!;
  return a.x < t.x + t.width && t.x < a.x + a.width && a.y < t.y + t.height && t.y < a.y + a.height;
}

test("en el móvil, la tableta y el ordenador, «¿Qué trae?» no queda debajo de «Ocultar»", async ({ page }) => {
  const bioshock = game("BioShock: The Collection", 9, "bundle");
  await page.setViewportSize({ width: 390, height: 844 });
  await onDetail(page, { games: [bioshock, arkham], copies: [ps4(bioshock), ps4(arkham)], open: bioshock });
  expect(await overlapsToggle(page, "Contenido")).toBe(false);
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto(`/juego/${arkham.id}`);
  expect(await overlapsToggle(page, "Contenido")).toBe(false);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(await overlapsToggle(page, "Contenido")).toBe(false);
});

test("los botones de la hoja llevan la letra de la lista, no la de la ficha", async ({ page }) => {
  await onDetail(page, { games: [arkham], copies: [ps4(arkham)], open: arkham });
  await askIn(page).click();
  const list = sheet(page, "Batman: Arkham Knight").getByRole("region", { name: "¿Tienes también algo de esto?" });
  const font = (el: Element) => getComputedStyle(el).fontFamily;
  const heading = await list.getByRole("heading", { name: "¿Tienes también algo de esto?" }).evaluate(font);
  expect(await list.getByRole("button", { name: "No tengo ninguno" }).evaluate(font)).toBe(heading);
});

test("el foco: al abrir, en la hoja; al cerrarla, vuelve a «¿Qué trae?»", async ({ page }) => {
  const hades = game("Hades", 7, "main");
  await onDetail(page, { games: [arkham, hades], copies: [ps4(arkham), ps4(hades)], open: arkham });
  await askIn(page).click();
  const dialog = sheet(page, "Batman: Arkham Knight");
  await expect(dialog.getByRole("heading", { name: "¿Tienes también algo de esto?" })).toBeFocused();
  await dialog.getByRole("button", { name: "No tengo ninguno" }).click();
  await expect(askIn(page)).toBeFocused();
  // Con un mensaje, el foco va a su «Cerrar» (y así se lee).
  await page.goto(`/juego/${hades.id}`);
  await askIn(page).click();
  const message = sheet(page, "Hades");
  await expect(message.getByRole("button", { name: "Cerrar" }).last()).toBeFocused();
  await message.getByRole("button", { name: "Cerrar" }).last().click();
  await expect(askIn(page)).toBeFocused();
});
