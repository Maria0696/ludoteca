import { type Page, expect, test } from "@playwright/test";
import { createBackup, parseBackup, planImport, resolveImport } from "../../src/lib/backup";
import { type Game, type SagaExtra, createGame, emptyLibrary } from "../../src/lib/model";
import {
  absorbExtras,
  buildStories,
  findOwned,
  groupMarks,
  isWished,
  missingGroups,
  nextInGroups,
  orderStory,
  ownedExtras,
  placeInStory,
  platformChips,
  roleOf,
  stopPlatforms,
  storyGroups,
  storyStops,
} from "../../src/lib/sagas";
import { openApp, reloadApp, seedDemo } from "./helpers";

/* Sagas a mano: juegos de una saga que no tienes (guardados aparte), buscados en IGDB, con «Añadir a deseos». */

const stamp = "2026-11-25T10:00:00.000Z";
const extra = (patch: Partial<SagaExtra>): SagaExtra => ({
  id: crypto.randomUUID(),
  saga: "Jedi",
  title: "Jedi: precuela",
  igdbId: 9,
  coverUrl: null,
  releaseDate: "2015-01-01",
  sagaOrder: null,
  createdAt: stamp,
  updatedAt: stamp,
  ...patch,
});

/** Cambia la biblioteca guardada en el navegador (juegos por título, y lo que se añade a cada colección). */
async function seed(page: Page, patches: Record<string, Record<string, unknown>>, add: { extras?: unknown[]; wishlist?: unknown[] } = {}) {
  await page.evaluate(
    ({ patches, add }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("ludoteca", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("library", "readwrite");
          // Hasta que la transacción no termina, lo escrito no está guardado: ir a otra página antes lo perdería.
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          const cursor = tx.objectStore("library").openCursor();
          cursor.onsuccess = () => {
            const c = cursor.result;
            if (!c) return;
            const value = c.value as { games?: Record<string, unknown>[]; extras?: unknown[]; wishlist?: unknown[] };
            for (const g of value.games ?? []) Object.assign(g, patches[g.title as string] ?? {});
            if (add.extras) value.extras = [...(value.extras ?? []), ...add.extras];
            if (add.wishlist) value.wishlist = [...(value.wishlist ?? []), ...add.wishlist];
            c.update(value);
            c.continue();
          };
        };
      }),
    { patches, add },
  );
}

test("las copias de seguridad guardan los juegos de saga que no tienes; las antiguas, sin ellos, siguen sirviendo", () => {
  const library = { ...emptyLibrary(), games: [createGame({ title: "Jedi" })], extras: [extra({})] };
  const backup = createBackup(library);
  expect(backup.data.extras).toHaveLength(1);
  const parsed = parseBackup(JSON.stringify(backup));
  if (!parsed.ok) throw new Error(parsed.errors.join(", "));
  expect(parsed.backup.data.extras).toHaveLength(1);
  // En una biblioteca vacía, vuelven al importarla.
  expect(resolveImport(planImport(emptyLibrary(), parsed.backup), {}).extras).toHaveLength(1);
  // Una copia de antes no los trae, y se sigue leyendo.
  const old = parseBackup(JSON.stringify({ ...backup, data: { games: backup.data.games, copies: [], wishlist: [] } }));
  if (!old.ok) throw new Error(old.errors.join(", "));
  expect(old.backup.data.extras).toEqual([]);
});

test("un juego que faltaba en una saga llega desde Deseos y ocupa su sitio", async ({ page }) => {
  await seedDemo(page);
  await seed(
    page,
    { Hades: { saga: "Prueba" } },
    {
      extras: [extra({ saga: "Prueba", title: "Hades II", igdbId: 555, releaseDate: "2025-09-25" })],
      wishlist: [{ id: crypto.randomUUID(), title: "Hades II", igdbId: 555, platform: "PC", priority: "media", genres: [], prices: [], createdAt: stamp, updatedAt: stamp }],
    },
  );
  await openApp(page, "/deseos");
  await page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Hades II" }).getByRole("button", { name: "Ya lo tengo" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Pasar a la biblioteca" }).click();
  await expect(page.getByText("«Hades II» ya está en tu biblioteca")).toBeVisible();
  // En la saga ya es suyo: dos paradas propias y ninguna hueca.
  await openApp(page, "/sagas?saga=Prueba");
  const stops = page.getByRole("list", { name: "Juegos de la saga" }).getByRole("listitem");
  await expect(stops).toHaveCount(2);
  await expect(stops.filter({ hasText: "No lo tienes" })).toHaveCount(0);
  await expect(stops.nth(1)).toContainText("Hades II");
});

const game = (title: string, patch: Partial<Game>): Game => ({ ...createGame({ title }), ...patch });
const fallen = game("Jedi: Fallen Order", { saga: "Jedi", releaseDate: "2019-11-15", igdbId: 1 });
const survivor = game("Jedi: Survivor", { saga: "Jedi", releaseDate: "2023-04-28", igdbId: 2 });
const prequel = extra({ title: "Jedi: precuela", releaseDate: "2015-01-01", igdbId: 3 });
const titleOf = (s: { kind: string; game?: Game; extra?: SagaExtra }) => (s.kind === "juego" ? s.game!.title : s.extra!.title);

test("las paradas mezclan los tuyos y los que faltan, en su orden", () => {
  const [story] = buildStories([survivor, fallen], [prequel]);
  expect(storyStops(story, "lanzamiento", true).map(titleOf)).toEqual(["Jedi: precuela", "Jedi: Fallen Order", "Jedi: Survivor"]);
  expect(storyStops(story, "lanzamiento", false).map(titleOf)).toEqual(["Jedi: Fallen Order", "Jedi: Survivor"]);
  // Los tuyos, solos, para el puesto y «Siguiente».
  expect(orderStory(story, "lanzamiento").map((g) => g.title)).toEqual(["Jedi: Fallen Order", "Jedi: Survivor"]);
  // Uno tuyo y uno que falta ya son una historia.
  expect(buildStories([fallen], [prequel])).toHaveLength(1);
});

test("con los que faltan ocultos, mover uno tuyo no los mueve", () => {
  const [story] = buildStories([fallen, survivor], [prequel]);
  expect(placeInStory(story, survivor.id, 0, false)).toEqual([
    { kind: "falta", id: prequel.id, sagaOrder: 1 },
    { kind: "juego", id: survivor.id, sagaOrder: 2 },
    { kind: "juego", id: fallen.id, sagaOrder: 3 },
  ]);
  // Con todos a la vista, se coloca entre todos.
  expect(placeInStory(story, prequel.id, 2, true).map((p) => p.id)).toEqual([fallen.id, survivor.id, prequel.id]);
});

test("lo que falta en IGDB descarta lo que ya tienes o ya está", () => {
  const [story] = buildStories([fallen, survivor], [prequel]);
  const catalog = [1, 2, 3, 4].map((igdbId) => ({ igdbId, title: `Juego ${igdbId}`, coverUrl: null, releaseDate: null }));
  expect(missingGroups(story, catalog, [fallen, survivor]).map((g) => g.lead.igdbId)).toEqual([4]);
});

/** Un juego del catálogo, como lo devuelve /api/catalogo. */
const catalogGame = (igdbId: number, title: string, releaseDate: string | null = null) => ({
  igdbId, title, year: releaseDate ? Number(releaseDate.slice(0, 4)) : null, coverUrl: null, backdropUrl: null, genres: [], platforms: ["PC"],
  modes: [], moods: [], lengthHours: null, criticRating: null, summary: null, developer: null, franchise: null, saga: null, gameType: null, baseGame: null, releaseDate, ageRating: null,
});
/** Pulsa «Deshacer» en el aviso que dice `text`. */
const toastUndo = (page: Page, text: string) =>
  page.getByRole("region", { name: /^Notifications/ }).getByRole("listitem").filter({ hasText: text }).getByRole("button", { name: "Deshacer" }).click();

const stopsOf = (page: Page) => page.getByRole("list", { name: "Juegos de la saga" }).getByRole("listitem");

async function searchAndPick(page: Page, dialogName: RegExp, query: string, title: string) {
  const dialog = page.getByRole("dialog", { name: dialogName });
  await dialog.getByRole("searchbox", { name: "Buscar en IGDB" }).fill(query);
  await dialog.getByRole("button", { name: new RegExp(`^${title}`) }).click();
}

test("sin historias, la pantalla es el mapa en blanco", async ({ page }) => {
  await seedDemo(page);
  await openApp(page, "/sagas");
  await expect(page.getByText("Tu primer mapa está por dibujar")).toBeVisible();
  await expect(page.getByRole("button", { name: "Traer sagas de IGDB" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nueva saga" })).toBeVisible();
});

test("añadir a una saga un juego que no tienes lo pone en el camino; uno que tienes entra como tuyo", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { saga: "Prueba" }, Celeste: { saga: "Prueba" }, "Hollow Knight": { igdbId: 888 } });
  await page.route("**/api/catalogo?*", (route) => {
    const q = new URL(route.request().url()).searchParams.get("q") ?? "";
    return route.fulfill({ json: { ok: true, results: q.startsWith("hol") ? [catalogGame(888, "Hollow Knight", "2017-02-24")] : [catalogGame(777, "Hades II", "2025-09-25")] } });
  });
  await openApp(page, "/sagas?saga=Prueba");
  await page.getByRole("button", { name: "Añadir a la saga" }).click();
  await searchAndPick(page, /^Añadir a «Prueba»/, "hades", "Hades II");
  await expect(stopsOf(page).filter({ hasText: "Hades II" })).toContainText("No lo tienes");
  await page.getByRole("button", { name: "Añadir a la saga" }).click();
  await searchAndPick(page, /^Añadir a «Prueba»/, "hollow", "Hollow Knight");
  await expect(stopsOf(page)).toHaveCount(4);
  await expect(stopsOf(page).filter({ hasText: "Hollow Knight" })).not.toContainText("No lo tienes");
  await reloadApp(page);
  await expect(stopsOf(page)).toHaveCount(4);
});

test("los que faltan se enseñan u ocultan, se añaden a deseos y se quitan de la saga", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { saga: "Prueba" }, Celeste: { saga: "Prueba" } }, { extras: [extra({ saga: "Prueba", title: "Hades II", igdbId: 555, releaseDate: "2025-09-25" })] });
  await openApp(page, "/sagas?saga=Prueba");
  const toggle = page.getByRole("switch", { name: "Los que me faltan" });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(stopsOf(page).filter({ hasText: "Hades II" })).toHaveCount(0);
  await toggle.click();
  // Un corazón, sin texto: así las sagas no van tan cargadas.
  const wish = page.getByRole("button", { name: "Añadir «Hades II» a deseos" });
  await expect(wish).toHaveText("");
  await wish.click();
  await expect(stopsOf(page).filter({ hasText: "Hades II" })).toContainText("En deseos");
  await expect(stopsOf(page).filter({ hasText: "Hades II" }).locator("[data-en-deseos]")).toHaveCount(1);
  // El corazón rojo lo quita de deseos (y se puede deshacer).
  await page.getByRole("button", { name: "Quitar «Hades II» de deseos" }).click();
  await expect(page.getByRole("button", { name: "Añadir «Hades II» a deseos" })).toBeVisible();
  // Cada «Deshacer», el de su aviso: el anterior puede seguir saliendo de la pantalla cuando llega el siguiente.
  await toastUndo(page, "quitado de la lista de deseos");
  await expect(page.getByRole("button", { name: "Quitar «Hades II» de deseos" })).toBeVisible();
  await page.getByRole("button", { name: "Opciones de «Hades II»" }).click();
  await page.getByRole("button", { name: "Quitar «Hades II» de la saga" }).click();
  await expect(stopsOf(page).filter({ hasText: "Hades II" })).toHaveCount(0);
  await toastUndo(page, "quitado de la saga");
  await expect(stopsOf(page).filter({ hasText: "Hades II" })).toHaveCount(1);
  await openApp(page, "/deseos");
  await expect(page.getByRole("region", { name: "Deseos" })).toContainText("Hades II");
});

test("quitar de la saga un juego tuyo lo saca del mapa, pero su ficha conserva la saga", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { saga: "Prueba" }, Celeste: { saga: "Prueba" }, "Hollow Knight": { saga: "Prueba" } });
  await openApp(page, "/sagas?saga=Prueba");
  await page.getByRole("button", { name: "Opciones de «Hollow Knight»" }).click();
  await page.getByRole("button", { name: "Quitar «Hollow Knight» de la saga" }).click();
  await expect(stopsOf(page)).toHaveCount(2);
  await reloadApp(page);
  await expect(stopsOf(page)).toHaveCount(2);
  await openApp(page, "/biblioteca?agrupar=ninguno");
  await page.getByRole("link", { name: /^Hollow Knight/ }).first().click();
  await expect(page.getByRole("region", { name: "Ficha técnica" }).getByRole("button", { name: /^Saga: Prueba/ })).toBeVisible();
});

test("buscar los que faltan: IGDB propone y tú eliges", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { saga: "Prueba", igdbId: 1 }, Celeste: { saga: "Prueba" } });
  await page.route("**/api/catalogo/serie", (route) =>
    route.fulfill({ json: { ok: true, games: [catalogGame(1, "Hades", "2020-09-17"), catalogGame(901, "Hades II", "2025-09-25"), catalogGame(902, "Hades III", "2030-01-01")] } }),
  );
  await openApp(page, "/sagas?saga=Prueba");
  await page.getByRole("button", { name: "Buscar los que faltan" }).click();
  const review = page.getByRole("dialog", { name: "IGDB conoce 2 juegos que te faltan" });
  await review.getByRole("radiogroup", { name: "Hades III" }).getByRole("radio", { name: "No" }).click();
  await review.getByRole("button", { name: "Añadir 1" }).click();
  await expect(stopsOf(page).filter({ hasText: "Hades II" })).toHaveCount(1);
  await expect(stopsOf(page).filter({ hasText: "Hades III" })).toHaveCount(0);
});

test("nueva saga: nombre y sus primeros juegos, buscándolos", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { igdbId: 1 } });
  await page.route("**/api/catalogo?*", (route) => {
    const q = new URL(route.request().url()).searchParams.get("q") ?? "";
    return route.fulfill({ json: { ok: true, results: q.startsWith("had") ? [catalogGame(1, "Hades", "2020-09-17")] : [catalogGame(903, "Juego nuevo", "2026-01-01")] } });
  });
  await openApp(page, "/sagas");
  await page.getByRole("button", { name: "Nueva saga" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva saga" });
  await dialog.getByRole("textbox", { name: "Nombre de la saga" }).fill("Mi saga");
  await searchAndPick(page, /^Nueva saga/, "hades", "Hades");
  await searchAndPick(page, /^Nueva saga/, "nuevo", "Juego nuevo");
  await dialog.getByRole("button", { name: "Crear saga" }).click();
  await expect(page).toHaveURL(/saga=Mi%20saga/);
  await expect(stopsOf(page)).toHaveCount(2);
  await expect(stopsOf(page).filter({ hasText: "Juego nuevo" })).toContainText("No lo tienes");
  // La ficha de Hades lleva a su saga, aunque el otro juego no lo tengas.
  await stopsOf(page).getByRole("link", { name: "Hades" }).click();
  await expect(page.getByRole("link", { name: "Saga Mi saga: juego 1 de 1" })).toBeVisible();
});

test("un juego que llega toma la historia y el puesto de su parada hueca, aunque IGDB le dé otra", () => {
  const hollow = extra({ saga: "Prueba", title: "Hades II", igdbId: 555, sagaOrder: 2 });
  const twin = extra({ saga: "Otra", title: "Hades II", igdbId: 555 });
  const arriving = game("Hades II", { igdbId: 555, saga: "Supergiant" });
  // Si su parada estaba oculta (saga quitada), llega oculto también.
  expect(absorbExtras([arriving], [{ ...hollow, hidden: true }]).games[0].sagaHidden).toBe(true);
  const { games, dropped } = absorbExtras([arriving], [hollow, twin]);
  expect(games[0].saga).toBe("Prueba");
  expect(games[0].sagaOrder).toBe(2);
  expect(dropped.sort()).toEqual([hollow.id, twin.id].sort());
  // Al revés: una parada hueca de algo que ya tienes sobra.
  expect(ownedExtras([hollow], [arriving])).toEqual([hollow.id]);
});

test("«Ya lo tienes» y «En deseos» no confunden un remake con el original", () => {
  const original = game("Resident Evil 4", { igdbId: 100 });
  const manual = game("Okami", { igdbId: null });
  expect(findOwned([original], { igdbId: 200, title: "Resident Evil 4" })).toBeUndefined();
  expect(findOwned([original], { igdbId: 100, title: "RE4" })?.id).toBe(original.id);
  // Sin número de IGDB, cuenta el título.
  expect(findOwned([manual], { igdbId: 300, title: "Ōkami" })?.id).toBe(manual.id);
  const wish = { igdbId: 100, title: "Resident Evil 4" };
  expect(isWished([wish], { igdbId: 200, title: "Resident Evil 4" })).toBe(false);
  expect(isWished([{ igdbId: null, title: "Resident Evil 4" }], { igdbId: 200, title: "Resident Evil 4" })).toBe(true);
});

test("añadir desde el catálogo un juego que estaba como parada hueca lo pone en su sitio", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { saga: "Prueba" }, Celeste: { saga: "Prueba" } }, { extras: [extra({ saga: "Prueba", title: "Hades II", igdbId: 555, releaseDate: "2025-09-25" })] });
  await page.route("**/api/catalogo?*", (route) => route.fulfill({ json: { ok: true, results: [{ ...catalogGame(555, "Hades II", "2025-09-25"), saga: "Supergiant" }] } }));
  await openApp(page, "/biblioteca");
  await page.getByRole("button", { name: "Añadir juego" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Añadir juego" });
  await dialog.getByLabel("Título").fill("ha");
  await dialog.getByRole("option", { name: /Hades II/ }).click();
  await dialog.getByRole("button", { name: "Añadir a la biblioteca" }).click();
  await expect(dialog.getByRole("button", { name: "Ver ficha" })).toBeVisible();
  await openApp(page, "/sagas?saga=Prueba");
  await expect(stopsOf(page)).toHaveCount(3);
  await expect(stopsOf(page).filter({ hasText: "No lo tienes" })).toHaveCount(0);
});

test("una copia de seguridad que solo trae juegos que no tienes se puede importar", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { saga: "Prueba" }, Celeste: { saga: "Prueba" } });
  // Una copia del formato 1: la saga del que no tienes era «series».
  const { saga, sagaOrder, ...rest } = extra({ saga: "Prueba", title: "Hades II", igdbId: 555 });
  const old = { ...rest, series: saga, seriesOrder: sagaOrder };
  const backup = { app: "ludoteca", version: 1, exportedAt: stamp, data: { games: [], copies: [], wishlist: [], extras: [old] } };
  await openApp(page, "/importar?origen=copia");
  await page.getByTestId("importar-archivo").setInputFiles({ name: "copia.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole("button", { name: "Copiar a la ludoteca" }).click();
  await expect(page.getByRole("heading", { name: "Copia terminada" })).toBeVisible();
  await openApp(page, "/sagas?saga=Prueba");
  await expect(stopsOf(page).filter({ hasText: "Hades II" })).toContainText("No lo tienes");
});

test("al unir dos sagas con «Cambiar nombre», los que faltan de la otra también vuelven al orden de lanzamiento", async ({ page }) => {
  await seedDemo(page);
  await seed(
    page,
    {
      Hades: { saga: "Prueba", releaseDate: "2020-09-17" },
      Celeste: { saga: "Prueba", releaseDate: "2018-01-25" },
      "Hollow Knight": { saga: "Otra", releaseDate: "2017-02-24", sagaOrder: 2 },
    },
    { extras: [extra({ saga: "Otra", title: "Precuela", igdbId: 555, releaseDate: "2030-01-01", sagaOrder: 1 })] },
  );
  await openApp(page, "/sagas?saga=Prueba");
  await page.getByRole("button", { name: "Cambiar nombre" }).click();
  await page.getByRole("textbox", { name: "Nombre de la saga" }).fill("Otra");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByRole("radio", { name: "Cronología" }).click();
  await expect(stopsOf(page)).toHaveCount(4);
  await expect(stopsOf(page).last()).toContainText("Precuela");
});

test("un juego que no tienes solo está en una saga: añadirlo a otra lo mueve", async ({ page }) => {
  await seedDemo(page);
  await seed(
    page,
    { Hades: { saga: "Prueba" }, Celeste: { saga: "Prueba" }, "Hollow Knight": { saga: "Otra" }, Unpacking: { saga: "Otra" } },
    { extras: [extra({ saga: "Prueba", title: "Hades II", igdbId: 555 })] },
  );
  await page.route("**/api/catalogo?*", (route) => route.fulfill({ json: { ok: true, results: [catalogGame(555, "Hades II", "2025-09-25")] } }));
  await openApp(page, "/sagas?saga=Otra");
  await page.getByRole("button", { name: "Añadir a la saga" }).click();
  await searchAndPick(page, /^Añadir a «Otra»/, "hades", "Hades II");
  await expect(stopsOf(page).filter({ hasText: "Hades II" })).toHaveCount(1);
  // Sin recargar: recargar justo después podría adelantarse a lo que se guarda.
  await page.getByRole("region", { name: "Sagas" }).getByRole("link", { name: /^Prueba/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Prueba" })).toBeVisible();
  await expect(stopsOf(page)).toHaveCount(2);
  await expect(stopsOf(page).filter({ hasText: "Hades II" })).toHaveCount(0);
});

test("una saga no está completada si no tienes ninguno, o te faltan algunos", async ({ page }) => {
  await seedDemo(page);
  await seed(
    page,
    { Celeste: { saga: "Prueba" }, Unpacking: { saga: "Prueba" } },
    { extras: [extra({ saga: "Solo faltan", title: "Uno", igdbId: 1 }), extra({ saga: "Solo faltan", title: "Dos", igdbId: 2 }), extra({ saga: "Prueba", title: "Tres", igdbId: 3 })] },
  );
  await openApp(page, "/sagas?saga=Solo%20faltan");
  await expect(page.getByText("Aún no tienes ninguno")).toBeVisible();
  await expect(page.getByText("Saga completada")).toHaveCount(0);
  // Los dos tuyos están superados, pero falta uno.
  await openApp(page, "/sagas?saga=Prueba");
  await expect(page.getByText("Superados los que tienes")).toBeVisible();
  await expect(page.getByText("Saga completada")).toHaveCount(0);
});

test("quitar una saga guarda los que no tienes y vuelven con ella", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { saga: "Prueba" }, Celeste: { saga: "Prueba" } }, { extras: [extra({ saga: "Prueba", title: "Hades II", igdbId: 555 })] });
  await openApp(page, "/sagas?saga=Prueba");
  await page.getByRole("button", { name: "Quitar saga" }).click();
  const alert = page.getByRole("region", { name: "Prueba" }).getByRole("alert");
  await expect(alert).toContainText("Sus 2 juegos la conservan en su ficha");
  await expect(alert).toContainText("El que no tienes se guarda");
  await alert.getByRole("button", { name: "Quitar saga" }).click();
  await page.getByRole("button", { name: "Traer sagas de IGDB" }).click();
  await page.getByRole("dialog", { name: "IGDB propone 1 saga" }).getByRole("button", { name: "Añadir 1 saga" }).click();
  await expect(stopsOf(page)).toHaveCount(3);
});

test("buscar los que faltan enseña que está buscando", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { saga: "Prueba" }, Celeste: { saga: "Prueba" } });
  let answer: () => void = () => {};
  const waiting = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/catalogo/serie", async (route) => {
    await waiting;
    await route.fulfill({ json: { ok: true, games: [] } });
  });
  await openApp(page, "/sagas?saga=Prueba");
  await page.getByRole("button", { name: "Buscar los que faltan" }).click();
  await expect(page.getByRole("button", { name: "Buscando…" })).toBeDisabled();
  answer();
  await expect(page.getByRole("button", { name: "Buscar los que faltan" })).toBeEnabled();
});

test("el buscador de IGDB no deja a la vista el mensaje de una búsqueda anterior", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { saga: "Prueba" }, Celeste: { saga: "Prueba" } });
  await page.route("**/api/catalogo?*", (route) => route.fulfill({ json: { ok: true, results: [] } }));
  await openApp(page, "/sagas?saga=Prueba");
  await page.getByRole("button", { name: "Añadir a la saga" }).click();
  const search = page.getByRole("dialog", { name: /^Añadir a «Prueba»/ }).getByRole("searchbox", { name: "Buscar en IGDB" });
  await search.fill("zz");
  await expect(page.getByText("Nada con «zz» en IGDB.")).toBeVisible();
  await search.fill("z");
  await expect(page.getByText("Nada con «zz» en IGDB.")).toHaveCount(0);
});

test("las copias de seguridad van en el formato 2, con franquicia y saga; las del 1 se siguen leyendo", () => {
  const jedi = game("Jedi: Survivor", { franchise: "Star Wars", saga: "Star Wars Jedi", sagaOrder: 2 });
  const fresh = createBackup({ games: [jedi], copies: [], wishlist: [], extras: [extra({ saga: "Star Wars Jedi" })], wraps: [], achievements: [], plays: [], settings: { steamId: null } });
  expect(fresh.version).toBe(2);
  const text = JSON.stringify(fresh);
  expect(text).toContain('"franchise":"Star Wars"');
  expect(text).not.toContain('"series"');
  // El formato 1: «saga» era la franquicia, «series» la saga y lo descartado, «Sin historia».
  const { franchise, saga, sagaOrder, ...rest } = jedi;
  void franchise;
  void saga;
  void sagaOrder;
  const old = {
    app: "ludoteca",
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      games: [
        { ...rest, saga: "Star Wars", series: "Star Wars Jedi", seriesOrder: 2 },
        { ...rest, id: crypto.randomUUID(), title: "Quitado", saga: "Sin saga", series: "Sin historia", seriesOrder: null },
      ],
      copies: [],
      wishlist: [],
      extras: [{ ...extra({}), saga: undefined, series: "Star Wars Jedi", seriesOrder: 1 }],
    },
  };
  const parsed = parseBackup(JSON.stringify(old));
  if (!parsed.ok) throw new Error(parsed.errors.join("\n"));
  const [a, b] = parsed.backup.data.games;
  expect([a.franchise, a.saga, a.sagaOrder]).toEqual(["Star Wars", "Star Wars Jedi", 2]);
  expect([b.franchise, b.saga]).toEqual([null, "Sin saga"]);
  expect(parsed.backup.data.extras.map((x) => [x.saga, x.sagaOrder])).toEqual([["Star Wars Jedi", 1]]);
});


test("en el mapa cada juego dice qué es, también al buscarlos para añadir", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { saga: "Prueba", gameType: "main" }, Celeste: { saga: "Prueba", gameType: "remake" } });
  await page.route("**/api/catalogo?*", (route) => route.fulfill({ json: { ok: true, results: [{ ...catalogGame(555, "Hades II", "2025-09-25"), gameType: "dlc" }] } }));
  await openApp(page, "/sagas?saga=Prueba");
  await expect(stopsOf(page).filter({ hasText: "Celeste" })).toContainText("Remake");
  await expect(stopsOf(page).filter({ hasText: "Hades" }).first()).toContainText("Juego base");
  await page.getByRole("button", { name: "Añadir a la saga" }).click();
  const dialog = page.getByRole("dialog", { name: /^Añadir a «Prueba»/ });
  await dialog.getByRole("searchbox", { name: "Buscar en IGDB" }).fill("hades");
  await expect(dialog.getByRole("button", { name: /^Hades II/ })).toContainText("DLC");
  await dialog.getByRole("button", { name: /^Hades II/ }).click();
  await expect(stopsOf(page).filter({ hasText: "Hades II" })).toContainText("DLC");
});

test("Ajustes completa desde IGDB el tipo de los juegos que no lo tienen", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { igdbId: 101 }, Celeste: { igdbId: 102 }, "Hollow Knight": { igdbId: 103, gameType: "remaster" } });
  let asked: number[] = [];
  await page.route("**/api/catalogo/tipos", async (route) => {
    asked = (route.request().postDataJSON() as { igdbIds: number[] }).igdbIds;
    await route.fulfill({ json: { ok: true, types: { "101": { gameType: "dlc", baseGame: "Algo" }, "102": { gameType: "main", baseGame: null } } } });
  });
  await openApp(page, "/ajustes?apartado=traer");
  await page.getByRole("button", { name: "Completar el tipo desde IGDB (2 juegos)" }).click();
  await expect(page.getByText("Tipo completado en 2 juegos")).toBeVisible();
  // Solo se piden los que no tienen tipo.
  expect(asked.sort()).toEqual([101, 102]);
  await expect(page.getByRole("button", { name: /^Completar el tipo desde IGDB/ })).toHaveCount(0);
});

const leadTitle = (g: { lead: { kind: string; game?: Game; extra?: SagaExtra } }) => titleOf(g.lead);

test("las versiones del mismo juego van dentro de la parada del original, por fecha", () => {
  const iii = game("God of War III", { saga: "GoW", igdbId: 30, releaseDate: "2010-03-16" });
  const remaster = extra({ saga: "GoW", title: "God of War III Remastered", igdbId: 31, versionOf: 30, releaseDate: "2015-07-14" });
  const remake = extra({ saga: "GoW", title: "God of War III Remake", igdbId: 32, versionOf: 30, releaseDate: null });
  const ascension = extra({ saga: "GoW", title: "God of War: Ascension", igdbId: 40, versionOf: 0, releaseDate: "2013-03-12" });
  // Su original no está en la saga: va sola.
  const lonely = extra({ saga: "GoW", title: "Edición suelta", igdbId: 50, versionOf: 99, releaseDate: "2020-01-01" });
  const [story] = buildStories([iii], [remake, ascension, remaster, lonely]);
  const groups = storyGroups(story, "lanzamiento");
  expect(groups.map((g) => [leadTitle(g), g.versions.map(titleOf)])).toEqual([
    ["God of War III", ["God of War III Remastered", "God of War III Remake"]],
    ["God of War: Ascension", []],
    ["Edición suelta", []],
  ]);
  // Sin los que faltan, solo los tuyos.
  expect(storyGroups(story, "lanzamiento", false).map(leadTitle)).toEqual(["God of War III"]);
  // Mover el original mueve sus versiones: todas toman el puesto de su parada.
  const placed = placeInStory(story, iii.id, 2);
  const order = (id: string) => placed.find((p) => p.id === id)?.sagaOrder;
  expect([order(ascension.id), order(lonely.id), order(iii.id), order(remaster.id), order(remake.id)]).toEqual([1, 2, 3, 3, 3]);
});

test("la marca de cada parada: según su tipo, o la que ponga ella; los números cuentan solo las principales", () => {
  expect(roleOf({ gameType: "dlc" })).toBe("dlc");
  expect(roleOf({ gameType: "expansion" })).toBe("dlc");
  expect(roleOf({ gameType: "main" })).toBe("main");
  expect(roleOf({})).toBe("main");
  expect(roleOf({ gameType: "dlc", sagaRole: "optional" })).toBe("optional");
  const a = game("A", { saga: "S", releaseDate: "2001-01-01" });
  const b = game("B", { saga: "S", releaseDate: "2002-01-01", sagaRole: "optional" });
  const c = game("C", { saga: "S", releaseDate: "2003-01-01", gameType: "dlc" });
  const d = game("D", { saga: "S", releaseDate: "2004-01-01" });
  const [story] = buildStories([a, b, c, d]);
  const groups = storyGroups(story, "lanzamiento");
  expect(groupMarks(groups)).toEqual([1, "optional", "dlc", 2]);
  // «Siguiente», solo entre las principales.
  expect(nextInGroups(groups)?.title).toBe("A");
  const [done] = buildStories([{ ...a, status: "completado" }, b, c, d]);
  expect(nextInGroups(storyGroups(done, "lanzamiento"))?.title).toBe("D");
});

test("en el mapa: cada juego dice qué es, las versiones van dentro y cada parada lleva su marca", async ({ page }) => {
  await seedDemo(page);
  await seed(
    page,
    {
      Hades: { saga: "Prueba", igdbId: 10, gameType: "main", releaseDate: "2020-09-17", versionOf: 0 },
      Celeste: { saga: "Prueba", igdbId: 20, gameType: "main", releaseDate: "2018-01-25", versionOf: 0 },
    },
    {
      extras: [
        extra({ saga: "Prueba", title: "Hades Remastered", igdbId: 11, versionOf: 10, gameType: "remaster", releaseDate: "2024-01-01" }),
        extra({ saga: "Prueba", title: "Hades: Ecos", igdbId: 12, versionOf: 0, gameType: "dlc", releaseDate: "2021-01-01" }),
      ],
    },
  );
  await openApp(page, "/sagas?saga=Prueba");
  await expect(stopsOf(page)).toHaveCount(3);
  const celeste = stopsOf(page).filter({ hasText: "Celeste" });
  const hades = stopsOf(page).filter({ hasText: "Hades Remastered" });
  const dlc = stopsOf(page).filter({ hasText: "Hades: Ecos" });
  await expect(celeste).toContainText("Juego base");
  await expect(hades.getByRole("group", { name: "Versiones de «Hades»" })).toContainText("Remaster");
  await expect(celeste.locator("[data-marca='principal']")).toHaveText("1");
  await expect(hades.locator("[data-marca='principal']")).toHaveText("2");
  await expect(dlc.locator("[data-marca='dlc']")).toHaveCount(1);

  // Celeste, opcional: Hades pasa a ser la 1.
  await page.getByRole("button", { name: "Opciones de «Celeste»" }).click();
  await page.getByRole("radiogroup", { name: "Marca de «Celeste»" }).getByRole("radio", { name: "Opcional" }).click();
  await expect(celeste.locator("[data-marca='opcional']")).toHaveCount(1);
  await expect(hades.locator("[data-marca='principal']")).toHaveText("1");
  await reloadApp(page);
  await expect(stopsOf(page).filter({ hasText: "Celeste" }).locator("[data-marca='opcional']")).toHaveCount(1);

  // A mano: Celeste, versión de Hades; y luego, parada propia otra vez.
  await page.getByRole("button", { name: "Opciones de «Celeste»" }).click();
  await page.getByRole("combobox", { name: "Es versión de" }).selectOption({ label: "Hades" });
  await expect(stopsOf(page)).toHaveCount(2);
  await expect(page.getByRole("group", { name: "Versiones de «Hades»" })).toContainText("Celeste");
  await page.getByRole("button", { name: "Opciones de «Celeste»" }).click();
  await page.getByRole("combobox", { name: "Es versión de" }).selectOption({ label: "Parada propia" });
  await expect(stopsOf(page)).toHaveCount(3);
});

test("de qué es versión y qué es cada juego lo pregunta a IGDB, solo por lo que aún no se sabe", async ({ page }) => {
  await seedDemo(page);
  await seed(
    page,
    {
      Hades: { saga: "Prueba", igdbId: 10, releaseDate: "2020-09-17" },
      Celeste: { saga: "Prueba", igdbId: 20, versionOf: 0, gameType: "main", platforms: ["Switch", "PC"], releaseDate: "2018-01-25" },
    },
    {
      extras: [
        extra({ saga: "Prueba", title: "Hades Remastered", igdbId: 11, gameType: "remaster", releaseDate: "2024-01-01" }),
        // Uno que no tienes, añadido antes de saber su tipo.
        extra({ saga: "Prueba", title: "Hades: Ecos", igdbId: 12, versionOf: 0, releaseDate: "2021-01-01" }),
      ],
    },
  );
  let asked: number[] = [];
  await page.route("**/api/catalogo/versiones", async (route) => {
    asked = (route.request().postDataJSON() as { igdbIds: number[] }).igdbIds;
    await route.fulfill({
      json: {
        ok: true,
        originals: { "10": 0, "11": 10, "12": 0 },
        types: { "10": { gameType: "main", baseGame: null }, "11": { gameType: "remaster", baseGame: null }, "12": { gameType: "dlc", baseGame: "Hades" } },
      },
    });
  });
  await openApp(page, "/sagas?saga=Prueba");
  await expect(stopsOf(page)).toHaveCount(3);
  await expect(page.getByRole("group", { name: "Versiones de «Hades»" })).toContainText("Hades Remastered");
  const hades = stopsOf(page).filter({ hasText: "Hades Remastered" });
  await expect(hades).toContainText("Juego base");
  const ecos = stopsOf(page).filter({ hasText: "Hades: Ecos" });
  await expect(ecos).toContainText("DLC");
  await expect(ecos.locator("[data-marca='dlc']")).toHaveCount(1);
  expect(asked.sort()).toEqual([10, 11, 12]);

  // El tipo también se pone a mano, aunque no lo tengas.
  await page.getByRole("button", { name: "Opciones de «Hades: Ecos»" }).click();
  await page.getByRole("combobox", { name: "Tipo de «Hades: Ecos»" }).selectOption({ label: "Expansión" });
  await expect(ecos).toContainText("Expansión");
});


test("si IGDB no relaciona las ediciones, el mapa las junta por el título y lo guarda", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { title: "Rayman", saga: "Rayman", igdbId: 10, releaseDate: "1995-09-01" }, Celeste: { saga: "Rayman", igdbId: 20, releaseDate: "2018-01-25", versionOf: 0 } }, {
    extras: [extra({ saga: "Rayman", title: "Rayman Gold", igdbId: 11, releaseDate: "1997-01-01" })],
  });
  await page.route("**/api/catalogo/versiones", (route) =>
    route.fulfill({ json: { ok: true, originals: { "10": 0, "11": 0 }, types: { "10": { gameType: "main", baseGame: null }, "11": { gameType: "main", baseGame: null } } } }),
  );
  await openApp(page, "/sagas?saga=Rayman");
  await expect(stopsOf(page)).toHaveCount(2);
  await expect(page.getByRole("group", { name: "Versiones de «Rayman»" })).toContainText("Rayman Gold");
  await reloadApp(page);
  await expect(stopsOf(page)).toHaveCount(2);
  await expect(page.getByRole("group", { name: "Versiones de «Rayman»" })).toContainText("Rayman Gold");
});

test("lo que falta se cuenta por juegos: si tienes una versión, el juego no falta", () => {
  const r = (igdbId: number, title: string, releaseDate: string, versionOf: number | null = null) => ({ igdbId, title, coverUrl: null, releaseDate, versionOf });
  const owned = game("Rayman 2: The Great Escape HD", { saga: "Otra", igdbId: 5, releaseDate: "2011-01-01" });
  const mine = game("Rayman", { saga: "Rayman", igdbId: 1, releaseDate: "1995-09-01" });
  const [story] = buildStories([mine, game("Rayman Origins", { saga: "Rayman", igdbId: 6, releaseDate: "2011-11-15" })]);
  const catalog = [
    r(1, "Rayman", "1995-09-01"),
    r(3, "Rayman Gold", "1997-01-01"),
    r(2, "Rayman 2: The Great Escape", "1999-10-29"),
    r(5, "Rayman 2: The Great Escape HD", "2011-01-01", 2),
    r(7, "Rayman 3: Hoodlum Havoc", "2003-03-14"),
    r(8, "Rayman 3 HD", "2012-03-20"),
  ];
  const groups = missingGroups(story, catalog, [mine, owned]);
  expect(groups.map((g) => [g.lead.title, g.versions.map((x) => x.title)])).toEqual([["Rayman 3: Hoodlum Havoc", ["Rayman 3 HD"]]]);
});

test("buscar los que faltan en una saga con muchas versiones: una fila por juego, y se añade su original", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { title: "Rayman", saga: "Rayman", igdbId: 1, releaseDate: "1995-09-01" }, Celeste: { saga: "Rayman", igdbId: 20 } });
  await page.route("**/api/catalogo/serie", (route) =>
    route.fulfill({
      json: {
        ok: true,
        games: [
          { ...catalogGame(1, "Rayman", "1995-09-01"), versionOf: 0 },
          { ...catalogGame(3, "Rayman Gold", "1997-01-01"), versionOf: 0 },
          { ...catalogGame(2, "Rayman 2", "1999-10-29"), versionOf: 0 },
          { ...catalogGame(5, "Rayman 2 Revolution", "2000-12-01"), versionOf: 2 },
          { ...catalogGame(6, "Rayman Origins", "2011-11-15"), versionOf: 0 },
        ],
      },
    }),
  );
  await openApp(page, "/sagas?saga=Rayman");
  await page.getByRole("button", { name: "Buscar los que faltan" }).click();
  const review = page.getByRole("dialog", { name: "IGDB conoce 2 juegos que te faltan" });
  await expect(review.getByRole("listitem").filter({ hasText: "Rayman 2" }).first()).toContainText("+1 versión: Rayman 2 Revolution");
  await review.getByRole("button", { name: "Añadir 2" }).click();
  await expect(stopsOf(page).filter({ hasText: "Rayman 2" })).toHaveCount(1);
  await expect(stopsOf(page).filter({ hasText: "Rayman Origins" })).toHaveCount(1);
  await expect(stopsOf(page).filter({ hasText: "Revolution" })).toHaveCount(0);
});

test("la búsqueda pliega las ediciones de un juego, y se puede elegir una en concreto", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { saga: "Prueba" }, Celeste: { saga: "Prueba" } });
  await page.route("**/api/catalogo?*", (route) =>
    route.fulfill({ json: { ok: true, results: [catalogGame(1, "Rayman", "1995-09-01"), catalogGame(3, "Rayman Gold", "1997-01-01"), catalogGame(4, "Rayman Forever", "1998-01-01")] } }),
  );
  await openApp(page, "/sagas?saga=Prueba");
  await page.getByRole("button", { name: "Añadir a la saga" }).click();
  const dialog = page.getByRole("dialog", { name: /^Añadir a «Prueba»/ });
  await dialog.getByRole("searchbox", { name: "Buscar en IGDB" }).fill("rayman");
  await expect(dialog.getByRole("button", { name: /^Rayman/ })).toHaveCount(1);
  await dialog.getByRole("button", { name: "+2 versiones de «Rayman»" }).click();
  await expect(dialog.getByRole("list", { name: "Versiones de «Rayman»" }).getByRole("button")).toHaveCount(2);
  await dialog.getByRole("button", { name: /^Rayman Forever/ }).click();
  await expect(stopsOf(page).filter({ hasText: "Rayman Forever" })).toContainText("No lo tienes");
});

test("nueva saga: «Traer la serie de IGDB» pone un juego por fila, y de lo que tienes, tu versión", async ({ page }) => {
  await seedDemo(page);
  await seed(page, { Hades: { title: "Rayman Forever", igdbId: 4, releaseDate: "1998-01-01" } });
  await page.route("**/api/catalogo/serie", (route) =>
    route.fulfill({
      json: {
        ok: true,
        games: [
          { ...catalogGame(1, "Rayman", "1995-09-01"), versionOf: 0 },
          { ...catalogGame(4, "Rayman Forever", "1998-01-01"), versionOf: 0 },
          { ...catalogGame(2, "Rayman 2", "1999-10-29"), versionOf: 0 },
          { ...catalogGame(5, "Rayman 2 Revolution", "2000-12-01"), versionOf: 2 },
        ],
      },
    }),
  );
  await openApp(page, "/sagas");
  await page.getByRole("button", { name: "Nueva saga" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva saga" });
  const bring = dialog.getByRole("button", { name: "Traer la serie de IGDB" });
  await expect(bring).toBeDisabled();
  await dialog.getByRole("textbox", { name: "Nombre de la saga" }).fill("Rayman");
  await bring.click();
  const picks = dialog.getByRole("listitem");
  await expect(picks).toHaveCount(2);
  await expect(picks.nth(0)).toHaveText(/^Rayman Forever$/);
  await expect(picks.nth(1)).toHaveText(/^Rayman 2 · No lo tienes$/);
  await dialog.getByRole("button", { name: "Crear saga" }).click();
  await expect(stopsOf(page)).toHaveCount(2);
});

test("«Juntar versiones»: las sugeridas de golpe, las demás a mano, y se puede deshacer", async ({ page }) => {
  await seedDemo(page);
  const own = { versionOf: 0, gameType: "main" as const };
  await seed(
    page,
    {
      Hades: { ...own, title: "Rayman", saga: "Rayman", igdbId: 10, releaseDate: "1995-09-01" },
      Celeste: { ...own, title: "Rayman 2", saga: "Rayman", igdbId: 20, releaseDate: "1999-10-29" },
    },
    {
      extras: [
        extra({ ...own, saga: "Rayman", title: "Rayman Gold", igdbId: 11, releaseDate: "1997-01-01" }),
        extra({ ...own, saga: "Rayman", title: "Rayman DS", igdbId: 21, releaseDate: "2005-03-24" }),
      ],
    },
  );
  await openApp(page, "/sagas?saga=Rayman");
  await expect(stopsOf(page)).toHaveCount(4);
  await page.getByRole("button", { name: "Juntar versiones (1 sugerencia)" }).click();
  const dialog = page.getByRole("dialog", { name: "Juntar versiones de «Rayman»" });
  await expect(dialog.getByRole("checkbox", { name: "Rayman Gold → dentro de Rayman" })).toBeChecked();
  await dialog.getByRole("button", { name: "Juntar las marcadas" }).click();
  await expect(stopsOf(page)).toHaveCount(3);
  await expect(dialog.getByRole("button", { name: "Juntar las marcadas" })).toHaveCount(0);

  // A mano: Rayman DS es Rayman 2 (el principal, por defecto, el más antiguo).
  const list = dialog.getByRole("list", { name: "Paradas de la saga" });
  await list.getByRole("checkbox", { name: /^Rayman DS/ }).check();
  await list.getByRole("checkbox", { name: /^Rayman 2/ }).check();
  await expect(dialog.getByRole("combobox", { name: "Juego principal" })).toHaveValue(/.+/);
  await expect(dialog.getByRole("combobox", { name: "Juego principal" }).locator("option:checked")).toHaveText("Rayman 2");
  await dialog.getByRole("button", { name: "Juntar 2" }).click();
  await dialog.getByRole("button", { name: "Listo" }).click();
  await expect(stopsOf(page)).toHaveCount(2);
  await expect(page.getByRole("group", { name: "Versiones de «Rayman 2»" })).toContainText("Rayman DS");

  await toastUndo(page, "«Rayman DS» dentro de «Rayman 2»");
  await expect(stopsOf(page)).toHaveCount(3);
  await reloadApp(page);
  await expect(stopsOf(page)).toHaveCount(3);
  await expect(page.getByRole("group", { name: "Versiones de «Rayman»" })).toContainText("Rayman Gold");
});

test("las plataformas de cada parada: en las que lo tienes y en las que no, por familias y sin repetir", () => {
  const game = createGame({ title: "Rayman 2" });
  const copy = (platform: string) => ({ id: crypto.randomUUID(), gameId: game.id, platform, format: "fisico" as const, availability: "comprado" as const, createdAt: stamp, updatedAt: stamp });
  const other = { ...copy("PS5"), gameId: "otro" };
  const copies = [copy("PC"), copy("PS1"), copy("PC"), copy("DS"), other];
  // Sin saber en cuáles salió, solo las tuyas.
  expect(stopPlatforms({ kind: "juego", id: game.id, game }, copies)).toEqual({ mine: ["PS1", "DS", "PC"], rest: [] });
  // Sabiéndolo, también en las que no lo tienes (sin repetir las tuyas).
  const known = { ...game, platforms: ["PC", "Dreamcast", "N64", "PS1", "iOS"] };
  expect(stopPlatforms({ kind: "juego", id: game.id, game: known }, copies)).toEqual({ mine: ["PS1", "DS", "PC"], rest: ["N64", "Dreamcast", "iOS"] });
  const x = extra({ platforms: ["PC", "Jaguar", "GBA", "PS1", "Saturn"] });
  expect(stopPlatforms({ kind: "falta", id: x.id, extra: x }, copies)).toEqual({ mine: [], rest: ["PS1", "GBA", "PC", "Jaguar", "Saturn"] });
  const unknown = extra({ platforms: null });
  expect(stopPlatforms({ kind: "falta", id: unknown.id, extra: unknown }, [])).toEqual({ mine: [], rest: [] });
});

test("en el mapa cada juego dice sus plataformas, las tuyas y las que no tienes; si no se sabían, las trae IGDB", async ({ page }) => {
  await seedDemo(page);
  await seed(
    page,
    {
      Hades: { saga: "Prueba" },
      Celeste: { saga: "Prueba", platforms: ["PC", "Switch", "PS4", "Xbox Series"] },
      "Hollow Knight": { saga: "Prueba", igdbId: 103, versionOf: 0, gameType: "main" },
    },
    {
      extras: [
        extra({ saga: "Prueba", title: "Hades II", igdbId: 555, releaseDate: "2025-09-25", versionOf: 0, gameType: "main", platforms: ["PC", "Switch 2", "Saturn", "PS5", "Jaguar"] }),
        extra({ saga: "Prueba", title: "Hades III", igdbId: 556, releaseDate: "2030-01-01", versionOf: 0, gameType: "main" }),
      ],
    },
  );
  let asked: number[] = [];
  await page.route("**/api/catalogo/versiones", async (route) => {
    asked = (route.request().postDataJSON() as { igdbIds: number[] }).igdbIds;
    await route.fulfill({ json: { ok: true, originals: { "103": 0, "556": 0 }, types: {}, platforms: { "103": ["Switch", "PC", "PS4"], "556": ["GBA", "PS1"] } } });
  });
  await openApp(page, "/sagas?saga=Prueba");
  // Tuyos: rellenas las de tus copias; con borde, en las que salió y no lo tienes.
  const celeste = stopsOf(page).filter({ hasText: "Celeste" });
  await expect(celeste.locator('[data-plataforma="tuya"]')).toHaveText(["Switch", "PC"]);
  await expect(celeste.locator('[data-plataforma="falta"]')).toHaveText(["PS4", "Xbox Series"]);
  // Sin saber en cuáles salió (y sin IGDB), solo las tuyas.
  const hades = stopsOf(page).filter({ has: page.getByRole("link", { name: "Hades", exact: true }) });
  await expect(hades.locator('[data-plataforma="tuya"]')).toHaveText(["Switch"]);
  await expect(hades.locator('[data-plataforma="falta"]')).toHaveCount(0);
  // Los que faltan: 5 plataformas caben (hasta 6), todas y sin «+N».
  const hades2 = stopsOf(page).filter({ hasText: "Hades II" }).filter({ hasNotText: "Hades III" });
  await expect(hades2.locator('[data-plataforma="falta"]')).toHaveText(["PS5", "Switch 2", "PC", "Jaguar", "Saturn"]);
  await expect(hades2.locator('[data-plataforma="mas"]')).toHaveCount(0);
  // «No lo tienes», solo para lectores de pantalla.
  await expect(hades2.getByText("No lo tienes")).toHaveClass(/sr-only/);
  // Separado de lo anterior, para que no se lea todo junto («Juego baseNo lo tienes»).
  await expect(hades2.getByText("No lo tienes")).toHaveText(". No lo tienes");
  // Sin saberlas, se piden a IGDB al abrir la saga, tuyos o no; solo las que faltan.
  await expect(stopsOf(page).filter({ hasText: "Hades III" }).locator('[data-plataforma="falta"]')).toHaveText(["PS1", "GBA"]);
  await expect(stopsOf(page).filter({ hasText: "Hollow Knight" }).locator('[data-plataforma="falta"]')).toHaveText(["PS4", "PC"]);
  expect(asked.sort()).toEqual([103, 556]);
});

test("las etiquetas de plataforma: hasta 6; con más, 5 y el resto aparte, primero las tuyas", () => {
  expect(platformChips([], [])).toEqual({ shown: [], hidden: [] });
  expect(platformChips(["PC"], ["PS1", "N64"])).toEqual({
    shown: [{ name: "PC", mine: true }, { name: "PS1", mine: false }, { name: "N64", mine: false }],
    hidden: [],
  });
  const six = ["PS5", "PS4", "PS3", "Switch", "PC", "iOS"];
  expect(platformChips([], six).shown.map((c) => c.name)).toEqual(six);
  expect(platformChips([], six).hidden).toEqual([]);
  expect(platformChips(["Switch"], ["PS5", "PS4", "PS3", "PC", "iOS", "Android"])).toEqual({
    shown: [{ name: "Switch", mine: true }, ...["PS5", "PS4", "PS3", "PC"].map((name) => ({ name, mine: false }))],
    hidden: ["iOS", "Android"],
  });
});

test("cada versión, en una línea: el año delante, sin el tipo a la vista; las tuyas con su estado", async ({ page }) => {
  await seedDemo(page);
  await seed(
    page,
    {
      Hades: { saga: "Prueba", igdbId: 10, versionOf: 0, gameType: "main", platforms: ["PC"] },
      Celeste: { saga: "Prueba", igdbId: 30, versionOf: 10, gameType: "port", platforms: ["Switch"] },
    },
    {
      extras: [
        extra({ saga: "Prueba", title: "Hades Gold", igdbId: 11, versionOf: 10, gameType: "edition", releaseDate: "2021-05-01", platforms: ["PS5", "PS4", "PS3", "Switch", "PC", "iOS", "Android"] }),
        extra({ saga: "Prueba", title: "Hades Beta", igdbId: 12, versionOf: 10, gameType: "port", releaseDate: null, platforms: [] }),
      ],
    },
  );
  await openApp(page, "/sagas?saga=Prueba");
  const group = page.getByRole("group", { name: "Versiones de «Hades»" });
  const line = (title: string) => group.locator("[data-version]").filter({ hasText: title });
  const gold = line("Hades Gold");
  await expect(gold.locator("[data-anio]")).toHaveText("2021");
  // El tipo no se pinta en la línea: al pasar por encima del título.
  await expect(gold).not.toContainText("Edición");
  await expect(gold.getByText("Hades Gold")).toHaveAttribute("title", "Edición");
  await expect(gold.locator("[data-plataforma]")).toHaveText(["PS5", "PS4", "PS3", "Switch", "PC", "+2"]);
  await expect(gold.locator("[data-plataformas]")).toHaveAttribute("title", "PS5, PS4, PS3, Switch, PC, Android, iOS");
  // Sin fecha, «—»; sin plataformas, ninguna fila vacía.
  const beta = line("Hades Beta");
  await expect(beta.locator("[data-anio]")).toHaveText("—");
  await expect(beta.locator("[data-plataformas]")).toHaveCount(0);
  // La versión tuya enlaza a su ficha y dice su estado.
  await expect(line("Celeste").getByRole("link", { name: "Celeste" })).toBeVisible();
  await expect(line("Celeste")).toContainText("Completado");
});

test("los botones de cada versión van en «⋯»; a la vista, solo el corazón de lo que ya está en deseos", async ({ page }) => {
  await seedDemo(page);
  await seed(
    page,
    { Hades: { saga: "Prueba", igdbId: 10, versionOf: 0 }, Celeste: { saga: "Prueba" } },
    {
      extras: [
        extra({ saga: "Prueba", title: "Hades Gold", igdbId: 11, versionOf: 10, releaseDate: "2021-01-01" }),
        extra({ saga: "Prueba", title: "Hades II", igdbId: 555, versionOf: 0, releaseDate: "2025-09-25" }),
      ],
    },
  );
  await openApp(page, "/sagas?saga=Prueba");
  const group = page.getByRole("group", { name: "Versiones de «Hades»" });
  await expect(group.getByRole("button", { name: "Opciones de «Hades Gold»" })).toBeVisible();
  await expect(group.getByRole("button", { name: "Añadir «Hades Gold» a deseos" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /de la saga$/ })).toHaveCount(0);
  // La parada principal de un juego que no tienes conserva su corazón a la vista.
  await expect(page.getByRole("button", { name: "Añadir «Hades II» a deseos" })).toBeVisible();
  await group.getByRole("button", { name: "Opciones de «Hades Gold»" }).click();
  await page.getByRole("button", { name: "Añadir «Hades Gold» a deseos" }).click();
  // En deseos: el corazón rojo, fuera del panel, que se ha cerrado.
  await expect(group.getByRole("button", { name: "Quitar «Hades Gold» de deseos" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Quitar «Hades Gold» de la saga" })).toHaveCount(0);
  // Con el panel de la parada principal abierto, su corazón no se repite.
  await page.getByRole("button", { name: "Opciones de «Hades II»" }).click();
  await expect(page.getByRole("button", { name: "Añadir «Hades II» a deseos" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Quitar «Hades II» de la saga" })).toBeVisible();
});
