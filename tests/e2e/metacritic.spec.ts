import { type Page, expect, test } from "@playwright/test";
import { type Game, createCopy, createGame } from "../../src/lib/model";
import { parseSteamMetacritic } from "../../src/lib/metacritic";
import { metacriticCandidates } from "../../src/lib/metacritic-sync";
import { expectCarcasaText, openApp, reloadApp, seedLibrary } from "./helpers";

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

/* La vuelta en segundo plano: los juegos de PC sin nota la reciben solos desde Steam. */

test("elige como mucho 20 juegos de PC sin nota y con enlace, sin los mirados hace poco", () => {
  const now = Date.parse("2027-01-02T12:00:00Z");
  const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();
  const many = Array.from({ length: 25 }, (_, i) => createGame({ title: `Juego ${i}`, steamAppId: 1000 + i }));
  const scored = { ...createGame({ title: "Con nota", steamAppId: 1 }), metacritic: 80 };
  const unlinked = createGame({ title: "Sin enlaces" });
  const demo = { ...createGame({ title: "Demo", steamAppId: 2 }), demo: true };
  const recent = createGame({ title: "Mirado hace poco", steamAppId: 3 });
  const old = createGame({ title: "Mirado hace mucho", steamAppId: 4 });
  const switchOnly = createGame({ title: "Solo Switch", steamAppId: 5 });
  const pcGames = [...many, scored, unlinked, demo, recent, old];
  const copies = [...pcGames.map((g) => createCopy(g.id, { platform: "PC", format: "digital" })), createCopy(switchOnly.id, { platform: "Switch", format: "digital" })];
  const seen = { [recent.id]: daysAgo(3), [old.id]: daysAgo(31) };
  const picked = metacriticCandidates([...pcGames, switchOnly], copies, seen, now);
  expect(picked).toHaveLength(20);
  for (const g of picked) {
    expect(g.metacritic ?? null).toBeNull();
    expect(g.steamAppId ?? g.igdbId).toBeTruthy();
  }
  const ids = metacriticCandidates([old, recent, scored, unlinked, demo, switchOnly], copies, seen, now).map((g) => g.title);
  expect(ids).toEqual(["Mirado hace mucho"]);
  // Con una copia de PC añadida, el de Switch entra.
  const withPc = [...copies, createCopy(switchOnly.id, { platform: "PC", format: "digital" })];
  expect(metacriticCandidates([switchOnly], withPc, seen, now).map((g) => g.title)).toEqual(["Solo Switch"]);
});

/** Steam de mentira: responde con estas notas y cuenta las consultas. */
async function fakeMetacritic(page: Page, scores: Record<string, number | null>) {
  const calls: number[][] = [];
  await page.route("**/api/metacritic", (route) => {
    calls.push((route.request().postDataJSON() as { appIds: number[] }).appIds);
    return route.fulfill({ json: { ok: true, scores } });
  });
  return calls;
}

test("un juego de PC enlazado con Steam recibe su nota sola", async ({ page }) => {
  await fakeMetacritic(page, { "1145360": 93 });
  await openGame(page, createGame({ title: "Hades", steamAppId: 1145360 }), "PC");
  await expect(marcador(page)).toContainText("93");
  await expect(marcador(page).getByRole("link", { name: "Buscar en Metacritic" })).toHaveCount(0);
});

test("un juego de PC sin Steam consigue su número por IGDB", async ({ page }) => {
  await page.route("**/api/precios/steam", (route) => route.fulfill({ json: { ok: true, steam: { "1": 1145360 } } }));
  const calls = await fakeMetacritic(page, { "1145360": 93 });
  await openGame(page, { ...createGame({ title: "Hades" }), igdbId: 1 }, "PC");
  await expect(marcador(page)).toContainText("93");
  expect(calls).toEqual([[1145360]]);
});

test("un juego solo de consola no pide nota", async ({ page }) => {
  const calls = await fakeMetacritic(page, { "1145360": 93 });
  await openGame(page, createGame({ title: "Hades", steamAppId: 1145360 }), "Switch");
  await expect(marcador(page).getByRole("link", { name: "Buscar en Metacritic" })).toBeVisible();
  await page.waitForTimeout(500);
  expect(calls).toEqual([]);
});

test("sin nota en Steam, no se vuelve a preguntar al recargar", async ({ page }) => {
  const calls = await fakeMetacritic(page, { "1145360": null });
  await openGame(page, createGame({ title: "Hades", steamAppId: 1145360 }), "PC");
  await expect.poll(() => calls.length).toBe(1);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("ludoteca:metacritic-mirado"))).toContain("20");
  await reloadApp(page);
  await page.waitForTimeout(500);
  expect(calls).toHaveLength(1);
  await expect(marcador(page).getByRole("link", { name: "Buscar en Metacritic" })).toBeVisible();
});

test("sin Steam en el servidor, no se recuerda nada", async ({ page }) => {
  const game = createGame({ title: "Hades", steamAppId: 1145360 });
  await seedLibrary(page, { games: [game], copies: [createCopy(game.id, { platform: "PC", format: "digital" })] });
  const answered = page.waitForResponse("**/api/metacritic");
  await openApp(page, `/juego/${game.id}`);
  expect(await (await answered).json()).toMatchObject({ ok: false, reason: "no-configurado" });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => localStorage.getItem("ludoteca:metacritic-mirado"))).toBeNull();
  await expect(marcador(page).getByRole("link", { name: "Buscar en Metacritic" })).toBeVisible();
});
