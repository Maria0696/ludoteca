import { type Page, expect, test } from "@playwright/test";
import { type Game, createCopy, createGame } from "../../src/lib/model";
import { parseSteamMetacritic } from "../../src/lib/metacritic";
import { expectCarcasaText, openApp, seedLibrary } from "./helpers";

/* La nota de Metacritic: sola desde Steam en los juegos de PC, y «Buscar en Metacritic» cuando falta. */

const marcador = (page: Page) => page.getByRole("region", { name: "Marcador" });

async function openGame(page: Page, game: Game, platform = "Switch") {
  await seedLibrary(page, { games: [game], copies: [createCopy(game.id, { platform, format: "digital" })] });
  await openApp(page, `/juego/${game.id}`);
  await expect(page.getByRole("heading", { level: 1, name: game.title })).toBeVisible();
}

test("sin nota, la ficha ofrece «Buscar en Metacritic»", async ({ page }) => {
  await openGame(page, createGame({ title: "Hades" }));
  const link = marcador(page).getByRole("link", { name: "Buscar en Metacritic" });
  await expect(link).toHaveAttribute("href", "https://www.metacritic.com/search/Hades/?category=13");
  await expect(link).toHaveAttribute("target", "_blank");
  await expectCarcasaText(marcador(page));
});

test("con nota, no sale «Buscar en Metacritic»", async ({ page }) => {
  await openGame(page, { ...createGame({ title: "Hades" }), metacritic: 88 });
  await expect(marcador(page)).toContainText("88");
  await expect(marcador(page).getByRole("link", { name: "Buscar en Metacritic" })).toHaveCount(0);
});

test("la nota de Metacritic se lee de la respuesta de Steam", () => {
  expect(parseSteamMetacritic({ "1145360": { success: true, data: { metacritic: { score: 93 } } } }, 1145360)).toBe(93);
  expect(parseSteamMetacritic({ "5": { success: false } }, 5)).toBeNull();
  expect(parseSteamMetacritic({ "7": { success: true, data: [] } }, 7)).toBeNull();
  expect(parseSteamMetacritic({ "8": { success: true, data: { metacritic: { score: 140 } } } }, 8)).toBeNull();
  expect(parseSteamMetacritic(null, 9)).toBeNull();
});
