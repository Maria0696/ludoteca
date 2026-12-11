import { type Page, expect, test } from "@playwright/test";
import { isManual } from "../../src/lib/achievements";
import { type Achievement, type GameAchievements, type Library, createCopy, createGame, emptyLibrary } from "../../src/lib/model";
import { libraryFromRows, libraryToRows } from "../../src/lib/repo/supabase";
import { type PsnTitle, hasTrophies, mergeTrophies, pickPsn, rankPsn, toPsnTitle, trophySummary } from "../../src/lib/trophies";
import { openApp } from "./helpers";

/* Trofeos de PlayStation: cómo se juntan, cómo se enlaza el juego y cómo se ven en la ficha. */

const stamp = "2026-12-11T10:00:00.000Z";

const title = (name: string, platform = "PS5", link = `NPWR${String(Math.abs(hash(name + platform)) % 100000).padStart(5, "0")}_00:trophy2`): PsnTitle => ({
  link,
  name,
  icon: null,
  platform,
  total: 42,
  earned: 12,
  updatedAt: stamp,
});
function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h;
}

test("los trofeos salen de juntar las definiciones con lo tuyo", () => {
  const merged = mergeTrophies(
    [
      { trophyId: 1, trophyHidden: false, trophyType: "gold", trophyName: "Una historia más", trophyDetail: "Completa la historia principal", trophyIconUrl: "https://psn/1.png" },
      { trophyId: 2, trophyHidden: true, trophyType: "bronze" },
      { trophyId: 0, trophyHidden: false, trophyType: "platinum", trophyName: "Soy el mejor", trophyDetail: "Consigue todos los trofeos" },
    ],
    [
      { trophyId: 1, earned: true, earnedDateTime: "2026-12-03T21:15:00Z", trophyEarnedRate: "75.3" },
      { trophyId: 2, earned: false, trophyEarnedRate: "0.0" },
      { trophyId: 0, earned: false },
    ],
  );
  expect(merged.total).toBe(3);
  expect(merged.unlocked).toBe(1);
  expect(merged.items).toEqual([
    { api: "1", name: "Una historia más", description: "Completa la historia principal", hidden: false, percent: 75.3, unlockedAt: "2026-12-03T21:15:00Z", icon: "https://psn/1.png", type: "oro" },
    { api: "2", name: "Trofeo 2", description: null, hidden: true, percent: 0, unlockedAt: null, icon: null, type: "bronce" },
    { api: "0", name: "Soy el mejor", description: "Consigue todos los trofeos", hidden: false, percent: null, unlockedAt: null, icon: null, type: "platino" },
  ]);
});

test("un título de PlayStation se resume con sus cuentas", () => {
  expect(
    toPsnTitle({
      npCommunicationId: "NPWR12345_00",
      npServiceName: "trophy2",
      trophyTitleName: "Marvel's Wolverine",
      trophyTitleIconUrl: "https://psn/w.png",
      trophyTitlePlatform: "PS5",
      definedTrophies: { bronze: 28, silver: 9, gold: 4, platinum: 1 },
      earnedTrophies: { bronze: 8, silver: 3, gold: 1, platinum: 0 },
      lastUpdatedDateTime: stamp,
    }),
  ).toEqual({ link: "NPWR12345_00:trophy2", name: "Marvel's Wolverine", icon: "https://psn/w.png", platform: "PS5", total: 42, earned: 12, updatedAt: stamp });
});

test("se enlaza solo si hay uno con el mismo título, o uno de tu plataforma", () => {
  const wolverine = title("Marvel’s Wolverine");
  expect(pickPsn("Marvel's Wolverine™", [wolverine, title("Astro Bot")], ["PS5"])).toEqual(wolverine);
  const ps4 = title("Hades", "PS4");
  const ps5 = title("Hades", "PS5");
  expect(pickPsn("Hades", [ps4, ps5], ["PS5"])).toEqual(ps5);
  expect(pickPsn("Hades", [ps4, ps5], ["PS4", "PS5"])).toBeNull();
  expect(pickPsn("Tunic", [ps4, ps5], ["PS5"])).toBeNull();
  const vita = title("Gravity Rush", "Vita");
  expect(pickPsn("Gravity Rush", [vita, title("Gravity Rush", "PS4")], ["PS Vita"])).toEqual(vita);
});

test("en la hoja salen primero los parecidos", () => {
  const ranked = rankPsn("Spider-Man", [title("Astro Bot"), title("Marvel's Spider-Man: Miles Morales", "PS4"), title("Marvel's Spider-Man 2")]);
  expect(ranked.map((t) => t.name)).toEqual(["Marvel's Spider-Man 2", "Marvel's Spider-Man: Miles Morales", "Astro Bot"]);
});

test("el resumen por tipos va de platino a bronce y sin los que no hay", () => {
  const t = (type: "bronce" | "plata" | "oro" | "platino", got: boolean) => ({
    api: crypto.randomUUID(),
    name: "x",
    description: null,
    hidden: false,
    percent: null,
    unlockedAt: got ? stamp : null,
    icon: null,
    type,
  });
  expect(trophySummary([t("bronce", true), t("oro", false), t("bronce", false), t("platino", false)])).toEqual([
    { type: "platino", got: 0, total: 1 },
    { type: "oro", got: 0, total: 1 },
    { type: "bronce", got: 1, total: 2 },
  ]);
  expect(trophySummary([{ ...t("oro", true), type: undefined }])).toEqual([]);
});

test("un juego con copia de PS5 tiene trofeos; uno de PSP o de PC, no", () => {
  const g = createGame({ title: "X" });
  expect(hasTrophies([createCopy(g.id, { platform: "PS5", format: "digital" })])).toBe(true);
  expect(hasTrophies([createCopy(g.id, { platform: "PS Vita", format: "fisico" })])).toBe(true);
  expect(hasTrophies([createCopy(g.id, { platform: "PSP", format: "fisico" }), createCopy(g.id, { platform: "PC", format: "digital" })])).toBe(false);
});

const rec = (patch: Partial<GameAchievements> = {}): GameAchievements => ({
  id: crypto.randomUUID(),
  gameId: "g1",
  steamAppId: null,
  total: 1,
  unlocked: 1,
  items: [{ api: "1", name: "Una historia más", description: null, hidden: false, percent: 75.3, unlockedAt: stamp, icon: null, type: "oro" }],
  checkedAt: stamp,
  createdAt: stamp,
  updatedAt: stamp,
  ...patch,
});

test("los trofeos se apuntan a mano solo si no tienen ni Steam ni PlayStation", () => {
  expect(isManual(rec({ psnId: "NPWR12345_00:trophy2" }))).toBe(false);
  expect(isManual(rec({ steamAppId: 1145360 }))).toBe(false);
  expect(isManual(rec())).toBe(true);
});

test("el enlace con PlayStation va y vuelve de Supabase", () => {
  const g = createGame({ title: "Marvel's Wolverine" });
  const a = rec({ gameId: g.id, psnId: "NPWR12345_00:trophy2" });
  const rows = libraryToRows({ ...emptyLibrary(), games: [g], achievements: [a] });
  expect(rows.achievements[0].psn_id).toBe("NPWR12345_00:trophy2");
  const back = libraryFromRows(rows);
  expect(back.achievements[0].psnId).toBe("NPWR12345_00:trophy2");
  expect(back.achievements[0].items[0].type).toBe("oro");
});

test("las rutas de trofeos comprueban lo que se les pide y, sin código, lo dicen", async ({ request }) => {
  expect((await request.post("/api/trofeos", { data: { link: "x" } })).status()).toBe(400);
  expect(await (await request.post("/api/trofeos", { data: { link: "NPWR12345_00:trophy2" } })).json()).toMatchObject({
    ok: false,
    reason: "no-configurado",
    message: "Falta el código de PlayStation (PSN_NPSSO) en el servidor.",
  });
  expect(await (await request.get("/api/trofeos/juegos")).json()).toMatchObject({ ok: false, reason: "no-configurado" });
});

/** Una biblioteca escrita directamente en el navegador, sin abrir la app (como en logros.spec.ts). */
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

const trophy = (api: string, type: Achievement["type"], percent: number | null, unlockedAt: string | null = null): Achievement => ({
  api,
  name: `Trofeo ${api}`,
  description: `Descripción de ${api}`,
  hidden: false,
  percent,
  unlockedAt,
  icon: null,
  type,
});

/** Marvel's Wolverine en PS5, con cuatro trofeos ya traídos de PlayStation. */
function wolverine() {
  const game = createGame({ title: "Marvel's Wolverine" });
  const items = [trophy("0", "platino", 52), trophy("1", "oro", 75, "2026-12-03T21:15:00.000Z"), trophy("2", "plata", 98, "2026-11-28T19:02:00.000Z"), trophy("3", "bronce", null)];
  const achievements = rec({ gameId: game.id, psnId: "NPWR12345_00:trophy2", items, total: 4, unlocked: 2 });
  return { game, copy: createCopy(game.id, { platform: "PS5", format: "digital" }), achievements };
}

test("un trofeo enseña su tipo en la pegatina, de su color, y el panel el resumen por tipos", async ({ page }, info) => {
  const w = wolverine();
  const hades = createGame({ title: "Hades", steamAppId: 1145360 });
  const steam = rec({ gameId: hades.id, steamAppId: 1145360, items: [{ ...trophy("a", undefined, 52), type: undefined }], total: 1, unlocked: 0 });
  await seed(page, { ...emptyLibrary(), games: [w.game, hades], copies: [w.copy], achievements: [w.achievements, steam], settings: { steamId: "76561197960287930" } });
  await page.evaluate(() => localStorage.setItem("ludoteca:logros-mirados", JSON.stringify(new Date().toISOString())));
  await openApp(page, `/juego/${w.game.id}`);
  const oro = page.locator("li", { hasText: "Trofeo 1" }).locator("[data-type]");
  await expect(oro).toHaveText("Oro · Común · 75 %");
  await expect(oro).toHaveAttribute("data-type", "oro");
  await expect(page.locator("li", { hasText: "Trofeo 3" }).locator("[data-type]")).toHaveText("Bronce");
  await expect(page.getByTestId("resumen-trofeos")).toHaveText("0/1 platino · 1/1 oro · 1/1 plata · 0/1 bronce");
  await page.locator("#logros").scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath(`trofeos-${info.project.name}.png`), fullPage: true });

  await openApp(page, `/juego/${hades.id}`);
  const comun = page.locator("li", { hasText: "Trofeo a" }).getByText("Común · 52 %");
  await expect(comun).toBeVisible();
  await expect(comun).not.toHaveAttribute("data-type", /.+/);
  await expect(page.getByTestId("resumen-trofeos")).toHaveCount(0);
});
