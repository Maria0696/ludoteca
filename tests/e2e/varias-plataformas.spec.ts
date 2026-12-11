import { type Page, expect, test } from "@playwright/test";
import { achievementPlatform, achievementsOfYear, achievementTotals, mergeAchievementSets, visibleSets } from "../../src/lib/achievements";
import { type Achievement, type GameAchievements, type Library, createCopy, createGame, emptyLibrary } from "../../src/lib/model";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createBackup, parseBackup, planImport, resolveImport } from "../../src/lib/backup";
import { libraryFromRows, libraryToRows, SupabaseRepository } from "../../src/lib/repo/supabase";
import { oneAtATime } from "../../src/lib/one-at-a-time";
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
  await page.getByRole("region", { name: "Logros" }).getByRole("tab", { name: /^PlayStation/ }).click();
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

/** Hades con logros de Steam (30 de 49) y de PlayStation (49 de 49), con copias de PC y de PS5 y perfil de Steam. */
async function seedHades(page: Page) {
  const hades = createGame({ title: "Hades", steamAppId: 1145360 });
  await seed(page, {
    ...emptyLibrary(),
    games: [hades],
    copies: [createCopy(hades.id, { platform: "PC", format: "digital", store: "Steam" }), createCopy(hades.id, { platform: "PS5", format: "digital" })],
    achievements: [set(hades.id, "steam", 49, 30), set(hades.id, "playstation", 49, 49)],
    settings: { steamId: STEAM_ID },
  });
  return hades;
}

const logros = (page: Page) => page.getByRole("region", { name: "Logros" });

test("con logros de Steam y de PlayStation, la ficha los enseña en pestañas", async ({ page }) => {
  const hades = await seedHades(page);
  await openApp(page, `/juego/${hades.id}`);
  const tabs = logros(page).getByRole("tablist");
  const steam = tabs.getByRole("tab", { name: "Steam 30 / 49" });
  const psn = tabs.getByRole("tab", { name: "PlayStation 49 / 49 ★" });
  await expect(steam).toHaveAttribute("aria-selected", "true");
  await expect(logros(page).getByRole("tabpanel")).toContainText("30 de 49");
  // La vitrina de Steam empieza por los que faltan.
  await expect(logros(page).getByText("Logro steam-30", { exact: true })).toBeVisible();

  await psn.click();
  await expect(psn).toHaveAttribute("aria-selected", "true");
  await expect(logros(page).getByRole("tabpanel")).toContainText("49 de 49");
  await expect(logros(page).getByText("Logro playstation-0", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/logros=playstation/);

  await page.keyboard.press("ArrowLeft");
  await expect(steam).toHaveAttribute("aria-selected", "true");
  await expect(steam).toBeFocused();

  await expect(page.getByText("Steam 30/49 · PS 49/49 ★")).toBeVisible();
});

test("las pestañas apuntan a su panel, y la que no se ve no apunta a nada", async ({ page }) => {
  const hades = await seedHades(page);
  await openApp(page, `/juego/${hades.id}`);
  const panel = await logros(page).getByRole("tabpanel").getAttribute("id");
  await expect(logros(page).getByRole("tab", { name: /^Steam/ })).toHaveAttribute("aria-controls", panel!);
  await expect(logros(page).getByRole("tab", { name: /^PlayStation/ })).not.toHaveAttribute("aria-controls");
});

test("cambiar de pestaña no le pide nada al servidor", async ({ page }) => {
  const hades = await seedHades(page);
  await openApp(page, `/juego/${hades.id}`);
  await expect(logros(page).getByRole("tab", { name: /^Steam/ })).toHaveAttribute("aria-selected", "true");
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes(`/juego/${hades.id}`)) asked.push(r.url());
  });
  await logros(page).getByRole("tab", { name: /^PlayStation/ }).click();
  await expect(page).toHaveURL(/logros=playstation/);
  await expect(logros(page).getByRole("tabpanel")).toContainText("49 de 49");
  expect(asked).toEqual([]);
});

test("en la pestaña «A mano», con trofeos ya traídos, no se ofrece traerlos otra vez", async ({ page }) => {
  const hades = createGame({ title: "Hades" });
  await seed(page, {
    ...emptyLibrary(),
    games: [hades],
    copies: [createCopy(hades.id, { platform: "PS5", format: "digital" })],
    achievements: [set(hades.id, "mano", 2, 1), set(hades.id, "playstation", 2, 2)],
  });
  await openApp(page, `/juego/${hades.id}?logros=mano`);
  await expect(logros(page).getByRole("tab", { name: /^A mano/ })).toHaveAttribute("aria-selected", "true");
  await expect(logros(page).getByRole("tabpanel")).toContainText("1 de 2");
  await expect(logros(page).getByRole("button", { name: "Traer de PlayStation" })).toHaveCount(0);
});

test("?logros=playstation abre esa pestaña, y una que no existe abre la primera", async ({ page }) => {
  const hades = await seedHades(page);
  await openApp(page, `/juego/${hades.id}?logros=playstation`);
  await expect(logros(page).getByRole("tab", { name: /^PlayStation/ })).toHaveAttribute("aria-selected", "true");
  await page.goto(`/juego/${hades.id}?logros=mano`);
  await expect(logros(page).getByRole("tab", { name: /^Steam/ })).toHaveAttribute("aria-selected", "true");
});

/** PlayStation de mentira con la lista de tus juegos (Hades) y sus trofeos. */
async function fakePsnTitles(page: Page) {
  await page.route("**/api/trofeos/juegos", (route) =>
    route.fulfill({ json: { ok: true, titles: [{ link: PSN, name: "Hades", icon: null, platform: "PS5", total: 2, earned: 2, updatedAt: stamp }] } }),
  );
  await fakePsn(page, { total: 2, unlocked: 2, items: [item("a"), item("b")] });
}

test("un juego con logros de Steam y copia de PS5 ofrece «Traer de PlayStation» y al traerlos salen las pestañas", async ({ page }) => {
  const hades = createGame({ title: "Hades", steamAppId: 1145360 });
  await seed(page, {
    ...emptyLibrary(),
    games: [hades],
    copies: [createCopy(hades.id, { platform: "PC", format: "digital", store: "Steam" }), createCopy(hades.id, { platform: "PS5", format: "digital" })],
    achievements: [set(hades.id, "steam", 3, 1)],
    settings: { steamId: STEAM_ID },
  });
  await fakePsnTitles(page);
  await openApp(page, `/juego/${hades.id}`);
  await logros(page).getByRole("button", { name: "Traer de PlayStation" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Se abre la pestaña de lo traído, con el foco en su «Mirar ahora».
  await expect(logros(page).getByRole("tab", { name: "PlayStation 2 / 2 ★" })).toHaveAttribute("aria-selected", "true");
  await expect(logros(page).getByRole("tab", { name: "Steam 1 / 3" })).toBeVisible();
  await expect(logros(page).getByRole("tabpanel").getByRole("button", { name: "Mirar ahora" })).toBeFocused();
  await expect.poll(async () => (await stored(page)).achievements.map((a) => achievementPlatform(a)).sort()).toEqual(["playstation", "steam"]);
});

test("un Steam vacío no tapa «Traer de PlayStation»", async ({ page }) => {
  const hades = createGame({ title: "Hades", steamAppId: 1145360 });
  await seed(page, {
    ...emptyLibrary(),
    games: [hades],
    copies: [createCopy(hades.id, { platform: "PC", format: "digital", store: "Steam" }), createCopy(hades.id, { platform: "PS5", format: "digital" })],
    achievements: [set(hades.id, "steam", 0, 0)],
    settings: { steamId: STEAM_ID },
  });
  await openApp(page, `/juego/${hades.id}`);
  await expect(logros(page).getByRole("button", { name: "Traer de PlayStation" })).toBeVisible();
  await expect(logros(page).getByRole("tablist")).toHaveCount(0);
});

test("solo trofeos y copia de PC por elegir en Steam: sale «Elegir en Steam»", async ({ page }) => {
  const hades = createGame({ title: "Hades" });
  await seed(page, {
    ...emptyLibrary(),
    games: [hades],
    copies: [createCopy(hades.id, { platform: "PC", format: "digital", store: "Steam" }), createCopy(hades.id, { platform: "PS5", format: "digital" })],
    achievements: [set(hades.id, "playstation", 20, 10)],
    settings: { steamId: STEAM_ID },
  });
  await page.evaluate((id) => localStorage.setItem("ludoteca:logros-por-elegir", JSON.stringify([id])), hades.id);
  await openApp(page, `/juego/${hades.id}`);
  await expect(logros(page)).toContainText("10 de 20");
  await expect(logros(page).getByRole("button", { name: "Elegir en Steam" })).toBeVisible();
  await expect(logros(page).getByRole("tablist")).toHaveCount(0);
});

test("traer trofeos sobre logros a mano deja un solo conjunto, el de PlayStation, y «Deshacer» devuelve los de a mano", async ({ page }) => {
  const hades = createGame({ title: "Hades" });
  const manual = set(hades.id, "mano", 2, 1);
  await seed(page, {
    ...emptyLibrary(),
    games: [hades],
    copies: [createCopy(hades.id, { platform: "PS5", format: "digital" })],
    achievements: [manual],
  });
  await fakePsnTitles(page);
  await openApp(page, `/juego/${hades.id}`);
  await logros(page).getByRole("button", { name: "Traer de PlayStation" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Traer de PlayStation" }).click();
  await expect.poll(async () => (await stored(page)).achievements.map((a) => achievementPlatform(a))).toEqual(["playstation"]);
  await expect(logros(page).getByRole("tablist")).toHaveCount(0);

  // «Deshacer» devuelve los que había apuntado a mano, tal cual.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(async () => (await stored(page)).achievements).toEqual([manual]);
  await expect(logros(page)).toContainText("1 de 2");
});

test("la página de Logros saca una fila por plataforma y lleva a su pestaña", async ({ page }) => {
  const hades = createGame({ title: "Hades", steamAppId: 1145360 });
  const celeste = createGame({ title: "Celeste", steamAppId: 504230 });
  await seed(page, {
    ...emptyLibrary(),
    games: [hades, celeste],
    achievements: [set(hades.id, "steam", 49, 30), set(hades.id, "playstation", 49, 49), set(celeste.id, "steam", 10, 5)],
  });
  await openApp(page, "/logros");
  const list = page.getByRole("list", { name: "Tus juegos con logros" });
  const steam = list.getByRole("link", { name: /^Hades · Steam/ });
  const psn = list.getByRole("link", { name: /^Hades · PlayStation/ });
  await expect(steam).toContainText("61 %");
  await expect(psn).toContainText("100 %");
  await expect(psn).toHaveAttribute("href", new RegExp(`/juego/${hades.id}\\?logros=playstation`));
  await expect(list.getByRole("link", { name: /^Celeste/ })).not.toContainText(" · Steam");
  await expect(list.getByRole("link", { name: /^Celeste/ })).toHaveAttribute("href", `/juego/${celeste.id}`);
});

test("achievementsOfYear suma los dos conjuntos y nombra el juego una vez con sus plataformas", () => {
  const hades = createGame({ title: "Hades" });
  const celeste = createGame({ title: "Celeste" });
  const late = "2026-12-12T10:00:00.000Z";
  const psnDone = { ...set(hades.id, "playstation", 2, 2), items: [item("p0"), item("p1", late)] };
  const steamDone = set(hades.id, "steam", 3, 3);
  const steamHalf = set(hades.id, "steam", 3, 1);
  const celesteDone = set(celeste.id, "steam", 2, 2);

  const both = achievementsOfYear([steamDone, psnDone, celesteDone], [hades, celeste], 2026);
  expect(both.count).toBe(7);
  expect(both.completed).toEqual([
    { gameId: celeste.id, title: "Celeste", date: stamp },
    { gameId: hades.id, title: "Hades (Steam y PlayStation)", date: late },
  ]);

  // «a mano», en minúscula dentro de la frase.
  const manoDone = set(celeste.id, "mano", 1, 1);
  expect(achievementsOfYear([celesteDone, manoDone], [celeste], 2026).completed[0].title).toBe("Celeste (Steam y a mano)");

  const onlyPsn = achievementsOfYear([steamHalf, psnDone], [hades], 2026);
  expect(onlyPsn.count).toBe(3);
  expect(onlyPsn.completed).toEqual([{ gameId: hades.id, title: "Hades (PlayStation)", date: late }]);
});

test("achievementTotals cuenta cada conjunto al 100 %", () => {
  const hades = createGame({ title: "Hades" });
  expect(achievementTotals([set(hades.id, "steam", 3, 3), set(hades.id, "playstation", 2, 2)]).complete).toBe(2);
});

/** Un Supabase de mentira que apunta lo que se le pide: borrados con sus filtros y upserts con sus ids y su `onConflict`. */
function fakeDb() {
  const calls: unknown[] = [];
  const done = { error: null };
  const from = (table: string) => ({
    upsert: (rows: { id: string }[], opts: { onConflict: string }) => {
      calls.push(["upsert", table, rows.map((r) => r.id), opts.onConflict]);
      return Promise.resolve(done);
    },
    delete: () => {
      const filters: string[] = [];
      const q = {
        eq: (c: string, v: string) => (filters.push(`${c}=${v}`), q),
        neq: (c: string, v: string) => (filters.push(`${c}!=${v}`), q),
        in: (c: string, v: string[]) => (filters.push(`${c} in ${v.join(",")}`), q),
        then: (ok: (r: typeof done) => unknown, ko?: (e: unknown) => unknown) => {
          calls.push(["delete", table, filters]);
          return Promise.resolve(done).then(ok, ko);
        },
      };
      return q;
    },
  });
  return { calls, db: { from } as unknown as SupabaseClient };
}

test("en Supabase, un conjunto que cambia de plataforma se actualiza en su sitio, sin borrarlo antes", async () => {
  const hades = createGame({ title: "Hades" });
  const moved = set(hades.id, "playstation", 2, 2, "fijo");
  const steam = set(hades.id, "steam", 3, 1, "otro");
  const { calls, db } = fakeDb();
  await new SupabaseRepository(db).save({ achievements: [moved, steam], achievementsMoved: [moved.id] });
  expect(calls).toEqual([
    // Si otro conjunto ya era de PlayStation en este juego, sobra: el que llega lo sustituye.
    ["delete", "achievements", [`game_id=${hades.id}`, "platform=playstation", "id!=fijo"]],
    ["upsert", "achievements", ["fijo"], "id"],
    ["upsert", "achievements", ["otro"], "game_id,platform"],
  ]);
});

test("en Supabase, dos conjuntos de un juego van y vuelven por la copia de filas", () => {
  const hades = createGame({ title: "Hades" });
  const lib = { ...emptyLibrary(), games: [hades], achievements: [set(hades.id, "steam", 3, 1), set(hades.id, "playstation", 2, 2)] };
  expect(libraryFromRows(libraryToRows(lib)).achievements).toEqual(lib.achievements);
});

test("una copia de seguridad pisa el conjunto de su plataforma, no el que ahora es de otra con el mismo id", () => {
  const hades = createGame({ title: "Hades" });
  const manual = set(hades.id, "mano", 2, 1, "fijo");
  const parsed = parseBackup(JSON.stringify(createBackup({ ...emptyLibrary(), games: [hades], achievements: [manual] })));
  if (!parsed.ok) throw new Error(parsed.errors.join(", "));
  // Desde la copia, ese conjunto pasó a ser de PlayStation (mismo id).
  const now = { ...emptyLibrary(), games: [hades], achievements: [set(hades.id, "playstation", 2, 2, "fijo")] };
  const [back] = resolveImport(planImport(now, parsed.backup), {}).achievements;
  expect(back.id).not.toBe("fijo");
  expect({ ...back, id: "fijo", updatedAt: stamp }).toEqual(manual);
  // Si sigue siendo de la misma plataforma, lo pisa con su mismo id.
  const same = { ...emptyLibrary(), games: [hades], achievements: [{ ...manual, unlocked: 0 }] };
  expect(resolveImport(planImport(same, parsed.backup), {}).achievements).toEqual([manual]);
});

test("los guardados de logros van de uno en uno: el segundo espera a que acabe el primero", async () => {
  const queue = oneAtATime();
  const log: string[] = [];
  let release!: () => void;
  const first = queue(async () => {
    log.push("empieza 1");
    await new Promise<void>((r) => (release = r));
    log.push("acaba 1");
  });
  const second = queue(async () => {
    log.push("empieza 2");
  });
  await new Promise((r) => setTimeout(r, 10));
  expect(log).toEqual(["empieza 1"]);
  release();
  await Promise.all([first, second]);
  expect(log).toEqual(["empieza 1", "acaba 1", "empieza 2"]);
  // Un fallo no para la cola.
  await queue(() => Promise.reject(new Error("falla"))).catch(() => {});
  await queue(async () => void log.push("sigue"));
  expect(log.at(-1)).toBe("sigue");
});
