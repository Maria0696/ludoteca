import { type Page, expect, test } from "@playwright/test";
import type { CatalogGame } from "../../src/lib/catalog";
import { versionChange } from "../../src/lib/change-version";
import { type SagaExtra, createGame } from "../../src/lib/model";
import { openApp, reloadApp, seedDemo } from "./helpers";

/* «Cambiar de versión»: un juego de tu biblioteca pasa a ser otra versión de IGDB (la Director's Cut en vez del base). */

const stamp = "2026-12-08T10:00:00.000Z";
const cat = (patch: Partial<CatalogGame> & Pick<CatalogGame, "igdbId" | "title">): CatalogGame => ({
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
  gameType: null,
  baseGame: null,
  releaseDate: null,
  ageRating: null,
  ...patch,
});
const extra = (patch: Partial<SagaExtra>): SagaExtra => ({
  id: crypto.randomUUID(),
  saga: "Assassin's Creed",
  title: "Assassin's Creed: Director's Cut Edition",
  igdbId: 27827,
  coverUrl: "https://images.igdb.com/igdb/image/upload/t_cover_big_2x/dc.jpg",
  releaseDate: "2008-04-08",
  sagaOrder: null,
  versionOf: 128,
  gameType: "expanded",
  createdAt: stamp,
  updatedAt: stamp,
  ...patch,
});

const base = cat({
  igdbId: 128,
  title: "Assassin's Creed",
  releaseDate: "2007-11-13",
  gameType: "main",
  coverUrl: "https://images.igdb.com/igdb/image/upload/t_cover_big_2x/base.jpg",
  platforms: ["PC", "PS3", "Xbox 360"],
});
const dc = cat({
  igdbId: 27827,
  title: "Assassin's Creed: Director's Cut Edition",
  releaseDate: "2008-04-08",
  gameType: "expanded",
  coverUrl: "https://images.igdb.com/igdb/image/upload/t_cover_big_2x/dc.jpg",
  backdropUrl: "https://images.igdb.com/igdb/image/upload/t_1080p/dc-fondo.jpg",
  platforms: ["PC"],
  criticRating: 81,
  summary: "The PC version with extra investigations.",
  developer: "Ubisoft Montreal",
});

test("qué cambia al pasar a otra versión: lo que dice qué juego es; lo tuyo se queda y lo que faltaba se rellena", () => {
  const game = createGame({
    title: "Assassin's Creed",
    igdbId: 128,
    coverUrl: "mia.jpg",
    releaseDate: "2007-11-13",
    gameType: "main",
    versionOf: 0,
    saga: "Assassin's Creed",
    sagaOrder: 1,
    developer: "Ubisoft",
    status: "jugando",
    hoursPlayed: 5,
    rating: 8,
  });
  const stop = extra({});
  const other = extra({ igdbId: 1, title: "Assassin's Creed II", versionOf: 0 });
  const { patch, drop, left } = versionChange(game, dc, "mine", [stop, other]);
  expect(patch).toEqual({
    igdbId: 27827,
    title: "Assassin's Creed: Director's Cut Edition",
    releaseDate: "2008-04-08",
    gameType: "expanded",
    baseGame: null,
    platforms: ["PC"],
    criticRating: 81,
    // De cuál es versión, de su parada.
    versionOf: 128,
    // Lo que faltaba; la desarrolladora que ya tenía se queda.
    backdropUrl: dc.backdropUrl,
    summary: dc.summary,
  });
  // Su parada hueca sobra; el juego base queda en la saga como «no lo tienes», en el mismo sitio.
  expect(drop).toEqual([stop.id]);
  expect(left).toMatchObject({ saga: "Assassin's Creed", igdbId: 128, title: "Assassin's Creed", releaseDate: "2007-11-13", sagaOrder: 1, gameType: "main", versionOf: 0 });
  // Con la carátula nueva, también su fondo.
  expect(versionChange(game, dc, "new", []).patch).toMatchObject({ coverUrl: dc.coverUrl, backdropUrl: dc.backdropUrl, versionOf: null });
  // Sin saga, no deja nada atrás; si su parada estaba en una, toma esa saga.
  const loose = { ...game, saga: null, sagaOrder: null };
  expect(versionChange(loose, dc, "mine", []).left).toBeNull();
  expect(versionChange(loose, dc, "mine", [extra({ sagaOrder: 3 })]).patch).toMatchObject({ saga: "Assassin's Creed", sagaOrder: 3 });
});

/** Cambia la biblioteca guardada: juegos por título y paradas que no tienes. */
async function seed(page: Page, patches: Record<string, Record<string, unknown>>, extras: SagaExtra[] = []) {
  await page.evaluate(
    ({ patches, extras }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("ludoteca", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("library", "readwrite");
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          const cursor = tx.objectStore("library").openCursor();
          cursor.onsuccess = () => {
            const c = cursor.result;
            if (!c) return;
            const value = c.value as { games?: Record<string, unknown>[]; extras?: unknown[] };
            for (const g of value.games ?? []) Object.assign(g, patches[g.title as string] ?? {});
            value.extras = [...(value.extras ?? []), ...extras];
            c.update(value);
            c.continue();
          };
        };
      }),
    { patches, extras },
  );
}

/** Hades de la demostración hace de Assassin's Creed (el juego base, en su saga), con la Director's Cut como parada hueca. */
async function withAssassins(page: Page) {
  const asked: string[] = [];
  await page.route("**/api/catalogo/versiones-del-juego**", (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("id")!);
    return route.fulfill({ json: { ok: true, games: [base, dc] } });
  });
  // Lo que la saga pregunta a IGDB ya se sabe: que no conteste nada nuevo.
  await page.route("**/api/catalogo/versiones", (route) => route.fulfill({ json: { ok: true, originals: {} } }));
  await page.route("**/api/catalogo/series", (route) => route.fulfill({ json: { ok: true, sagas: {} } }));
  await seedDemo(page);
  await seed(
    page,
    {
      Hades: {
        title: "Assassin's Creed",
        igdbId: 128,
        releaseDate: "2007-11-13",
        gameType: "main",
        versionOf: 0,
        platforms: ["PC", "PS3", "Xbox 360"],
        saga: "Assassin's Creed",
        sagaOrder: null,
      },
      Celeste: { saga: "Assassin's Creed", igdbId: 1, title: "Assassin's Creed II", releaseDate: "2009-11-17", gameType: "main", versionOf: 0, platforms: ["PC"] },
    },
    [extra({})],
  );
  return asked;
}

const stopsOf = (page: Page) => page.getByRole("list", { name: "Juegos de la saga" }).getByRole("listitem");

test("en la ficha, «Cambiar de versión» pasa el juego a la Director's Cut sin perder lo tuyo, y se puede deshacer", async ({ page }) => {
  const asked = await withAssassins(page);
  await openApp(page, "/biblioteca?agrupar=ninguno");
  await page.getByRole("link", { name: /^Assassin's Creed$/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Assassin's Creed" })).toBeVisible();

  await page.getByRole("button", { name: "Cambiar de versión" }).click();
  const dialog = page.getByRole("dialog", { name: "Cambiar de versión" });
  expect(asked).toEqual(["128"]);
  const choices = dialog.getByRole("group", { name: "Versiones" });
  await expect(choices.getByRole("radio")).toHaveCount(2);
  // La de ahora no se elige; hasta elegir otra, no se puede cambiar.
  await expect(choices.getByRole("radio", { name: /^Assassin's Creed 2007/ })).toBeDisabled();
  await expect(dialog.getByText("la de ahora")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cambiar a esta versión" })).toBeDisabled();

  await choices.getByRole("radio", { name: /Director's Cut Edition/ }).check();
  await expect(dialog).toContainText("El título: «Assassin's Creed: Director's Cut Edition»");
  await expect(dialog).toContainText("Estado, partidas y horas");
  const covers = dialog.getByRole("group", { name: "Carátula" });
  await expect(covers.getByRole("radio", { name: "La tuya" })).toBeChecked();
  await covers.getByRole("radio", { name: "La de la nueva versión" }).check();
  await dialog.getByRole("button", { name: "Cambiar a esta versión" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Assassin's Creed: Director's Cut Edition" })).toBeVisible();
  await expect(page.getByText("Ahora es «Assassin's Creed: Director's Cut Edition». Tus copias, partidas y horas siguen ahí.")).toBeVisible();
  // Lo suyo sigue: jugando, 41 h y su copia.
  await expect(page.getByRole("radio", { name: "Jugando" })).toBeChecked();
  await expect(page.getByText("41 h").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Inventario" })).toContainText("Switch");

  // En la saga: la Director's Cut es la tuya y el juego base, «no lo tienes», en la misma parada.
  await reloadApp(page);
  await openApp(page, "/sagas?saga=Assassin's Creed");
  await expect(stopsOf(page)).toHaveCount(2);
  const group = page.getByRole("group", { name: "Versiones de «Assassin's Creed»" });
  await expect(group).toContainText("Director's Cut Edition");
  await expect(group).toContainText("Jugando");
  await expect(group).not.toContainText("No lo tienes");
  await expect(stopsOf(page).first()).toContainText("Juego base. No lo tienes");
});

test("deshacer devuelve el juego base y su parada hueca", async ({ page }) => {
  await withAssassins(page);
  await openApp(page, "/biblioteca?agrupar=ninguno");
  await page.getByRole("link", { name: /^Assassin's Creed$/ }).first().click();
  await page.getByRole("button", { name: "Cambiar de versión" }).click();
  const dialog = page.getByRole("dialog", { name: "Cambiar de versión" });
  await dialog.getByRole("radio", { name: /Director's Cut Edition/ }).check();
  await dialog.getByRole("button", { name: "Cambiar a esta versión" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Assassin's Creed: Director's Cut Edition" })).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Assassin's Creed" })).toBeVisible();

  await reloadApp(page);
  await openApp(page, "/sagas?saga=Assassin's Creed");
  const group = page.getByRole("group", { name: "Versiones de «Assassin's Creed»" });
  await expect(group).toContainText("Director's Cut Edition. No lo tienes");
  await expect(stopsOf(page).first()).toContainText("Juego base · EN PARTIDA");
});

test("en Sagas, «Es la que tengo» en una versión que no tienes abre el cambio con ella ya elegida", async ({ page }) => {
  await withAssassins(page);
  await openApp(page, "/sagas?saga=Assassin's Creed");
  await page.getByRole("button", { name: "Opciones de «Assassin's Creed: Director's Cut Edition»" }).click();
  await page.getByRole("button", { name: "Es la que tengo" }).click();
  const dialog = page.getByRole("dialog", { name: "Cambiar de versión" });
  await expect(dialog.getByRole("radio", { name: /Director's Cut Edition/ })).toBeChecked();
  await dialog.getByRole("button", { name: "Cambiar a esta versión" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("group", { name: "Versiones de «Assassin's Creed»" })).toContainText("Jugando");
  await expect(stopsOf(page).first()).toContainText("Juego base. No lo tienes");
  // Ya es tuya: su ⋯ no lo vuelve a ofrecer, y el juego base (que ya no tienes) sí.
  await page.getByRole("button", { name: "Opciones de «Assassin's Creed: Director's Cut Edition»" }).click();
  await expect(page.getByRole("button", { name: "Es la que tengo" })).toHaveCount(0);
  await page.getByRole("button", { name: "Opciones de «Assassin's Creed»", exact: true }).click();
  await expect(page.getByRole("button", { name: "Es la que tengo" })).toBeVisible();
});

test("una versión que ya es otro juego de tu biblioteca no se puede elegir", async ({ page }) => {
  await withAssassins(page);
  await seed(page, { "Assassin's Creed II": { igdbId: 27827, title: "AC DC aparte" } });
  await openApp(page, "/biblioteca?agrupar=ninguno");
  await page.getByRole("link", { name: /^Assassin's Creed$/ }).first().click();
  await page.getByRole("button", { name: "Cambiar de versión" }).click();
  const dialog = page.getByRole("dialog", { name: "Cambiar de versión" });
  await expect(dialog.getByRole("radio", { name: /Director's Cut Edition/ })).toBeDisabled();
  await expect(dialog.getByText("ya la tienes")).toBeVisible();
});
