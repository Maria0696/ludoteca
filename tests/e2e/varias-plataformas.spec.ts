import { type Page, expect, test } from "@playwright/test";
import { achievementPlatform, mergeAchievementSets, visibleSets } from "../../src/lib/achievements";
import { type Achievement, type GameAchievements, type Library, createCopy, createGame, emptyLibrary } from "../../src/lib/model";
import { openApp } from "./helpers";

/* Un juego con logros en varias plataformas: Steam, PlayStation y a mano, cada uno con su conjunto. */

const stamp = "2026-12-11T10:00:00.000Z";
const PSN = "NPWR11111_00:trophy2";

const item = (api: string, unlockedAt: string | null = stamp, percent: number | null = 40): Achievement => ({
  api,
  name: `Logro ${api}`,
  description: null,
  hidden: false,
  percent,
  unlockedAt,
  icon: null,
});

/** Un conjunto de logros de `platform` para el juego, con `total` logros de los que `unlocked` están conseguidos. */
function set(gameId: string, platform: "steam" | "playstation" | "mano", total: number, unlocked: number, id: string = crypto.randomUUID()): GameAchievements {
  const items = Array.from({ length: total }, (_, i) => item(`${platform}-${i}`, i < unlocked ? stamp : null));
  return {
    id,
    gameId,
    steamAppId: platform === "steam" ? 1145360 : null,
    ...(platform === "playstation" ? { psnId: PSN } : {}),
    total,
    unlocked,
    items,
    checkedAt: stamp,
    createdAt: stamp,
    updatedAt: stamp,
  };
}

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

/** Los trofeos de PlayStation de mentira: lo que conteste `/api/trofeos` para el enlace. */
async function fakePsn(page: Page, trophies: { total: number; unlocked: number; items: Achievement[] }) {
  await page.route("**/api/trofeos", (route) => route.fulfill({ json: { ok: true, ...trophies } }));
}

test("achievementPlatform y visibleSets", () => {
  expect(achievementPlatform(set("g", "playstation", 1, 1))).toBe("playstation");
  expect(achievementPlatform(set("g", "steam", 1, 1))).toBe("steam");
  expect(achievementPlatform(set("g", "mano", 1, 1))).toBe("mano");
  const steam0 = set("g", "steam", 0, 0);
  const psn0 = set("g", "playstation", 0, 0);
  const mano = set("g", "mano", 3, 1);
  expect(visibleSets([mano, steam0, psn0])).toEqual([psn0, mano]);
});

test("mergeAchievementSets: uno por juego y plataforma", () => {
  const psn = set("g", "playstation", 2, 1);
  const steam = set("g", "steam", 3, 1);
  expect(mergeAchievementSets([psn], [steam])).toEqual({ list: [psn, steam], moved: [] });

  const other = set("g", "steam", 4, 2);
  expect(mergeAchievementSets([psn, steam], [other]).list).toEqual([psn, other]);

  // Un juego de otro juego no se toca.
  const elsewhere = set("h", "steam", 1, 1);
  expect(mergeAchievementSets([elsewhere], [steam]).list).toEqual([elsewhere, steam]);

  // Los de a mano pasan a PlayStation (mismo id): queda uno, y se avisa de que cambió de plataforma.
  const mano = set("g", "mano", 2, 1, "fijo");
  const brought = { ...set("g", "playstation", 5, 5, "fijo") };
  const after = mergeAchievementSets([mano, steam], [brought]);
  expect(after).toEqual({ list: [steam, brought], moved: ["fijo"] });
  // Y deshacer lo devuelve tal cual.
  expect(mergeAchievementSets(after.list, [mano])).toEqual({ list: [steam, mano], moved: ["fijo"] });
});

test("en la app, mirar los trofeos de un juego con logros de Steam no borra los de Steam; y borrar el juego borra los dos", async ({ page }) => {
  const hades = createGame({ title: "Hades", steamAppId: 1145360 });
  const psn = set(hades.id, "playstation", 2, 1);
  const steam = set(hades.id, "steam", 3, 1);
  await seed(page, {
    ...emptyLibrary(),
    games: [hades],
    copies: [createCopy(hades.id, { platform: "PS5", format: "digital" })],
    achievements: [psn, steam],
  });
  await fakePsn(page, { total: 2, unlocked: 2, items: [item("a"), item("b")] });
  await openApp(page, `/juego/${hades.id}`);
  await page.getByRole("region", { name: "Logros" }).getByRole("button", { name: "Mirar ahora" }).first().click();
  await expect
    .poll(async () => (await stored(page)).achievements.map((a) => [achievementPlatform(a), a.unlocked]).sort())
    .toEqual([
      ["playstation", 2],
      ["steam", 1],
    ]);

  await page.getByRole("button", { name: "Eliminar «Hades»" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Eliminar juego" }).click();
  await expect.poll(async () => (await stored(page)).achievements).toEqual([]);
});

const STEAM_ID = "76561197960287930";

/** Steam de mentira: el buscador de títulos y los logros (`games`, por número de Steam). */
async function fakeSteam(page: Page, opts: { search: unknown[]; games: Record<string, unknown> }) {
  await page.route("**/api/precios/steam/buscar?*", (route) => route.fulfill({ json: { ok: true, candidates: opts.search } }));
  await page.route("**/api/logros/recientes?*", (route) => route.fulfill({ json: { ok: true, appIds: [] } }));
  await page.route("**/api/logros", (route) => {
    const body = route.request().postDataJSON() as { appIds: number[] };
    const games = Object.fromEntries(Object.entries(opts.games).filter(([id]) => body.appIds.includes(Number(id))));
    return route.fulfill({ json: { ok: true, games, sinLogros: [], noTuyos: [], failed: [] } });
  });
}

test("un juego de PC con trofeos de PlayStation se enlaza con Steam y guarda sus logros; los trofeos siguen", async ({ page }) => {
  const hades = createGame({ title: "Hades" });
  await seed(page, {
    ...emptyLibrary(),
    games: [hades],
    copies: [createCopy(hades.id, { platform: "PC", format: "digital", store: "Steam" }), createCopy(hades.id, { platform: "PS5", format: "digital" })],
    achievements: [set(hades.id, "playstation", 2, 2)],
    settings: { steamId: STEAM_ID },
  });
  await page.evaluate(() => localStorage.removeItem("ludoteca:logros-mirados"));
  await fakeSteam(page, {
    search: [{ appId: 1145360, title: "Hades", amount: 6.12 }],
    games: { "1145360": { total: 2, unlocked: 1, items: [item("a"), item("b", null)] } },
  });
  await openApp(page, "/");
  await expect
    .poll(async () => (await stored(page)).achievements.map((a) => achievementPlatform(a)).sort())
    .toEqual(["playstation", "steam"]);
});
