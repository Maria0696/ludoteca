import { expect, test } from "@playwright/test";
import { type PlayRecord, createGame } from "../../src/lib/model";
import { criticScore } from "../../src/lib/stats";
import { loadDemo, openApp, seedDemo, seedLibrary } from "./helpers";

/* Estadísticas: lo que cuenta cada sección, con los datos de demostración. */

test("el marcador y tu estantería cuentan la colección entera", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/estadisticas");
  const board = page.getByRole("region", { name: "Marcador" });
  const value = (label: string) => board.locator("dt", { hasText: new RegExp(`^${label}`) }).locator("xpath=following-sibling::dd[1]");
  await expect(value("Títulos")).toHaveText("22");
  await expect(value("Copias")).toHaveText("24");
  await expect(value("Por jugar")).toHaveText("8");
  await expect(board.locator("dt", { hasText: /^Superados en \d{4}$/ })).toBeVisible();

  // Un cuadro por juego, del color de su estado, y cada estado lleva a la biblioteca filtrada.
  const shelf = page.getByRole("region", { name: "Tu estantería" });
  const waffle = shelf.getByRole("img", { name: /^22 juegos:/ });
  await expect(waffle.locator("i")).toHaveCount(22);
  await expect(waffle).toHaveAttribute("aria-label", /8 pendientes/);
  await expect(shelf.getByRole("link", { name: /^Pendiente 8$/ })).toHaveAttribute("href", "/biblioteca?estado=pendiente&agrupar=ninguno");
});

test("superados mes a mes, con el último que terminaste", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/estadisticas");
  const months = page.getByRole("region", { name: "Superados mes a mes" });
  await expect(months.getByRole("img", { name: /^Juegos superados cada mes de \d{4}:/ }).locator("[data-month]")).toHaveCount(12);
  // Los números de las columnas suman los superados del marcador.
  const total = Number(await page.getByRole("region", { name: "Marcador" }).locator("dt", { hasText: /^Superados en/ }).locator("xpath=following-sibling::dd[1]").textContent());
  const counts = await months.locator("[data-month]").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-count"))));
  expect(counts.reduce((a, b) => a + b, 0)).toBe(total);
});

test("joyas por jugar: los pendientes con mejor nota, con enlace a su ficha", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/estadisticas");
  const gems = page.getByRole("region", { name: "Joyas por jugar" }).getByRole("listitem");
  await expect(gems).toHaveCount(6);
  await expect(gems.first()).toContainText("Baldur's Gate 3");
  await expect(gems.first()).toContainText("96");
  const scores = await gems.evaluateAll((els) => els.map((e) => Number(e.querySelector("[data-score]")?.textContent)));
  expect(scores).toEqual([...scores].sort((a, b) => b - a));
  await gems.first().getByRole("link", { name: "Baldur's Gate 3" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Baldur's Gate 3" })).toBeVisible();
});

test("de dónde vienen, géneros, nota y año de salida", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/estadisticas");
  // Las familias de plataforma, como en la biblioteca, y el PC desglosado por tienda.
  const families = page.getByRole("region", { name: "De dónde vienen" });
  await expect(families.locator("dt")).toHaveText(["PC", "PlayStation", "Nintendo"]);
  await expect(families.locator("dd[data-count]")).toHaveText(["6", "8", "10"]);
  await expect(families).toContainText("Steam 4 · GOG 1");
  await expect(families).toContainText("PS5 6 · PS4 2");
  await expect(families).toContainText("11 físicas y 13 digitales · 1 prestada");

  // Géneros como clasificación: con puesto y enlace a la biblioteca filtrada.
  const genres = page.getByRole("region", { name: "Géneros" }).getByRole("listitem");
  // El puesto con punto: en la letra de píxeles, «1º» se lee «19».
  await expect(genres.first()).toContainText(/^1\.\s*Aventura\s*5/);
  await expect(page.getByRole("region", { name: "Géneros" })).not.toContainText("º");
  await expect(genres.first().getByRole("link", { name: "Aventura" })).toHaveAttribute("href", "/biblioteca?genero=Aventura");

  await expect(page.getByRole("region", { name: "Nota de la crítica" })).toContainText(/Media \d+(,\d)? en 22 juegos con nota/);
  await expect(page.getByRole("region", { name: "Año de salida" })).toContainText("El más antiguo: Stardew Valley (2016).");

  // Las horas y el gasto, en su ventana, con cuánto falta por anotar.
  const ledger = page.getByRole("region", { name: "Horas y gasto" });
  await expect(ledger).toContainText("14 de 22 juegos con horas");
  await expect(ledger).toContainText("22 de 22 copias compradas con precio o motivo");
  await expect(page.getByText(/^Lo anotado a mano/)).toHaveCount(0);
});

test("la nota de la crítica: la de Metacritic si la apuntaste; si no, la de IGDB", () => {
  expect(criticScore({ metacritic: 88, criticRating: 91 })).toEqual({ score: 88, fromIgdb: false });
  expect(criticScore({ metacritic: null, criticRating: 91 })).toEqual({ score: 91, fromIgdb: true });
  expect(criticScore({ metacritic: 0, criticRating: 91 })).toEqual({ score: 0, fromIgdb: false });
  expect(criticScore({ metacritic: null, criticRating: null })).toBeNull();
});

test("un juego sin nota de Metacritic cuenta con la de IGDB, en las joyas y en la nota", async ({ page }) => {
  await seedDemo(page);
  await page.evaluate(
    () =>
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
            for (const g of value.games) {
              if (g.title === "Baldur's Gate 3") Object.assign(g, { metacritic: null, criticRating: 97 });
              if (g.title === "Celeste") Object.assign(g, { metacritic: null, criticRating: null });
            }
            c.update(value);
            c.continue();
          };
        };
      }),
  );
  await openApp(page, "/estadisticas");
  const gems = page.getByRole("region", { name: "Joyas por jugar" }).getByRole("listitem");
  await expect(gems.first()).toContainText("Baldur's Gate 3");
  await expect(gems.first()).toContainText("nota de IGDB");
  await expect(gems.first().locator("[data-score]")).toHaveText("97");
  await expect(gems.nth(1)).not.toContainText("nota de IGDB");
  await expect(page.getByRole("region", { name: "Nota de la crítica" })).toContainText(/en 21 juegos con nota\. Una es de IGDB, porque no tiene la de Metacritic\./);
});

/* «Horas por mes»: de lo cronometrado, una barra por mes; al tocarla, sus horas y lo que más jugaste. */

const partida = (gameId: string, startedAt: string, minutes: number): PlayRecord => ({ id: crypto.randomUUID(), gameId, startedAt, minutes, createdAt: startedAt });

test("horas por mes: una barra por mes con sus horas y el juego estrella", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-23T12:00:00+01:00") });
  const hades = createGame({ title: "Hades" });
  const celeste = createGame({ title: "Celeste" });
  await seedLibrary(page, {
    games: [hades, celeste],
    copies: [],
    plays: [
      partida(hades.id, "2026-11-10T18:00:00+01:00", 90),
      partida(celeste.id, "2026-11-12T18:00:00+01:00", 30),
      partida(celeste.id, "2026-12-01T18:00:00+01:00", 60),
    ],
  });
  await openApp(page, "/estadisticas");
  const panel = page.getByRole("region", { name: "Horas por mes" });
  await expect(panel).toContainText("Últimos 12 meses · 3 h");
  const bars = panel.getByRole("button", { name: /de 202[56]:/ });
  await expect(bars).toHaveCount(12);
  await expect(bars.first()).toHaveAccessibleName("Enero de 2026: sin partidas");
  // Al abrir, el mes de ahora, elegido.
  const dic = panel.getByRole("button", { name: "Diciembre de 2026: 1 h · Celeste" });
  await expect(dic).toHaveAttribute("aria-pressed", "true");
  const detail = panel.getByRole("status");
  await expect(detail).toContainText("Diciembre de 2026 · 1 h");
  await expect(detail).toContainText("Lo que más jugaste: Celeste (1 h)");
  await panel.getByRole("button", { name: "Noviembre de 2026: 2 h · Hades" }).click();
  await expect(detail).toContainText("Noviembre de 2026 · 2 h");
  await expect(detail).toContainText("Lo que más jugaste: Hades (1 h 30 min)");
  await panel.getByRole("button", { name: "Junio de 2026: sin partidas" }).click();
  await expect(detail).toContainText("Ese mes no cronometraste nada.");
  await expect(panel).toContainText("Solo cuenta lo cronometrado");
});

test("sin partidas no sale «Horas por mes»", async ({ page }) => {
  await seedLibrary(page, { games: [createGame({ title: "Hades" })], copies: [] });
  await openApp(page, "/estadisticas");
  await expect(page.getByRole("region", { name: "Marcador" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Horas por mes" })).toHaveCount(0);
});
