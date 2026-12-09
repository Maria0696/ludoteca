import { type Page, expect, test } from "@playwright/test";
import { type WishItem, createCopy, createGame } from "../../src/lib/model";
import type { UpcomingGame } from "../../src/lib/releases";

/* Lanzamientos en el móvil: la lista en la primera pantalla; arriba, las plataformas en una hoja, la semana y el mes plegado. */

const stamp = "2026-11-27T10:00:00.000Z";
const game = (patch: Partial<UpcomingGame> & Pick<UpcomingGame, "igdbId" | "title" | "launches">): UpcomingGame => ({
  coverUrl: null,
  hypes: 20,
  expansion: false,
  ...patch,
});
const upcoming = [
  game({ igdbId: 1, title: "Attack on Titan 3", hypes: 17, launches: { PC: "2026-12-07", PS5: "2026-12-07", "Switch 2": "2026-12-10" } }),
  game({ igdbId: 3, title: "Silver Palace", hypes: 144, launches: { PS5: "2026-12-14" } }),
  game({ igdbId: 4, title: "Armatus", hypes: 30, launches: { PC: "2027-01-07" } }),
  game({ igdbId: 6, title: "God of War Laufey", hypes: 8, launches: { PS5: "2027-T2" } }),
];
const wish: WishItem = {
  id: crypto.randomUUID(),
  title: "God of War Laufey",
  coverUrl: null,
  igdbId: 6,
  platform: "PS5",
  launch: "2027-T2",
  priority: "media",
  targetPrice: null,
  notes: null,
  genres: [],
  prices: [],
  createdAt: stamp,
  updatedAt: stamp,
};

async function open(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-06T10:00:00"));
  await page.route("**/api/catalogo/proximos", (route) => route.fulfill({ json: { ok: true, games: upcoming } }));
  await page.goto("/offline.html");
  await page.evaluate(() => localStorage.setItem("ludoteca:titulo-visto", new Intl.DateTimeFormat("sv-SE").format(new Date())));
  const g = createGame({ title: "Tunic" });
  await page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("ludoteca", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("library");
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction("library", "readwrite");
          tx.objectStore("library").put(value, "data");
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
    {
      games: [g],
      copies: ["PC", "PS5", "Switch 2", "Meta Quest"].map((platform) => createCopy(g.id, { platform, format: "digital" })),
      wishlist: [wish],
      extras: [],
      wraps: [],
      format: 2,
    },
  );
  await page.goto("/lanzamientos");
  await expect(page.getByRole("heading", { level: 1, name: "Lanzamientos" })).toBeVisible();
}

const calendar = (page: Page) => page.getByRole("region", { name: "Calendario" });
const day = (page: Page, name: string) => calendar(page).getByRole("group", { name, exact: true });

test("en el móvil, la lista sale en la primera pantalla y de todos los meses seguidos", async ({ page }) => {
  await open(page);
  // Arriba, dos botones en vez de las casillas y del mes entero.
  await expect(page.getByRole("button", { name: "Plataformas todas" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Plataformas" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mes entero" })).toHaveAttribute("aria-expanded", "false");
  await expect(calendar(page).getByRole("heading", { level: 2, name: "diciembre 2026" })).toHaveCount(0);

  // El primer día con algo ya se ve sin bajar.
  const first = (await day(page, "7 de diciembre").boundingBox())!;
  expect(first.y).toBeLessThan(page.viewportSize()!.height - 120);
  // La agenda sigue en enero sin cambiar de mes, con el nombre del mes encima.
  await expect(calendar(page).getByRole("heading", { level: 3, name: "enero 2027" })).toBeAttached();
  await expect(day(page, "7 de enero")).toContainText("Armatus");
  // Las plataformas en una línea y, para añadir a deseos, el corazón.
  await expect(day(page, "7 de diciembre")).toContainText("PC");
  await day(page, "7 de enero").getByRole("button", { name: "Añadir Armatus a deseos" }).click();
  await expect(page.getByText("«Armatus» añadido a tu lista de deseos en PC")).toBeVisible();
  await expect(day(page, "7 de enero").getByRole("link", { name: "En deseos" })).toBeVisible();

  // Nada se sale de lado.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("en el móvil, la semana lleva a cada día; el mes entero se despliega, y al plegarlo la semana es la del día elegido", async ({ page }) => {
  await open(page);
  const week = page.getByRole("group", { name: "Semana" });
  await expect(week).toContainText("Del 30 de noviembre al 6 de diciembre");
  await expect(week.getByRole("button", { name: "Semana anterior" })).toBeDisabled();
  await week.getByRole("button", { name: "Semana siguiente" }).click();
  await expect(week).toContainText("Del 7 al 13 de diciembre");
  await week.getByRole("button", { name: "7 de diciembre: 1 juego" }).click();
  await expect(day(page, "7 de diciembre")).toBeFocused();
  await expect(day(page, "7 de diciembre")).toHaveAttribute("data-picked", "true");

  await page.getByRole("button", { name: "Mes entero" }).click();
  await expect(page.getByRole("button", { name: "Mes entero" })).toHaveAttribute("aria-expanded", "true");
  await expect(calendar(page).getByRole("heading", { level: 2, name: "diciembre 2026" })).toBeVisible();
  await expect(week).toHaveCount(0);
  await calendar(page).getByRole("button", { name: "14 de diciembre: 1 juego" }).click();
  await expect(day(page, "14 de diciembre")).toBeFocused();
  await page.getByRole("button", { name: "Mes entero" }).click();
  await expect(page.getByRole("group", { name: "Semana" })).toContainText("Del 14 al 20 de diciembre");
});

test("en el móvil, las plataformas se eligen en una hoja", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Plataformas todas" }).click();
  const sheet = page.getByRole("dialog", { name: "Plataformas" });
  const checks = sheet.getByRole("group", { name: "Plataformas" });
  await expect(checks.getByRole("button")).toHaveText(["PC", "PS5", "Switch 2", "Meta Quest"]);
  await checks.getByRole("button", { name: "PS5" }).click();
  await expect(checks.getByRole("button", { name: "PS5" })).toHaveAttribute("aria-pressed", "false");
  await sheet.getByRole("button", { name: "Ver juegos" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Plataformas 3 de 4" })).toBeVisible();
  // Sin PS5, Silver Palace ya no sale.
  await expect(day(page, "14 de diciembre")).toHaveCount(0);
});
