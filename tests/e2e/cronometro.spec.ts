import { type Page, expect, test } from "@playwright/test";
import { type Game, createCopy, createGame } from "../../src/lib/model";
import { clockLabel, minutesLabel } from "../../src/lib/play-session";
import { openApp, reloadApp, seedLibrary } from "./helpers";

/* «Inserta moneda» → «Cronometrar la partida»: el marcador en la ficha, la barra en el resto de la app y «Game over». */

test("el reloj y los minutos se escriben como en un marcador", () => {
  expect(clockLabel(0)).toBe("00:00:00");
  expect(clockLabel((1 * 3600 + 25 * 60 + 7) * 1000)).toBe("01:25:07");
  expect([minutesLabel(40), minutesLabel(60), minutesLabel(85)]).toEqual(["40 min", "1 h", "1 h 25 min"]);
});

const hades = { ...createGame({ title: "Hades" }), hoursPlayed: 2 };
const celeste = createGame({ title: "Celeste" });

async function open(page: Page, game: Game = hades) {
  await page.clock.install({ time: new Date("2026-12-13T18:00:00") });
  await seedLibrary(page, { games: [hades, celeste], copies: [hades, celeste].map((g) => createCopy(g.id, { platform: "PC", format: "digital" })) });
  await openApp(page, `/juego/${game.id}`);
  await expect(page.getByRole("heading", { level: 1, name: game.title })).toBeVisible();
}

const coin = (page: Page) => page.getByRole("button", { name: /Inserta moneda/ });
const choice = (page: Page) => page.getByRole("dialog", { name: "Inserta moneda" });
const hud = (page: Page) => page.getByRole("group", { name: "Partida en marcha" });
const bar = (page: Page) => page.getByRole("region", { name: "Partida en marcha" });

async function startTimer(page: Page) {
  await coin(page).click();
  await choice(page).getByRole("button", { name: /Cronometrar la partida/ }).click();
  await expect(hud(page)).toContainText("Jugando");
}

test("cronometrar: corre, se pausa, sigue en otras páginas y al «Game over» se suma a las horas", async ({ page }) => {
  await open(page);
  await startTimer(page);
  await expect(hud(page).getByRole("button", { name: "Pausa" })).toBeFocused();
  // En su ficha va el marcador: la barra de abajo no.
  await expect(bar(page)).toHaveCount(0);

  await page.clock.fastForward("50:00");
  await expect(hud(page).getByRole("timer")).toHaveText("00:50:00");
  await hud(page).getByRole("button", { name: "Pausa" }).click();
  await expect(hud(page)).toContainText("En pausa");
  // En pausa no cuenta.
  await page.clock.fastForward("30:00");
  await expect(hud(page).getByRole("timer")).toHaveText("00:50:00");
  await hud(page).getByRole("button", { name: "Seguir" }).click();
  await page.clock.fastForward("35:00");

  // En otra página, la barra de abajo sigue contando y lleva a su ficha.
  await page.getByRole("link", { name: "Biblioteca" }).first().click();
  await expect(bar(page)).toContainText("Hades");
  await expect(bar(page).getByRole("timer")).toHaveText("01:25:00");

  // «Game over» desde la barra: el resumen, con los minutos para ajustarlos.
  await bar(page).getByRole("button", { name: /Game over/ }).click();
  const over = page.getByRole("dialog", { name: "Game over" });
  await expect(over).toContainText("Has jugado a «Hades»");
  await expect(over).toContainText("1 h 25 min");
  const minutes = over.getByLabel("Minutos que se suman");
  await expect(minutes).toHaveValue("85");
  await minutes.fill("abc");
  await expect(over.getByRole("button", { name: "Sumar a mis horas" })).toBeDisabled();
  await minutes.fill("60");
  await over.getByRole("button", { name: "Sumar a mis horas" }).click();
  await expect(over).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByText("Sumado: 1 h a «Hades»")).toBeVisible();

  // En la ficha: 2 h + 1 h, jugado hoy y ya en «Jugando»; la moneda vuelve.
  await page.goto(`/juego/${hades.id}`);
  await expect(page.getByRole("region", { name: "Tu partida" })).toContainText("3 h");
  await expect(page.getByRole("radio", { name: "Jugando" })).toHaveAttribute("aria-checked", "true");
  await expect(coin(page)).toBeVisible();
});

test("la partida sigue contando aunque se cierre la app; descartarla no suma nada", async ({ page }) => {
  await open(page);
  await startTimer(page);
  await page.clock.fastForward("20:00");
  await reloadApp(page);
  await expect(hud(page).getByRole("timer")).toHaveText("00:20:00");
  await hud(page).getByRole("button", { name: "Game over" }).click();
  const over = page.getByRole("dialog", { name: "Game over" });
  await over.getByRole("button", { name: "Descartar" }).click();
  await expect(page.getByText("Partida descartada: no se ha sumado nada.")).toBeVisible();
  await expect(coin(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "Tu partida" })).toContainText("2 h");
});

test("«Seguir jugando» desde el resumen vuelve a contar; cerrarlo lo deja en pausa", async ({ page }) => {
  await open(page);
  await startTimer(page);
  await page.clock.fastForward("10:00");
  await hud(page).getByRole("button", { name: "Game over" }).click();
  const over = page.getByRole("dialog", { name: "Game over" });
  await over.getByRole("button", { name: "Seguir jugando" }).click();
  await expect(hud(page)).toContainText("Jugando");
  await page.clock.fastForward("05:00");
  await expect(hud(page).getByRole("timer")).toHaveText("00:15:00");
  await hud(page).getByRole("button", { name: "Game over" }).click();
  await page.keyboard.press("Escape");
  await expect(over).toHaveCount(0);
  await expect(hud(page)).toContainText("En pausa");
});

test("solo una partida a la vez: en otro juego, la moneda solo deja apuntar «He jugado hoy»", async ({ page }) => {
  await open(page);
  await startTimer(page);
  await page.goto(`/juego/${celeste.id}`);
  await expect(bar(page)).toContainText("Hades");
  await coin(page).click();
  await expect(choice(page).getByRole("button", { name: /Cronometrar la partida/ })).toBeDisabled();
  await expect(choice(page)).toContainText("Ya estás cronometrando «Hades»");
  await choice(page).getByRole("button", { name: /He jugado hoy/ }).click();
  await expect(page.getByText("Anotado: has jugado a «Celeste» hoy")).toBeVisible();
  await expect(bar(page)).toContainText("Hades");
});

/* Mejora 52: a las 3 h pregunta «¿Sigues jugando?», por si se olvidó parar el cronómetro. */

test("a las 3 h pregunta «¿Sigues jugando?»: «Sí, sigo» la aplaza otras 3 h", async ({ page }) => {
  await open(page);
  await startTimer(page);
  await page.clock.fastForward("02:59:00");
  await expect(hud(page)).not.toContainText("¿Sigues jugando?");
  await page.clock.fastForward("01:00");
  await expect(hud(page).getByRole("status")).toHaveText("¿Sigues jugando?");
  // El reloj sigue a la vista mientras pregunta.
  await expect(hud(page).getByRole("timer")).toHaveText(/^03:00:0\d$/);
  await hud(page).getByRole("button", { name: "Sí, sigo" }).click();
  await expect(hud(page)).not.toContainText("¿Sigues jugando?");
  await expect(hud(page).getByRole("button", { name: "Pausa" })).toBeVisible();
  // Y vuelve a preguntar a las 6 h.
  await page.clock.fastForward("02:59:00");
  await expect(hud(page)).not.toContainText("¿Sigues jugando?");
  await page.clock.fastForward("01:00");
  await expect(hud(page).getByRole("status")).toHaveText("¿Sigues jugando?");
});

test("«No, ya paré» cuenta hasta que preguntó y deja corregirlo en el resumen", async ({ page }) => {
  await open(page);
  await startTimer(page);
  // Se olvidó el cronómetro: vuelve 5 h después.
  await page.clock.fastForward("05:00:00");
  await hud(page).getByRole("button", { name: "No, ya paré" }).click();
  const over = page.getByRole("dialog", { name: "Game over" });
  await expect(over).toContainText("3 h");
  await expect(over.getByLabel("Minutos que se suman")).toHaveValue("180");
  await expect(over).toContainText("Contado hasta que te preguntó si seguías (3 h). Si paraste antes, corrígelo aquí.");
  await over.getByLabel("Minutos que se suman").fill("120");
  await over.getByRole("button", { name: "Sumar a mis horas" }).click();
  await expect(page.getByText("Sumado: 2 h a «Hades»")).toBeVisible();
  await expect(page.getByRole("region", { name: "Tu partida" })).toContainText("4 h");
});

test("«Seguir jugando» tras «Ya paré» sigue desde las 3 h y no vuelve a preguntar enseguida", async ({ page }) => {
  await open(page);
  await startTimer(page);
  await page.clock.fastForward("04:00:00");
  await hud(page).getByRole("button", { name: "No, ya paré" }).click();
  await page.getByRole("dialog", { name: "Game over" }).getByRole("button", { name: "Seguir jugando" }).click();
  await expect(hud(page).getByRole("timer")).toHaveText(/^03:00:0\d$/);
  await expect(hud(page)).not.toContainText("¿Sigues jugando?");
  await page.clock.fastForward("10:00");
  await expect(hud(page).getByRole("timer")).toHaveText(/^03:10:0\d$/);
  await expect(hud(page)).not.toContainText("¿Sigues jugando?");
});

test("la pregunta también sale en la barra de abajo, en otras páginas", async ({ page }) => {
  await open(page);
  await startTimer(page);
  await page.getByRole("link", { name: "Biblioteca" }).first().click();
  await page.clock.fastForward("03:00:00");
  await expect(bar(page).getByRole("status")).toHaveText("¿Sigues jugando?");
  await expect(bar(page)).toContainText(/Hades · 03:00:\d\d/);
  await expect(bar(page).getByRole("button", { name: "Sí, sigo jugando a «Hades»" })).toBeVisible();
  await bar(page).getByRole("button", { name: "Ya paré de jugar a «Hades»" }).click();
  const over = page.getByRole("dialog", { name: "Game over" });
  await expect(over.getByLabel("Minutos que se suman")).toHaveValue("180");
  await over.getByRole("button", { name: "Seguir jugando" }).click();
  await expect(bar(page)).not.toContainText("¿Sigues jugando");
  await expect(bar(page).getByRole("button", { name: /Game over/ })).toBeVisible();
});

test("con la app en segundo plano y las notificaciones permitidas, a las 3 h llega un aviso", async ({ page }) => {
  await page.addInitScript(() => {
    const shown: unknown[] = [];
    Object.assign(window, { __avisos: shown });
    Object.defineProperty(document, "visibilityState", { get: () => "hidden" });
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register: async () => ({}), ready: new Promise(() => {}), getRegistration: async () => ({ showNotification: async (title: string, options: unknown) => void shown.push({ title, options }) }) },
    });
  });
  await open(page);
  await startTimer(page);
  await page.clock.fastForward("02:59:00");
  expect(await page.evaluate(() => (window as unknown as { __avisos: unknown[] }).__avisos)).toHaveLength(0);
  await page.clock.fastForward("01:00");
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __avisos: unknown[] }).__avisos))
    .toEqual([
      {
        title: "¿Sigues jugando a «Hades»?",
        options: expect.objectContaining({ body: "El cronómetro lleva 3 h. Toca para seguir o pararlo.", tag: "ludoteca-partida", data: { url: `/juego/${hades.id}` } }),
      },
    ]);
});
