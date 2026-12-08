import { type Page, expect, test } from "@playwright/test";
import type { GameSheet } from "../../src/lib/catalog";
import { spanishSynopsis } from "../../src/lib/synopsis";
import { openApp, reloadApp, seedDemo } from "./helpers";

/* La sinopsis en español: la de Steam en vez de la de IGDB (en inglés), si nadie la ha cambiado. */

test("qué sinopsis toca: la de Steam si está vacía o sigue siendo la de IGDB; la tuya, o sin Steam, se queda", () => {
  expect(spanishSynopsis("The final chapter.", "The final chapter.", "El capítulo final.")).toBe("El capítulo final.");
  expect(spanishSynopsis(null, "The final chapter.", "El capítulo final.")).toBe("El capítulo final.");
  expect(spanishSynopsis("  ", null, "El capítulo final.")).toBe("El capítulo final.");
  // Escrita o cambiada por ella: no se toca.
  expect(spanishSynopsis("Mi resumen.", "The final chapter.", "El capítulo final.")).toBeNull();
  // Sin Steam, o ya en español: nada.
  expect(spanishSynopsis("The final chapter.", "The final chapter.", null)).toBeNull();
  expect(spanishSynopsis("El capítulo final.", "The final chapter.", "El capítulo final.")).toBeNull();
});

const sheet = (patch: Partial<GameSheet>): GameSheet => ({
  igdbId: 77,
  title: "Hades",
  year: 2020,
  coverUrl: null,
  backdropUrl: null,
  genres: [],
  platforms: [],
  modes: [],
  moods: [],
  lengthHours: null,
  criticRating: null,
  summary: "A rogue-like dungeon crawler.",
  developer: null,
  franchise: null,
  saga: null,
  gameType: null,
  baseGame: null,
  releaseDate: null,
  ageRating: null,
  screenshots: [],
  trailerUrl: null,
  igdbUrl: null,
  steamSummary: "Desafía al dios de los muertos en este roguelike.",
  ...patch,
});

/** Hades de la demostración, como juego tuyo enlazado con IGDB y con esta sinopsis; la ficha de IGDB, `answer`. */
async function withHades(page: Page, summary: string | null, answer: GameSheet) {
  const asked: string[] = [];
  await page.route("**/api/catalogo/ficha**", (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("id")!);
    return route.fulfill({ json: { ok: true, game: answer } });
  });
  await seedDemo(page);
  await page.evaluate(
    (summary) =>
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
            const value = c.value as { games: Record<string, unknown>[] };
            for (const g of value.games) if (g.title === "Hades") Object.assign(g, { igdbId: 77, demo: false, summary });
            c.update(value);
            c.continue();
          };
        };
      }),
    summary,
  );
  await openApp(page, "/biblioteca?agrupar=ninguno");
  await page.getByRole("link", { name: /^Hades/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Hades" })).toBeVisible();
  return asked;
}

const synopsis = (page: Page) => page.getByRole("region", { name: "Ficha técnica" });

test("al abrir un juego, su sinopsis de IGDB en inglés pasa a la de Steam en español, y no se vuelve a pedir", async ({ page }) => {
  const asked = await withHades(page, "A rogue-like dungeon crawler.", sheet({}));
  await expect(synopsis(page)).toContainText("Desafía al dios de los muertos en este roguelike.");
  await expect(synopsis(page)).not.toContainText("A rogue-like dungeon crawler.");
  expect(asked).toEqual(["77"]);
  // Se guarda, y ya no se pregunta otra vez.
  await reloadApp(page);
  await expect(synopsis(page)).toContainText("Desafía al dios de los muertos en este roguelike.");
  await page.waitForTimeout(500);
  expect(asked).toEqual(["77"]);
});

test("un juego sin sinopsis también recibe la de Steam", async ({ page }) => {
  await withHades(page, null, sheet({}));
  await expect(synopsis(page)).toContainText("Desafía al dios de los muertos en este roguelike.");
});

test("la sinopsis que escribiste tú no se cambia", async ({ page }) => {
  const asked = await withHades(page, "Mi juego favorito de Supergiant.", sheet({}));
  await expect.poll(() => asked.length).toBe(1);
  await page.waitForTimeout(300);
  await expect(synopsis(page)).toContainText("Mi juego favorito de Supergiant.");
  await expect(synopsis(page)).not.toContainText("Desafía");
});

test("un juego que no está en Steam se queda con la de IGDB", async ({ page }) => {
  const asked = await withHades(page, "A rogue-like dungeon crawler.", sheet({ steamSummary: null }));
  await expect.poll(() => asked.length).toBe(1);
  await page.waitForTimeout(300);
  await expect(synopsis(page)).toContainText("A rogue-like dungeon crawler.");
});
