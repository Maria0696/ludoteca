import { type Page, expect, test } from "@playwright/test";
import { dlcBases, dlcName } from "../../src/lib/dlc";
import { type Game, createCopy, createGame } from "../../src/lib/model";

/* El DLC de un juego que tienes va dentro de ese juego: sin tarjeta propia en la Biblioteca y con su lista en la ficha. */

const game = (title: string, patch: Partial<Game>): Game => ({ ...createGame({ title }), ...patch });
const re7 = game("Resident Evil 7: Biohazard", { igdbId: 19562, gameType: "main", status: "completado" });
const hero = game("Resident Evil 7: Biohazard - Not A Hero", { igdbId: 27395, gameType: "dlc", versionOf: 19562, releaseDate: "2017-12-12" });
const zoe = game("Resident Evil 7: Biohazard - End of Zoe", { igdbId: 75236, gameType: "dlc", versionOf: 19562, releaseDate: "2017-12-12" });
const goty = game("Batman: Arkham City - Game of the Year Edition", { igdbId: 21704, gameType: "edition", versionOf: 501 });
const catwoman = game("Batman: Arkham City - Catwoman Bundle", { igdbId: 26116, gameType: "dlc", versionOf: 501 });
const skins = game("Batman: Arkham City - Arkham City Skins Pack", { igdbId: 75545, gameType: "pack", versionOf: 501 });
// Su juego (Resident Evil 5) no está: sigue suelto.
const escape = game("Resident Evil 5: Desperate Escape", { igdbId: 21654, gameType: "dlc", versionOf: 847 });
const hades = game("Hades", { igdbId: 113112, gameType: "main" });
const ALL = [re7, hero, zoe, goty, catwoman, skins, escape, hades];

test("cada DLC va con el juego de su versionOf o, si no lo tienes, con una edición tuya del mismo original", () => {
  const bases = dlcBases(ALL);
  expect(bases.get(hero.id)?.title).toBe(re7.title);
  expect(bases.get(zoe.id)?.title).toBe(re7.title);
  // Los de Arkham City (501), con tu GOTY (una edición de 501).
  expect(bases.get(catwoman.id)?.title).toBe(goty.title);
  expect(bases.get(skins.id)?.title).toBe(goty.title);
  expect(bases.has(escape.id)).toBe(false);
  expect(bases.has(hades.id)).toBe(false);
  // Una actualización o una expansión independiente no son DLC.
  expect(dlcBases([re7, game("RE7 Gold", { gameType: "standalone_expansion", versionOf: 19562 })]).size).toBe(0);
});

test("el nombre del DLC, sin lo que repite su juego", () => {
  expect(dlcName(hero.title, re7.title)).toBe("Not A Hero");
  expect(dlcName(catwoman.title, goty.title)).toBe("Catwoman Bundle");
  expect(dlcName("Resident Evil 5: Lost in Nightmares", "Resident Evil 5 Remastered")).toBe("Lost in Nightmares");
  expect(dlcName("Batman: Arkham Knight - Season of Infamy: Most Wanted Expansion", "Batman: Arkham Knight")).toBe("Season of Infamy: Most Wanted Expansion");
  expect(dlcName("Kingdom Hearts III: Re Mind", "Kingdom Hearts III")).toBe("Re Mind");
  // Si no repite nada, entero.
  expect(dlcName("Otro nombre", "Hades")).toBe("Otro nombre");
});

async function withLibrary(page: Page) {
  await page.goto("/offline.html");
  await page.evaluate(() => localStorage.setItem("ludoteca:titulo-visto", new Intl.DateTimeFormat("sv-SE").format(new Date())));
  await page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("ludoteca", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("library");
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction("library", "readwrite");
          tx.objectStore("library").put(value, "data");
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
    { games: ALL, copies: ALL.map((g) => createCopy(g.id, { platform: "PS4", format: "digital" })), wishlist: [], extras: [], wraps: [], format: 2 },
  );
}

test("en la Biblioteca, el DLC no tiene tarjeta ni cuenta: su juego lleva «+N DLC», y buscar un DLC encuentra su juego", async ({ page }) => {
  await withLibrary(page);
  await page.goto("/biblioteca?agrupar=ninguno");
  // 8 fichas: 4 títulos (los 4 DLC con su juego, dentro) y sus 4 copias.
  await expect(page.getByText("4 títulos · 4 copias")).toBeVisible();
  const grid = page.getByRole("list", { name: "Juegos" });
  await expect(grid.getByRole("link", { name: /Not A Hero/ })).toHaveCount(0);
  await expect(grid.getByRole("link", { name: /Skins Pack/ })).toHaveCount(0);
  await expect(grid.getByRole("link", { name: /^Resident Evil 7: Biohazard/ })).toContainText("+2 DLC");
  await expect(grid.getByRole("link", { name: /^Batman: Arkham City - Game of the Year Edition/ })).toContainText("+2 DLC");
  // El de un juego que no tienes, suelto, sin marca.
  await expect(grid.getByRole("link", { name: /^Resident Evil 5: Desperate Escape/ })).not.toContainText("DLC");
  await expect(grid.getByRole("link", { name: /^Hades/ })).not.toContainText("DLC");

  await page.getByRole("searchbox", { name: /Buscar/ }).first().fill("not a hero");
  await expect(grid.getByRole("link")).toHaveCount(1);
  await expect(grid.getByRole("link", { name: /^Resident Evil 7: Biohazard/ })).toBeVisible();

  // En la tabla, junto al título.
  await page.goto("/biblioteca?vista=lista&agrupar=ninguno");
  await expect(page.getByRole("row", { name: /Resident Evil 7: Biohazard/ })).toContainText("+2 DLC");
});

test("en la ficha, su contenido descargable con el estado de cada uno; desde un DLC se vuelve a su juego", async ({ page }) => {
  await withLibrary(page);
  await page.goto(`/juego/${re7.id}`);
  const panel = page.getByRole("region", { name: "Contenido descargable" });
  await expect(panel.getByText("2 DLC · 0 superados")).toBeVisible();
  const list = panel.getByRole("list", { name: "Contenido descargable" });
  await expect(list.getByRole("link")).toHaveText(["End of Zoe", "Not A Hero"]);
  await panel.getByRole("combobox", { name: `Estado de ${hero.title}` }).selectOption("completado");
  await expect(panel.getByText("2 DLC · 1 superado")).toBeVisible();
  // Su nombre lleva a su ficha, y desde ella a su juego.
  await list.getByRole("link", { name: hero.title }).click();
  await expect(page.getByRole("heading", { level: 1, name: hero.title })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Completado" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("link", { name: `DLC de «${re7.title}»` }).click();
  await expect(page.getByRole("heading", { level: 1, name: re7.title })).toBeVisible();
  // Un juego sin DLC no tiene la sección.
  await page.goto(`/juego/${hades.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Hades" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Contenido descargable" })).toHaveCount(0);
});
