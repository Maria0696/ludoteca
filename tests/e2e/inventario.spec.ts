import { type Locator, type Page, expect, test } from "@playwright/test";
import { addGame, cards, choosePlatform, openApp } from "./helpers";

async function openFicha(page: Page, title: string) {
  await cards(page).getByRole("link", { name: new RegExp(title) }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  return page.getByRole("region", { name: "Tus copias" });
}

/** La línea de una copia (se abre y se cierra al tocarla): empieza por su plataforma y su formato. */
const copyRow = (copies: Locator, platform: string) => copies.getByRole("button", { name: new RegExp(`^${platform} (Físico|Digital)`) });

test("cada copia enseña sus datos y se cambian sin abrir ninguna ventana", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Celeste", platform: "Switch", format: "Físico" });
  const inventory = await openFicha(page, "Celeste");
  // Las copias llegan plegadas: se abre la que se quiere ver.
  await expect(copyRow(inventory, "Switch")).toHaveAttribute("aria-expanded", "false");
  await copyRow(inventory, "Switch").click();

  await inventory.getByRole("button", { name: /^Tienda/ }).click();
  await inventory.getByLabel("Tienda").fill("GAME");
  await inventory.getByLabel("Tienda").press("Enter");
  await expect(inventory.getByRole("button", { name: /^Tienda: GAME/ })).toBeFocused();

  // Otra copia desde «Añadir copia»: el cofre la deja abierta en Tus copias.
  await inventory.getByRole("button", { name: "Añadir copia" }).click();
  const dialog = page.getByRole("dialog");
  await choosePlatform(dialog, "PC");
  await dialog.getByRole("radio", { name: "Digital", exact: true }).click();
  await dialog.getByRole("button", { name: "Añadir copia" }).click();
  await dialog.getByRole("button", { name: "Apuntar detalles" }).click();
  await expect(dialog).toBeHidden();
  await expect(copyRow(inventory, "PC")).toHaveAttribute("aria-expanded", "true");
  await expect(copyRow(inventory, "PC")).toBeFocused();
  await expect(inventory.getByRole("button", { name: /^Tienda: añadir/ })).toBeVisible();

  // Cada copia guarda lo suyo.
  await copyRow(inventory, "Switch").click();
  await expect(inventory.getByRole("button", { name: /^Tienda: GAME/ })).toBeVisible();

  // Los campos que dependen de otro aparecen y desaparecen con él.
  await inventory.getByLabel("Disponibilidad").selectOption("suscripcion");
  await expect(inventory.getByRole("button", { name: /^Servicio/ })).toBeVisible();
  await inventory.getByLabel("Disponibilidad").selectOption("comprado");
  await expect(inventory.getByRole("button", { name: /^Servicio/ })).toHaveCount(0);

  await inventory.getByRole("button", { name: /^Prestada a/ }).click();
  await inventory.getByLabel("Prestada a").fill("Lucía");
  await inventory.getByLabel("Prestada a").press("Enter");
  await expect(inventory.getByRole("button", { name: /^Prestada desde/ })).toBeVisible();
  await inventory.getByRole("button", { name: /^Prestada a: Lucía/ }).click();
  await inventory.getByLabel("Prestada a").fill("");
  await inventory.getByLabel("Prestada a").press("Enter");
  await expect(inventory.getByRole("button", { name: /^Prestada desde/ })).toHaveCount(0);

  // Plataforma: de la lista o escrita a mano.
  await inventory.getByLabel("Plataforma", { exact: true }).selectOption("PS1");
  await expect(copyRow(inventory, "PS1")).toBeVisible();
  await inventory.getByLabel("Plataforma", { exact: true }).selectOption({ label: "Otra…" });
  await inventory.getByLabel("Nombre de la plataforma").fill("Neo Geo");
  await inventory.getByLabel("Nombre de la plataforma").press("Enter");
  await expect(copyRow(inventory, "Neo Geo")).toBeVisible();

  // Con dos copias, al volver cada una está en su línea: se abre al tocarla.
  await page.reload();
  await expect(copyRow(inventory, "Neo Geo")).toHaveAttribute("aria-expanded", "false");
  await copyRow(inventory, "Neo Geo").click();
  await expect(inventory.getByRole("button", { name: /^Tienda: GAME/ })).toBeVisible();

  // Quitar una copia se puede deshacer.
  await inventory.getByRole("button", { name: "Eliminar la copia de Neo Geo" }).click();
  await expect(copyRow(inventory, "Neo Geo")).toHaveCount(0);
  await expect(copyRow(inventory, "PC")).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(copyRow(inventory, "Neo Geo")).toBeVisible();
});

test("desde el cofre, «Apuntar detalles» lleva a las copias del juego nuevo", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await page.getByRole("button", { name: "Añadir juego" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Añadir juego" });
  await dialog.getByLabel("Título").fill("Tunic");
  await choosePlatform(dialog, "PS5");
  await dialog.getByRole("button", { name: "Añadir a la biblioteca" }).click();
  await dialog.getByRole("button", { name: "Apuntar detalles" }).click();

  await expect(page).toHaveURL(/\/juego\//);
  await expect(page.getByRole("heading", { level: 1, name: "Tunic" })).toBeVisible();
  const inventory = page.getByRole("region", { name: "Tus copias" });
  await expect(copyRow(inventory, "PS5")).toBeFocused();
  await expect(copyRow(inventory, "PS5")).toHaveAttribute("aria-expanded", "true");
  await expect(inventory).toBeInViewport();

  // Volver a la ficha más tarde no repite el aviso.
  await page.goBack();
  await expect(page).toHaveURL(/\/biblioteca/);
  await cards(page).getByRole("link", { name: /Tunic/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tunic" })).toBeVisible();
  await expect(copyRow(inventory, "PS5")).not.toBeFocused();
});

test("«En tu ludoteca» es la fecha de compra apuntada, no el día de meterlo en la app", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Hades", platform: "Switch 2" });
  const inventory = await openFicha(page, "Hades");
  const record = page.getByRole("region", { name: "Tu partida" }).getByRole("listitem").filter({ hasText: "En tu ludoteca" });
  await expect(record).toContainText("---");

  await copyRow(inventory, "Switch 2").click();
  await inventory.getByRole("button", { name: /^Fecha de adquisición/ }).click();
  await inventory.getByLabel("Fecha de adquisición").fill("05/11/2026");
  await inventory.getByLabel("Fecha de adquisición").press("Enter");
  await expect(record).toContainText("5 nov 2026");
});

test("en el móvil, con un título largo, nada se sale de la pantalla", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "The Legend of Zelda: Tears of the Kingdom", platform: "Xbox Series" });
  const inventory = await openFicha(page, "The Legend of Zelda: Tears of the Kingdom");
  await expect(inventory).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("un juego sin copias lo dice y deja añadir una", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Inside", platform: "PS4" });
  const inventory = await openFicha(page, "Inside");
  await copyRow(inventory, "PS4").click();
  await inventory.getByRole("button", { name: "Eliminar la copia de PS4" }).click();
  await expect(inventory.getByText("Aún no tienes ninguna copia.", { exact: false })).toBeVisible();
  await inventory.getByRole("button", { name: "Añadir copia" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("una copia física no pregunta por caja ni carátula: se dan por hechas; una digital, sí", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await addGame(page, { title: "Celeste", platform: "Switch", format: "Físico" });
  const inventory = await openFicha(page, "Celeste");
  await copyRow(inventory, "Switch").click();
  await expect(inventory.getByRole("button", { name: /^Tienda/ })).toBeVisible();
  await expect(inventory.getByLabel(/^Tengo caja/)).toHaveCount(0);
  await expect(inventory.getByLabel("Tiene la carátula completa")).toHaveCount(0);
  await expect(inventory.getByText("Carátula imprimible")).toHaveCount(0);
  // Al pasarla a digital, la caja decorativa y su carátula vuelven a tener sentido.
  await inventory.getByRole("radiogroup", { name: "Formato" }).getByRole("radio", { name: "Digital" }).click();
  await expect(inventory.getByLabel("Tengo caja (decorativa)")).toBeVisible();
  await expect(inventory.getByLabel("Tiene la carátula completa")).toBeVisible();
  // El enlace a una carátula imprimible ya no se pide en ninguna copia.
  await expect(inventory.getByText("Carátula imprimible")).toHaveCount(0);
});
