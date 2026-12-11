import { readFileSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";
import { manualAchievement, manualRecord } from "../../src/lib/achievements";
import { EPIC_BOOKMARKLET_SOURCE } from "../../src/lib/epic-bookmarklet";
import { epicDate, epicPercent, epicXp, mergeEpic, parseEpicPaste, xpTotals } from "../../src/lib/epic";
import { formatDate } from "../../src/lib/format";
import { type Library, createCopy, createGame, emptyLibrary } from "../../src/lib/model";
import { openAjustes, openApp } from "./helpers";

/* Logros de Epic: lo que copia el marcador, cómo se lee y cómo se ve en la ficha. */

const IMG = "https://shared-static-prod.epicgames.com/epic-achievements/a.png";

const epicJson = (towerUnlocked: string | null = "Desbloqueado: 20 ene 2026", game = "Trine Enchanted Edition") =>
  JSON.stringify({
    ludoteca: "logros-epic",
    v: 1,
    juego: game,
    total: 33,
    logros: [
      {
        nombre: "Tower Master",
        descripcion: "Collect all experience in Tower of Sarek",
        imagen: IMG,
        exp: "30 de EXP",
        rareza: "Desbloqueado por el 1 % de los jugadores",
        desbloqueado: towerUnlocked,
      },
      { nombre: "Treasure Hunter", descripcion: null, imagen: null, exp: "80 de EXP", rareza: null, desbloqueado: null },
    ],
  });

test("epicDate lee el día de Epic, con los meses en español", () => {
  expect(epicDate("Desbloqueado: 20 ene 2026")).toBe("2026-01-20T12:00:00.000Z");
  expect(epicDate("Desbloqueado: 3 sept. 2025")).toBe("2025-09-03T12:00:00.000Z");
  expect(epicDate("Desbloqueado: 3 sep 2025")).toBe("2025-09-03T12:00:00.000Z");
  expect(epicDate(null)).toBeNull();
  expect(epicDate("Desbloqueado: mañana")).toBeNull();
});

test("epicPercent y epicXp sacan el número con punto o con coma", () => {
  expect(epicPercent("Desbloqueado por el 0.4 % de los jugadores")).toBe(0.4);
  expect(epicPercent("Desbloqueado por el 0,4 % de los jugadores")).toBe(0.4);
  expect(epicPercent(null)).toBeNull();
  expect(epicXp("30 de EXP")).toBe(30);
  expect(epicXp(null)).toBeNull();
});

test("parseEpicPaste arma los logros y rechaza lo que no es del marcador", () => {
  const raw = epicJson();
  const p = parseEpicPaste(raw)!;
  expect(p.game).toBe("Trine Enchanted Edition");
  expect(p.total).toBe(33);
  expect(p.items[0]).toEqual({
    api: "epic-tower master",
    name: "Tower Master",
    description: "Collect all experience in Tower of Sarek",
    hidden: false,
    percent: 1,
    unlockedAt: "2026-01-20T12:00:00.000Z",
    icon: IMG,
    xp: 30,
  });
  expect(p.items[1]).toMatchObject({ description: null, icon: null, percent: null, unlockedAt: null, xp: 80 });
  expect(parseEpicPaste("Primeros pasos\nludoteca {")).toBeNull();
  expect(parseEpicPaste('{"ludoteca":"otra","logros":[]}')).toBeNull();
  expect(parseEpicPaste(`  ${raw}\n`)).not.toBeNull();
});

test("mergeEpic pone al día por nombre, añade los nuevos y no desmarca ni borra los tuyos", () => {
  const mine = [
    { ...manualAchievement("tower master"), api: "mano-1", unlockedAt: "2026-01-01T10:00:00.000Z", undated: true },
    { ...manualAchievement("Mi logro"), api: "mano-2" },
  ];
  const epic = parseEpicPaste(epicJson(null))!.items;
  const merged = mergeEpic(mine, epic);
  expect(merged.map((a) => a.name)).toEqual(["Tower Master", "Mi logro", "Treasure Hunter"]);
  expect(merged[0]).toMatchObject({ api: "mano-1", xp: 30, percent: 1, unlockedAt: "2026-01-01T10:00:00.000Z", undated: true });
  expect(mergeEpic(merged, epic)).toHaveLength(3);
});

test("xpTotals suma lo conseguido y el total, y es null si no hay XP", () => {
  expect(xpTotals(parseEpicPaste(epicJson())!.items)).toEqual({ got: 30, total: 110 });
  expect(xpTotals([manualAchievement("Sin XP")])).toBeNull();
});

const EPIC_PAGE = readFileSync("tests/e2e/fixtures/epic-logros.html", "utf8");

/** Ejecuta el marcador sobre `html`, con el portapapeles y `alert` de mentira: lo copiado y el aviso. */
async function runBookmarklet(page: Page, html: string) {
  await page.setContent(html);
  await page.evaluate(() => {
    const w = window as unknown as { __copied?: string; __alert?: string };
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => void (w.__copied = t) }, configurable: true });
    window.alert = (m?: unknown) => void (w.__alert = String(m));
  });
  await page.evaluate(EPIC_BOOKMARKLET_SOURCE);
  await page.waitForFunction(() => (window as unknown as { __alert?: string }).__alert !== undefined);
  return page.evaluate(() => {
    const w = window as unknown as { __copied?: string; __alert?: string };
    return { copied: w.__copied ?? null, alert: w.__alert ?? null };
  });
}

test("el marcador copia los logros de la página de Epic", async ({ page }) => {
  const { copied, alert } = await runBookmarklet(page, EPIC_PAGE);
  const p = parseEpicPaste(copied!)!;
  expect(p.game).toBe("Trine Enchanted Edition");
  expect(p.total).toBe(33);
  expect(p.items.map((a) => a.name)).toEqual(["Tower Master", "Hallways Master", "Undead have rights, too!"]);
  expect(p.items[0]).toMatchObject({
    unlockedAt: "2026-01-20T12:00:00.000Z",
    xp: 30,
    percent: 1,
    description: "Collect all experience in Tower of Sarek",
    icon: "https://shared-static-prod.epicgames.com/epic-achievements/tower.png",
  });
  expect(p.items[2]).toMatchObject({ description: null, icon: null, unlockedAt: null, xp: 20, percent: 0.3 });
  expect(alert).toBe("Solo veo 3 de 33: baja hasta el final y vuelve a pulsar.");
});

test("el marcador avisa si no hay logros", async ({ page }) => {
  const { copied, alert } = await runBookmarklet(page, "<p>Hola</p>");
  expect(alert).toBe("Aquí no veo logros. Abre los logros de un juego en Epic.");
  expect(copied).toBeNull();
});

test("con todos a la vista, el marcador lo confirma", async ({ page }) => {
  const { alert } = await runBookmarklet(page, EPIC_PAGE.replace("16/33 logros", "3/3 logros"));
  expect(alert).toBe("Copiados 3 logros de «Trine Enchanted Edition». Pégalos en su ficha de la Ludoteca.");
});

async function seed(page: Page, lib: Library) {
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
    { ...lib, format: 2 },
  );
}

/** Lo que copia el marcador en la página de prueba: 3 logros, 2 conseguidos, 55 de 75 de EXP. */
const trineJson = (game = "Trine Enchanted Edition") =>
  JSON.stringify({
    ludoteca: "logros-epic",
    v: 1,
    juego: game,
    total: 3,
    logros: [
      { nombre: "Tower Master", descripcion: "Collect all experience in Tower of Sarek", imagen: null, exp: "30 de EXP", rareza: "Desbloqueado por el 1 % de los jugadores", desbloqueado: "Desbloqueado: 20 ene 2026" },
      { nombre: "Hallways Master", descripcion: "Collect all experience in Academy Hallways", imagen: null, exp: "25 de EXP", rareza: "Desbloqueado por el 4 % de los jugadores", desbloqueado: "Desbloqueado: 12 ene 2026" },
      { nombre: "Undead have rights, too!", descripcion: null, imagen: null, exp: "20 de EXP", rareza: "Desbloqueado por el 0.3 % de los jugadores", desbloqueado: null },
    ],
  });

/** Abre la ficha de un juego de PC (con logros a mano, si se dan) y el diálogo de «Pegar una lista». */
async function openPaste(page: Page, title: string, items?: Parameters<typeof manualRecord>[1]) {
  const game = createGame({ title });
  await seed(page, {
    ...emptyLibrary(),
    games: [game],
    copies: [createCopy(game.id, { platform: "PC", format: "digital" })],
    achievements: items ? [manualRecord(game.id, items)] : [],
  });
  await openApp(page, `/juego/${game.id}`);
  const panel = page.getByRole("region", { name: "Logros" });
  await panel.getByRole("button", { name: "Pegar una lista" }).click();
  return { panel, dialog: page.getByRole("dialog", { name: `Pegar logros de «${title}»` }) };
}

test("pegar lo del marcador de Epic añade los logros con su XP y su fecha", async ({ page }) => {
  const { panel, dialog } = await openPaste(page, "Trine Enchanted Edition");
  await dialog.getByLabel("Un logro por línea").fill(trineJson());
  await expect(dialog).toContainText("Desde Epic · Trine Enchanted Edition");
  await expect(dialog).toContainText("3 logros · 2 conseguidos · 55 / 75 EXP");
  await expect(dialog.getByLabel(/Ya los tengo todos/)).toHaveCount(0);
  await expect(dialog).not.toContainText("Lo copiado es de");
  await dialog.getByRole("button", { name: "Añadir 3" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("3 logros de Epic en Trine Enchanted Edition")).toBeVisible();
  await expect(panel).toContainText("2 de 3");
});

test("volver a pegar lo de Epic pone al día sin duplicar y respeta lo apuntado a mano", async ({ page }) => {
  const { panel, dialog } = await openPaste(page, "Trine Enchanted Edition", [manualAchievement("Tower Master"), manualAchievement("Mi logro")]);
  await dialog.getByLabel("Un logro por línea").fill(trineJson());
  await dialog.getByRole("button", { name: "Añadir 3" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(panel).toContainText("2 de 4");
  await expect(panel.getByText("Tower Master", { exact: true })).toHaveCount(1);
  await expect(panel.getByText("Mi logro", { exact: true })).toHaveCount(1);
});

test("si lo copiado es de otro juego, avisa pero deja añadirlos", async ({ page }) => {
  const { dialog } = await openPaste(page, "Hades");
  await dialog.getByLabel("Un logro por línea").fill(trineJson());
  await expect(dialog).toContainText("Lo copiado es de «Trine Enchanted Edition», no de «Hades».");
  await expect(dialog.getByRole("button", { name: "Añadir 3" })).toBeEnabled();
});

test("las tarjetas de Epic llevan el XP junto a la fecha y la vitrina el total", async ({ page }) => {
  const trine = createGame({ title: "Trine Enchanted Edition" });
  await seed(page, {
    ...emptyLibrary(),
    games: [trine],
    copies: [createCopy(trine.id, { platform: "PC", format: "digital" })],
    achievements: [manualRecord(trine.id, parseEpicPaste(trineJson())!.items)],
  });
  await openApp(page, `/juego/${trine.id}`);
  const panel = page.getByRole("region", { name: "Logros" });
  const tower = panel.getByRole("listitem").filter({ hasText: "Tower Master" });
  await expect(tower).toContainText("30 EXP");
  await expect(tower).toContainText(formatDate("2026-01-20T12:00:00.000Z"));
  await expect(tower.getByText("Rarísimo · 1 %", { exact: true })).toBeVisible();
  await expect(panel.getByRole("listitem").filter({ hasText: "Undead have rights, too!" })).toContainText("20 EXP");
  await expect(panel.getByTestId("resumen-exp")).toHaveText("55 / 75 EXP");
});

test("sin XP no aparece ningún EXP", async ({ page }) => {
  const game = createGame({ title: "Astro Bot" });
  await seed(page, {
    ...emptyLibrary(),
    games: [game],
    copies: [createCopy(game.id, { platform: "PC", format: "digital" })],
    achievements: [manualRecord(game.id, [manualAchievement("Primeros pasos")])],
  });
  await openApp(page, `/juego/${game.id}`);
  const panel = page.getByRole("region", { name: "Logros" });
  await expect(panel).toContainText("0 de 1");
  await expect(panel.getByText(/EXP/)).toHaveCount(0);
});

test("Ajustes ofrece el marcador de Epic para arrastrar", async ({ page }) => {
  await openAjustes(page, "traer");
  const block = page.getByRole("region", { name: "Logros de Epic" });
  await expect(block).toBeVisible();
  const link = block.getByRole("link", { name: "Copiar para la Ludoteca" });
  await expect(link).toHaveAttribute("href", /^javascript:/);
  await link.click();
  await expect(page).toHaveURL(/\/ajustes/);
  await expect(block).toContainText("Arrástralo a la barra de marcadores; se usa en la web de Epic");
});
