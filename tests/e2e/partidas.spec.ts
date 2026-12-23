import { type Page, expect, test } from "@playwright/test";
import { createBackup, parseBackup, planImport, resolveImport } from "../../src/lib/backup";
import { type Game, type Library, type PlayRecord, createGame, emptyLibrary, playRecordSchema } from "../../src/lib/model";
import { libraryFromRows, libraryToRows } from "../../src/lib/repo/supabase";
import { hoursByMonth, localMonth, playsOfGame, yearPlays } from "../../src/lib/plays";
import { openApp } from "./helpers";

/*
 * El historial de partidas: cada partida cronometrada que se suma a las horas queda guardada (juego, inicio y minutos),
 * con la biblioteca y en las copias de seguridad.
 */

const stamp = "2026-12-22T19:00:00.000Z";
const play = (gameId: string, patch: Partial<PlayRecord> = {}): PlayRecord => ({
  id: crypto.randomUUID(),
  gameId,
  startedAt: "2026-12-22T17:05:00.000Z",
  minutes: 100,
  createdAt: stamp,
  ...patch,
});

test("las partidas van y vuelven por la copia de seguridad y por las filas de Supabase", () => {
  const hades = createGame({ title: "Hades" });
  const p = play(hades.id);
  const lib: Library = { ...emptyLibrary(), games: [hades], plays: [p] };
  const parsed = parseBackup(JSON.stringify(createBackup(lib)));
  if (!parsed.ok) throw new Error(parsed.errors.join(", "));
  expect(parsed.backup.data.plays).toEqual([p]);
  expect(libraryFromRows(libraryToRows(lib)).plays).toEqual([p]);
});

test("una copia de antes de las partidas se lee sin ellas", () => {
  const backup = createBackup({ ...emptyLibrary(), games: [createGame({ title: "Hades" })] }) as { data: Record<string, unknown> };
  delete backup.data.plays;
  const parsed = parseBackup(JSON.stringify(backup));
  if (!parsed.ok) throw new Error(parsed.errors.join(", "));
  expect(parsed.backup.data.plays).toEqual([]);
});

test("al importar, cada partida va a su juego, y las de un juego que no entra se descartan", () => {
  // En la copia: Hades (con otro id que el tuyo, mismo título) y Celeste, cada uno con una partida.
  const mine = createGame({ title: "Hades" });
  const theirs = createGame({ title: "Hades" });
  const celeste = createGame({ title: "Celeste" });
  const pHades = play(theirs.id);
  const pCeleste = play(celeste.id, { minutes: 30 });
  const current: Library = { ...emptyLibrary(), games: [mine] };
  const parsed = parseBackup(JSON.stringify(createBackup({ ...emptyLibrary(), games: [theirs, celeste], plays: [pHades, pCeleste] })));
  if (!parsed.ok) throw new Error(parsed.errors.join(", "));
  const plan = planImport(current, parsed.backup);
  const key = plan.conflicts.find((c) => c.kind === "juego")!.key;

  // «Usar el del archivo»: el Hades de la copia entra en el tuyo, y su partida con él.
  const merged = resolveImport(plan, { [key]: "importado" });
  expect(merged.plays.find((p) => p.minutes === 100)?.gameId).toBe(mine.id);
  expect(merged.plays.find((p) => p.minutes === 30)?.gameId).toBe(celeste.id);

  // «Mantener el mío»: el Hades de la copia no entra, ni su partida.
  const kept = resolveImport(plan, { [key]: "mantener" });
  expect(kept.plays.map((p) => p.minutes)).toEqual([30]);
});

test("los minutos de una partida van de 1 a 1440", () => {
  const p = play("x");
  expect(playRecordSchema.safeParse(p).success).toBe(true);
  expect(playRecordSchema.safeParse({ ...p, minutes: 0 }).success).toBe(false);
  expect(playRecordSchema.safeParse({ ...p, minutes: 1441 }).success).toBe(false);
  expect(playRecordSchema.safeParse({ ...p, minutes: 2.5 }).success).toBe(false);
});

/** La biblioteca guardada en este navegador, tal cual. */
const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Library>((resolve) => {
        const open = indexedDB.open("ludoteca", 1);
        open.onsuccess = () => {
          const req = open.result.transaction("library", "readonly").objectStore("library").get("data");
          req.onsuccess = () => resolve(req.result);
        };
      }),
  );

async function seed(page: Page, games: Game[], plays: PlayRecord[]) {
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
    { games, copies: [], wishlist: [], extras: [], wraps: [], plays, format: 2 },
  );
}

test("retirar la demo se lleva las partidas de sus juegos, y no las tuyas", async ({ page }) => {
  const hades = createGame({ title: "Hades" });
  const demo = { ...createGame({ title: "Celeste" }), demo: true };
  await seed(page, [hades, demo], [play(hades.id), play(demo.id, { minutes: 30 })]);
  await openApp(page, "/ajustes?apartado=demostracion");
  await page.getByRole("button", { name: "Retirar datos de demostración" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Retirar \d+ elementos?$/ }).click();
  await expect.poll(async () => (await stored(page)).plays.map((p) => p.minutes)).toEqual([100]);
});

test("cargar la demo trae unas partidas de sus juegos", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await page.getByRole("button", { name: "Probar con datos de demostración" }).click();
  await expect.poll(async () => (await stored(page))?.plays?.length ?? 0).toBeGreaterThan(3);
  const lib = await stored(page);
  const demoGames = new Set(lib.games.filter((g) => g.demo).map((g) => g.id));
  expect(lib.plays.every((p) => demoGames.has(p.gameId))).toBe(true);
});

test("eliminar todos los juegos se lleva también sus partidas", async ({ page }) => {
  const hades = createGame({ title: "Hades" });
  await seed(page, [hades], [play(hades.id)]);
  await openApp(page, "/ajustes?apartado=eliminar");
  await page.getByRole("button", { name: "Eliminar todos los juegos" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Sí, continuar" }).click();
  await dialog.getByRole("checkbox", { name: /Entiendo que mis juegos/ }).check();
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click();
  await dialog.getByLabel(/escribe ELIMINAR/).fill("ELIMINAR");
  await dialog.getByRole("button", { name: /^Eliminar (1 juego|tu juego)/ }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await stored(page)).plays).toEqual([]);
});

/* Las sumas: por juego, por mes y por año, en hora de aquí (las pruebas puras corren con la hora de la CI, en UTC). */

const MADRID = "Europe/Madrid";

test("una partida cuenta en el mes en que empezó, en hora de aquí", () => {
  const hades = createGame({ title: "Hades" });
  const lib: Library = { ...emptyLibrary(), games: [hades], plays: [play(hades.id, { startedAt: "2026-11-30T23:30:00+01:00", minutes: 120 })] };
  const months = hoursByMonth(lib, new Date("2026-12-23T12:00:00+01:00"), 12, MADRID);
  expect(months.find((m) => m.month === "2026-11")?.minutes).toBe(120);
  expect(months.find((m) => m.month === "2026-12")?.minutes).toBe(0);
  // El 1 de diciembre a las 00:30 aquí es aún 30 de noviembre en UTC: cuenta en diciembre.
  expect(localMonth("2026-12-01T00:30:00+01:00", MADRID)).toBe("2026-12");
  expect(localMonth("2026-12-01T00:30:00+01:00", "UTC")).toBe("2026-11");
});

test("horas por mes: 12 meses, del más viejo al de ahora, con el juego estrella de cada uno", () => {
  const hades = createGame({ title: "Hades" });
  const celeste = createGame({ title: "Celeste" });
  const lib: Library = {
    ...emptyLibrary(),
    games: [hades, celeste],
    plays: [
      play(celeste.id, { startedAt: "2026-11-10T18:00:00+01:00", minutes: 30 }),
      play(hades.id, { startedAt: "2026-11-12T18:00:00+01:00", minutes: 90 }),
      play(celeste.id, { startedAt: "2026-12-02T18:00:00+01:00", minutes: 60 }),
      // Hace más de 12 meses: no sale.
      play(hades.id, { startedAt: "2025-12-02T18:00:00+01:00", minutes: 60 }),
    ],
  };
  const months = hoursByMonth(lib, new Date("2026-12-23T12:00:00+01:00"), 12, MADRID);
  expect(months.map((m) => m.month)).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  expect(months[10]).toEqual({ month: "2026-11", minutes: 120, top: { gameId: hades.id, title: "Hades", minutes: 90 } });
  expect(months[11].top?.title).toBe("Celeste");
  expect(months[0]).toEqual({ month: "2026-01", minutes: 0, top: null });
});

test("horas por mes: el juego estrella de un juego borrado sale como «Juego borrado»", () => {
  const lib: Library = { ...emptyLibrary(), plays: [play("ya-no-esta", { startedAt: "2026-12-02T18:00:00+01:00", minutes: 60 })] };
  const [december] = hoursByMonth(lib, new Date("2026-12-23T12:00:00+01:00"), 1, MADRID);
  expect(december.top).toEqual({ gameId: "ya-no-esta", title: "Juego borrado", minutes: 60 });
});

test("el año: sus horas y el mejor mes; sin partidas, nada", () => {
  const plays = [
    play("a", { startedAt: "2026-11-02T18:00:00+01:00", minutes: 200 }),
    play("a", { startedAt: "2026-03-02T18:00:00+01:00", minutes: 100 }),
    // La Nochevieja de 2025 a las 23:30 aquí: cuenta en 2025, aunque acabe en 2026.
    play("a", { startedAt: "2025-12-31T23:30:00+01:00", minutes: 90 }),
  ];
  expect(yearPlays(plays, 2026, MADRID)).toEqual({ minutes: 300, bestMonth: 10 });
  expect(yearPlays(plays, 2025, MADRID)).toEqual({ minutes: 90, bestMonth: 11 });
  expect(yearPlays(plays, 2024, MADRID)).toEqual({ minutes: 0, bestMonth: null });
});

test("las partidas de un juego, de la más nueva a la más vieja", () => {
  const older = play("a", { startedAt: "2026-11-02T18:00:00+01:00" });
  const newer = play("a", { startedAt: "2026-12-02T18:00:00+01:00" });
  const other = play("b");
  expect(playsOfGame([older, other, newer], "a")).toEqual([newer, older]);
});

/* «Tus partidas» en la ficha: un calendario del mes, con los días jugados, y las partidas del día que se toque. */

async function openGame(page: Page, game: Game, plays: PlayRecord[]) {
  await page.clock.install({ time: new Date("2026-12-23T12:00:00+01:00") });
  await seed(page, [game], plays);
  await openApp(page, `/juego/${game.id}`);
  return page.getByRole("region", { name: /^Tus partidas/ });
}

test("la ficha abre el calendario en el mes y el día de la última partida, con sus partidas", async ({ page }) => {
  const hades = { ...createGame({ title: "Hades" }), hoursPlayed: 41 };
  const panel = await openGame(page, hades, [
    play(hades.id, { startedAt: "2026-12-22T18:05:00+01:00", minutes: 100 }),
    play(hades.id, { startedAt: "2026-12-22T22:00:00+01:00", minutes: 30 }),
    play(hades.id, { startedAt: "2026-12-05T17:20:00+01:00", minutes: 90 }),
    play(hades.id, { startedAt: "2026-11-27T23:15:00+01:00", minutes: 55 }),
  ]);
  await expect(panel).toContainText("Diciembre de 2026");
  await expect(panel).toContainText("3 partidas · 3 h 40 min");
  // Los días jugados son botones; el de la última partida, elegido.
  await expect(panel.getByRole("button", { name: "22 de diciembre: 2 h 10 min" })).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("button", { name: "5 de diciembre: 1 h 30 min" })).toHaveAttribute("aria-pressed", "false");
  await expect(panel.getByRole("button", { name: /^23 de diciembre/ })).toHaveCount(0);
  const day = panel.getByRole("list", { name: "Partidas del día" });
  await expect(day.getByRole("listitem")).toHaveText([/mar 22 dic · 22:00\s*30 min/, /mar 22 dic · 18:05\s*1 h 40 min/]);

  // Otro día, y el mes de antes.
  await panel.getByRole("button", { name: "5 de diciembre: 1 h 30 min" }).click();
  await expect(day.getByRole("listitem")).toHaveText([/sáb 5 dic · 17:20\s*1 h 30 min/]);
  await expect(panel.getByRole("button", { name: "Mes siguiente" })).toBeDisabled();
  await panel.getByRole("button", { name: "Mes anterior" }).click();
  await expect(panel).toContainText("Noviembre de 2026");
  await expect(panel).toContainText("1 partida · 55 min");
  await expect(panel.getByRole("button", { name: "Mes anterior" })).toBeDisabled();
  await expect(day.getByRole("listitem")).toHaveText([/vie 27 nov · 23:15\s*55 min/]);
});

test("borrar una partida no cambia las horas y se puede deshacer", async ({ page }) => {
  const hades = { ...createGame({ title: "Hades" }), hoursPlayed: 41 };
  const p1 = play(hades.id, { startedAt: "2026-12-22T18:05:00+01:00", minutes: 100 });
  const p2 = play(hades.id, { startedAt: "2026-12-05T17:20:00+01:00", minutes: 90 });
  const panel = await openGame(page, hades, [p1, p2]);
  await panel.getByRole("button", { name: "Borrar la partida del mar 22 dic · 18:05" }).click();
  await expect(page.getByText("Partida borrada. No cambia tus horas.")).toBeVisible();
  await expect.poll(async () => (await stored(page)).plays.map((p) => p.id)).toEqual([p2.id]);
  expect((await stored(page)).games[0].hoursPlayed).toBe(41);
  await expect(panel).toContainText("1 partida · 1 h 30 min");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(async () => (await stored(page)).plays.map((p) => p.id).sort()).toEqual([p1.id, p2.id].sort());
  await expect(panel).toContainText("2 partidas · 3 h 10 min");
});

test("sin partidas, la ficha no enseña «Tus partidas»", async ({ page }) => {
  const hades = createGame({ title: "Hades" });
  await openGame(page, hades, []);
  await expect(page.getByRole("heading", { level: 1, name: "Hades" })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Tus partidas/ })).toHaveCount(0);
});

test("al pasar a otro juego de la saga, su calendario abre en su última partida, no en el mes que mirabas", async ({ page }) => {
  const hades = { ...createGame({ title: "Hades" }), saga: "Hades", sagaOrder: 1 };
  const hades2 = { ...createGame({ title: "Hades II" }), saga: "Hades", sagaOrder: 2 };
  await page.clock.install({ time: new Date("2026-12-23T12:00:00+01:00") });
  await seed(page, [hades, hades2], [
    play(hades.id, { startedAt: "2026-12-20T18:00:00+01:00", minutes: 60 }),
    play(hades.id, { startedAt: "2026-11-02T18:00:00+01:00", minutes: 60 }),
    play(hades2.id, { startedAt: "2026-12-21T18:00:00+01:00", minutes: 45 }),
  ]);
  await openApp(page, `/juego/${hades.id}`);
  const panel = page.getByRole("region", { name: /^Tus partidas/ });
  await panel.getByRole("button", { name: "Mes anterior" }).click();
  await expect(panel).toContainText("Noviembre de 2026");
  await page.getByRole("link", { name: "Hades II" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hades II" })).toBeVisible();
  await expect(panel).toContainText("Diciembre de 2026");
  await expect(panel.getByRole("button", { name: "21 de diciembre: 45 min" })).toHaveAttribute("aria-pressed", "true");
});
