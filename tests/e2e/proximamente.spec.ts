import { type Page, expect, test } from "@playwright/test";
import { formatMoney } from "../../src/lib/format";
import { launchOfRelease, launchesFrom } from "../../src/lib/igdb-maps";
import {
  daysSinceLaunch,
  isUpcoming,
  launchEnd,
  launchFor,
  launchLabel,
  launchPatch,
  launchShift,
  launchShort,
  launchSortKey,
  launchStart,
  launchTile,
  madridToday,
  recentShift,
} from "../../src/lib/launch";
import { launchNotification, planLaunches } from "../../src/lib/launch-push";
import { launchesToCheck } from "../../src/lib/launch-sync";
import { type WishItem, createGame, emptyLibrary, wishSchema } from "../../src/lib/model";
import { libraryFromRows, libraryToRows } from "../../src/lib/repo/supabase";
import { openApp } from "./helpers";

/* Deseos que aún no han salido: su fecha (de IGDB o a mano), la pestaña «Próximamente», la reserva y el aviso al salir. */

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
const at = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 1000;

test("de IGDB: el día, el mes, el trimestre, el año o «pendiente», con el formato nuevo o el de antes", () => {
  expect(launchOfRelease({ date: at("2027-03-12"), date_format: { format: "YYYYMMMMDD" } })).toBe("2027-03-12");
  expect(launchOfRelease({ date: at("2027-03-31"), y: 2027, m: 3, date_format: { format: "YYYYMMMM" } })).toBe("2027-03");
  expect(launchOfRelease({ date: at("2027-06-30"), y: 2027, date_format: { format: "YYYYQ2" } })).toBe("2027-T2");
  expect(launchOfRelease({ date: at("2027-12-31"), y: 2027, date_format: { format: "YYYY" } })).toBe("2027");
  expect(launchOfRelease({ date_format: { format: "TBD" } })).toBe("pendiente");
  // El formato de antes (category): 1 mes, 5 tercer trimestre, 7 por anunciar.
  expect(launchOfRelease({ date: at("2027-09-30"), category: 1 })).toBe("2027-09");
  expect(launchOfRelease({ date: at("2027-09-30"), category: 5 })).toBe("2027-T3");
  expect(launchOfRelease({ category: 7 })).toBe("pendiente");
  // Sin formato, el día.
  expect(launchOfRelease({ date: at("2025-02-14") })).toBe("2025-02-14");
  expect(launchOfRelease({})).toBeNull();
});

test("de IGDB: la fecha de cada plataforma (la de Europa si la hay) y la primera de todas; cancelado o sin datos, nada", () => {
  const pc = { abbreviation: "PC", name: "PC (Microsoft Windows)" };
  const ps5 = { abbreviation: "PS5", name: "PlayStation 5" };
  const info = launchesFrom({
    first_release_date: at("2027-03-10"),
    release_dates: [
      { date: at("2027-03-10"), date_format: { format: "YYYYMMMMDD" }, release_region: { region: "japan" }, platform: ps5 },
      { date: at("2027-03-12"), date_format: { format: "YYYYMMMMDD" }, release_region: { region: "europe" }, platform: ps5 },
      { date_format: { format: "TBD" }, release_region: { region: "worldwide" }, platform: pc },
    ],
  });
  // Japón sale antes, pero hay fecha de Europa: cuenta esa.
  expect(info).toEqual({ any: "2027-03-12", byPlatform: { PS5: "2027-03-12", PC: "pendiente" } });
  expect(launchFor({ platform: "PC" }, info)).toBe("pendiente");
  expect(launchFor({ platform: "ps5" }, info)).toBe("2027-03-12");
  // «Cualquiera»: la primera fecha. Una plataforma que IGDB no tiene: «pendiente» (no vale la fecha de otra).
  expect(launchFor({ platform: null }, info)).toBe("2027-03-12");
  expect(launchFor({ platform: "Switch" }, info)).toBe("pendiente");
  // Salvo que la juegue una consola anterior: un juego de Switch, en Switch 2; uno de PS4, en PS5.
  const old = { any: "2018-03-01", byPlatform: { Switch: "2018-03-01", PS4: "2019-06-10" } };
  expect(launchFor({ platform: "Switch 2" }, old)).toBe("2018-03-01");
  expect(launchFor({ platform: "PS5" }, old)).toBe("2019-06-10");
  expect(launchFor({ platform: "PC" }, old)).toBe("pendiente");
  // Sin fechas por plataforma (solo la del primer lanzamiento), la que haya.
  expect(launchFor({ platform: "PC" }, { any: "1998-11-21", byPlatform: {} })).toBe("1998-11-21");
  // Cada plataforma con sus fechas de Europa si las tiene; la que solo tiene de Japón no se queda sin fecha.
  const split = launchesFrom({
    release_dates: [
      { date: at("2027-03-12"), date_format: { format: "YYYYMMMMDD" }, release_region: { region: "europe" }, platform: ps5 },
      { date: at("2027-08-01"), date_format: { format: "YYYYMMMMDD" }, release_region: { region: "japan" }, platform: pc },
    ],
  });
  expect(split).toEqual({ any: "2027-03-12", byPlatform: { PS5: "2027-03-12", PC: "2027-08-01" } });
  // Un día gana a un año que lo contiene; un año, a «pendiente».
  expect(launchesFrom({ release_dates: [{ y: 2027, category: 2 }, { date: at("2027-05-01"), category: 0 }, { category: 7 }] }).any).toBe("2027-05-01");
  expect(launchesFrom({ release_dates: [{ category: 7 }, { y: 2028, category: 2 }] }).any).toBe("2028");
  expect(launchesFrom({ game_status: { status: "Cancelled" }, release_dates: [{ date: at("2027-05-01") }] })).toEqual({ any: null, byPlatform: {} });
  // Sin fechas: el primer lanzamiento; anunciado, «pendiente»; si no, nada (un juego antiguo sin fecha).
  expect(launchesFrom({ first_release_date: at("1998-11-21") }).any).toBe("1998-11-21");
  expect(launchesFrom({ game_status: { status: "Rumored" } }).any).toBe("pendiente");
  expect(launchesFrom({}).any).toBeNull();
});

test("si ya ha salido, en qué orden van, cómo se dice y cuánto hace que salió", () => {
  const today = "2026-12-04";
  expect(launchEnd("2027-02")).toBe("2027-02-28");
  expect(launchEnd("2028-02")).toBe("2028-02-29");
  expect(launchEnd("2027-T3")).toBe("2027-09-30");
  expect(launchEnd("2027")).toBe("2027-12-31");
  expect(launchEnd("pendiente")).toBeNull();
  // Un día, desde mañana; un mes o un año, mientras no hayan terminado; sin fecha, siempre; sin saber, nunca.
  expect(isUpcoming("2026-12-05", today)).toBe(true);
  expect(isUpcoming("2026-12-04", today)).toBe(false);
  expect(isUpcoming("2026-12", today)).toBe(true);
  expect(isUpcoming("2026-11", today)).toBe(false);
  expect(isUpcoming("2026", today)).toBe(true);
  expect(isUpcoming("pendiente", today)).toBe(true);
  expect(isUpcoming(null, today)).toBe(false);
  expect(["pendiente", "2027", "2027-03", "2027-03-12", "2026-12-06"].sort((a, b) => launchSortKey(a).localeCompare(launchSortKey(b)))).toEqual([
    "2026-12-06",
    "2027-03-12",
    "2027-03",
    "2027",
    "pendiente",
  ]);
  expect(launchLabel("2027-03-12", today)).toEqual({ when: "Sale el 12 mar 2027", count: "Faltan 98 días", exact: true, soon: false });
  expect(launchLabel("2026-12-05", today)).toEqual({ when: "Sale el 5 dic 2026", count: "Mañana", exact: true, soon: true });
  expect(launchLabel("2026-12-11", today).soon).toBe(true);
  expect(launchLabel("2027-03", today)).toEqual({ when: "Sale en marzo de 2027", count: "Sale en marzo de 2027, aún sin día", exact: false, soon: false });
  expect(launchLabel("2027-T1", today).count).toBe("Sale en el primer trimestre de 2027, aún sin día");
  expect(launchLabel("2027", today).count).toBe("Sale en 2027, aún sin día");
  expect(launchLabel("pendiente", today)).toEqual({ when: "Sin fecha de salida", count: "Aún sin fecha", exact: false, soon: false });
  // La hoja de calendario.
  expect(launchTile("2027-05-20")).toEqual({ top: "may", main: "20", bottom: "2027" });
  expect(launchTile("2027-03-05")).toEqual({ top: "mar", main: "5", bottom: "2027" });
  expect(launchTile("2027-03")).toEqual({ top: "2027", main: "mar", bottom: "sin día" });
  expect(launchTile("2027-T2")).toEqual({ top: "2027", main: "T2", bottom: "sin día" });
  expect(launchTile("2027")).toEqual({ top: "año", main: "2027", bottom: "sin día" });
  expect(launchTile("pendiente")).toEqual({ top: "fecha", main: "¿?", bottom: "sin fecha" });
  expect(daysSinceLaunch("2026-12-04", today)).toBe(0);
  expect(daysSinceLaunch("2026-11-28", today)).toBe(6);
  expect(daysSinceLaunch("2026-11-27", today)).toBeNull();
  expect(daysSinceLaunch("2026-12", today)).toBeNull();
  expect(madridToday(new Date("2026-12-04T23:30:00Z"))).toBe("2026-12-05");
});

test("la fecha se guarda en el navegador y en la nube, y solo con el formato de siempre", () => {
  const w = wish({ launch: "2027-T2" });
  expect(libraryFromRows(libraryToRows({ ...emptyLibrary(), wishlist: [w] })).wishlist[0].launch).toBe("2027-T2");
  for (const ok of ["2027-03-12", "2027-03", "2027-T4", "2027", "pendiente"]) expect(wishSchema.safeParse(wish({ launch: ok })).success, ok).toBe(true);
  for (const bad of ["2027-13", "2027-T5", "27", "mañana", "2027-03-32"]) expect(wishSchema.safeParse(wish({ launch: bad })).success, bad).toBe(false);
});

test("se retrasa o se adelanta: solo si sale fuera del plazo de antes; concretarla no cuenta", () => {
  expect(launchStart("2027-03-12")).toBe("2027-03-12");
  expect(launchStart("2027-03")).toBe("2027-03-01");
  expect(launchStart("2027-T2")).toBe("2027-04-01");
  expect(launchStart("2027")).toBe("2027-01-01");
  expect(launchStart("pendiente")).toBeNull();

  expect(launchShift("2026-12-10", "2027-03-12")).toBe("late");
  expect(launchShift("2027-03-12", "2026-12-10")).toBe("early");
  expect(launchShift("2026", "2027-T1")).toBe("late");
  expect(launchShift("2027-T2", "2027-03")).toBe("early");
  // Concretarla dentro del mismo plazo, o con «pendiente» o sin fecha antes o ahora: nada.
  for (const [before, after] of [
    ["2027", "2027-03-12"],
    ["2027-T1", "2027-03"],
    ["2027-03-12", "2027-03"],
    ["2027-03-12", "2027-03-12"],
    ["pendiente", "2027-03-12"],
    ["2027-03-12", "pendiente"],
    [null, "2027-03-12"],
    ["2027-03-12", null],
  ] as const)
    expect(launchShift(before, after), `${before} → ${after}`).toBeNull();

  const today = "2026-12-04";
  expect(launchPatch({ launch: "2026-12-10" }, "2027-03-12", today)).toEqual({ launch: "2027-03-12", launchBefore: "2026-12-10", launchChangedOn: today });
  expect(launchPatch({ launch: "2027" }, "2027-03-12", today)).toEqual({ launch: "2027-03-12" });
  expect(launchPatch({ launch: null }, "2027-03-12", today)).toEqual({ launch: "2027-03-12" });

  // Se dice durante un mes, mientras no haya salido.
  const moved = wish({ launch: "2027-03-12", launchBefore: "2026-12-10", launchChangedOn: "2026-11-20" });
  expect(recentShift(moved, today)).toEqual({ kind: "late", before: "2026-12-10" });
  expect(recentShift(moved, "2026-12-20")).toEqual({ kind: "late", before: "2026-12-10" });
  expect(recentShift(moved, "2026-12-21")).toBeNull();
  expect(recentShift({ ...moved, launch: "2026-12-03" }, today)).toBeNull();
  expect(recentShift({ ...moved, launchChangedOn: null }, today)).toBeNull();
  // Si luego se concreta dentro del plazo de antes, ya no se ha movido.
  expect(recentShift({ ...moved, launch: "2026-12-10" }, today)).toBeNull();
  expect(recentShift(wish({ launch: "2026-12-20", launchBefore: "2027", launchChangedOn: today }), today)).toEqual({ kind: "early", before: "2027" });

  expect(launchShort("2026-12-10", today)).toBe("10 dic 2026");
  expect(launchShort("2027-03", today)).toBe("marzo de 2027");
  expect(launchShort("2027-T1", today)).toBe("primer trimestre de 2027");
  expect(launchShort("2027", today)).toBe("2027");

  // Se guarda en el navegador y en la nube.
  const back = libraryFromRows(libraryToRows({ ...emptyLibrary(), wishlist: [moved] })).wishlist[0];
  expect([back.launchBefore, back.launchChangedOn]).toEqual(["2026-12-10", "2026-11-20"]);
  expect(wishSchema.safeParse(wish({ launchBefore: "mañana" })).success).toBe(false);
});

test("qué fechas mirar hoy: las que aún no han salido, una vez al día; las que no se saben, una vez a la semana", () => {
  const today = "2026-12-04";
  const upcoming = wish({ igdbId: 1, launch: "2027" });
  const unknown = wish({ igdbId: 2, launch: null });
  const out = wish({ igdbId: 3, launch: "2020-01-01" });
  const manual = wish({ igdbId: null, launch: "2027-01-01" });
  const demo = wish({ igdbId: 4, launch: null, demo: true });
  const ids = (list: WishItem[]) => list.map((w) => w.igdbId);
  expect(ids(launchesToCheck([upcoming, unknown, out, manual, demo], {}, today))).toEqual([1, 2]);
  expect(ids(launchesToCheck([upcoming, unknown], { "1": today, "2": "2026-12-01" }, today))).toEqual([]);
  expect(ids(launchesToCheck([upcoming, unknown], { "1": "2026-12-03", "2": "2026-11-27" }, today))).toEqual([1, 2]);
});

test("el aviso de que sale: una vez, el día que sale o hasta dos días después; las fechas, al día", () => {
  const today = "2026-12-04";
  const laufey = wish({ title: "God of War Laufey", platform: "PC", igdbId: 10, launch: "2027-03-12", prices: [{ id: "p", amount: 69.99, regular: 69.99, until: null, store: "Steam", date: "2026-12-03" }] });
  const silksong = wish({ title: "Sea of Sorrow", platform: "Switch", launch: "2026-12-04" });
  const old = wish({ title: "Rayman", platform: "PC", launch: "2026-11-20" });
  const later = wish({ title: "Duskbloods", igdbId: 11, launch: "2027" });
  const delayed = wish({ title: "Armatus", platform: "PC", igdbId: 12, launch: "2026-12-20" });
  const refined = wish({ title: "Marathon", platform: "PC", igdbId: 13, launch: "2027" });
  const { changes, notify } = planLaunches(
    [laufey, silksong, old, later, delayed, refined],
    // IGDB dice que Laufey ha salido hoy; Duskbloods, sigue en 2027; Armatus se va a febrero; Marathon ya tiene día.
    {
      "10": { any: "2026-12-04", byPlatform: { PC: "2026-12-04" } },
      "11": { any: "2027", byPlatform: {} },
      "12": { any: "2027-02", byPlatform: { PC: "2027-02" } },
      "13": { any: "2027-05-01", byPlatform: {} },
    },
    today,
  );
  expect(notify.map((w) => w.title)).toEqual(["God of War Laufey", "Sea of Sorrow"]);
  expect(changes).toEqual([
    // Se ha adelantado (y ya ha salido): también la fecha de antes.
    { id: laufey.id, launch: "2026-12-04", noticed: true, before: "2027-03-12", changedOn: today },
    { id: silksong.id, launch: "2026-12-04", noticed: true },
    // Salió hace dos semanas (se añadió tarde, o la tarea no pasó): se apunta, sin avisar.
    { id: old.id, launch: "2026-11-20", noticed: true },
    // Se retrasa: la de antes y el día; concretarla, solo la nueva.
    { id: delayed.id, launch: "2027-02", noticed: false, before: "2026-12-20", changedOn: today },
    { id: refined.id, launch: "2027-05-01", noticed: false },
  ]);
  expect(launchNotification([notify[0]], today)).toEqual({ title: "¡Hoy sale God of War Laufey!", body: `En PC. Ya a la venta: ${formatMoney(69.99)} en Steam`, url: "/deseos" });
  expect(launchNotification([{ ...silksong, launch: "2026-12-03" }], today)).toEqual({ title: "Ya ha salido Sea of Sorrow", body: "En Switch. Míralo en tu lista de deseos.", url: "/deseos" });
  expect(launchNotification(notify, today)).toEqual({ title: "Han salido 2 juegos de tus deseos", body: "God of War Laufey y Sea of Sorrow", url: "/deseos" });
  // El mismo juego en dos plataformas: un juego.
  expect(launchNotification([silksong, { ...silksong, id: "otro", platform: "PC" }], today)?.title).toBe("¡Hoy sale Sea of Sorrow!");
  expect(launchNotification([], today)).toBeNull();
});

/** Una biblioteca con un juego y estos deseos, escrita directamente en el navegador (sin abrir la app). */
async function withWishes(page: Page, wishes: WishItem[]) {
  await page.goto("/offline.html");
  await page.evaluate(() => localStorage.setItem("ludoteca:titulo-visto", new Intl.DateTimeFormat("sv-SE").format(new Date())));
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
    { games: [createGame({ title: "Tunic" })], copies: [], wishlist: wishes, extras: [], wraps: [], format: 2 },
  );
}

const steam = (amount: number) => ({ id: crypto.randomUUID(), amount, regular: amount, until: null, store: "Steam", date: "2026-12-03" });

test("en Deseos, los que no han salido van en «Próximamente», por fecha, con su hoja de calendario y a cuánto se reserva", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-04T10:00:00"));
  await withWishes(page, [
    wish({ title: "The Witcher IV", platform: "PC", launch: "pendiente" }),
    wish({ title: "God of War Laufey", platform: "PC", launch: "2027-03-12", targetPrice: 60, prices: [steam(69.99), { ...steam(69.99), store: "Epic Games" }] }),
    wish({ title: "The Duskbloods", platform: "Switch", launch: "2027" }),
    wish({ title: "Sea of Sorrow", platform: "Switch", launch: "2026-12-05" }),
    wish({ title: "007 First Light", platform: "PC", launch: "2026-12-02", prices: [steam(69.99)] }),
    wish({ title: "Red Dead Redemption 2", platform: "PC", prices: [steam(35.99)] }),
  ]);
  await openApp(page, "/deseos");
  const tabs = page.getByRole("tablist", { name: "Lista de deseos" });
  const sale = tabs.getByRole("tab", { name: "A la venta (2)" });
  const next = tabs.getByRole("tab", { name: "Próximamente (4)" });
  await expect(sale).toHaveAttribute("aria-selected", "true");
  const list = page.getByRole("region", { name: "Deseos" });
  const titles = list.locator("strong[class*=title]");
  // A la venta: lo de siempre, y el que salió hace dos días con «¡Ya ha salido!».
  await expect(titles).toHaveText(["007 First Light¡Ya ha salido!", "Red Dead Redemption 2"]);
  await expect(list.getByText(/Reserva/)).toHaveCount(0);
  await expect(page.getByRole("combobox").filter({ hasText: "Título (A–Z)" })).toBeVisible();

  await next.click();
  await expect(next).toHaveAttribute("aria-selected", "true");
  await expect(titles).toHaveText(["Sea of Sorrow", "God of War Laufey", "The Duskbloods", "The Witcher IV"]);
  const item = (t: string) => list.getByRole("listitem").filter({ hasText: t });
  const calendar = (t: string) => item(t).getByRole("img");
  await expect(calendar("Sea of Sorrow")).toHaveAccessibleName("Sale el 5 dic 2026");
  await expect(calendar("Sea of Sorrow")).toHaveText("dic52026");
  await expect(item("Sea of Sorrow")).toContainText("MañanaAún no se puede reservar en tus tiendas");
  await expect(calendar("God of War Laufey")).toHaveAccessibleName("Sale el 12 mar 2027");
  await expect(item("God of War Laufey")).toContainText(`Faltan 98 díasReserva: ${formatMoney(69.99)} en Epic Games y Steam · objetivo ${formatMoney(60)}`);
  // Sin la tira de precios ni la fecha en que se vio el precio.
  await expect(item("God of War Laufey").locator("[data-store]")).toHaveCount(0);
  await expect(item("God of War Laufey")).not.toContainText("3 dic 2026");
  await expect(calendar("The Duskbloods")).toHaveText("año2027sin día");
  await expect(item("The Duskbloods")).toContainText("Sale en 2027, aún sin día");
  await expect(calendar("The Witcher IV")).toHaveAccessibleName("Sin fecha de salida");
  await expect(item("The Witcher IV")).toContainText("Aún sin fecha");
  // El orden es por fecha: sin «Ordenar».
  await expect(page.getByRole("combobox").filter({ hasText: "Título (A–Z)" })).toHaveCount(0);

  // Con las flechas, de una pestaña a otra.
  await next.press("ArrowLeft");
  await expect(sale).toBeFocused();
  await expect(sale).toHaveAttribute("aria-selected", "true");
});

test("sin deseos por salir no hay pestañas; el que sale hoy dice «¡Sale hoy!»", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-04T10:00:00"));
  await withWishes(page, [wish({ title: "Sea of Sorrow", launch: "2026-12-04" }), wish({ title: "Hades II", launch: null })]);
  await openApp(page, "/deseos");
  await expect(page.getByRole("region", { name: "Deseos" }).locator("strong[class*=title]")).toHaveText(["Hades II", "Sea of Sorrow¡Sale hoy!"]);
  await expect(page.getByRole("tablist")).toHaveCount(0);
});

test("un deseo por salir, añadido en otra plataforma, sigue en «Próximamente» y toma la fecha de IGDB de esa plataforma", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-04T10:00:00"));
  const asked: number[][] = [];
  await page.route("**/api/catalogo/lanzamientos", (route) => {
    asked.push((route.request().postDataJSON() as { igdbIds: number[] }).igdbIds);
    return route.fulfill({ json: { ok: true, launches: { "404673": { any: "2027", byPlatform: { PS5: "2027", PC: "2027-T3" } } } } });
  });
  await withWishes(page, [wish({ title: "Resident Evil Veronica", platform: "PS5", igdbId: 404673, launch: "2027" }), wish({ title: "Hades II", platform: "Switch" })]);
  await openApp(page, "/deseos");
  await page.getByRole("tab", { name: "Próximamente (1)" }).click();
  await expect.poll(() => asked.length).toBe(1);
  await page.getByRole("button", { name: "Opciones de «Resident Evil Veronica»" }).click();
  await page.getByRole("button", { name: "Añadir otra plataforma a «Resident Evil Veronica»" }).click();
  const dialog = page.getByRole("dialog", { name: "Otra plataforma para «Resident Evil Veronica»" });
  await dialog.getByLabel("Plataforma").selectOption("PC");
  await dialog.getByRole("button", { name: "Añadir plataforma" }).click();
  // Sigue en «Próximamente», con las dos plataformas en la misma tarjeta; «A la venta» no cambia.
  await expect(page.getByRole("tab", { name: "Próximamente (1)" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "A la venta (1)" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Plataformas de Resident Evil Veronica" }).getByRole("listitem")).toHaveCount(2);
  // Y en PC, la fecha que dice IGDB para PC.
  await expect.poll(async () => (await launches(page))["PC"]).toBe("2027-T3");
  expect((await launches(page))["PS5"]).toBe("2027");
});

/** La fecha de salida guardada de cada plataforma de Resident Evil Veronica. */
const launches = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Record<string, string | null>>((resolve) => {
        const open = indexedDB.open("ludoteca", 1);
        open.onsuccess = () => {
          const req = open.result.transaction("library", "readonly").objectStore("library").get("data");
          req.onsuccess = () =>
            resolve(
              Object.fromEntries(
                (req.result.wishlist as { title: string; platform: string; launch?: string | null }[])
                  .filter((w) => w.title === "Resident Evil Veronica")
                  .map((w) => [w.platform, w.launch ?? null]),
              ),
            );
        };
      }),
  );

test("la fecha llega sola de IGDB (una vez al día), y a mano si el deseo no está enlazado", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-04T10:00:00"));
  const asked: number[][] = [];
  await page.route("**/api/catalogo/lanzamientos", (route) => {
    asked.push((route.request().postDataJSON() as { igdbIds: number[] }).igdbIds);
    return route.fulfill({ json: { ok: true, launches: { "10": { any: "2027-03-12", byPlatform: { PC: "2027-03-12", PS5: "2027-02-01" } } } } });
  });
  await withWishes(page, [
    wish({ title: "God of War Laufey", platform: "PC", igdbId: 10 }),
    wish({ title: "Viejo", platform: "PC", igdbId: 11, launch: "2001-01-01" }),
    wish({ title: "Hades II", platform: "Switch" }),
  ]);
  await openApp(page, "/deseos");
  const next = page.getByRole("tab", { name: "Próximamente (1)" });
  await next.click();
  await expect(page.getByRole("region", { name: "Deseos" })).toContainText("Faltan 98 días");
  // Solo el que no tenía fecha; el que ya salió, no.
  expect(asked).toEqual([[10]]);
  // Con la fecha nueva, se vuelve a mirar al abrir otra vez (por si no se hubiera guardado); con la misma, ya no hasta mañana.
  await page.reload();
  await expect(page.getByRole("tab", { name: "Próximamente (1)" })).toBeVisible();
  await expect.poll(() => asked.length).toBe(2);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Próximamente (1)" })).toBeVisible();
  await page.waitForTimeout(500);
  expect(asked).toHaveLength(2);

  // A mano: Hades II no está enlazado, así que su editor pide la fecha.
  await page.getByRole("tab", { name: "A la venta (2)" }).click();
  await page.getByRole("button", { name: "Más acciones de Hades II" }).last().click();
  await page.getByRole("button", { name: "Editar Hades II" }).last().click();
  const dialog = page.getByRole("dialog", { name: "Editar «Hades II»" });
  await dialog.getByLabel("Fecha de salida").fill("31/02/2027");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog.getByText("Esa fecha no existe. Revisa el día y el mes.")).toBeVisible();
  await dialog.getByLabel("Fecha de salida").fill("20/01/2027");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("tab", { name: "Próximamente (2)" })).toBeVisible();
  await page.getByRole("tab", { name: "Próximamente (2)" }).click();
  await expect(page.getByRole("region", { name: "Deseos" }).locator("strong[class*=title]")).toHaveText(["Hades II", "God of War Laufey"]);

  // Enlazado con IGDB, la fecha no se pide.
  await page.getByRole("button", { name: "Más acciones de God of War Laufey" }).last().click();
  await page.getByRole("button", { name: "Editar God of War Laufey" }).last().click();
  await expect(page.getByRole("dialog", { name: "Editar «God of War Laufey»" }).getByLabel("Fecha de salida")).toHaveCount(0);
});

test("en «Próximamente», si IGDB ha movido la fecha hace poco: «se retrasa» o «se adelanta» y la de antes, tachada", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-04T10:00:00"));
  await page.route("**/api/catalogo/lanzamientos", (route) => route.fulfill({ json: { ok: true, launches: { "10": { any: "2027-03-12", byPlatform: {} } } } }));
  await withWishes(page, [
    wish({ title: "God of War Laufey", platform: "PC", igdbId: 10, launch: "2026-12-20" }),
    wish({ title: "Sea of Sorrow", platform: "Switch", launch: "2026-12-15", launchBefore: "2027", launchChangedOn: "2026-11-30" }),
    // Hace más de un mes: ya no se dice.
    wish({ title: "The Duskbloods", platform: "Switch", launch: "2027-T3", launchBefore: "2027-T1", launchChangedOn: "2026-10-20" }),
  ]);
  await openApp(page, "/deseos");
  await page.getByRole("tab", { name: "Próximamente (3)" }).click();
  const item = (t: string) => page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: t });
  // Laufey: IGDB la pasa del 20 de diciembre a marzo.
  await expect(item("God of War Laufey")).toContainText("Faltan 98 días se retrasaantes: 20 dic 2026");
  await expect(item("God of War Laufey").locator("s")).toHaveText("20 dic 2026");
  await expect(item("Sea of Sorrow")).toContainText("Faltan 11 días se adelantaantes: 2027");
  await expect(item("The Duskbloods")).not.toContainText("antes:");
  await expect(item("The Duskbloods")).not.toContainText("se retrasa");

  // Una fecha puesta a mano lo quita.
  await page.getByRole("button", { name: "Más acciones de Sea of Sorrow" }).last().click();
  await page.getByRole("button", { name: "Editar Sea of Sorrow" }).last().click();
  const dialog = page.getByRole("dialog", { name: "Editar «Sea of Sorrow»" });
  await dialog.getByLabel("Fecha de salida").fill("16/12/2026");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(item("Sea of Sorrow")).toContainText("Faltan 12 días");
  await expect(item("Sea of Sorrow")).not.toContainText("se adelanta");
  await expect(item("Sea of Sorrow")).not.toContainText("antes:");
});
