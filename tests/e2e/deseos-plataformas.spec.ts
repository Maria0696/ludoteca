import { type Page, expect, test } from "@playwright/test";
import { type Copy, type Game, type WishItem, createCopy, createGame } from "../../src/lib/model";
import { groupWishes, missingPlatforms, ownedGame, platformChoices, platformList } from "../../src/lib/wish-groups";
import { openApp } from "./helpers";

/* Desear un juego en todas sus plataformas: al añadirlo del catálogo y, para los que ya tienes, «les faltan plataformas». */

const stamp = "2026-12-06T10:00:00.000Z";
const wish = (patch: Partial<WishItem>): WishItem => ({
  id: crypto.randomUUID(),
  title: "",
  coverUrl: null,
  igdbId: null,
  platform: null,
  priority: "media",
  targetPrice: null,
  notes: null,
  genres: [],
  prices: [],
  createdAt: stamp,
  updatedAt: stamp,
  ...patch,
});

async function withLibrary(page: Page, wishes: WishItem[], own: { games: Game[]; copies: Copy[] } = { games: [], copies: [] }) {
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
    { games: own.games, copies: own.copies, wishlist: wishes, extras: [], wraps: [], format: 2 },
  );
}

const storedWishes = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<WishItem[]>((resolve) => {
        const open = indexedDB.open("ludoteca", 1);
        open.onsuccess = () => {
          const req = open.result.transaction("library", "readonly").objectStore("library").get("data");
          req.onsuccess = () => resolve(req.result.wishlist);
        };
      }),
  );

test("qué plataformas se proponen: las que conoce la app, en su orden, sin las deseadas; Xbox y las tuyas, sin marcar", () => {
  expect(platformChoices(["PC", "Mac", "Xbox Series", "Switch", "PS5", "PS4"], ["switch"], ["ps4"])).toEqual([
    { platform: "PS5", checked: true },
    { platform: "Xbox Series", checked: false },
    { platform: "Switch", checked: false },
    { platform: "PC", checked: true },
  ]);
  expect(platformList(["PS5"])).toBe("PS5");
  expect(platformList(["PS5", "Switch", "PC"])).toBe("PS5, Switch y PC");

  const hades = createGame({ title: "Hades", igdbId: 113112 });
  const library = { games: [hades], copies: [createCopy(hades.id, { platform: "Switch", format: "fisico" }), createCopy(hades.id, { platform: "Switch", format: "digital" })] };
  // Por su número de IGDB aunque el título sea otro; sin él, por el título.
  expect(ownedGame(library, [113112], "Hades: edición")?.platforms).toEqual(["Switch"]);
  expect(ownedGame(library, [null], "Hades")?.game.id).toBe(hades.id);
  expect(ownedGame(library, [1], "Celeste")).toBeNull();

  const groups = groupWishes([
    wish({ title: "Hades", platform: "PC", igdbId: 113112 }),
    wish({ title: "Celeste", platform: "Switch", igdbId: 2 }),
    wish({ title: "Escrito a mano", platform: "PS5" }),
  ]);
  const missing = missingPlatforms(groups, { "113112": ["PC", "Switch", "PS5", "Xbox One"], "2": ["Switch"] }, (g) => (g[0].igdbId === 113112 ? ["Switch"] : []));
  // Celeste no echa nada en falta; el escrito a mano no se sabe.
  expect(missing.map((m) => [m.group[0].title, m.choices])).toEqual([
    [
      "Hades",
      [
        { platform: "PS5", checked: true },
        { platform: "Switch", checked: false },
      ],
    ],
  ]);
});

test("al añadir un deseo del catálogo, un deseo por cada plataforma marcada; se puede añadir otra", async ({ page }) => {
  const hades = createGame({ title: "Hades II", igdbId: 1 });
  await withLibrary(page, [wish({ title: "Celeste", platform: "PC" }), wish({ title: "Hades II", platform: "PS4", igdbId: 1 })], {
    games: [hades],
    copies: [createCopy(hades.id, { platform: "Switch", format: "digital" })],
  });
  await page.route("**/api/catalogo?*", (route) =>
    route.fulfill({
      json: { ok: true, results: [{ igdbId: 1, title: "Hades II", year: 2025, coverUrl: null, platforms: ["PS5", "PS4", "Xbox Series", "Switch 2", "Switch", "PC", "Mac"], genres: [] }] },
    }),
  );
  await page.route("**/api/catalogo/versiones", (route) => route.fulfill({ json: { ok: true, originals: {}, platforms: {} } }));
  await openApp(page, "/deseos");
  await page.getByRole("button", { name: "Añadir deseo" }).click();
  const dialog = page.getByRole("dialog", { name: "Añadir a la lista de deseos" });
  await dialog.getByRole("combobox", { name: "Título" }).fill("Hades");
  await dialog.getByRole("option", { name: /Hades II/ }).click();

  // Las de IGDB que conoce la app, sin la ya deseada (PS4); Xbox y la que ya tienes (Switch), sin marcar.
  const set = dialog.getByRole("group", { name: "Plataformas" });
  await expect(set.getByRole("checkbox")).toHaveCount(5);
  for (const p of ["PS5", "Switch 2", "PC"]) await expect(set.getByRole("checkbox", { name: p })).toBeChecked();
  await expect(set.getByRole("checkbox", { name: "Xbox Series" })).not.toBeChecked();
  await expect(set.getByRole("checkbox", { name: "Switch ya lo tienes" })).not.toBeChecked();
  await expect(dialog.getByLabel("Plataforma deseada")).toHaveCount(0);
  await expect(dialog.getByText("Ya lo deseas en PS4; aquí, las demás.")).toBeVisible();

  // Ninguna marcada: no deja.
  for (const p of ["PS5", "Switch 2", "PC"]) await set.getByRole("checkbox", { name: p }).uncheck();
  await dialog.getByRole("button", { name: "Añadir deseo" }).click();
  await expect(dialog.getByText("Marca al menos una plataforma.")).toBeVisible();
  await set.getByRole("checkbox", { name: "PS5" }).check();
  await set.getByRole("checkbox", { name: "PC" }).check();

  // Otra que IGDB no dice: se añade marcada; la ya deseada, no.
  const other = set.getByLabel("Otra plataforma");
  await other.selectOption("PS4");
  await set.getByRole("button", { name: "Añadir" }).click();
  await expect(set.getByText("Ya lo deseas en PS4.")).toBeVisible();
  await other.selectOption("Meta Quest");
  await set.getByRole("button", { name: "Añadir" }).click();
  await expect(set.getByRole("checkbox", { name: "Meta Quest" })).toBeChecked();

  await dialog.getByLabel("Precio objetivo (€)").fill("20");
  await dialog.getByRole("button", { name: "Añadir deseo" }).click();
  await expect(page.getByText("«Hades II» añadido a tu lista de deseos en PS5, PC y Meta Quest")).toBeVisible();
  await expect
    .poll(async () => (await storedWishes(page)).filter((w) => w.title === "Hades II").map((w) => `${w.platform} ${w.igdbId} ${w.targetPrice}`).sort())
    .toEqual(["Meta Quest 1 20", "PC 1 20", "PS4 1 null", "PS5 1 20"]);
});

test("a los deseos que les faltan plataformas se les proponen en el «⋯» del juego, y las que no quieras no vuelven a salir", async ({ page }) => {
  const hades = createGame({ title: "Hades", igdbId: 113112 });
  await withLibrary(page, [wish({ title: "Hades", platform: "PC", igdbId: 113112 }), wish({ title: "Celeste", platform: "Switch", igdbId: 2 }), wish({ title: "Tunic", platform: "PS5", igdbId: 3 })], {
    games: [hades],
    copies: [createCopy(hades.id, { platform: "Switch", format: "fisico" })],
  });
  const asked: number[][] = [];
  await page.route("**/api/catalogo/versiones", (route) => {
    asked.push((route.request().postDataJSON() as { igdbIds: number[] }).igdbIds);
    return route.fulfill({ json: { ok: true, originals: {}, platforms: { "113112": ["PC", "Switch", "PS5", "Xbox Series"], "2": ["Switch"], "3": ["PS5", "PC"] } } });
  });
  await page.route("**/api/catalogo/lanzamientos", (route) => route.fulfill({ json: { ok: true, launches: {} } }));
  await openApp(page, "/deseos");
  const deseos = page.getByRole("region", { name: "Deseos" });
  // El «⋯» del juego lo dice a quien no ve la pantalla; dentro, «Otras plataformas · 1». Celeste no echa nada en falta.
  const hadesMenu = deseos.getByRole("button", { name: "Opciones de «Hades» (1 plataforma por añadir)" });
  await expect(hadesMenu).toBeVisible();
  await expect(deseos.getByRole("button", { name: "Opciones de «Tunic» (1 plataforma por añadir)" })).toBeVisible();
  await expect(deseos.getByRole("button", { name: "Opciones de «Celeste»", exact: true })).toBeVisible();
  await expect(deseos.getByRole("button", { name: /^Otras plataformas de/ }).filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Plataformas que faltan" })).toHaveCount(0);
  expect(asked).toEqual([[2, 3, 113112]]);

  // Su cuadro: Xbox y la que ya tienes, sin marcar.
  await hadesMenu.click();
  const other = deseos.getByRole("button", { name: "Otras plataformas de «Hades»: PS5" });
  await expect(other).toHaveText(/^Otras plataformas\s*· 1$/);
  await other.click();
  const dialog = page.getByRole("dialog", { name: "Otras plataformas de «Hades»" });
  await expect(dialog).toContainText("ya lo deseas en PC");
  const checks = dialog.getByRole("group", { name: "Plataformas para Hades" });
  await expect(checks.getByRole("checkbox", { name: "PS5" })).toBeChecked();
  await expect(checks.getByRole("checkbox", { name: "Xbox Series" })).not.toBeChecked();
  await expect(checks.getByRole("checkbox", { name: "Switch ya lo tienes" })).not.toBeChecked();
  await dialog.getByRole("button", { name: "Añadir 1 plataforma" }).click();
  await expect(page.getByText("Hades: añadido para PS5")).toBeVisible();
  // Lo que se dejó sin marcar (Xbox y Switch) no vuelve a proponerse: ni punto ni opción.
  await expect(deseos.getByRole("button", { name: "Opciones de «Hades»", exact: true })).toBeVisible();
  await expect(deseos.getByRole("button", { name: /^Otras plataformas de «Hades»/ })).toHaveCount(0);

  // Tunic en PC, no: se desmarca y se guarda; tampoco vuelve.
  await deseos.getByRole("button", { name: "Opciones de «Tunic» (1 plataforma por añadir)" }).click();
  await deseos.getByRole("button", { name: "Otras plataformas de «Tunic»: PC" }).click();
  const tunic = page.getByRole("dialog", { name: "Otras plataformas de «Tunic»" });
  await tunic.getByRole("checkbox", { name: "PC" }).uncheck();
  await tunic.getByRole("button", { name: "Guardar" }).click();
  await expect(deseos.getByRole("button", { name: /por añadir\)$/ })).toHaveCount(0);
  await expect
    .poll(async () => (await storedWishes(page)).map((w) => `${w.title} ${w.platform}`).sort())
    .toEqual(["Celeste Switch", "Hades PC", "Hades PS5", "Tunic PS5"]);

  // Al volver, ni pregunta otra vez a IGDB (lo guardado vale una semana) ni sale nada.
  await page.reload();
  await expect(deseos.getByRole("listitem").filter({ hasText: "Tunic" }).first()).toBeVisible();
  await expect(deseos.getByRole("button", { name: /por añadir\)$/ })).toHaveCount(0);
  expect(asked).toHaveLength(1);
});
