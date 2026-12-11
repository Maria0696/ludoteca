import { readFileSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";
import { manualAchievement } from "../../src/lib/achievements";
import { EPIC_BOOKMARKLET_SOURCE } from "../../src/lib/epic-bookmarklet";
import { epicDate, epicPercent, epicXp, mergeEpic, parseEpicPaste, xpTotals } from "../../src/lib/epic";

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
