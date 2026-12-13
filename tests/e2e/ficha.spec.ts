import { type Page, expect, test } from "@playwright/test";
import { STAGES, currentStage, keeperLine, progressPercent, reachedStages } from "../../src/app/juego/[id]/progress";
import { createDemoLibrary } from "../../src/lib/demo";
import { isoToDmy, parseDmy } from "../../src/lib/format";
import type { Copy, Game } from "../../src/lib/model";
import { FORMAT } from "../../src/lib/repo/local";
import { addGame, cards, contrastRatio, loadDemo, openApp } from "./helpers";

const base = { status: "pendiente", completed100: false, rating: null, hoursPlayed: null, lengthHours: null, startedAt: null, finishedAt: null, pastRuns: [], lastPlayedAt: null } as unknown as Game;
const withData = (patch: Partial<Game>) => ({ ...base, ...patch }) as Game;
const copy = {} as Copy;

/** Da de alta, desde las sugerencias, un juego que el catálogo simulado devuelva. */
async function addFromCatalog(page: Page, title: string) {
  await page.getByRole("button", { name: "Añadir juego" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Añadir juego" });
  await dialog.getByLabel("Título").fill("cr");
  await dialog.getByRole("option", { name: new RegExp(title) }).click();
  await dialog.getByRole("button", { name: "Añadir a la biblioteca" }).click();
  await dialog.getByRole("button", { name: "Ver ficha" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

test("los niveles salen de los datos de la ficha", () => {
  expect(reachedStages(base, [])).toEqual([true, false, false, false, false, false, false]);
  expect(STAGES[currentStage(reachedStages(base, [copy]))]).toBe("Tu copia");
  const played = reachedStages(withData({ startedAt: "2026-01-01", hoursPlayed: 3, rating: 7 }), [copy]);
  expect(STAGES[currentStage(played)]).toBe("Tu nota");
  // Marcar Completado cuenta aunque no haya fecha de fin.
  expect(reachedStages(withData({ status: "completado" }), [copy])[5]).toBe(true);
  expect(STAGES[currentStage(reachedStages(withData({ completed100: true }), [copy]))]).toBe("Al 100 %");

  expect(progressPercent(withData({ hoursPlayed: 20, lengthHours: 40 }))).toBe(50);
  expect(progressPercent(withData({ hoursPlayed: 90, lengthHours: 40 }))).toBe(100);
  expect(progressPercent(withData({ hoursPlayed: 20 }))).toBeNull();
});

test("la guardiana comenta cómo va el juego", () => {
  const today = new Date(2026, 10, 8, 12);
  expect(keeperLine(base, today)).toContain("aún no ha empezado");
  expect(keeperLine(withData({ status: "pausado", lastPlayedAt: "2026-10-27" }), today)).toBe("Llevas 12 días sin volver. La aventura te espera.");
  expect(keeperLine(withData({ status: "jugando", lastPlayedAt: "2026-11-08" }), today)).toContain("¡Hoy has jugado!");
  expect(keeperLine(withData({ status: "jugando", completed100: true }), today)).toContain("Al 100 %");
});

test("la etiqueta «Guardiana» se lee con buen contraste", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Tunic", platform: "PC", format: "Digital" });
  await cards(page).getByRole("link", { name: /Tunic/ }).click();
  const name = page.getByRole("status", { name: "Guardiana" }).getByText("Guardiana", { exact: true });
  const [color, background] = await name.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
  expect(contrastRatio(color, background)).toBeGreaterThanOrEqual(4.5);
});

test("jugar hoy supera niveles y el 100 % da un trofeo que se conserva", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Tunic", platform: "PC", format: "Digital" });
  await cards(page).getByRole("link", { name: /Tunic/ }).click();
  await expect(page.getByRole("button", { name: "Tu copia, conseguido" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Primera partida, pendiente" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tus copias" }).getByRole("button", { name: /^PC Digital/ })).toBeVisible();

  await page.getByRole("button", { name: /Inserta moneda/ }).click();
  await page.getByRole("dialog", { name: "Inserta moneda" }).getByRole("button", { name: /He jugado hoy/ }).click();
  await expect(page.getByText("¡Nivel superado: Primera partida!")).toBeVisible();
  await expect(page.getByRole("button", { name: "Primera partida, conseguido" })).toBeVisible();

  // Pulsar un nivel lleva a su línea de «Tu partida» y la resalta.
  await page.getByRole("button", { name: /^Tu nota, / }).click();
  await expect(page.locator('[data-stage="4"][data-selected]')).toBeVisible();

  await page.getByRole("button", { name: "100 %", exact: true }).click();
  await expect(page.getByText(/Has completado Tunic del todo/)).toBeVisible();
  await page.getByText(/Has completado Tunic del todo/).click();
  await expect(page.getByText(/Has completado Tunic del todo/)).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("img", { name: "Trofeo del 100 %" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Marcador" }).getByText("Al 100 %")).toBeVisible();
  await expect(page.getByText(/Este trofeo se queda para siempre/)).toBeVisible();
  // Al recargar no se repite la celebración.
  await expect(page.getByText(/Has completado Tunic del todo/)).toHaveCount(0);

  await page.getByRole("button", { name: "Al 100 %", exact: true }).click();
  await expect(page.getByRole("img", { name: "Trofeo del 100 %" })).toHaveCount(0);
});

test("marcar el 100 % pasa el juego a Completado; quitarlo no le cambia el estado", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Tunic", platform: "PC", format: "Digital" });
  await cards(page).getByRole("link", { name: /Tunic/ }).click();
  // Con carga, la ficha puede tardar en llegar: se espera a su título antes de tocar nada.
  await expect(page.getByRole("heading", { level: 1, name: "Tunic" })).toBeVisible({ timeout: 20_000 });
  const status = page.getByRole("radiogroup", { name: "Estado" });
  await expect(status.getByRole("radio", { name: "Pendiente" })).toHaveAttribute("aria-checked", "true");

  await page.getByRole("button", { name: "100 %", exact: true }).click();
  await expect(status.getByRole("radio", { name: "Completado" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("«Tunic» pasa a Completado")).toBeVisible();
  // Se guarda junto: tras recargar sigue al 100 % y completado, con su nivel «Terminado».
  await page.reload();
  await expect(page.getByRole("img", { name: "Trofeo del 100 %" })).toBeVisible();
  await expect(status.getByRole("radio", { name: "Completado" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: "Terminado, conseguido" })).toBeVisible();
  // Terminado implica empezado: «Empezado» también queda marcada.
  await expect(page.getByRole("region", { name: "Tu partida" }).getByRole("checkbox", { name: "Empezado" })).toHaveAttribute("aria-checked", "true");

  // Quitar el 100 % no lo devuelve a otro estado: sigue terminado.
  await page.getByRole("button", { name: "Al 100 %", exact: true }).click();
  await expect(page.getByRole("img", { name: "Trofeo del 100 %" })).toHaveCount(0);
  await expect(status.getByRole("radio", { name: "Completado" })).toHaveAttribute("aria-checked", "true");
});

test("anotar la fecha de «Terminado» pasa el juego a Completado con esa fecha y marca el inicio", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Celeste", platform: "PC" });
  await cards(page).getByRole("link", { name: /Celeste/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Celeste" })).toBeVisible({ timeout: 20_000 });
  const status = page.getByRole("radiogroup", { name: "Estado" });
  const quests = page.getByRole("region", { name: "Tu partida" });
  await expect(status.getByRole("radio", { name: "Pendiente" })).toHaveAttribute("aria-checked", "true");

  await quests.getByRole("button", { name: "Terminado: añadir" }).click();
  await quests.getByRole("textbox", { name: "Terminado", exact: true }).fill("3/10/2025");
  await quests.getByRole("textbox", { name: "Terminado", exact: true }).press("Enter");
  await expect(status.getByRole("radio", { name: "Completado" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("«Celeste» pasa a Completado")).toBeVisible();
  // Se queda la fecha anotada, no la de hoy, también tras recargar.
  await page.reload();
  await expect(quests.getByRole("button", { name: "Terminado: 3 oct 2025. Editar" })).toBeVisible();
  await expect(status.getByRole("radio", { name: "Completado" })).toHaveAttribute("aria-checked", "true");
  // Sin fecha de inicio, empieza el mismo día que termina: no se puede empezar después.
  const started = quests.getByRole("checkbox", { name: "Empezado" });
  await expect(started).toHaveAttribute("aria-checked", "true");
  await expect(quests.getByRole("button", { name: "Empezado: 3 oct 2025. Editar" })).toBeVisible();

  // Desmarcar su casilla borra la fecha de fin; el inicio se queda, así que vuelve a Jugando.
  const finished = quests.getByRole("checkbox", { name: "Terminado" });
  await expect(finished).toHaveAttribute("aria-checked", "true");
  await finished.click();
  await expect(finished).toHaveAttribute("aria-checked", "false");
  await expect(quests.getByRole("button", { name: "Terminado: añadir" })).toBeVisible();
  await expect(status.getByRole("radio", { name: "Jugando" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("«Celeste» vuelve a Jugando")).toBeVisible();
  await expect(started).toHaveAttribute("aria-checked", "true");
});

test("las casillas de empezar y terminar se marcan y desmarcan; las de datos son solo indicadores", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Tunic", platform: "PC" });
  await cards(page).getByRole("link", { name: /Tunic/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tunic" })).toBeVisible({ timeout: 20_000 });
  const status = page.getByRole("radiogroup", { name: "Estado" });
  const quests = page.getByRole("region", { name: "Tu partida" });
  // Solo empezar, terminar y el 100 % se pulsan; copia, horas, nota y diario se marcan solos con su dato.
  await expect(quests.getByRole("checkbox")).toHaveCount(3);
  const started = quests.getByRole("checkbox", { name: "Empezado" });
  const finished = quests.getByRole("checkbox", { name: "Terminado" });

  // Marcar «Empezado» anota hoy y lo pone en Jugando; desmarcarla la borra y vuelve a Pendiente.
  await started.click();
  await expect(started).toHaveAttribute("aria-checked", "true");
  await expect(quests.getByRole("button", { name: "Empezado: añadir" })).toHaveCount(0);
  await expect(status.getByRole("radio", { name: "Jugando" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("«Tunic» pasa a Jugando")).toBeVisible();
  await started.click();
  await expect(started).toHaveAttribute("aria-checked", "false");
  await expect(quests.getByRole("button", { name: "Empezado: añadir" })).toBeVisible();
  await expect(status.getByRole("radio", { name: "Pendiente" })).toHaveAttribute("aria-checked", "true");
  // Escribir la fecha de inicio hace lo mismo que marcar la casilla.
  await quests.getByRole("button", { name: "Empezado: añadir" }).click();
  await quests.getByRole("textbox", { name: "Empezado", exact: true }).fill("1/10/2025");
  await quests.getByRole("textbox", { name: "Empezado", exact: true }).press("Enter");
  await expect(status.getByRole("radio", { name: "Jugando" })).toHaveAttribute("aria-checked", "true");

  await page.getByRole("button", { name: /Inserta moneda/ }).click();
  await page.getByRole("dialog", { name: "Inserta moneda" }).getByRole("button", { name: /He jugado hoy/ }).click();
  await expect(status.getByRole("radio", { name: "Jugando" })).toHaveAttribute("aria-checked", "true");

  // Marcar «Terminado» anota hoy y lo completa; desmarcarla lo devuelve a Jugando.
  await finished.click();
  await expect(finished).toHaveAttribute("aria-checked", "true");
  await expect(status.getByRole("radio", { name: "Completado" })).toHaveAttribute("aria-checked", "true");
  await finished.click();
  await expect(finished).toHaveAttribute("aria-checked", "false");
  await expect(status.getByRole("radio", { name: "Jugando" })).toHaveAttribute("aria-checked", "true");
  // «Deshacer» devuelve el estado y la fecha.
  await page.locator("[data-sonner-toast]").filter({ hasText: "«Tunic» vuelve a Jugando" }).getByRole("button", { name: "Deshacer" }).click();
  await expect(status.getByRole("radio", { name: "Completado" })).toHaveAttribute("aria-checked", "true");
  await expect(finished).toHaveAttribute("aria-checked", "true");

  // La casilla del 100 % hace lo mismo que su botón; al 100 %, desmarcar el final no le quita el completado.
  await quests.getByRole("checkbox", { name: "Al 100 %" }).click();
  await page.getByText(/Has completado Tunic del todo/).click();
  await expect(page.getByRole("img", { name: "Trofeo del 100 %" })).toBeVisible();
  await finished.click();
  await expect(finished).toHaveAttribute("aria-checked", "false");
  await expect(status.getByRole("radio", { name: "Completado" })).toHaveAttribute("aria-checked", "true");
});

test("el nombre y los estados van en una sola línea, y las ventanas alineadas y del mismo alto", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "The Legend of Zelda: Tears of the Kingdom", platform: "Switch", format: "Físico" });
  await cards(page).getByRole("link", { name: /Tears of the Kingdom/ }).click();
  const heading = page.getByRole("heading", { level: 1, name: /Tears of the Kingdom/ });
  await expect(heading).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const lines = await heading.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
  expect(lines).toBe(1);
  const tops = await page.getByRole("radiogroup", { name: "Estado" }).getByRole("radio").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);

  // Tu partida y tus copias, a la par y del mismo alto; las copias, recogidas; encima, el marcador a todo el ancho.
  const copies = page.getByRole("region", { name: "Tus copias" });
  await expect(copies.getByRole("button", { name: /^Switch Físico/ })).toHaveAttribute("aria-expanded", "false");
  const left = await page.getByRole("region", { name: "Tu partida" }).boundingBox();
  const right = await copies.boundingBox();
  expect(Math.round(left!.y)).toBe(Math.round(right!.y));
  expect(Math.round(left!.height)).toBe(Math.round(right!.height));
  expect(right!.x).toBeGreaterThan(left!.x + left!.width);
  const score = await page.getByRole("region", { name: "Marcador" }).boundingBox();
  expect(score!.y + score!.height).toBeLessThan(left!.y);
  expect(Math.round(score!.x)).toBe(Math.round(left!.x));
  expect(Math.round(score!.x + score!.width)).toBe(Math.round(right!.x + right!.width));

  // Los recuadros de abajo se alinean con los de arriba.
  const techBox = await page.getByRole("region", { name: "Ficha técnica" }).boundingBox();
  const moreBox = await page.getByRole("region", { name: "Más datos" }).boundingBox();
  expect(Math.round(techBox!.x)).toBe(Math.round(left!.x));
  expect(Math.round(techBox!.width)).toBe(Math.round(left!.width));
  expect(Math.round(moreBox!.x)).toBe(Math.round(right!.x));
  expect(Math.round(moreBox!.width)).toBe(Math.round(right!.width));

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("la nota de Metacritic se apunta a mano, junto a la tuya, y se conserva", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Hades", platform: "Switch" });
  await cards(page).getByRole("link", { name: /Hades/ }).click();
  const records = page.getByRole("region", { name: "Marcador" });
  await expect(records).toContainText("Metacritic");
  const names = await records.locator("dt").allTextContents();
  expect(names.indexOf("Metacritic")).toBe(names.indexOf("Tu nota") + 1);

  await records.getByRole("button", { name: "Nota de Metacritic: añadir" }).click();
  await records.getByLabel("Nota de Metacritic").fill("120");
  await records.getByLabel("Nota de Metacritic").press("Enter");
  await expect(records.getByText("Tiene que estar entre 0 y 100.")).toBeVisible();
  await records.getByLabel("Nota de Metacritic").fill("92,5");
  await records.getByLabel("Nota de Metacritic").press("Enter");
  await expect(records.getByText("Escribe un número entero.")).toBeVisible();
  await records.getByLabel("Nota de Metacritic").fill("93");
  await records.getByLabel("Nota de Metacritic").press("Enter");
  await expect(records.getByRole("button", { name: "Nota de Metacritic: 93. Editar" })).toBeVisible();

  await page.reload();
  await expect(records.getByRole("button", { name: "Nota de Metacritic: 93. Editar" })).toBeVisible();

  // Se puede borrar dejándola en blanco.
  await records.getByRole("button", { name: /^Nota de Metacritic: 93/ }).click();
  await records.getByLabel("Nota de Metacritic").fill("");
  await records.getByLabel("Nota de Metacritic").press("Enter");
  await expect(records.getByRole("button", { name: "Nota de Metacritic: añadir" })).toBeVisible();
});

test("las fechas se leen como día/mes/año", () => {
  expect(parseDmy("3/10/2025")).toEqual({ ok: true, iso: "2025-10-03" });
  expect(parseDmy(" 03-10-2025 ")).toEqual({ ok: true, iso: "2025-10-03" });
  expect(parseDmy("3.10.2025")).toEqual({ ok: true, iso: "2025-10-03" });
  expect(parseDmy("03102025")).toEqual({ ok: true, iso: "2025-10-03" });
  expect(parseDmy("29/02/2024")).toEqual({ ok: true, iso: "2024-02-29" });
  expect(parseDmy("")).toEqual({ ok: true, iso: null });
  expect(parseDmy("29/02/2025").ok).toBe(false);
  expect(parseDmy("13/13/2025").ok).toBe(false);
  expect(parseDmy("03/10/25")).toEqual({ ok: false, error: "Escribe el año con cuatro cifras, por ejemplo 2025." });
  expect(parseDmy("ayer").ok).toBe(false);
  expect(isoToDmy("2025-10-03")).toBe("03/10/2025");
});

test("la fecha se escribe como día/mes/año, se elige en el calendario y una mal escrita avisa", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Celeste", platform: "PC" });
  await cards(page).getByRole("link", { name: /Celeste/ }).click();
  const quests = page.getByRole("region", { name: "Tu partida" });
  const finished = quests.getByRole("textbox", { name: "Terminado", exact: true });
  const saved = quests.getByRole("button", { name: "Terminado: 3 oct 2025. Editar" });

  // Siempre día/mes/año, sea cual sea el idioma del navegador.
  await quests.getByRole("button", { name: "Terminado: añadir" }).click();
  await finished.fill("3/10/2025");
  await finished.press("Enter");
  await expect(saved).toBeVisible();
  await saved.click();
  await expect(finished).toHaveValue("03/10/2025");

  // Una fecha imposible o con el año en dos cifras avisa y no toca la guardada.
  await finished.fill("31/02/2025");
  await finished.press("Enter");
  await expect(quests.getByText("Esa fecha no existe", { exact: false })).toBeVisible();
  await finished.fill("05/10/25");
  await finished.blur();
  await expect(quests.getByText("Escribe el año con cuatro cifras", { exact: false })).toBeVisible();
  await finished.press("Escape");
  await expect(saved).toBeVisible();

  // El día elegido en el calendario pasa al texto y se guarda al salir.
  await saved.click();
  await quests.getByLabel("Elegir en el calendario").fill("2024-12-24");
  await expect(finished).toHaveValue("24/12/2024");
  await page.getByRole("heading", { level: 1 }).click();
  await expect(quests.getByRole("button", { name: "Terminado: 24 dic 2024. Editar" })).toBeVisible();

  await page.reload();
  await expect(quests.getByRole("button", { name: "Terminado: 24 dic 2024. Editar" })).toBeVisible();
});

test("la nota de la crítica llega con las sugerencias y se puede traer después", async ({ page }) => {
  const game = { year: 2020, coverUrl: null, backdropUrl: null, genres: [], platforms: ["PC"], modes: [], moods: [], lengthHours: null };
  const catalog = (results: object[]) => ({ json: { ok: true, results } });
  let byId: object = catalog([]);
  await page.route("**/api/catalogo?*", (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has("id")) return route.fulfill(byId);
    return route.fulfill(
      catalog([
        { ...game, igdbId: 1, title: "Con crítica", criticRating: 91 },
        { ...game, igdbId: 2, title: "Sin crítica", criticRating: null },
      ]),
    );
  });

  const record = page.getByRole("region", { name: "Marcador" }).locator("dl > div").filter({ hasText: "Crítica IGDB" });

  await openApp(page, "/biblioteca");
  await addFromCatalog(page, "Con crítica");
  await expect(record).toContainText("91 /100");

  await page.goto("/biblioteca");
  await addFromCatalog(page, "Sin crítica");
  const search = record.getByRole("button", { name: "Buscar la nota de la crítica en IGDB" });

  // Si el catálogo falla se puede reintentar; si no la tiene, lo dice.
  byId = { json: { ok: false, reason: "error", message: "Sin conexión" } };
  await search.click();
  await expect(search).toHaveText("Reintentar");
  byId = catalog([{ ...game, igdbId: 2, title: "Sin crítica", criticRating: 84 }]);
  await search.click();
  await expect(record).toContainText("84 /100");

  await page.reload();
  await expect(record).toContainText("84 /100");
});

test("la ficha técnica llega con las sugerencias y solo rellena huecos", async ({ page }) => {
  const game = { year: 2020, coverUrl: null, backdropUrl: null, genres: [], platforms: ["PC"], modes: [], moods: [], lengthHours: null, criticRating: null };
  const details = { summary: "Una historia de ejemplo.", developer: "Estudio Ola", franchise: "Franquicia del mar", saga: "Saga del mar", gameType: "main", baseGame: null, releaseDate: "2020-09-17", ageRating: "PEGI 16" };
  const empty = { summary: null, developer: null, franchise: null, saga: null, gameType: null, baseGame: null, releaseDate: null, ageRating: null };
  const catalog = (results: object[]) => ({ json: { ok: true, results } });
  let byId: object = catalog([{ ...game, ...empty, igdbId: 2, title: "Cr sin ficha" }]);
  await page.route("**/api/catalogo?*", (route) => {
    if (new URL(route.request().url()).searchParams.has("id")) return route.fulfill(byId);
    return route.fulfill(
      catalog([
        { ...game, ...details, igdbId: 1, title: "Cr con ficha" },
        { ...game, ...empty, igdbId: 2, title: "Cr sin ficha" },
      ]),
    );
  });
  const sheet = page.getByRole("region", { name: "Ficha técnica" });
  const bring = (what: string) => sheet.getByRole("button", { name: `Traer de IGDB: ${what}` });

  await openApp(page, "/biblioteca");
  await addFromCatalog(page, "Cr con ficha");
  await expect(sheet.getByRole("button", { name: /^Sinopsis: Una historia de ejemplo/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Desarrolladora: Estudio Ola/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Franquicia: Franquicia del mar/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Saga: Saga del mar/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Lanzamiento: .*2020/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Edad: PEGI 16/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Traer de IGDB/ })).toHaveCount(0);

  await page.goto("/biblioteca");
  await addFromCatalog(page, "Cr sin ficha");

  // Si IGDB no tiene un dato, lo dice en ese dato y los demás siguen disponibles.
  await bring("saga").click();
  await expect(sheet.getByRole("status")).toHaveText("IGDB no tiene este dato");
  await expect(bring("saga")).toHaveCount(0);
  await expect(bring("desarrolladora")).toBeVisible();
  await page.reload();

  // Lo escrito a mano se queda y su botón desaparece.
  await sheet.getByRole("button", { name: "Desarrolladora: añadir" }).click();
  await sheet.getByRole("textbox", { name: "Desarrolladora" }).fill("La mía");
  await sheet.getByRole("textbox", { name: "Desarrolladora" }).press("Enter");
  await expect(bring("desarrolladora")).toHaveCount(0);

  // Cada botón trae solo su dato.
  byId = catalog([{ ...game, ...details, igdbId: 2, title: "Cr sin ficha" }]);
  await bring("saga").click();
  await expect(sheet.getByRole("button", { name: /^Saga: Saga del mar/ })).toBeVisible();
  await expect(bring("saga")).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: "Edad: añadir" })).toBeVisible();
  await bring("edad").click();
  await expect(sheet.getByRole("button", { name: /^Edad: PEGI 16/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Desarrolladora: La mía/ })).toBeVisible();
  await expect(bring("sinopsis")).toBeVisible();
  await expect(bring("lanzamiento")).toBeVisible();

  await page.reload();
  await expect(sheet.getByRole("button", { name: /^Edad: PEGI 16/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Desarrolladora: La mía/ })).toBeVisible();
});

test("«Para elegir» trae de IGDB solo lo que falta y distingue un fallo de un dato que no existe", async ({ page }) => {
  const game = { year: 2020, coverUrl: null, backdropUrl: null, genres: [], platforms: ["PC"], criticRating: null, summary: null, developer: null, franchise: null, saga: null, gameType: null, baseGame: null, releaseDate: null, ageRating: null };
  const bare = { ...game, igdbId: 3, title: "Cr para elegir", modes: [], moods: [], lengthHours: null };
  const noLength = { ...game, igdbId: 4, title: "Cr sin duración", modes: ["solo"], moods: ["accion"], lengthHours: null };
  const catalog = (results: object[]) => ({ json: { ok: true, results } });
  let byId: object = catalog([noLength]);
  const asked: string[] = [];
  await page.route("**/api/catalogo?*", (route) => {
    const url = new URL(route.request().url());
    if (!url.searchParams.has("id")) return route.fulfill(catalog([bare, noLength]));
    asked.push(url.search);
    return route.fulfill(byId);
  });
  const panel = page.getByRole("region", { name: "Para elegir a qué jugar" });
  const bringLength = panel.getByRole("button", { name: "Traer de IGDB: duración total" });
  const bringModes = panel.getByRole("button", { name: "Traer de IGDB: cómo se juega" });
  const bringMoods = panel.getByRole("button", { name: "Traer de IGDB: tipo de experiencia" });

  // El botón solo sale en el dato que falta.
  await openApp(page, "/biblioteca");
  await addFromCatalog(page, "Cr sin duración");
  await expect(bringModes).toHaveCount(0);
  await expect(bringMoods).toHaveCount(0);
  await bringLength.click();
  await expect(panel.getByRole("status")).toHaveText("IGDB no tiene este dato");
  expect(asked[0]).toContain("duracion=1");

  await page.goto("/biblioteca");
  await addFromCatalog(page, "Cr para elegir");
  await expect(bringModes).toBeVisible();
  await panel.getByRole("button", { name: "Competitivo" }).click();
  await expect(bringModes).toHaveCount(0);

  // Un fallo no se confunde con que IGDB no lo tenga.
  byId = { status: 502, json: { ok: false, reason: "error", message: "IGDB respondió 500." } };
  await bringLength.click();
  await expect(bringLength).toContainText("Reintentar");
  await expect(panel.getByRole("status")).toHaveCount(0);

  // Cada botón trae solo su dato y no pisa lo marcado a mano.
  byId = catalog([{ ...bare, modes: ["solo"], moods: ["historia"], lengthHours: 12.5 }]);
  await bringLength.click();
  await expect(panel.getByRole("button", { name: /^Duración total.*12,5 h/ })).toBeVisible();
  await expect(bringLength).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Historia" })).toHaveAttribute("aria-pressed", "false");
  await bringMoods.click();
  await expect(panel.getByRole("button", { name: "Historia" })).toHaveAttribute("aria-pressed", "true");
  await expect(bringMoods).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Competitivo" })).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("button", { name: "Un jugador" })).toHaveAttribute("aria-pressed", "false");

  await page.reload();
  await expect(panel.getByRole("button", { name: /^Duración total.*12,5 h/ })).toBeVisible();
});

test("un juego escrito a mano no enseña la casilla de la crítica: no hay nota que buscar", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Celeste", platform: "PC" });
  await cards(page).getByRole("link", { name: /Celeste/ }).click();
  const records = page.getByRole("region", { name: "Marcador" });
  await expect(records).toContainText("Tu nota");
  await expect(records).not.toContainText("Crítica IGDB");
});

test("un dato mal escrito avisa y no se guarda", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Celeste", platform: "Switch", format: "Físico" });
  await cards(page).getByRole("link", { name: /Celeste/ }).click();
  await page.getByRole("button", { name: /^Horas jugadas/ }).click();
  await page.getByLabel("Horas jugadas").fill("muchas");
  await page.getByLabel("Horas jugadas").press("Enter");
  await expect(page.getByText("Escribe un número, por ejemplo 12,5.")).toBeVisible();
  await page.getByLabel("Horas jugadas").fill("3,5");
  await page.getByLabel("Horas jugadas").press("Enter");
  await expect(page.getByRole("button", { name: /^Horas jugadas: 3,5 h/ })).toBeVisible();
});

const PISTAS = "ludoteca:pistas-vistas";
const openFicha = async (page: Page, title: RegExp) => {
  await page.goto("/biblioteca");
  await cards(page).getByRole("link", { name: title }).first().click();
  await expect(page.getByRole("status", { name: "Guardiana", exact: true })).toBeVisible();
  return page.getByRole("status", { name: "Pista de la guardiana" });
};
const freshHints = (page: Page, seen: string[] = []) =>
  page.addInitScript(
    ([key, value]) => {
      if (!sessionStorage.getItem("pistas-preparadas")) {
        localStorage.setItem(key, value);
        sessionStorage.setItem("pistas-preparadas", "1");
      }
    },
    [PISTAS, JSON.stringify(seen)],
  );

/** Lo que tapa el bocadillo: casillas, sus nombres, la carátula y el cuadro de la guardiana. */
const coveredBy = (page: Page) =>
  page.evaluate(() => {
    const bubble = document.querySelector('[aria-label="Pista de la guardiana"]')!.getBoundingClientRect();
    const map = document.querySelector('[aria-label="Guardiana"]')!.parentElement!;
    const nodes = [...map.querySelectorAll("button[aria-label$='conseguido'], button[aria-label$='pendiente']")];
    const targets = [
      ...nodes.flatMap((n) => [n, n.nextElementSibling].filter(Boolean) as Element[]),
      document.querySelector('[aria-label="Guardiana"]')!,
      document.querySelector('[class*="coverWrap"]')!,
    ];
    return targets
      .map((t) => ({ name: t.getAttribute("aria-label") ?? t.textContent?.trim().slice(0, 30) ?? "", r: t.getBoundingClientRect() }))
      .filter(({ r }) => r.width && r.height && r.left < bubble.right && r.right > bubble.left && r.top < bubble.bottom && r.bottom > bubble.top)
      .map(({ name }) => name);
  });

test("la primera ficha, la guardiana explica el mapa en un bocadillo, una sola vez", async ({ page }) => {
  await freshHints(page);
  await loadDemo(page);
  let hint = await openFicha(page, /Hades/);
  await expect(hint).toContainText("¡Toca una!");
  await expect(hint.getByRole("link", { name: "Ver el manual" })).toHaveAttribute("href", "/manual?pagina=3");
  // La guardiana sigue con su frase de siempre en su cuadro.
  await expect(page.getByRole("status", { name: "Guardiana", exact: true })).not.toContainText("¡Toca una!");
  hint = await openFicha(page, /Celeste/);
  await expect(hint).toContainText("se cambia tocándolo");
  hint = await openFicha(page, /Hollow Knight/);
  await expect(hint).toHaveCount(0);
});

test("el bocadillo se cierra al tocar la equis", async ({ page }) => {
  await freshHints(page);
  await loadDemo(page);
  const hint = await openFicha(page, /Hades/);
  await hint.getByRole("button", { name: "Cerrar la pista" }).click();
  await expect(hint).toHaveCount(0);
  await expect(page.getByRole("status", { name: "Guardiana", exact: true })).toBeVisible();
});

test("la primera moneda, la guardiana cuenta qué apunta", async ({ page }) => {
  await freshHints(page, ["mapa", "datos"]);
  await loadDemo(page);
  const hint = await openFicha(page, /Hades/);
  await expect(hint).toHaveCount(0);
  await page.getByRole("button", { name: /Inserta moneda/ }).click();
  await page.getByRole("dialog", { name: "Inserta moneda" }).getByRole("button", { name: /He jugado hoy/ }).click();
  await expect(hint).toContainText("¡Moneda echada!");
  await expect(hint.getByRole("link", { name: "Ver el manual" })).toHaveAttribute("href", "/manual?pagina=4");
  await expect(page.getByRole("status", { name: "Guardiana", exact: true })).toContainText("¡Hoy has jugado!");
  await page.reload();
  await expect(page.getByRole("status", { name: "Pista de la guardiana" })).toHaveCount(0);
});

test("sin almacenamiento, la ficha abre sin pistas", async ({ page }) => {
  await loadDemo(page);
  await page.addInitScript(() => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      if (key === "ludoteca:pistas-vistas") throw new Error("almacenamiento bloqueado");
      return original.call(this, key);
    };
  });
  const hint = await openFicha(page, /Hades/);
  await expect(page.getByRole("heading", { level: 1, name: "Hades" })).toBeVisible();
  await expect(hint).toHaveCount(0);
});

test("con el almacenamiento lleno, la pista no se repite en cada visita", async ({ page }) => {
  await loadDemo(page);
  await page.addInitScript(() => {
    localStorage.removeItem("ludoteca:pistas-vistas");
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "ludoteca:pistas-vistas") throw new DOMException("cuota llena", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  const hint = await openFicha(page, /Hades/);
  await expect(page.getByRole("heading", { level: 1, name: "Hades" })).toBeVisible();
  await expect(hint).toHaveCount(0);
});

test("una ficha que no existe no gasta la pista del mapa", async ({ page }) => {
  await freshHints(page);
  await loadDemo(page);
  await page.goto("/juego/no-existe");
  await expect(page.getByRole("heading", { name: "Este juego no está en tu biblioteca" })).toBeVisible();
  const hint = await openFicha(page, /Hades/);
  await expect(hint).toContainText("¡Toca una!");
});

test("en el ordenador, el bocadillo va junto a la guardiana sin tapar casillas, nombres ni la carátula", async ({ page }) => {
  await loadDemo(page);
  for (const [width, height] of [[1920, 1000], [1920, 880], [1440, 900], [1366, 650], [1280, 800], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => localStorage.removeItem("ludoteca:pistas-vistas"));
    const hint = await openFicha(page, /Hades/);
    await expect(hint).toBeVisible();
    expect(await coveredBy(page), `a ${width}×${height}`).toEqual([]);
    // Junto a ella: a menos de 160 px de la guardiana.
    const keeper = (await page.locator('[class*="keeper"]').first().boundingBox())!;
    const box = (await hint.boundingBox())!;
    const dx = Math.max(0, box.x - (keeper.x + keeper.width), keeper.x - (box.x + box.width));
    const dy = Math.max(0, box.y - (keeper.y + keeper.height), keeper.y - (box.y + box.height));
    expect(Math.hypot(dx, dy), `lejos de la guardiana a ${width}×${height}`).toBeLessThanOrEqual(160);
    // El enlace al manual se puede pulsar.
    if (width === 1440) {
      await hint.getByRole("link", { name: "Ver el manual" }).click({ timeout: 5000 });
      await expect(page.getByRole("region", { name: "El mapa de la ficha" })).toBeVisible();
    }
  }
});

test("al guardar un dato de la ficha, un «Guardado» breve lo confirma", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/biblioteca");
  await cards(page).getByRole("link", { name: /Hades/ }).first().click();
  await page.getByRole("button", { name: /^Horas jugadas/ }).click();
  await page.getByLabel("Horas jugadas").fill("42");
  await page.getByLabel("Horas jugadas").press("Enter");
  const saved = page.getByText("Guardado", { exact: true });
  await expect(saved).toBeVisible();
  await expect(saved).toHaveCount(0, { timeout: 4000 });
});

test("«Deshacer» un cambio de estado no se lleva lo que editaste después", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/biblioteca");
  await cards(page).getByRole("link", { name: /Hades/ }).first().click();
  await page.getByRole("radiogroup", { name: "Estado" }).getByRole("radio", { name: "Pausado" }).click();
  await page.getByRole("button", { name: /^Horas jugadas/ }).click();
  await page.getByLabel("Horas jugadas").fill("99");
  await page.getByLabel("Horas jugadas").press("Enter");
  await expect(page.getByRole("button", { name: /^Horas jugadas: 99 h/ })).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("radiogroup", { name: "Estado" }).getByRole("radio", { name: "Jugando" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: /^Horas jugadas: 99 h/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /^Horas jugadas: 99 h/ })).toBeVisible();
});

test("«Ficha técnica» y «Más datos» llegan abiertas y se pueden plegar", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/biblioteca");
  await cards(page).getByRole("link", { name: /Stardew/ }).first().click();
  const sheet = page.getByRole("region", { name: "Ficha técnica" });
  await expect(sheet.getByText("Desarrolladora")).toBeVisible();
  await expect(page.getByRole("region", { name: "Más datos" }).getByText("Géneros")).toBeVisible();

  await sheet.getByRole("button", { name: "Ocultar Ficha técnica" }).click();
  await expect(sheet.getByText("Desarrolladora")).toBeHidden();
  await expect(sheet.getByRole("heading", { name: "Ficha técnica" })).toBeVisible();
  await sheet.getByRole("button", { name: "Mostrar Ficha técnica" }).click();
  await expect(sheet.getByText("Desarrolladora")).toBeVisible();
});


test("el tipo de juego se ve al buscar, llega a la ficha y se trae de IGDB si falta", async ({ page }) => {
  const game = { year: 2023, coverUrl: null, backdropUrl: null, genres: [], platforms: ["PS5"], modes: [], moods: [], lengthHours: null, criticRating: null };
  const details = { summary: null, developer: null, franchise: null, saga: null, releaseDate: null, ageRating: null };
  const catalog = (results: object[]) => ({ json: { ok: true, results } });
  await page.route("**/api/catalogo?*", (route) => {
    if (new URL(route.request().url()).searchParams.has("id")) return route.fulfill(catalog([{ ...game, ...details, igdbId: 2, title: "Cr base", gameType: "main", baseGame: null }]));
    return route.fulfill(
      catalog([
        { ...game, ...details, igdbId: 1, title: "Cr Valhalla", gameType: "dlc", baseGame: "Cr Ragnarök" },
        { ...game, ...details, igdbId: 2, title: "Cr base", gameType: null, baseGame: null },
      ]),
    );
  });
  await openApp(page, "/biblioteca");
  await page.getByRole("button", { name: "Añadir juego" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Añadir juego" });
  await dialog.getByLabel("Título").fill("cr");
  await expect(dialog.getByRole("option", { name: /Cr Valhalla/ })).toContainText("DLC");
  await page.keyboard.press("Escape");

  await addFromCatalog(page, "Cr Valhalla");
  const sheet = page.getByRole("region", { name: "Ficha técnica" });
  await expect(sheet.getByRole("combobox", { name: "Tipo" })).toHaveValue("dlc");
  await expect(sheet).toContainText("de Cr Ragnarök");

  // Sin tipo, se trae de IGDB; y también se puede poner a mano.
  await page.goto("/biblioteca");
  await addFromCatalog(page, "Cr base");
  await sheet.getByRole("button", { name: "Traer de IGDB: tipo" }).click();
  await expect(sheet.getByRole("combobox", { name: "Tipo" })).toHaveValue("main");
  await sheet.getByRole("combobox", { name: "Tipo" }).selectOption("remaster");
  await page.reload();
  await expect(sheet.getByRole("combobox", { name: "Tipo" })).toHaveValue("remaster");
});

/**
 * La demo con Zelda en la saga «Hyrule»: antes, Breath of the Wild (no lo tienes); después, Inside (sí, completado).
 * Con 20 logros de Steam, la mitad conseguidos, y las plataformas en las que salió. Abre su ficha.
 */
async function openZeldaInSaga(page: Page) {
  const lib = createDemoLibrary();
  const zelda = lib.games.find((g) => g.title.startsWith("The Legend of Zelda"))!;
  const inside = lib.games.find((g) => g.title === "Inside")!;
  Object.assign(zelda, { saga: "Hyrule", sagaOrder: 2, steamAppId: 999, platforms: ["Switch", "Switch 2"] });
  Object.assign(inside, { saga: "Hyrule", sagaOrder: 3 });
  const now = new Date().toISOString();
  lib.extras = [{ id: "x1", saga: "Hyrule", title: "The Legend of Zelda: Breath of the Wild", sagaOrder: 1, igdbId: 7346, createdAt: now, updatedAt: now }];
  lib.settings = { steamId: "76561198000000000" };
  lib.achievements = [
    {
      id: "a1",
      gameId: zelda.id,
      steamAppId: 999,
      total: 20,
      unlocked: 10,
      // Del 3 % al 79 %; los impares, conseguidos: el más raro de los tuyos es «Logro 2», con el 7 %.
      items: Array.from({ length: 20 }, (_, i) => ({
        api: `a${i}`,
        name: `Logro ${i + 1}`,
        description: null,
        hidden: false,
        percent: 3 + i * 4,
        unlockedAt: i % 2 === 1 ? "2026-03-01T10:00:00Z" : null,
        icon: null,
      })),
      checkedAt: now,
      createdAt: now,
      updatedAt: now,
    },
  ];
  await page.goto("/offline.html");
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
    { ...lib, format: FORMAT },
  );
  await openApp(page, `/juego/${zelda.id}`);
  await expect(page.getByRole("heading", { level: 1, name: /Tears of the Kingdom/ })).toBeVisible();
}

test("«Tu saga» enseña el juego de antes y el de después; el que no tienes se apunta en deseos", async ({ page }) => {
  await openZeldaInSaga(page);
  // En la cabecera, la saga es una línea bajo el título, con tus juegos.
  await expect(page.getByRole("link", { name: "Saga Hyrule: juego 1 de 2" })).toBeVisible();

  const saga = page.getByRole("region", { name: /^Tu saga · Hyrule/ });
  await expect(saga).toContainText("parada 2 de 3");
  const before = saga.getByRole("listitem").filter({ hasText: "Anterior" });
  const after = saga.getByRole("listitem").filter({ hasText: "Siguiente" });
  await expect(before).toContainText("The Legend of Zelda: Breath of the Wild");
  await expect(before).toContainText("No lo tienes");
  await expect(after.getByRole("link", { name: "Inside" })).toBeVisible();
  await expect(after).toContainText("Completado");

  await before.getByRole("button", { name: "Añadir «The Legend of Zelda: Breath of the Wild» a tu lista de deseos" }).click();
  await expect(page.getByText("«The Legend of Zelda: Breath of the Wild» añadido a tu lista de deseos")).toBeVisible();
  const unwish = before.getByRole("button", { name: "Quitar «The Legend of Zelda: Breath of the Wild» de tu lista de deseos" });
  await expect(unwish).toHaveAttribute("aria-pressed", "true");
  await expect(before).toContainText("En tus deseos");
  await unwish.click();
  await expect(before).toContainText("No lo tienes");

  await after.getByRole("link", { name: "Inside" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Inside" })).toBeVisible();
});

test("los logros enseñan seis hasta pedir el resto, y cuál de los tuyos es el más raro", async ({ page }) => {
  await openZeldaInSaga(page);
  await expect(page.getByRole("region", { name: "Marcador" }).locator("dl > div").filter({ hasText: "Logros" })).toContainText("10 /20");

  const panel = page.getByRole("region", { name: "Logros" });
  await expect(panel).toContainText("Tu logro más raro: «Logro 2», solo lo tiene el 7 % de los jugadores");
  await expect(panel.getByRole("list", { name: "Te faltan" }).getByRole("listitem")).toHaveCount(6);
  await expect(panel.getByRole("list", { name: "Conseguidos" })).toHaveCount(0);

  await panel.getByRole("button", { name: "Ver los 20" }).click();
  await expect(panel.getByRole("list", { name: "Te faltan" }).getByRole("listitem")).toHaveCount(10);
  await expect(panel.getByRole("list", { name: "Conseguidos" }).getByRole("listitem")).toHaveCount(10);
  await panel.getByRole("button", { name: "Ver menos" }).click();
  await expect(panel.getByRole("list", { name: "Te faltan" }).getByRole("listitem")).toHaveCount(6);

  // Solo los conseguidos: también seis, y luego el resto.
  await panel.getByRole("radio", { name: /^Conseguidos/ }).click();
  await expect(panel.getByRole("list", { name: "Conseguidos" }).getByRole("listitem")).toHaveCount(6);
  await panel.getByRole("button", { name: "Ver los 10" }).click();
  await expect(panel.getByRole("list", { name: "Conseguidos" }).getByRole("listitem")).toHaveCount(10);
});

test("la ficha técnica dice en qué plataformas salió", async ({ page }) => {
  await openZeldaInSaga(page);
  const sheet = page.getByRole("region", { name: "Ficha técnica" });
  await expect(sheet.locator("div").filter({ has: page.getByText("Salió en", { exact: true }) }).last()).toContainText("Switch · Switch 2");
});

test("«Tus copias» dice cuánto pagaste y a cuánto sale la hora jugada", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/biblioteca");
  await cards(page).getByRole("link", { name: /Hades/ }).first().click();
  const copies = page.getByRole("region", { name: "Tus copias" });
  // 24,99 € entre 41 horas: 0,61 € la hora. Con una sola copia no hace falta decir «en total».
  await expect(copies).toContainText("Pagaste 24,99 € · 0,61 € por hora jugada");

  // Sin horas no hay precio por hora; un regalo no suma.
  await page.getByRole("button", { name: /^Horas jugadas/ }).click();
  await page.getByLabel("Horas jugadas").fill("");
  await page.getByLabel("Horas jugadas").press("Enter");
  await expect(copies).toContainText("Pagaste 24,99 €");
  await expect(copies).not.toContainText("por hora jugada");
  await copies.getByRole("button", { name: / (Físico|Digital)/ }).first().click();
  await copies.getByRole("button", { name: /^Precio: 24,99/ }).click();
  await copies.getByLabel("Precio").fill("");
  await copies.getByLabel("Precio").press("Enter");
  await copies.getByLabel("Cómo lo conseguiste").selectOption({ label: "Regalo" });
  await expect(copies).not.toContainText("Pagaste");
});
