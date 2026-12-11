import { type Page, expect, test } from "@playwright/test";
import { isManual } from "../../src/lib/achievements";
import { type Achievement, type GameAchievements, type Library, createCopy, createGame, emptyLibrary } from "../../src/lib/model";
import { libraryFromRows, libraryToRows } from "../../src/lib/repo/supabase";
import { type PsnTitle, hasTrophies, mergeTrophies, npssoRejected, pickPsn, psnPlatformLabel, rankPsn, toPsnTitle, trophySummary } from "../../src/lib/trophies";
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

type Trophies = { total: number; unlocked: number; items: Achievement[] };

/** PlayStation, simulado: tu lista de juegos con trofeos y los trofeos de cada uno (o un fallo). */
async function fakePsn(
  page: Page,
  opts: { titles?: PsnTitle[]; trophies?: Record<string, Trophies>; fail?: "caducado" | "falla"; failLinks?: string[]; hold?: Record<string, Promise<void>> } = {},
) {
  const asked = { juegos: 0, trofeos: [] as string[] };
  const failure = (fail = opts.fail) =>
    fail === "caducado"
      ? { ok: false, reason: "caducado", message: "El código de PlayStation ha caducado. Saca uno nuevo (entra en playstation.com y abre ca.account.sony.com/api/v1/ssocookie) y cámbialo en Vercel, en PSN_NPSSO." }
      : { ok: false, reason: "falla", message: "PlayStation no responde ahora; prueba en un rato." };
  await page.route("**/api/trofeos/juegos", (route) => {
    asked.juegos++;
    return route.fulfill({ json: opts.fail ? failure() : { ok: true, titles: opts.titles ?? [] } });
  });
  await page.route("**/api/trofeos", async (route) => {
    const { link } = route.request().postDataJSON() as { link: string };
    asked.trofeos.push(link);
    // Una respuesta que PlayStation tarda en dar: llega cuando la prueba la suelta.
    if (opts.hold?.[link]) await opts.hold[link];
    if (opts.fail || opts.failLinks?.includes(link)) return route.fulfill({ json: failure(opts.fail ?? "falla") });
    return route.fulfill({ json: { ok: true, ...(opts.trophies?.[link] ?? { total: 0, unlocked: 0, items: [] }) } });
  });
  return asked;
}

const WOLVERINE = "NPWR11111_00:trophy2";
const wolverineTrophies = (): Trophies => {
  const items = wolverine().achievements.items;
  return { total: items.length, unlocked: items.filter((i) => i.unlockedAt).length, items };
};
const logros = (page: Page) => page.getByRole("region", { name: "Logros" });

test("con un solo juego del mismo título, se enlaza solo y se traen sus trofeos", async ({ page }) => {
  const { game, copy } = wolverine();
  await seed(page, { ...emptyLibrary(), games: [game], copies: [copy] });
  const asked = await fakePsn(page, { titles: [title("Marvel's Wolverine", "PS5", WOLVERINE), title("Astro Bot")], trophies: { [WOLVERINE]: wolverineTrophies() } });
  await openApp(page, `/juego/${game.id}`);
  await expect(logros(page)).toContainText("Trae sus trofeos de PlayStation, o apúntalos tú a mano.");
  await logros(page).getByRole("button", { name: "Traer de PlayStation" }).click();
  await expect(logros(page)).toContainText("2 de 4 · 50 %");
  await expect(logros(page)).toContainText("De PlayStation · mirados hace un momento");
  expect(asked.trofeos).toEqual([WOLVERINE]);
  await expect.poll(async () => (await stored(page)).achievements.map((a) => [a.psnId, a.steamAppId, a.total])).toEqual([[WOLVERINE, null, 4]]);
});

test("con varios, se elige en la hoja; el filtro y el pie están", async ({ page }) => {
  const game = createGame({ title: "Spider-Man" });
  await seed(page, { ...emptyLibrary(), games: [game], copies: [createCopy(game.id, { platform: "PS4", format: "fisico" })] });
  const miles = "NPWR22222_00:trophy";
  await fakePsn(page, {
    titles: [title("Astro Bot"), title("Marvel's Spider-Man 2", "PS5", "NPWR33333_00:trophy2"), title("Marvel's Spider-Man: Miles Morales", "PS4", miles)],
    trophies: { [miles]: wolverineTrophies() },
  });
  await openApp(page, `/juego/${game.id}`);
  await logros(page).getByRole("button", { name: "Traer de PlayStation" }).click();
  const sheet = page.getByRole("dialog", { name: "¿Cuál es «Spider-Man»?" });
  await expect(sheet).toContainText("Solo salen los juegos que ya has empezado: PlayStation no enseña los trofeos de uno que nunca has abierto.");
  const options = sheet.getByRole("listitem");
  await expect(options).toHaveText([/Marvel's Spider-Man 2.*PS5 · 12 de 42/, /Miles Morales.*PS4 · 12 de 42/, /Astro Bot/]);
  await sheet.getByLabel("Filtrar").fill("astro");
  await expect(options).toHaveText([/Astro Bot/]);
  await sheet.getByLabel("Filtrar").fill("");
  await sheet.getByRole("button", { name: /Miles Morales/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(logros(page)).toContainText("2 de 4 · 50 %");
  await expect.poll(async () => (await stored(page)).achievements.map((a) => a.psnId)).toEqual([miles]);
});

test("si ya hay logros a mano, pide confirmación antes de cambiarlos", async ({ page }) => {
  const { game, copy } = wolverine();
  const byHand = rec({ gameId: game.id, items: [trophy("mano-1", undefined, null, stamp), trophy("mano-2", undefined, null)], total: 2, unlocked: 1 });
  await seed(page, { ...emptyLibrary(), games: [game], copies: [copy], achievements: [byHand] });
  await fakePsn(page, { titles: [title("Marvel's Wolverine", "PS5", WOLVERINE)], trophies: { [WOLVERINE]: wolverineTrophies() } });
  await openApp(page, `/juego/${game.id}`);
  await logros(page).getByRole("button", { name: "Traer de PlayStation" }).click();
  const confirm = page.getByRole("dialog", { name: "¿Cambiar por los de PlayStation?" });
  await expect(confirm).toContainText("Tienes 2 logros apuntados a mano. Los de PlayStation los sustituyen.");
  await confirm.getByRole("button", { name: "Cancelar" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(logros(page)).toContainText("1 de 2 · 50 %");
  await logros(page).getByRole("button", { name: "Traer de PlayStation" }).click();
  await confirm.getByRole("button", { name: "Traer de PlayStation" }).click();
  await expect(logros(page)).toContainText("2 de 4 · 50 %");
  await expect.poll(async () => (await stored(page)).achievements.map((a) => [a.id, a.psnId])).toEqual([[byHand.id, WOLVERINE]]);
});

test("«Elegir otro» cambia el juego enlazado y «Mirar ahora» vuelve a traerlos", async ({ page }) => {
  const w = wolverine();
  const linked = { ...w.achievements, psnId: WOLVERINE, checkedAt: "2026-12-01T10:00:00.000Z" };
  await seed(page, { ...emptyLibrary(), games: [w.game], copies: [w.copy], achievements: [linked] });
  const other = "NPWR44444_00:trophy";
  const newer = { ...wolverineTrophies(), unlocked: 3, items: wolverineTrophies().items.map((i) => ({ ...i, unlockedAt: i.unlockedAt ?? (i.api === "3" ? stamp : null) })) };
  const asked = await fakePsn(page, {
    titles: [title("Marvel's Wolverine", "PS5", WOLVERINE), title("Marvel's Wolverine", "PS4", other)],
    trophies: { [WOLVERINE]: newer, [other]: { total: 1, unlocked: 0, items: [trophy("9", "oro", 10)] } },
  });
  await openApp(page, `/juego/${w.game.id}`);
  await logros(page).getByRole("button", { name: "Mirar ahora" }).click();
  await expect(logros(page)).toContainText("3 de 4 · 75 %");
  await logros(page).getByRole("button", { name: "Elegir otro" }).click();
  const sheet = page.getByRole("dialog", { name: "¿Cuál es «Marvel's Wolverine»?" });
  await sheet.getByRole("button", { name: /PS4/ }).click();
  await expect(logros(page)).toContainText("0 de 1 · 0 %");
  expect(asked.trofeos).toEqual([WOLVERINE, other]);
  await expect.poll(async () => (await stored(page)).achievements.map((a) => a.psnId)).toEqual([other]);
});

test("si el código ha caducado, lo guardado se queda y sale el aviso", async ({ page }) => {
  const w = wolverine();
  await seed(page, { ...emptyLibrary(), games: [w.game], copies: [w.copy], achievements: [{ ...w.achievements, psnId: WOLVERINE }] });
  await fakePsn(page, { fail: "caducado" });
  await openApp(page, `/juego/${w.game.id}`);
  await logros(page).getByRole("button", { name: "Mirar ahora" }).click();
  await expect(logros(page).getByRole("alert")).toHaveText(
    "El código de PlayStation ha caducado. Saca uno nuevo (entra en playstation.com y abre ca.account.sony.com/api/v1/ssocookie) y cámbialo en Vercel, en PSN_NPSSO.",
  );
  await expect(logros(page)).toContainText("2 de 4 · 50 %");
  expect((await stored(page)).achievements[0].items).toHaveLength(4);
});

test("sin código o sin respuesta, «Traer de PlayStation» lo dice y no cambia nada", async ({ page }) => {
  const { game, copy } = wolverine();
  await seed(page, { ...emptyLibrary(), games: [game], copies: [copy] });
  await fakePsn(page, { fail: "falla" });
  await openApp(page, `/juego/${game.id}`);
  await logros(page).getByRole("button", { name: "Traer de PlayStation" }).click();
  await expect(logros(page).getByRole("alert")).toHaveText("PlayStation no responde ahora; prueba en un rato.");
  expect((await stored(page)).achievements).toEqual([]);
});

test("un juego de PC enlazado con Steam y con copia de PS5 sigue con Steam y ofrece traer también los de PlayStation", async ({ page }) => {
  const hades = createGame({ title: "Hades", steamAppId: 1145360 });
  const steam = rec({ gameId: hades.id, steamAppId: 1145360 });
  await seed(page, {
    ...emptyLibrary(),
    games: [hades],
    copies: [createCopy(hades.id, { platform: "PC", format: "digital" }), createCopy(hades.id, { platform: "PS5", format: "digital" })],
    achievements: [steam],
    settings: { steamId: "76561197960287930" },
  });
  await openApp(page, `/juego/${hades.id}`);
  await expect(logros(page)).toContainText("1 de 1 · 100 %");
  await expect(logros(page).getByRole("button", { name: "Traer de PlayStation" })).toBeVisible();
});

test("un juego de PC sin enlazar y con copia de PS5 ofrece los dos caminos; uno de PSP, ninguno de PlayStation", async ({ page }) => {
  const tunic = createGame({ title: "Tunic" });
  const psp = createGame({ title: "Patapon" });
  await seed(page, {
    ...emptyLibrary(),
    games: [tunic, psp],
    copies: [createCopy(tunic.id, { platform: "PC", format: "digital" }), createCopy(tunic.id, { platform: "PS5", format: "digital" }), createCopy(psp.id, { platform: "PSP", format: "fisico" })],
  });
  await openApp(page, `/juego/${tunic.id}`);
  await expect(logros(page).getByRole("link", { name: "Ir a Ajustes" })).toBeVisible();
  await expect(logros(page).getByRole("button", { name: "Traer de PlayStation" })).toBeVisible();
  await openApp(page, `/juego/${psp.id}`);
  await expect(logros(page).getByRole("button", { name: "Añadir logro" })).toBeVisible();
  await expect(logros(page).getByRole("button", { name: "Traer de PlayStation" })).toHaveCount(0);
});

/** Una biblioteca con dos juegos enlazados con PlayStation, mirados el 1 de diciembre, y el repaso «aún sin hacer hoy». */
async function seedLinked(page: Page) {
  const w = wolverine();
  const astro = createGame({ title: "Astro Bot" });
  const astroLink = "NPWR55555_00:trophy2";
  const old = "2026-12-01T10:00:00.000Z";
  const astroRec = rec({ gameId: astro.id, psnId: astroLink, checkedAt: old });
  await seed(page, {
    ...emptyLibrary(),
    games: [w.game, astro],
    copies: [w.copy, createCopy(astro.id, { platform: "PS5", format: "fisico" })],
    achievements: [{ ...w.achievements, psnId: WOLVERINE, checkedAt: old }, astroRec],
  });
  await page.evaluate(() => localStorage.removeItem("ludoteca:trofeos-mirados"));
  return { w, astro, astroLink };
}

test("al abrir la app, solo se vuelven a traer los juegos que han cambiado en PlayStation", async ({ page }) => {
  const { w, astroLink } = await seedLinked(page);
  const changed = { ...title("Marvel's Wolverine", "PS5", WOLVERINE), updatedAt: "2026-12-10T22:00:00.000Z" };
  const still = { ...title("Astro Bot", "PS5", astroLink), updatedAt: "2026-11-20T10:00:00.000Z" };
  const newer = { ...wolverineTrophies(), unlocked: 3, items: wolverineTrophies().items.map((i) => (i.api === "0" ? { ...i, unlockedAt: stamp } : i)) };
  const asked = await fakePsn(page, { titles: [changed, still], trophies: { [WOLVERINE]: newer } });
  await openApp(page, "/");
  await expect.poll(async () => (await stored(page)).achievements.find((a) => a.gameId === w.game.id)?.unlocked).toBe(3);
  expect(asked.juegos).toBe(1);
  expect(asked.trofeos).toEqual([WOLVERINE]);
});

test("el repaso no se repite el mismo día", async ({ page }) => {
  await seedLinked(page);
  await page.evaluate(() => localStorage.setItem("ludoteca:trofeos-mirados", JSON.stringify(new Date().toISOString())));
  const asked = await fakePsn(page, { titles: [] });
  await openApp(page, "/");
  await page.waitForTimeout(1500);
  expect(asked.juegos).toBe(0);
});

test("sin juegos enlazados con PlayStation, no se pregunta nada", async ({ page }) => {
  const { game, copy } = wolverine();
  await seed(page, { ...emptyLibrary(), games: [game], copies: [copy] });
  await page.evaluate(() => localStorage.removeItem("ludoteca:trofeos-mirados"));
  const asked = await fakePsn(page, { titles: [title("Marvel's Wolverine", "PS5", WOLVERINE)] });
  await openApp(page, "/");
  await page.waitForTimeout(1500);
  expect(asked.juegos).toBe(0);
  expect((await stored(page)).achievements).toEqual([]);
});

test("si el repaso falla, lo guardado se queda y la ficha lo avisa", async ({ page }) => {
  const { w } = await seedLinked(page);
  const asked = await fakePsn(page, { fail: "caducado" });
  await openApp(page, `/juego/${w.game.id}`);
  await expect(logros(page).getByRole("alert")).toContainText("El código de PlayStation ha caducado.");
  expect(asked.juegos).toBe(1);
  await expect(logros(page)).toContainText("2 de 4 · 50 %");
  expect(await page.evaluate(() => localStorage.getItem("ludoteca:trofeos-mirados"))).not.toBeNull();
});

test("un aviso viejo de PlayStation se borra cuando el repaso vuelve a ir bien, aunque no haya nada que traer", async ({ page }) => {
  const { w, astroLink } = await seedLinked(page);
  await page.evaluate(() => localStorage.setItem("ludoteca:trofeos-error", "El código de PlayStation ha caducado."));
  const still = (name: string, link: string) => ({ ...title(name, "PS5", link), updatedAt: "2026-11-20T10:00:00.000Z" });
  const asked = await fakePsn(page, { titles: [still("Marvel's Wolverine", WOLVERINE), still("Astro Bot", astroLink)] });
  await openApp(page, `/juego/${w.game.id}`);
  await expect.poll(() => asked.juegos).toBe(1);
  await expect(logros(page).getByRole("alert")).toHaveCount(0);
  expect(asked.trofeos).toEqual([]);
});

test("sin perfil de Steam, un juego de PC con logros de Steam y copia de PS5 pide el perfil y ofrece traer los de PlayStation", async ({ page }) => {
  const hades = createGame({ title: "Hades", steamAppId: 1145360 });
  await seed(page, {
    ...emptyLibrary(),
    games: [hades],
    copies: [createCopy(hades.id, { platform: "PC", format: "digital" }), createCopy(hades.id, { platform: "PS5", format: "digital" })],
    achievements: [rec({ gameId: hades.id, steamAppId: 1145360 })],
  });
  await openApp(page, `/juego/${hades.id}`);
  await expect(logros(page).getByRole("link", { name: "Ir a Ajustes" })).toBeVisible();
  await expect(logros(page).getByRole("button", { name: "Traer de PlayStation" })).toBeVisible();
});

test("solo cuenta como caducado cuando PlayStation rechaza el código, no cuando falla la conexión", () => {
  expect(npssoRejected(new Error("There was a problem retrieving your PSN access code. Is your NPSSO code valid?"))).toBe(true);
  expect(npssoRejected(new TypeError("fetch failed"))).toBe(false);
  expect(npssoRejected("algo")).toBe(false);
});

test("las plataformas de PlayStation se leen aunque vengan juntas o como «PSVITA»", () => {
  expect(psnPlatformLabel("PS3,PSVITA")).toBe("PS3 / PS Vita");
  expect(psnPlatformLabel("PSVITA")).toBe("PS Vita");
  expect(psnPlatformLabel("PS5")).toBe("PS5");
  const vita = title("Gravity Rush", "PSVITA");
  expect(pickPsn("Gravity Rush", [vita, title("Gravity Rush", "PS4")], ["PS Vita"])).toEqual(vita);
  const cross = title("Sly Cooper", "PS3,PSVITA");
  expect(pickPsn("Sly Cooper", [cross, title("Sly Cooper", "PS4")], ["PS Vita"])).toEqual(cross);
  // Un juego de PS VR2 tiene sus trofeos en PS5; uno de PS VR, en PS4.
  const vr2 = title("Horizon Call of the Mountain", "PS5");
  expect(pickPsn("Horizon Call of the Mountain", [vr2, title("Horizon Call of the Mountain", "PS4")], ["PS VR2"])).toEqual(vr2);
});

test("en la hoja, la plataforma sale con su nombre de siempre", async ({ page }) => {
  const game = createGame({ title: "Sly Cooper" });
  await seed(page, { ...emptyLibrary(), games: [game], copies: [createCopy(game.id, { platform: "PS Vita", format: "fisico" }), createCopy(game.id, { platform: "PS3", format: "fisico" })] });
  await fakePsn(page, { titles: [title("Sly Cooper", "PS3,PSVITA", "NPWR66666_00:trophy"), title("Sly Cooper", "PSVITA", "NPWR77777_00:trophy")] });
  await openApp(page, `/juego/${game.id}`);
  await logros(page).getByRole("button", { name: "Traer de PlayStation" }).click();
  const sheet = page.getByRole("dialog", { name: "¿Cuál es «Sly Cooper»?" });
  await expect(sheet.getByRole("listitem")).toHaveText([/PS3 \/ PS Vita · 12 de 42/, /PS Vita · 12 de 42/]);
});

test("si un juego falla en el repaso, los demás se repasan igual y la ficha avisa", async ({ page }) => {
  const { w, astro, astroLink } = await seedLinked(page);
  const changed = (name: string, link: string) => ({ ...title(name, "PS5", link), updatedAt: "2026-12-10T22:00:00.000Z" });
  const newer = { total: 1, unlocked: 1, items: [trophy("9", "oro", 10, stamp)] };
  const asked = await fakePsn(page, { titles: [changed("Marvel's Wolverine", WOLVERINE), changed("Astro Bot", astroLink)], trophies: { [astroLink]: newer }, failLinks: [WOLVERINE] });
  await openApp(page, `/juego/${w.game.id}`);
  await expect.poll(async () => (await stored(page)).achievements.find((a) => a.gameId === astro.id)?.items.map((i) => i.api)).toEqual(["9"]);
  expect(asked.trofeos.sort()).toEqual([WOLVERINE, astroLink].sort());
  await expect(logros(page).getByRole("alert")).toHaveText("PlayStation no responde ahora; prueba en un rato.");
  await expect(logros(page)).toContainText("2 de 4 · 50 %");
});

test("si eliges otro juego mientras el repaso trae el anterior, se queda el que elegiste", async ({ page }) => {
  const { w } = await seedLinked(page);
  const other = "NPWR88888_00:trophy";
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  const asked = await fakePsn(page, {
    titles: [{ ...title("Marvel's Wolverine", "PS5", WOLVERINE), updatedAt: "2026-12-10T22:00:00.000Z" }, title("Marvel's Wolverine", "PS4", other)],
    trophies: { [WOLVERINE]: wolverineTrophies(), [other]: { total: 1, unlocked: 0, items: [trophy("9", "oro", 10)] } },
    hold: { [WOLVERINE]: held },
  });
  await openApp(page, `/juego/${w.game.id}`);
  await expect.poll(() => asked.trofeos).toEqual([WOLVERINE]);
  await logros(page).getByRole("button", { name: "Elegir otro" }).click();
  await page.getByRole("dialog", { name: "¿Cuál es «Marvel's Wolverine»?" }).getByRole("button", { name: /PS4/ }).click();
  await expect(logros(page)).toContainText("0 de 1 · 0 %");
  release();
  await page.waitForTimeout(1000);
  await expect(logros(page)).toContainText("0 de 1 · 0 %");
  expect((await stored(page)).achievements.find((a) => a.gameId === w.game.id)?.psnId).toBe(other);
});

test("tras elegir en la hoja, el foco va a «Mirar ahora»; tras «Elegir otro», vuelve a «Elegir otro»", async ({ page }) => {
  const game = createGame({ title: "Spider-Man" });
  await seed(page, { ...emptyLibrary(), games: [game], copies: [createCopy(game.id, { platform: "PS4", format: "fisico" })] });
  const miles = "NPWR22222_00:trophy";
  const two = "NPWR33333_00:trophy2";
  await fakePsn(page, {
    titles: [title("Marvel's Spider-Man 2", "PS5", two), title("Marvel's Spider-Man: Miles Morales", "PS4", miles)],
    trophies: { [miles]: wolverineTrophies(), [two]: wolverineTrophies() },
  });
  await openApp(page, `/juego/${game.id}`);
  await logros(page).getByRole("button", { name: "Traer de PlayStation" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Miles Morales/ }).click();
  await expect(logros(page).getByRole("button", { name: "Mirar ahora" })).toBeFocused();
  await logros(page).getByRole("button", { name: "Elegir otro" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Spider-Man 2/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(logros(page).getByRole("button", { name: "Elegir otro" })).toBeFocused();
});
