import { type Page, expect, test } from "@playwright/test";
import { type Game, type PlayRecord, createCopy, createGame } from "../../src/lib/model";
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
  // Con su zona: las pruebas usan la hora de Madrid, y la CI va en UTC.
  await page.clock.install({ time: new Date("2026-12-13T18:00:00+01:00") });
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

/* Corregir el tiempo del marcador: tocando el reloj, o con la hora de empezar. */

const adjustButton = (page: Page) => hud(page).getByRole("button", { name: "Toca para ajustar" });

test("tocando el reloj se corrige el tiempo; corriendo, sigue contando desde ahí, y se puede deshacer", async ({ page }) => {
  await open(page);
  await startTimer(page);
  await page.clock.fastForward("50:00");
  await adjustButton(page).click();
  const form = hud(page).getByRole("form", { name: "Ajustar el tiempo jugado" });
  await expect(form.getByLabel("Horas")).toBeFocused();
  await expect(form.getByLabel("Horas")).toHaveValue("0");
  await expect(form.getByLabel("Minutos")).toHaveValue("50");
  await form.getByLabel("Minutos").fill("30");
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(hud(page).getByRole("timer")).toHaveText(/^00:30:0\d$/);
  await expect(hud(page)).toContainText("Jugando");
  await expect(adjustButton(page)).toBeFocused();
  await expect(page.getByText("Tiempo ajustado: 00:30")).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(hud(page).getByRole("timer")).toHaveText(/^00:50:0\d$/);

  // Otra vez, y sigue contando desde lo corregido.
  await adjustButton(page).click();
  await form.getByLabel("Minutos").fill("30");
  await form.getByRole("button", { name: "Guardar" }).click();
  await page.clock.fastForward("05:00");
  await expect(hud(page).getByRole("timer")).toHaveText(/^00:35:0\d$/);
});

test("en pausa sigue en pausa; los minutos tienen que ser de 0 a 59; Escape no cambia nada", async ({ page }) => {
  await open(page);
  await startTimer(page);
  await page.clock.fastForward("20:00");
  await hud(page).getByRole("button", { name: "Pausa" }).click();
  await adjustButton(page).click();
  const form = hud(page).getByRole("form", { name: "Ajustar el tiempo jugado" });
  await expect(form).toContainText("Sigue en pausa con el tiempo que pongas.");
  await form.getByLabel("Minutos").fill("75");
  await expect(form).toContainText("Pon horas de 0 a 24 y minutos de 0 a 59.");
  await expect(form.getByRole("button", { name: "Guardar" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await expect(hud(page).getByRole("timer")).toHaveText("00:20:00");
  await expect(adjustButton(page)).toBeFocused();

  await adjustButton(page).click();
  await form.getByLabel("Horas").fill("1");
  await form.getByLabel("Minutos").fill("10");
  await form.getByLabel("Minutos").press("Enter");
  await expect(hud(page).getByRole("timer")).toHaveText("01:10:00");
  await expect(hud(page)).toContainText("En pausa");
  // Y al terminar se suma lo corregido.
  await hud(page).getByRole("button", { name: "Game over" }).click();
  await expect(page.getByRole("dialog", { name: "Game over" }).getByLabel("Minutos que se suman")).toHaveValue("70");
});

test("«o dime a qué hora empezaste»: en pausa, con la hora de empezar y la de parar", async ({ page }) => {
  await open(page);
  await startTimer(page);
  // Empezó a las 18:00, pausó a las 18:30 y ya son las 18:50.
  await page.clock.fastForward("30:00");
  await hud(page).getByRole("button", { name: "Pausa" }).click();
  await page.clock.fastForward("20:00");
  await adjustButton(page).click();
  await hud(page).getByRole("button", { name: "o dime a qué hora empezaste" }).click();
  const byTime = page.getByRole("dialog", { name: "Ajustar con la hora" });
  const from = byTime.getByLabel("Empecé a jugar a las");
  await expect(from).toBeFocused();
  await expect(from).toHaveValue("18:00");
  await expect(byTime.getByLabel("Paré a las")).toHaveValue("18:30");
  await expect(byTime).toContainText("Serían 30 min. Cuenta todo el rato, sin pausas.");
  await from.fill("17:45");
  await expect(byTime).toContainText("Serían 45 min.");
  await byTime.getByLabel("Paré a las").fill("17:30");
  await expect(byTime).toContainText("La hora de parar tiene que ser después de la de empezar.");
  await expect(byTime.getByRole("button", { name: "Guardar" })).toBeDisabled();
  await byTime.getByLabel("Paré a las").fill("18:40");
  await expect(byTime).toContainText("Serían 55 min.");
  await byTime.getByRole("button", { name: "Guardar" }).click();
  await expect(byTime).toHaveCount(0);
  await expect(hud(page).getByRole("timer")).toHaveText("00:55:00");
  await expect(hud(page)).toContainText("En pausa");
  await expect(adjustButton(page)).toBeFocused();
});

test("con la hora, corriendo: cuenta desde esa hora y sigue contando", async ({ page }) => {
  await open(page);
  await startTimer(page);
  await page.clock.fastForward("10:00");
  await adjustButton(page).click();
  await hud(page).getByRole("button", { name: "o dime a qué hora empezaste" }).click();
  const byTime = page.getByRole("dialog", { name: "Ajustar con la hora" });
  await expect(byTime.getByLabel("Paré a las")).toHaveCount(0);
  await byTime.getByLabel("Empecé a jugar a las").fill("17:30");
  await expect(byTime).toContainText("Serían 40 min, y sigue contando.");
  await byTime.getByRole("button", { name: "Guardar" }).click();
  await expect(hud(page).getByRole("timer")).toHaveText(/^00:40:0\d$/);
  await expect(hud(page)).toContainText("Jugando");
});

/* Al sumar a las horas, la partida queda guardada: juego, cuándo empezó y los minutos (idea 50). */

/** Las partidas guardadas en este navegador. */
const storedPlays = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<PlayRecord[]>((resolve) => {
        const open = indexedDB.open("ludoteca", 1);
        open.onsuccess = () => {
          const req = open.result.transaction("library", "readonly").objectStore("library").get("data");
          req.onsuccess = () => resolve(req.result?.plays ?? []);
        };
      }),
  );

test("al sumar a las horas, la partida queda guardada con su inicio y los minutos del cuadro", async ({ page }) => {
  await open(page);
  await startTimer(page);
  // Empieza a las 18:00 y hace una pausa: el inicio sigue siendo las 18:00, no «ahora menos lo jugado».
  await page.clock.fastForward("40:00");
  await hud(page).getByRole("button", { name: "Pausa" }).click();
  await page.clock.fastForward("30:00");
  await hud(page).getByRole("button", { name: "Seguir" }).click();
  await page.clock.fastForward("01:00:00");
  await hud(page).getByRole("button", { name: "Game over" }).click();
  const over = page.getByRole("dialog", { name: "Game over" });
  await expect(over.getByLabel("Minutos que se suman")).toHaveValue("100");
  await over.getByLabel("Minutos que se suman").fill("90");
  await over.getByRole("button", { name: "Sumar a mis horas" }).click();
  await expect.poll(() => storedPlays(page)).toHaveLength(1);
  const [p] = await storedPlays(page);
  expect(p).toMatchObject({ gameId: hades.id, minutes: 90 });
  expect(Date.parse(p.startedAt)).toBe(Date.parse("2026-12-13T18:00:00+01:00"));
});

test("descartar la partida no la guarda", async ({ page }) => {
  await open(page);
  await startTimer(page);
  await page.clock.fastForward("20:00");
  await hud(page).getByRole("button", { name: "Game over" }).click();
  await page.getByRole("dialog", { name: "Game over" }).getByRole("button", { name: "Descartar" }).click();
  await expect(page.getByText("Partida descartada: no se ha sumado nada.")).toBeVisible();
  expect(await storedPlays(page)).toEqual([]);
});

test("una partida empezada antes de guardar el inicio también se guarda, desde «ahora menos lo jugado»", async ({ page }) => {
  await open(page);
  // Como la guardaba la app antes: sin `firstStartedAt`. Corre desde hace 20 min.
  await page.evaluate((id) => {
    localStorage.setItem("ludoteca:partida", JSON.stringify({ gameId: id, title: "Hades", cover: null, runningSince: Date.now() - 20 * 60000, accMs: 0 }));
  }, hades.id);
  await reloadApp(page);
  await hud(page).getByRole("button", { name: "Game over" }).click();
  await page.getByRole("dialog", { name: "Game over" }).getByRole("button", { name: "Sumar a mis horas" }).click();
  await expect.poll(() => storedPlays(page)).toHaveLength(1);
  const [p] = await storedPlays(page);
  expect(p.minutes).toBe(20);
  expect(Date.parse(p.startedAt)).toBe(Date.parse("2026-12-13T17:40:00+01:00"));
});

/* La partida en marcha lleva la hora de su último cambio y un id: para ponerse al día entre dispositivos (idea 51). */

/** Lo guardado en este navegador para la partida en marcha, tal cual. */
const storedTimer = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("ludoteca:partida") ?? "null"));

test("la partida guardada lleva su hora de cambio y un id", async ({ page }) => {
  await open(page);
  await startTimer(page);
  const started = await storedTimer(page);
  expect(started).toMatchObject({ v: 2, pushed: false });
  expect(typeof started.updatedAt).toBe("number");
  expect(started.session.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  await page.clock.fastForward("20:00");
  await hud(page).getByRole("button", { name: "Game over" }).click();
  await page.getByRole("dialog", { name: "Game over" }).getByRole("button", { name: "Descartar" }).click();
  await expect(hud(page)).toHaveCount(0);
  const ended = await storedTimer(page);
  expect(ended.session).toBeNull();
  expect(ended.updatedAt).toBeGreaterThan(started.updatedAt);
});

test("al sumar, la partida del historial usa el id de la partida", async ({ page }) => {
  await open(page);
  await startTimer(page);
  const { session } = await storedTimer(page);
  await page.clock.fastForward("30:00");
  await hud(page).getByRole("button", { name: "Game over" }).click();
  await page.getByRole("dialog", { name: "Game over" }).getByRole("button", { name: "Sumar a mis horas" }).click();
  await expect.poll(() => storedPlays(page)).toHaveLength(1);
  const [p] = await storedPlays(page);
  expect(p.id).toBe(session.id);
});

test("sin cuenta, el cronómetro no llama a Supabase", async ({ page }) => {
  let calls = 0;
  page.on("request", (r) => {
    if (r.url().includes("/rest/v1/play_timer")) calls++;
  });
  await open(page);
  await startTimer(page);
  await page.clock.fastForward("10:00");
  await hud(page).getByRole("button", { name: "Pausa" }).click();
  await hud(page).getByRole("button", { name: "Game over" }).click();
  await page.getByRole("dialog", { name: "Game over" }).getByRole("button", { name: "Sumar a mis horas" }).click();
  await expect.poll(() => storedPlays(page)).toHaveLength(1);
  expect(calls).toBe(0);
});

test("si se corrige con la hora de empezar, la partida empieza a esa hora; corrigiendo solo los minutos, no cambia", async ({ page }) => {
  await open(page);
  await startTimer(page);
  await page.clock.fastForward("30:00");
  await adjustButton(page).click();
  await hud(page).getByRole("button", { name: "o dime a qué hora empezaste" }).click();
  const byTime = page.getByRole("dialog", { name: "Ajustar con la hora" });
  await byTime.getByLabel("Empecé a jugar a las").fill("17:15");
  await byTime.getByRole("button", { name: "Guardar" }).click();
  await expect(byTime).toHaveCount(0);
  // Y luego, solo los minutos: el inicio se queda en las 17:15.
  await adjustButton(page).click();
  const form = hud(page).getByRole("form", { name: "Ajustar el tiempo jugado" });
  await form.getByLabel("Horas").fill("1");
  await form.getByLabel("Minutos").fill("0");
  await form.getByRole("button", { name: "Guardar" }).click();
  await hud(page).getByRole("button", { name: "Game over" }).click();
  await page.getByRole("dialog", { name: "Game over" }).getByRole("button", { name: "Sumar a mis horas" }).click();
  await expect.poll(() => storedPlays(page)).toHaveLength(1);
  const [p] = await storedPlays(page);
  expect(p.minutes).toBe(60);
  expect(Date.parse(p.startedAt)).toBe(Date.parse("2026-12-13T17:15:00+01:00"));
});

test("borrar un juego y deshacer devuelve también sus partidas", async ({ page }) => {
  const p: PlayRecord = { id: crypto.randomUUID(), gameId: hades.id, startedAt: "2026-12-12T17:00:00.000Z", minutes: 45, createdAt: "2026-12-12T18:00:00.000Z" };
  await page.clock.install({ time: new Date("2026-12-13T18:00:00+01:00") });
  await seedLibrary(page, { games: [hades, celeste], copies: [], plays: [p] });
  await openApp(page, `/juego/${hades.id}`);
  await page.getByRole("button", { name: "Eliminar «Hades»" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Eliminar juego" }).click();
  await expect.poll(() => storedPlays(page)).toEqual([]);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(() => storedPlays(page)).toEqual([p]);
});
