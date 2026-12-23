import { type Page, expect, test } from "@playwright/test";
import { createBackup, parseBackup, planImport, resolveImport } from "../../src/lib/backup";
import { type Game, type Library, type PlayRecord, createGame, emptyLibrary, playRecordSchema } from "../../src/lib/model";
import { libraryFromRows, libraryToRows } from "../../src/lib/repo/supabase";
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
