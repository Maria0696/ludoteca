import { type Page, expect, test } from "@playwright/test";
import { canAskContents } from "../../src/lib/contents";
import { type Copy, type Game, type GameType, createCopy, createGame } from "../../src/lib/model";
import { seedLibrary } from "./helpers";
import { CONTENTS } from "./igdb-contents";

/* En la ficha, «¿Qué trae?»: lo que trae un juego que ya tienes, de IGDB, para marcar lo que tengas. */

const game = (title: string, igdbId: number | null, gameType: GameType | null = null, patch: Partial<Game> = {}): Game => ({
  ...createGame({ title }),
  igdbId,
  gameType,
  ...patch,
});
const ps4 = (g: Game): Copy => createCopy(g.id, { platform: "PS4", format: "fisico" });

test("solo se pregunta por juegos de IGDB que pueden traer algo", () => {
  const one = (g: Game) => [ps4(g)];
  for (const type of [null, "main", "bundle", "edition"] as const) {
    const g = game("X", 1, type);
    expect(canAskContents(g, one(g))).toBe(true);
  }
  const noIgdb = game("X", null);
  expect(canAskContents(noIgdb, one(noIgdb))).toBe(false);
  for (const type of ["dlc", "expansion", "pack", "update"] as const) {
    const g = game("X", 1, type);
    expect(canAskContents(g, one(g))).toBe(false);
  }
  expect(canAskContents(game("X", 1), [])).toBe(false);
});

/* En pantalla, con IGDB simulado. */

const arkham = game("Batman: Arkham Knight", 501, "main");
const family = game("Batman: Arkham Knight - A Matter of Family", 11, "dlc", { versionOf: 501 });

/** Siembra la biblioteca, simula lo que trae cada juego y abre la ficha de `open`. Cuenta las peticiones. */
async function onDetail(
  page: Page,
  { games, copies, open, contents = (id) => ({ json: { ok: true, ...CONTENTS[id] } }) }: { games: Game[]; copies: Copy[]; open: Game; contents?: (id: number) => object | Promise<object> },
) {
  const asked = { count: 0 };
  await page.route("**/api/catalogo/contenido?*", async (route) => {
    asked.count++;
    return route.fulfill(await contents(Number(new URL(route.request().url()).searchParams.get("id"))));
  });
  await seedLibrary(page, { games, copies });
  await page.goto(`/juego/${open.id}`);
  await expect(page.getByRole("heading", { level: 1, name: open.title })).toBeVisible();
  return asked;
}

const dlcWindow = (page: Page) => page.getByRole("region", { name: "Contenido descargable" });
const sheet = (page: Page, title: string) => page.getByRole("dialog", { name: `¿Qué trae «${title}»?` });

test("en la ficha, «¿Qué trae?» abre la lista y añade el DLC dentro del juego", async ({ page }) => {
  await onDetail(page, { games: [arkham, family], copies: [ps4(arkham), ps4(family)], open: arkham });
  await dlcWindow(page).getByRole("button", { name: "¿Qué trae?" }).click();
  const dialog = sheet(page, "Batman: Arkham Knight");
  const list = dialog.getByRole("region", { name: "¿Tienes también algo de esto?" });
  await expect(list.getByRole("listitem").filter({ hasText: "A Matter of Family" })).toContainText("Ya lo tienes");
  await list.getByRole("checkbox", { name: "Season of Infamy" }).check();
  await list.getByRole("button", { name: "Añadir 1" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("1 DLC añadido a Batman: Arkham Knight")).toBeVisible();
  await expect(dlcWindow(page)).toContainText("2 DLC");
  await expect(dlcWindow(page)).toContainText("Season of Infamy");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(dlcWindow(page)).toContainText("1 DLC");
});

test("cerrar la hoja con la X no añade nada", async ({ page }) => {
  await onDetail(page, { games: [arkham, family], copies: [ps4(arkham), ps4(family)], open: arkham });
  await dlcWindow(page).getByRole("button", { name: "¿Qué trae?" }).click();
  const dialog = sheet(page, "Batman: Arkham Knight");
  await dialog.getByRole("checkbox", { name: "Season of Infamy" }).check();
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(dlcWindow(page)).toContainText("1 DLC");
  await expect(dlcWindow(page)).not.toContainText("Season of Infamy");
});

test("sin DLC apuntado, la ventana sale pequeña con el botón; en un DLC o sin IGDB, no", async ({ page }) => {
  const loose = game("Juego sin IGDB", null);
  await onDetail(page, { games: [arkham, family, loose], copies: [ps4(arkham), ps4(family), ps4(loose)], open: family });
  await expect(page.getByRole("button", { name: "¿Qué trae?" })).toHaveCount(0);
  await expect(dlcWindow(page)).toHaveCount(0);
  await page.goto(`/juego/${loose.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Juego sin IGDB" })).toBeVisible();
  await expect(page.getByRole("button", { name: "¿Qué trae?" })).toHaveCount(0);
  await expect(dlcWindow(page)).toHaveCount(0);
});

test("un juego sin DLC apuntado enseña la ventana pequeña con el botón", async ({ page }) => {
  await onDetail(page, { games: [arkham], copies: [ps4(arkham)], open: arkham });
  await expect(dlcWindow(page)).toContainText("Ninguno apuntado. Mira en IGDB qué tiene y marca lo que tengas.");
  await expect(dlcWindow(page).getByRole("button", { name: "¿Qué trae?" })).toBeVisible();
});
