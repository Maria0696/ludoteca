import { type Page, expect, test } from "@playwright/test";
import { gamesFromReleaseRows, upcomingFrom } from "../../src/lib/igdb-maps";
import { type WishItem, createCopy, createGame } from "../../src/lib/model";
import { parseSteamSummary } from "../../src/lib/store-prices";
import { type UpcomingGame, byDay, monthCells, monthsOf, releasesOf, wishFor, yourPlatforms } from "../../src/lib/releases";

/* Lanzamientos: lo que sale en los próximos meses en tus plataformas, con el mes de mapa y la agenda al lado. */

const stamp = "2026-11-27T10:00:00.000Z";
const wish = (patch: Partial<WishItem> = {}): WishItem => ({
  id: crypto.randomUUID(),
  title: "Hades II",
  coverUrl: null,
  igdbId: null,
  platform: "Switch",
  priority: "media",
  targetPrice: null,
  notes: null,
  genres: [],
  prices: [],
  createdAt: stamp,
  updatedAt: stamp,
  ...patch,
});
const game = (patch: Partial<UpcomingGame> & Pick<UpcomingGame, "igdbId" | "title" | "launches">): UpcomingGame => ({
  coverUrl: null,
  hypes: 20,
  expansion: false,
  ...patch,
});
const at = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 1000;
const today = "2026-12-06";

test("de IGDB: cuándo sale en cada plataforma tuya que aún no ha salido; sin ninguna, nada", () => {
  const shown = new Set(["PC", "PS5", "Switch 2"]);
  const g = {
    id: 7,
    name: "Attack on Titan 3",
    hypes: 17,
    game_type: 0,
    cover: { image_id: "abc" },
    release_dates: [
      { date: at("2026-12-07"), date_format: { format: "YYYYMMMMDD" }, platform: { abbreviation: "PC", name: "PC (Microsoft Windows)" } },
      { date: at("2026-12-07"), date_format: { format: "YYYYMMMMDD" }, platform: { abbreviation: "PS5", name: "PlayStation 5" } },
      { date: at("2026-12-10"), date_format: { format: "YYYYMMMMDD" }, platform: { abbreviation: "Switch 2", name: "Nintendo Switch 2" } },
      // Ya salió en PS4, que además no se mira.
      { date: at("2025-03-01"), date_format: { format: "YYYYMMMMDD" }, platform: { abbreviation: "PS4", name: "PlayStation 4" } },
    ],
  };
  expect(upcomingFrom(g, shown, today)).toEqual({
    igdbId: 7,
    title: "Attack on Titan 3",
    coverUrl: "https://images.igdb.com/igdb/image/upload/t_cover_big/abc.jpg",
    hypes: 17,
    expansion: false,
    launches: { PC: "2026-12-07", PS5: "2026-12-07", "Switch 2": "2026-12-10" },
  });
  // Un trimestre o un año sin terminar valen; un día pasado o «pendiente», no. Una expansión se dice.
  const rough = {
    id: 8,
    name: "Shadow of the Erdtree",
    game_type: 2,
    release_dates: [
      { y: 2026, date: at("2026-12-31"), date_format: { format: "YYYY" }, platform: { abbreviation: "Switch 2" } },
      { date: at("2026-12-01"), date_format: { format: "YYYYMMMMDD" }, platform: { abbreviation: "PC" } },
      { date_format: { format: "TBD" }, platform: { abbreviation: "PS5" } },
    ],
  };
  expect(upcomingFrom(rough, shown, today)).toMatchObject({ hypes: 0, expansion: true, coverUrl: null, launches: { "Switch 2": "2026" } });
  expect(upcomingFrom({ ...rough, release_dates: rough.release_dates.slice(1) }, shown, today)).toBeNull();
});

test("con «Todos», las fechas sueltas de IGDB se juntan por juego", () => {
  const goblin = { id: 7, name: "Goblin Must Clean", hypes: 0, game_type: 0 };
  const rows = [
    { date: at("2026-12-06"), date_format: { format: "YYYYMMMMDD" }, platform: { abbreviation: "PC" }, game: goblin },
    { date: at("2026-12-06"), date_format: { format: "YYYYMMMMDD" }, platform: { abbreviation: "Mac" }, game: goblin },
    { date: at("2026-12-09"), date_format: { format: "YYYYMMMMDD" }, platform: { abbreviation: "Switch" }, game: { id: 8, name: "Denpa" } },
    // Sin juego, no vale.
    { date: at("2026-12-09"), platform: { abbreviation: "PC" } },
  ];
  const games = gamesFromReleaseRows(rows);
  expect(games.map((g) => `${g.name}: ${g.release_dates?.length}`)).toEqual(["Goblin Must Clean: 2", "Denpa: 1"]);
  expect(upcomingFrom(games[0], new Set(["PC", "Switch"]), today)?.launches).toEqual({ PC: "2026-12-06" });
});

test("las salidas: una por fecha y plataformas; los más esperados y tus deseos, o todos; solo tus deseos", () => {
  const games = [
    game({ igdbId: 1, title: "Attack on Titan 3", hypes: 17, launches: { PC: "2026-12-07", PS5: "2026-12-07", "Switch 2": "2026-12-10" } }),
    game({ igdbId: 2, title: "Poco seguido", hypes: 6, launches: { PC: "2026-12-07" } }),
    game({ igdbId: 3, title: "Silver Palace", hypes: 144, launches: { PS5: "2026-12-07" } }),
    game({ igdbId: 4, title: "God of War Laufey", hypes: 8, launches: { PS5: "2027-05-20", PC: "2027" } }),
    game({ igdbId: 5, title: "Solo en Quest", hypes: 90, launches: { "Meta Quest": "2026-12-20" } }),
  ];
  const wishlist = [wish({ title: "God of War Laufey", igdbId: 4, platform: "PS5" })];
  const base = { platforms: ["PC", "PS5", "Switch 2"], all: false, onlyWishes: false, wishlist, today };
  const line = (r: ReturnType<typeof releasesOf>[number]) => `${r.launch} ${r.game.title} [${r.platforms.join(",")}]${r.wish ? " ★" : ""}`;

  // El 7, primero el más seguido; Switch 2, otro día; el deseo sale aunque lo siga poca gente; el año, tras sus días.
  expect(releasesOf(games, base).map(line)).toEqual([
    "2026-12-07 Silver Palace [PS5]",
    "2026-12-07 Attack on Titan 3 [PC,PS5]",
    "2026-12-10 Attack on Titan 3 [Switch 2]",
    "2027-05-20 God of War Laufey [PS5] ★",
    "2027 God of War Laufey [PC] ★",
  ]);
  expect(releasesOf(games, { ...base, all: true }).map(line)).toContain("2026-12-07 Poco seguido [PC]");
  expect(releasesOf(games, { ...base, onlyWishes: true }).map(line)).toEqual(["2027-05-20 God of War Laufey [PS5] ★", "2027 God of War Laufey [PC] ★"]);
  expect(releasesOf(games, { ...base, platforms: ["Meta Quest"] }).map(line)).toEqual(["2026-12-20 Solo en Quest [Meta Quest]"]);
  // Lo de ayer ya no sale.
  expect(releasesOf(games, { ...base, today: "2026-12-08" }).map(line)[0]).toBe("2026-12-10 Attack on Titan 3 [Switch 2]");

  const days = byDay(releasesOf(games, base));
  expect(days.map(([d, list]) => `${d}: ${list.length}`)).toEqual(["2026-12-07: 2", "2026-12-10: 1", "2027-05-20: 1"]);
  expect(monthsOf(releasesOf(games, base), today)).toEqual(["2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05"]);
  expect(monthsOf([], today)).toEqual(["2026-12"]);
});

test("tus plataformas, por número de juegos; el deseo, por IGDB o por título; las casillas del mes, de lunes a domingo", () => {
  const copies = [...Array(3)].map(() => ({ platform: "PC" })).concat([{ platform: "switch" }, { platform: "PS5" }, { platform: "PS5" }, { platform: "GameCube" }]);
  expect(yourPlatforms(copies)).toEqual(["PC", "PS5", "Switch"]);

  const list = [wish({ title: "Hades II", igdbId: null }), wish({ title: "Otro nombre", igdbId: 9 })];
  expect(wishFor({ igdbId: 9, title: "Lo que sea" }, list)?.title).toBe("Otro nombre");
  expect(wishFor({ igdbId: 1, title: "HADES ii" }, list)?.title).toBe("Hades II");
  expect(wishFor({ igdbId: 1, title: "Hades" }, list)).toBeNull();

  // Diciembre de 2026 empieza en martes: un hueco, y sus 31 días.
  const cells = monthCells("2026-12");
  expect(cells.slice(0, 2)).toEqual([null, "2026-12-01"]);
  expect(cells).toHaveLength(32);
  expect(cells.at(-1)).toBe("2026-12-31");
});

async function withLibrary(page: Page, wishes: WishItem[], platforms: string[]) {
  await page.goto("/offline.html");
  await page.evaluate(() => localStorage.setItem("ludoteca:titulo-visto", new Intl.DateTimeFormat("sv-SE").format(new Date())));
  const g = createGame({ title: "Tunic" });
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
    {
      games: [g],
      copies: platforms.map((platform) => createCopy(g.id, { platform, format: "digital" })),
      wishlist: wishes,
      extras: [],
      wraps: [],
      format: 2,
    },
  );
}

/** Los deseos guardados en el navegador. */
const savedWishes = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<WishItem[]>((resolve) => {
        const open = indexedDB.open("ludoteca", 1);
        open.onsuccess = () => {
          const req = open.result.transaction("library", "readonly").objectStore("library").get("data");
          req.onsuccess = () => resolve(req.result.wishlist as WishItem[]);
        };
      }),
  );

const upcoming = [
  game({ igdbId: 1, title: "Attack on Titan 3", hypes: 17, launches: { PC: "2026-12-07", PS5: "2026-12-07", "Switch 2": "2026-12-10" } }),
  game({ igdbId: 2, title: "Poco seguido", hypes: 6, launches: { PC: "2026-12-14" } }),
  game({ igdbId: 3, title: "Silver Palace", hypes: 144, launches: { PS5: "2026-12-14" } }),
  game({ igdbId: 4, title: "Armatus", hypes: 30, launches: { PC: "2027-01-07" } }),
  game({ igdbId: 5, title: "Elden Ring: Shadow of the Erdtree", hypes: 63, expansion: true, launches: { "Switch 2": "2026" } }),
  game({ igdbId: 6, title: "God of War Laufey", hypes: 8, launches: { PS5: "2027-T2" } }),
];

const nobody = game({ igdbId: 7, title: "Goblin Must Clean", hypes: 0, launches: { PC: "2026-12-06" } });

test("Lanzamientos: el mes de mapa, la agenda del mes, tus deseos en oro, lo que no tiene día y añadir a deseos", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-06T10:00:00"));
  const asked: unknown[] = [];
  await page.route("**/api/catalogo/proximos", (route) => {
    const body = route.request().postDataJSON() as { all?: boolean };
    asked.push(body);
    // Con «Todos», también lo que no sigue nadie.
    return route.fulfill({ json: { ok: true, games: body.all ? [...upcoming, nobody] : upcoming } });
  });
  await withLibrary(page, [wish({ title: "God of War Laufey", igdbId: 6, platform: "PS5", launch: "2027-T2" })], ["PC", "PC", "PS5", "Switch 2", "Meta Quest"]);
  await page.goto("/lanzamientos");

  // Pide tus plataformas (y las de tus deseos) y tus deseos enlazados que aún no han salido.
  await expect.poll(() => asked.length).toBe(1);
  expect(asked[0]).toEqual({ platforms: ["PC", "PS5", "Switch 2", "Meta Quest"], wishIds: [6] });
  // Todas tus plataformas, encendidas de entrada (también la realidad virtual); de entrada, los más esperados.
  const chips = page.getByRole("group", { name: "Plataformas" });
  for (const p of ["PC", "PS5", "Switch 2", "Meta Quest"]) await expect(chips.getByRole("button", { name: p })).toHaveAttribute("aria-pressed", "true");
  const levels = page.getByRole("group", { name: "Qué juegos" });
  await expect(levels.getByRole("button")).toHaveText(["Todos", "Los más esperados", "Mis deseos"]);
  await expect(levels.getByRole("button", { name: "Los más esperados" })).toHaveAttribute("aria-pressed", "true");

  const calendar = page.getByRole("region", { name: "Calendario" });
  await expect(calendar.getByRole("heading", { name: "diciembre 2026" })).toBeVisible();
  // La cuenta, solo en las pestañas.
  await expect(calendar.getByRole("tab", { name: "Con día (4)" })).toBeVisible();
  await expect(calendar.getByRole("tab", { name: "Sin día (2)" })).toBeVisible();
  // Los días con algo, botones: el 7 con un juego, el 14 con uno (el poco seguido no está).
  await expect(calendar.getByRole("button", { name: "7 de diciembre: 1 juego" })).toBeVisible();
  await expect(calendar.getByRole("button", { name: "14 de diciembre: 1 juego" })).toBeVisible();
  const day = (name: string) => calendar.getByRole("group", { name, exact: true });
  await expect(day("7 de diciembre")).toContainText("Attack on Titan 3PCPS5");
  await expect(day("10 de diciembre")).toContainText("Attack on Titan 3Switch 2");

  // Tocar un día lleva a él.
  await calendar.getByRole("button", { name: "14 de diciembre: 1 juego" }).click();
  await expect(day("14 de diciembre")).toBeFocused();
  await expect(day("14 de diciembre")).toHaveAttribute("data-picked", "true");

  // Todos: también el poco seguido, y lo que no sigue nadie, que se pide entonces (hoy sale uno).
  await expect(calendar.getByRole("button", { name: /^6 de diciembre/ })).toHaveCount(0);
  await levels.getByRole("button", { name: "Todos" }).click();
  await expect(calendar.getByRole("button", { name: "14 de diciembre: 2 juegos" })).toBeVisible();
  await expect(calendar.getByRole("button", { name: "6 de diciembre: 1 juego" })).toBeVisible();
  await expect(day("6 de diciembre")).toContainText("Goblin Must CleanPC");
  expect(asked).toHaveLength(2);
  expect(asked[1]).toEqual({ platforms: ["PC", "PS5", "Switch 2", "Meta Quest"], wishIds: [6], all: true });
  // Volver a los más esperados y otra vez a Todos no lo pide de nuevo.
  await levels.getByRole("button", { name: "Los más esperados" }).click();
  await expect(calendar.getByRole("button", { name: /^6 de diciembre/ })).toHaveCount(0);
  await levels.getByRole("button", { name: "Todos" }).click();
  await expect(calendar.getByRole("button", { name: "6 de diciembre: 1 juego" })).toBeVisible();
  expect(asked).toHaveLength(2);

  // Al mes siguiente, Armatus; enero no tiene deseos.
  await calendar.getByRole("button", { name: "Mes siguiente" }).click();
  await expect(calendar.getByRole("heading", { name: "enero 2027" })).toBeVisible();
  await expect(day("7 de enero")).toContainText("Armatus");

  // Sin día, en su pestaña al lado del mes: el año 2026 y el segundo trimestre de 2027 (abiertos; tu deseo, en oro).
  const tabs = calendar.getByRole("tablist", { name: "Qué ver" });
  const withDay = tabs.getByRole("tab", { name: /^Con día/ });
  const noDay = tabs.getByRole("tab", { name: "Sin día (2)" });
  await expect(withDay).toHaveAttribute("aria-selected", "true");
  await noDay.click();
  const rough = calendar.getByRole("tabpanel", { name: "Sin día (2)" });
  await expect(rough.locator("summary")).toHaveText(["2026 · 1", "Segundo trimestre de 2027 · 1"]);
  await expect(rough.locator("details[open]")).toHaveCount(2);
  // Se pliegan a mano.
  await rough.locator("summary").first().click();
  await expect(rough.locator("details").first()).not.toHaveAttribute("open");
  await expect(rough.getByRole("link", { name: "En deseos" })).toBeVisible();
  await expect(rough.getByRole("button", { name: "Añadir God of War Laufey a deseos" })).toHaveCount(0);
  // Con las flechas, de una pestaña a otra; y tocar un día del mes vuelve a la agenda, en ese día.
  await noDay.press("ArrowLeft");
  await expect(withDay).toBeFocused();
  await expect(withDay).toHaveAttribute("aria-selected", "true");
  await withDay.press("ArrowRight");
  await expect(noDay).toHaveAttribute("aria-selected", "true");
  await calendar.getByRole("button", { name: "7 de enero: 1 juego" }).click();
  await expect(withDay).toHaveAttribute("aria-selected", "true");
  await expect(day("7 de enero")).toBeFocused();

  // Mis deseos: nada con día; en el calendario, «Nada este mes».
  await levels.getByRole("button", { name: "Mis deseos" }).click();
  await expect(calendar.getByRole("tab", { name: "Con día (0)" })).toBeVisible();
  await expect(calendar.getByRole("tab", { name: "Sin día (1)" })).toBeVisible();
  await expect(calendar.getByText("Nada este mes con estos filtros.")).toBeVisible();
  // Apagar una plataforma la quita: sin PS5, tampoco tu deseo.
  await chips.getByRole("button", { name: "PS5" }).click();
  await expect(chips.getByRole("button", { name: "PS5" })).toHaveAttribute("aria-pressed", "false");
  await expect(calendar.getByRole("tab", { name: "Sin día (0)" })).toBeVisible();
  await chips.getByRole("button", { name: "PS5" }).click();
  await levels.getByRole("button", { name: "Los más esperados" }).click();

  // Añadir: en una sola plataforma, directo y con su fecha.
  await calendar.getByRole("button", { name: "Añadir Armatus a deseos" }).click();
  await expect(page.getByText("«Armatus» añadido a tu lista de deseos en PC")).toBeVisible();
  await expect(day("7 de enero").getByRole("link", { name: "En deseos" })).toBeVisible();
  // En varias, sin preguntar: un deseo por cada una de tus plataformas en las que sale, cada uno con su fecha.
  await calendar.getByRole("button", { name: "Mes anterior" }).click();
  await day("7 de diciembre").getByRole("button", { name: "Añadir Attack on Titan 3 a deseos" }).click();
  await expect(page.getByText("«Attack on Titan 3» añadido a tu lista de deseos en PS5, Switch 2 y PC")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Ya es un deseo: en oro también el día 10 (en Switch 2), y el 7 sin botón.
  await expect(calendar.getByRole("button", { name: "10 de diciembre: 1 juego" })).toHaveAttribute("data-wish", "true");
  await expect(day("7 de diciembre").getByRole("button", { name: /Añadir Attack/ })).toHaveCount(0);

  await expect
    .poll(async () => (await savedWishes(page)).filter((w) => w.igdbId !== 6).map((w) => `${w.title} ${w.platform} ${w.launch} ${w.igdbId}`).sort())
    .toEqual(["Armatus PC 2027-01-07 4", "Attack on Titan 3 PC 2026-12-07 1", "Attack on Titan 3 PS5 2026-12-07 1", "Attack on Titan 3 Switch 2 2026-12-10 1"]);
});

test("Lanzamientos: si IGDB no responde, lo dice", async ({ page }) => {
  await page.route("**/api/catalogo/proximos", (route) => route.fulfill({ status: 502, json: { ok: false, reason: "error", message: "No se pudo consultar el catálogo." } }));
  await withLibrary(page, [], ["PC"]);
  await page.goto("/lanzamientos");
  await expect(page.getByText("No se pudo consultar el catálogo.")).toBeVisible();
});

const sheet = {
  igdbId: 1,
  title: "Attack on Titan 3",
  year: null,
  coverUrl: null,
  backdropUrl: "https://images.igdb.com/igdb/image/upload/t_1080p/arte.jpg",
  genres: ["Acción", "Hack and slash"],
  platforms: ["PC", "PS5", "Switch 2"],
  modes: ["solo", "coop_online"],
  moods: [],
  lengthHours: null,
  criticRating: null,
  summary: "The final chapter of the trilogy.",
  developer: "Studio Ferro",
  franchise: null,
  saga: null,
  gameType: "juego",
  baseGame: null,
  releaseDate: "2026-12-07",
  ageRating: "PEGI 18",
  screenshots: [1, 2, 3].map((n) => ({
    small: `https://images.igdb.com/igdb/image/upload/t_screenshot_med/c${n}.jpg`,
    big: `https://images.igdb.com/igdb/image/upload/t_1080p/c${n}.jpg`,
  })),
  trailerUrl: "https://www.youtube.com/watch?v=abc123",
  igdbUrl: "https://www.igdb.com/games/attack-on-titan-3",
  steamSummary: null,
};

test("la descripción de Steam, en texto: sin etiquetas ni entidades; si no la hay, null", () => {
  const json = {
    "2916700": { success: true, data: { short_description: "Vive la historia&nbsp;de principio a fin.<br>La acción del &quot;EMT&quot; &amp; m&#225;s, <b>mejor</b>." } },
    "10": { success: false },
    "20": { success: true, data: { short_description: "  " } },
  };
  expect(parseSteamSummary(json, 2916700)).toBe('Vive la historia de principio a fin. La acción del "EMT" & más, mejor.');
  expect(parseSteamSummary(json, 10)).toBeNull();
  expect(parseSteamSummary(json, 20)).toBeNull();
  expect(parseSteamSummary(json, 30)).toBeNull();
  expect(parseSteamSummary(null, 30)).toBeNull();
});

test("Lanzamientos: si el juego está en Steam, la ficha trae su descripción en español (sin nota) en vez del resumen en inglés", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-06T10:00:00"));
  await page.route("**/api/catalogo/proximos", (route) => route.fulfill({ json: { ok: true, games: upcoming } }));
  await page.route(/images\.igdb\.com/,(route) => route.fulfill({ status: 404, body: "" }));
  const spanish = "Vive la historia de principio a fin en la obra cumbre de los juegos de Attack on Titan.";
  await page.route("**/api/catalogo/ficha?*", (route) => route.fulfill({ json: { ok: true, game: { ...sheet, steamSummary: spanish } } }));
  await withLibrary(page, [], ["PC"]);
  await page.goto("/lanzamientos");
  await page.getByRole("button", { name: "Attack on Titan 3", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Attack on Titan 3" });
  await expect(dialog.getByText(spanish)).toBeVisible();
  await expect(dialog.getByText("Descripción de Steam.")).toHaveCount(0);
  await expect(dialog.getByText("The final chapter of the trilogy.")).toHaveCount(0);
  await expect(dialog.getByText("Resumen de IGDB, en inglés.")).toHaveCount(0);
});

test("Lanzamientos: al tocar un juego se abre su ficha de IGDB, y desde ella se añade a deseos", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-06T10:00:00"));
  await page.route("**/api/catalogo/proximos", (route) => route.fulfill({ json: { ok: true, games: upcoming } }));
  await page.route(/images\.igdb\.com/,(route) => route.fulfill({ status: 404, body: "" }));
  const asked: string[] = [];
  let release!: () => void;
  const answered = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/catalogo/ficha?*", async (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("id")!);
    await answered;
    return route.fulfill({ json: { ok: true, game: sheet } });
  });
  await withLibrary(page, [], ["PC", "PS5", "Switch 2"]);
  await page.goto("/lanzamientos");

  // Sale dos días (PC y PS5 el 7, Switch 2 el 10): la ficha es la misma.
  await page.locator('[data-day="2026-12-07"]').getByRole("button", { name: "Attack on Titan 3", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Attack on Titan 3" });
  await expect(dialog).toBeVisible();
  // Lo que ya se sabe, al momento; lo de IGDB, al llegar.
  const dates = dialog.getByRole("list", { name: "Cuándo sale" }).getByRole("listitem");
  await expect(dates).toHaveText(["PS5 · 7 dic 2026", "Switch 2 · 10 dic 2026", "PC · 7 dic 2026"]);
  await expect(dialog.getByRole("status")).toHaveText("Mirando la ficha en IGDB…");
  release();
  await expect(dialog.getByText("Studio Ferro")).toBeVisible();
  await expect(dialog.getByRole("status")).toHaveCount(0);
  await expect(dialog.getByRole("list", { name: "Géneros" }).getByRole("listitem")).toHaveText(["Acción", "Hack and slash"]);
  await expect(dialog.getByText("Un jugador, Cooperativo en línea")).toBeVisible();
  await expect(dialog.getByText("PEGI 18")).toBeVisible();
  await expect(dialog.getByText("lo siguen 17 personas")).toBeVisible();
  await expect(dialog.getByText("The final chapter of the trilogy.")).toBeVisible();
  await expect(dialog.getByText("Resumen de IGDB, en inglés.")).toHaveCount(0);
  await expect(dialog.getByRole("list", { name: "Capturas" }).getByRole("link")).toHaveCount(3);
  await expect(dialog.getByRole("link", { name: "Captura 2 de 3, en grande" })).toHaveAttribute("href", sheet.screenshots[1].big);
  await expect(dialog.getByRole("link", { name: "Tráiler" })).toHaveAttribute("href", sheet.trailerUrl);
  await expect(dialog.getByRole("link", { name: "IGDB" })).toHaveAttribute("href", sheet.igdbUrl);
  await expect(dialog.getByRole("link", { name: "Tráiler" })).toHaveAttribute("target", "_blank");

  // «+ Deseo» desde la ficha: lo añade en tus plataformas, y la ficha lo dice.
  await dialog.getByRole("button", { name: "Deseo" }).click();
  await expect(page.getByText("«Attack on Titan 3» añadido a tu lista de deseos en PS5, Switch 2 y PC")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "En deseos" })).toBeVisible();
  await expect.poll(async () => (await savedWishes(page)).map((w) => w.platform).sort()).toEqual(["PC", "PS5", "Switch 2"]);

  // Se cierra con Escape; volver a abrirla no la pide otra vez. La carátula también la abre.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.locator('[data-day="2026-12-10"] button[tabindex="-1"]').click();
  await expect(dialog.getByText("Studio Ferro")).toBeVisible();
  expect(asked).toEqual(["1"]);
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(dialog).toBeHidden();
});

test("Lanzamientos: si la ficha no llega, se ve lo que ya se sabe y el aviso", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-06T10:00:00"));
  await page.route("**/api/catalogo/proximos", (route) => route.fulfill({ json: { ok: true, games: upcoming } }));
  await page.route("**/api/catalogo/ficha?*", (route) =>
    route.fulfill({ status: 502, json: { ok: false, reason: "error", message: "No se pudo consultar el catálogo." } }),
  );
  await withLibrary(page, [], ["PS5"]);
  await page.goto("/lanzamientos");
  await page.getByRole("button", { name: "Silver Palace", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Silver Palace" });
  await expect(dialog.getByText("No se pudo consultar el catálogo.")).toBeVisible();
  await expect(dialog.getByRole("list", { name: "Cuándo sale" })).toHaveText("PS5 · 14 dic 2026");
  await expect(dialog.getByRole("button", { name: "Deseo" })).toBeVisible();
});

test("Lanzamientos, en el menú de arriba", async ({ page }) => {
  await page.route("**/api/catalogo/proximos", (route) => route.fulfill({ json: { ok: true, games: [] } }));
  await withLibrary(page, [], ["PC"]);
  await page.goto("/deseos");
  const nav = page.getByRole("navigation", { name: "Principal" }).first();
  await nav.getByRole("link", { name: "Lanzamientos" }).click();
  await expect(page).toHaveURL(/\/lanzamientos$/);
  await expect(nav.getByRole("link", { name: "Lanzamientos" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Lanzamientos", level: 1 })).toBeVisible();
});

test("Lanzamientos: si IGDB ha movido hace poco la fecha de un deseo, «se retrasa» o «se adelanta» y la de antes", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-06T10:00:00"));
  await page.route("**/api/catalogo/proximos", (route) => route.fulfill({ json: { ok: true, games: upcoming } }));
  await withLibrary(
    page,
    [
      wish({ title: "Silver Palace", igdbId: 3, platform: "PS5", launch: "2026-12-14", launchBefore: "2026-12-09", launchChangedOn: "2026-12-02" }),
      wish({ title: "Armatus", igdbId: 4, platform: "PC", launch: "2027-01-07", launchBefore: "2027-T2", launchChangedOn: "2026-12-05" }),
      // Hace más de un mes: ya no se dice.
      wish({ title: "Attack on Titan 3", igdbId: 1, platform: "PC", launch: "2026-12-07", launchBefore: "2027", launchChangedOn: "2026-10-01" }),
    ],
    ["PC", "PS5"],
  );
  await page.goto("/lanzamientos");
  const calendar = page.getByRole("region", { name: "Calendario" });
  const day = (name: string) => calendar.getByRole("group", { name, exact: true });
  await expect(day("14 de diciembre")).toContainText("Silver PalacePS5se retrasaantes: 9 dic 2026En deseos");
  await expect(day("7 de diciembre")).toContainText("Attack on Titan 3");
  await expect(day("7 de diciembre")).not.toContainText("antes:");
  // En enero.
  await calendar.getByRole("button", { name: "Mes siguiente" }).click();
  await expect(day("7 de enero")).toContainText("ArmatusPCse adelantaantes: segundo trimestre de 2027En deseos");
});

test("Lanzamientos: entre día y día de la agenda, la línea gruesa crema de Deseos", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-06T10:00:00"));
  await page.route("**/api/catalogo/proximos", (route) => route.fulfill({ json: { ok: true, games: upcoming } }));
  await withLibrary(page, [], ["PC", "PS5", "Switch 2"]);
  await page.goto("/lanzamientos");
  const calendar = page.getByRole("region", { name: "Calendario" });
  const first = calendar.getByRole("group", { name: "7 de diciembre", exact: true });
  const second = calendar.getByRole("group", { name: "10 de diciembre", exact: true });
  await expect(second).toBeVisible();
  // El primero, sin línea encima; los siguientes, con la crema de 4 px (la del marco de la ventana).
  expect(await first.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("none");
  const line = await second.evaluate((el) => {
    const probe = document.createElement("i");
    probe.style.color = "var(--paper)";
    el.append(probe);
    const paper = getComputedStyle(probe).color;
    probe.remove();
    return { width: getComputedStyle(el).borderTopWidth, style: getComputedStyle(el).borderTopStyle, color: getComputedStyle(el).borderTopColor, paper };
  });
  expect(line).toEqual({ width: "4px", style: "solid", color: line.paper, paper: line.paper });
});
