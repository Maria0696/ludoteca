import { expect, test } from "@playwright/test";
import { addGame, cards, choosePlatform, expectCarcasaText, loadDemo, openApp, screenSettled, seedDemo } from "./helpers";

const LONG_TITLE = "Un juego con un título larguísimo que no tiene carátula todavía";

test("la bienvenida de una biblioteca vacía cabe en el móvil y se toca con el pulgar", async ({ page }) => {
  await openApp(page, "/");
  const welcome = page.getByRole("region", { name: "Bienvenida a tu ludoteca" });
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `se sale a ${width}px`).toBeLessThanOrEqual(0);
    const box = await welcome.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    // Nada de dentro se sale de la ventana, ni queda tapado por la barra superior.
    const spill = await welcome.evaluate((el) => {
      const right = el.getBoundingClientRect().right;
      return Math.max(...[...el.querySelectorAll("*")].map((c) => c.getBoundingClientRect().right - right));
    });
    expect(spill, `algo se sale de la ventana a ${width}px`).toBeLessThanOrEqual(0);
    const barBottom = (await page.locator("header").first().boundingBox())!;
    expect(box!.y, `la ventana queda bajo la barra a ${width}px`).toBeGreaterThanOrEqual(barBottom.y + barBottom.height);
    await expectCarcasaText(page.locator("main"));
    for (const name of ["Añadir el primer juego", "Probar con datos de demostración"]) {
      const button = welcome.getByRole("button", { name });
      await expect(button).toBeInViewport();
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  }
});

test("Estadísticas, ¿A qué juego? y Ajustes caben en el móvil", async ({ page }) => {
  await loadDemo(page);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  await page.goto("/estadisticas");
  await expect(page.getByRole("region", { name: "Marcador" })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
  // Las cifras grandes caben en su celda.
  const spill = await page.getByRole("region", { name: "Marcador" }).locator("dd").evaluateAll((els) => els.map((e) => e.scrollWidth - e.clientWidth));
  for (const s of spill) expect(s).toBeLessThanOrEqual(0);
  await expectCarcasaText(page.locator("main"));

  await page.goto("/que-juego");
  await expect(page.getByRole("heading", { name: /^Mis propuestas/ })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await expectCarcasaText(page.locator("main"));

  await page.goto("/ajustes");
  await expect(page.getByRole("heading", { level: 1, name: "Ajustes" })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await expectCarcasaText(page.locator("main"));
});

test("Deseos cabe en el móvil", async ({ page }) => {
  await loadDemo(page);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  await page.goto("/deseos");
  await page.getByRole("button", { name: "Añadir deseo" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Título").fill(LONG_TITLE);
  // Una nota con una dirección larga, sin espacios, no puede salirse de la ventana.
  await dialog.getByLabel("Notas").fill("https://www.ejemplo-de-tienda.es/ofertas/videojuegos/un-juego-con-un-titulo-larguisimo");
  await dialog.getByRole("button", { name: "Añadir deseo" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: LONG_TITLE })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await expectCarcasaText(page.locator("main"));
  // Las acciones de cada deseo se tocan con el pulgar: 44 px de alto.
  const actionHeights = await page.getByRole("region", { name: "Deseos" }).getByRole("button").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  for (const h of actionHeights) expect(h).toBeGreaterThanOrEqual(44);

  await expectCarcasaText(page.locator("main"));
});

test("en el móvil se navega con la barra inferior y se añade desde la hoja", async ({ page }) => {
  await loadDemo(page);
  const nav = page.getByRole("navigation", { name: "Principal" }).last();
  await nav.getByRole("link", { name: "Jugar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "¿A qué juego?" })).toBeVisible();
  await nav.getByRole("link", { name: "Biblioteca" }).click();
  await expect(cards(page).first()).toBeVisible();

  // Nada desborda horizontalmente.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // Filtros y orden en la hoja inferior.
  await page.getByRole("button", { name: /^Filtros/ }).click();
  const sheet = page.getByRole("dialog", { name: "Ordenar y filtrar" });
  await sheet.getByRole("button", { name: "Jugando" }).click();
  await sheet.getByRole("button", { name: /^Ver \d+ juegos?$/ }).click();
  for (const text of await cards(page).allInnerTexts()) expect(text).toContain("Jugando");

  // Alta rápida con el botón de la barra superior.
  await page.getByRole("button", { name: "Añadir juego" }).click();
  const dialog = page.getByRole("dialog", { name: "Añadir juego" });
  // A menos de 16 px el iPhone hace zoom al tocar el campo.
  expect(await dialog.getByLabel("Título").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  await dialog.getByLabel("Título").fill("Tetris Effect");
  await choosePlatform(dialog, "PS5");
  await dialog.getByRole("button", { name: "Añadir a la biblioteca" }).click();
  await expect(dialog.getByRole("heading", { name: "¡Has conseguido Tetris Effect!" })).toBeVisible();
  await dialog.getByRole("button", { name: "Cerrar" }).click();

  // Objetivos táctiles de al menos 44 px en la barra inferior.
  const heights = await nav.getByRole("link").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  for (const h of heights) expect(h).toBeGreaterThanOrEqual(44);

  // En un móvil estrecho, la barra inferior cabe y su letra se lee.
  await page.setViewportSize({ width: 360, height: 780 });
  const sizes = await nav.getByRole("link").evaluateAll((els) => els.map((e) => [parseFloat(getComputedStyle(e).fontSize), getComputedStyle(e).fontFamily] as const));
  for (const [size, family] of sizes) {
    expect(size).toBeGreaterThanOrEqual(18);
    expect(family).toMatch(/VT323/i);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  // Cada nombre cabe en su columna, sin invadir la de al lado.
  const spill = await nav.getByRole("link").evaluateAll((els) => els.map((e) => e.scrollWidth - e.clientWidth));
  for (const s of spill) expect(s).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 412, height: 915 });

  // El menú del inicio cabe en el móvil y cambia de apartado al tocarlo.
  await nav.getByRole("link", { name: "Inicio" }).click();
  await expect(page.getByRole("heading", { name: "Partidas guardadas" })).toBeVisible();
  await page.getByRole("group", { name: "Menú principal" }).getByRole("button", { name: "Estadísticas" }).click();
  await expect(page.getByRole("heading", { name: "Tu colección" })).toBeVisible();
  const overflowInicio = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflowInicio).toBeLessThanOrEqual(0);
});

test("¿A qué juego? en el móvil: las propuestas primero y la sesión en una hoja", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/que-juego");
  const results = page.getByRole("region", { name: /^Mis propuestas/ });
  // La primera propuesta se ve sin bajar: la respuesta va antes que las preguntas.
  await expect(results.getByRole("heading", { level: 3 }).first()).toBeInViewport();
  await expect(page.getByRole("form", { name: "Tu sesión" })).toBeHidden();
  // La sesión, resumida en una línea, con «Ajustar».
  const summary = results.getByText("1 h · Cualquier plataforma · Sola");
  await expect(summary).toBeVisible();
  await results.getByRole("button", { name: "Ajustar la sesión" }).click();
  const sheet = page.getByRole("dialog", { name: "Tu sesión" });
  await expect(sheet).toBeVisible();
  await expectCarcasaText(sheet);
  await sheet.getByRole("combobox", { name: "Compañía", exact: true }).selectOption({ label: "Acompañada" });
  // El valor más largo cabe entre las flechas sin cortarse.
  const mood = sheet.getByRole("combobox", { name: "Experiencia", exact: true });
  await mood.selectOption({ label: "Partida rápida" });
  const room = await mood.evaluate((el) => {
    const select = el as HTMLSelectElement;
    const s = getComputedStyle(select);
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.font = `${s.fontSize} ${s.fontFamily}`;
    return select.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - ctx.measureText(select.options[select.selectedIndex].text).width;
  });
  expect(room).toBeGreaterThanOrEqual(0);
  await mood.selectOption({ label: "Cualquiera" });
  // Las flechas, a un toque del pulgar: de «1 h» a «2 h».
  const next = sheet.getByRole("button", { name: "Tiempo: siguiente" });
  expect((await next.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  await next.click();
  await sheet.getByRole("button", { name: /^Ver \d+ propuestas?$/ }).click();
  await expect(sheet).toBeHidden();
  await expect(results.getByText("2 h · Cualquier plataforma · Acompañada")).toBeVisible();
  await expect(results.getByText("Se puede jugar acompañada.").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expectCarcasaText(page.locator("main"));
});

/** Que se vea entero y que la barra inferior no lo tape. */
async function expectReachable(page: import("@playwright/test").Page, target: import("@playwright/test").Locator, what: string) {
  await expect(target, `${what}: a la vista`).toBeInViewport({ ratio: 1 });
  const nav = (await page.getByRole("navigation", { name: "Principal" }).last().boundingBox())!;
  const box = (await target.boundingBox())!;
  expect(box.y + box.height, `${what}: por encima de la barra inferior`).toBeLessThanOrEqual(nav.y);
}

test("en el móvil, lo frecuente queda al alcance del pulgar sin bajar", async ({ page }) => {
  await loadDemo(page);
  // Un texto que no cabe en su botón se parte o se corta: ni lo uno ni lo otro.
  const fits = async (target: import("@playwright/test").Locator, what: string) => {
    const [w, h] = await target.evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight]);
    expect(w, `${what}: el texto cabe a lo ancho`).toBeLessThanOrEqual(0);
    expect(h, `${what}: el texto cabe a lo alto`).toBeLessThanOrEqual(0);
  };
  for (const [width, height] of [[390, 844], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const played = page.getByRole("button", { name: "He jugado hoy" });
    await expectReachable(page, played, `Inicio a ${width}px, «He jugado hoy»`);
    await fits(played, `Inicio a ${width}px, «He jugado hoy»`);
    await fits(page.getByRole("link", { name: "Ver ficha" }), `Inicio a ${width}px, «Ver ficha»`);
    // Al recorrer las partidas, las acciones van con la elegida: si quedan tras la barra inferior, la página baja sola.
    await page.getByRole("group", { name: "Partidas guardadas" }).getByRole("button").last().click();
    const action = page.getByRole("button", { name: /^(He jugado hoy|Retomar)$/ });
    const nav = page.getByRole("navigation", { name: "Principal" }).last();
    await expect
      .poll(async () => (await nav.boundingBox())!.y - ((await action.boundingBox())!.y + (await action.boundingBox())!.height), {
        message: `Inicio a ${width}px, acción de la partida elegida: por encima de la barra inferior`,
      })
      .toBeGreaterThanOrEqual(0);
    await expectReachable(page, action, `Inicio a ${width}px, acción de la partida elegida`);

    await page.goto("/biblioteca");
    await cards(page).getByRole("link", { name: /Hades/ }).first().click();
    // El estado es un botón con el elegido; al tocarlo, los cinco estados se abren debajo, del tamaño de un dedo.
    const statusButton = page.getByRole("button", { name: /^Estado: / });
    await expectReachable(page, statusButton, `Ficha a ${width}px, botón del estado`);
    await statusButton.click();
    // Al abrirse, la página sube lo justo para que el último estado quede encima de la barra.
    const lastStatus = page.getByRole("radiogroup", { name: "Estado" }).getByRole("radio").last();
    await expect
      .poll(async () => (await nav.boundingBox())!.y - ((await lastStatus.boundingBox())!.y + (await lastStatus.boundingBox())!.height), {
        message: `Ficha a ${width}px, la lista de estados abierta: por encima de la barra inferior`,
      })
      .toBeGreaterThanOrEqual(0);
    for (const radio of await page.getByRole("radiogroup", { name: "Estado" }).getByRole("radio").all()) {
      await expectReachable(page, radio, `Ficha a ${width}px, estado «${await radio.textContent()}»`);
      expect((await radio.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await statusButton.click();
    // Favorito, 100 % y Rejugar (o los que haya), en una sola fila.
    const actionTops = await page.locator("header").last().getByRole("button", { name: /^(Favorito|100 %|Al 100 %|Rejugar)$/ }).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(actionTops).size, `Ficha a ${width}px, acciones en una fila`).toBe(1);
    await expectReachable(page, page.getByRole("button", { name: /Inserta moneda/ }), `Ficha a ${width}px, «Inserta moneda»`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("el cofre cabe en el móvil con una plataforma de nombre largo", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openApp(page, "/biblioteca");
  await page.getByRole("button", { name: "Añadir juego" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /^Otra/ }).click();
  await dialog.getByRole("textbox").last().fill("Plataforma de recreativa de los noventa");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await expectCarcasaText(dialog);
});

test("tras añadir, los botones de la escena del cofre caben en el móvil", async ({ page }) => {
  await openApp(page, "/biblioteca");
  await page.getByRole("button", { name: "Añadir juego" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Título").fill("Un juego con un título larguísimo para ver la escena");
  await choosePlatform(dialog, "Switch");
  await dialog.getByRole("button", { name: "Añadir a la biblioteca" }).click();
  for (const name of ["Apuntar detalles", "Añadir otro"]) {
    const button = dialog.getByRole("button", { name });
    await expect(button).toBeVisible();
    const [w, h] = await button.evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight]);
    expect(w, `${name}: cabe a lo ancho`).toBeLessThanOrEqual(0);
    expect(h, `${name}: cabe a lo alto`).toBeLessThanOrEqual(0);
  }
});

test("en un móvil estrecho, «Añadir a la biblioteca» va en una sola línea", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openApp(page, "/biblioteca");
  await page.getByRole("button", { name: "Añadir juego" }).first().click();
  const go = page.getByRole("dialog").getByRole("button", { name: "Añadir a la biblioteca" });
  const lines = await go.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect(lines).toBe(1);
});

test("en el móvil, la cabecera de la biblioteca es corta y los juegos empiezan antes", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/biblioteca");
  const head = page.locator("main header").first();
  await expect(head.getByRole("heading", { level: 1, name: "Biblioteca" })).toBeVisible();
  // Dos filas: título con las vistas, y el recuento en una sola línea.
  expect((await head.boundingBox())!.height).toBeLessThanOrEqual(110);
  const credits = head.getByText(/^22 títulos · 24 copias$/);
  const lines = await credits.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect(lines).toBe(1);
  // Sin «Mis listas»: la fila de plataformas solo tiene plataformas.
  await expect(page.getByRole("link", { name: /Mis listas/ })).toHaveCount(0);
  // «Importar…» sale de la cabecera en el móvil; se llega desde Ajustes, en «Traer juegos».
  await expect(head.getByRole("link", { name: "Importar…" })).toBeHidden();
  await page.goto("/ajustes?apartado=traer");
  const steam = page.getByRole("region", { name: "Traer juegos" }).getByRole("link", { name: /^Steam/ });
  await expect(steam).toBeVisible();
  await expect(steam).toHaveAttribute("href", "/importar?origen=steam");
});

test("en el móvil, el enlace del bocadillo lleva al manual, que cabe en la pantalla", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("pistas-preparadas")) {
      localStorage.removeItem("ludoteca:pistas-vistas");
      sessionStorage.setItem("pistas-preparadas", "1");
    }
  });
  await loadDemo(page);
  await page.goto("/biblioteca");
  await cards(page).getByRole("link", { name: /Hades/ }).first().click();
  await page.getByRole("status", { name: "Pista de la guardiana" }).getByRole("link", { name: "Ver el manual" }).click();
  await expect(page.getByRole("region", { name: "El mapa de la ficha" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("en el móvil, el bocadillo de la guardiana no tapa las casillas del mapa", async ({ page }) => {
  await loadDemo(page);
  for (const [width, height] of [[390, 844], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => localStorage.removeItem("ludoteca:pistas-vistas"));
    await page.goto("/biblioteca");
    await cards(page).getByRole("link", { name: /Hades/ }).first().click();
    const hint = page.getByRole("status", { name: "Pista de la guardiana" });
    await expect(hint).toContainText("¡Toca una!");
    await screenSettled(page);
    // «¡Toca una!»: todas las casillas tienen que poder tocarse mientras lo dice.
    for (const node of await page.getByRole("button", { name: /, (conseguido|pendiente)$/ }).all()) {
      const covered = await node.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return !(hit && (hit === el || el.contains(hit)));
      });
      expect(covered, `${await node.getAttribute("aria-label")} tapada a ${width}px`).toBe(false);
    }
    const box = (await hint.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // El cuadro de la guardiana no tapa el título.
    const talk = (await page.getByRole("status", { name: "Guardiana", exact: true }).boundingBox())!;
    const title = (await page.getByRole("heading", { level: 1, name: "Hades" }).boundingBox())!;
    expect(talk.y + talk.height).toBeLessThanOrEqual(title.y);
  }
});

test("en el móvil, Ajustes son iconos de dos en dos y el panel del elegido justo debajo", async ({ page }) => {
  await loadDemo(page);
  await openApp(page, "/ajustes");
  const tiles = page.getByRole("navigation", { name: "Apartados de Ajustes" });
  const links = tiles.getByRole("link");
  // Se mide cuando la página ya no se recoloca: medir a media carga daba un píxel de diferencia en el CI.
  await expect
    .poll(async () => {
      const [first, second] = await Promise.all([links.nth(0).boundingBox(), links.nth(1).boundingBox()]);
      return Math.round(first!.y) === Math.round(second!.y);
    })
    .toBe(true);
  for (const link of await links.all()) expect(Math.round((await link.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
  await tiles.getByRole("link", { name: /^Cuenta/ }).click();
  await expect(page).toHaveURL(/\?apartado=cuenta$/);
  await expect(page.getByRole("heading", { level: 2, name: "Cuenta" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expectCarcasaText(page.locator("main"));
});

test("el manual cabe en el móvil en todas sus páginas", async ({ page }) => {
  for (let n = 1; n <= 7; n++) {
    await openApp(page, `/manual?pagina=${n}`);
    await expect(page.getByText(`Página ${n} de 7`)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `página ${n}`).toBeLessThanOrEqual(0);
    await expectCarcasaText(page.locator("main"));
    for (const name of ["Anterior", "Siguiente"]) expect(Math.round((await page.getByRole("button", { name }).boundingBox())!.height)).toBeGreaterThanOrEqual(44);
  }
});

test("en el móvil, la barra del cambio en grupo queda encima de la barra inferior", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/biblioteca?vista=lista");
  const box = page.getByRole("checkbox", { name: "Elegir «Hades»" });
  const hit = await box.evaluate((el) => (el.closest("label") ?? el).getBoundingClientRect());
  expect(Math.round(hit.height)).toBeGreaterThanOrEqual(44);
  expect(Math.round(hit.width)).toBeGreaterThanOrEqual(44);
  await box.check();
  const bar = page.getByRole("region", { name: "Cambio en grupo" });
  await expect(bar).toBeInViewport({ ratio: 1 });
  const nav = (await page.getByRole("navigation", { name: "Principal" }).last().boundingBox())!;
  const b = (await bar.boundingBox())!;
  expect(b.y + b.height).toBeLessThanOrEqual(nav.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expectCarcasaText(bar);
});

test("en el móvil, Sagas se abre desde la Biblioteca y la barra de abajo tiene seis", async ({ page }) => {
  await loadDemo(page);
  const bottom = page.getByRole("navigation", { name: "Principal" }).last();
  await expect(bottom.getByRole("link")).toHaveCount(6);
  await page.getByRole("link", { name: "Sagas" }).click();
  await expect(page).toHaveURL(/\/sagas$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sagas" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("en el móvil, Lanzamientos está en la barra de abajo como «Estrenos», y caben los seis sin tocarse", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await loadDemo(page);
  const bottom = page.getByRole("navigation", { name: "Principal" }).last();
  await expect(bottom.getByRole("link").filter({ hasText: "Lanzamientos" })).toHaveCount(0);
  await bottom.getByRole("link", { name: "Estrenos" }).click();
  await expect(page).toHaveURL(/\/lanzamientos$/);
  await expect(bottom.getByRole("link", { name: "Estrenos" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1, name: "Lanzamientos" })).toBeVisible();
  // Cada etiqueta cabe en su hueco, sin pisar la de al lado.
  const fits = await bottom.getByRole("link").evaluateAll((links) =>
    links.map((a) => {
      const range = document.createRange();
      range.selectNodeContents(a.lastChild!);
      return range.getBoundingClientRect().width <= a.getBoundingClientRect().width;
    }),
  );
  expect(fits).toEqual([true, true, true, true, true, true]);
  const last = (await bottom.getByRole("link").last().boundingBox())!;
  expect(last.x + last.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("¿A qué juego? en el móvil: el aviso de datos que faltan va después de las propuestas", async ({ page }) => {
  await loadDemo(page);
  // Un juego sin modos de juego: la sesión es «Sola» y no se sabe si se juega así.
  await addGame(page, { title: "Juego sin datos", platform: "PC", format: "Digital" });
  await openApp(page, "/que-juego");
  const results = page.getByRole("region", { name: /^Mis propuestas/ });
  await expect(results.getByText(/no indican si admiten jugar acompañada/)).toBeAttached();
  // La respuesta primero: el aviso no empuja la primera propuesta.
  await expect(results.getByRole("heading", { level: 3 }).first()).toBeInViewport();
  const afterPicks = await results.evaluate((r) => {
    const picks = r.querySelector("ol")!;
    const note = [...r.querySelectorAll("p")].find((p) => /no indican si admiten/.test(p.textContent ?? ""))!;
    return Boolean(picks.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(afterPicks).toBe(true);
});

test("en el móvil, «Jugar a este» de la primera propuesta se ve sin bajar", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/que-juego");
  const play = page.getByRole("button", { name: "Jugar a este" }).first();
  await expect(play).toBeInViewport({ ratio: 1 });
  const nav = (await page.getByRole("navigation", { name: "Principal" }).last().boundingBox())!;
  const b = (await play.boundingBox())!;
  expect(b.y + b.height).toBeLessThanOrEqual(nav.y);
});

test("en el móvil, Deseos filtra con una hoja, como la biblioteca, y el primer deseo se ve antes", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/deseos");
  const wishes = page.getByRole("region", { name: "Deseos" });
  // Arriba solo el buscador y «Filtros»: los demás controles esperan en la hoja.
  await expect(page.getByRole("group", { name: "Prioridad" })).toBeHidden();
  const first = (await wishes.getByRole("listitem").first().boundingBox())!;
  expect(first.y).toBeLessThan(420);
  await page.getByRole("button", { name: /^Filtros/ }).click();
  const sheet = page.getByRole("dialog", { name: "Filtrar y ordenar" });
  await sheet.getByRole("button", { name: "Alta" }).click();
  await sheet.getByRole("button", { name: /^Ver \d+ deseos?$/ }).click();
  await expect(sheet).toBeHidden();
  // La lista se rehace al cerrar la hoja: se espera a que queden solo los de prioridad alta.
  await expect(page.getByRole("button", { name: "Filtros · 1" })).toBeVisible();
  await expect
    .poll(async () => (await wishes.getByRole("listitem").allInnerTexts()).filter((text) => !text.includes("prioridad alta")))
    .toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("el manual deja su margen en el móvil", async ({ page }) => {
  await openApp(page, "/manual?pagina=1");
  const gap = await page.locator("main p").evaluateAll((els) => Math.min(...els.map((e) => window.innerWidth - e.getBoundingClientRect().right)));
  expect(gap).toBeGreaterThanOrEqual(16);
});

test("en el móvil, la tabla de la biblioteca enseña los títulos enteros", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/biblioteca?vista=lista");
  const titles = page.getByRole("table", { name: "Juegos" }).getByRole("link");
  await expect(titles.first()).toBeVisible();
  const cut = await titles.evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  expect(cut).toEqual([]);
  // Un título de longitud normal (hasta 24 letras) cabe en dos líneas; uno muy largo puede usar más, pero entero.
  const tall = await titles.evaluateAll((els) =>
    els
      .filter((e) => (e.textContent ?? "").length <= 24)
      .filter((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)) > 2)
      .map((e) => e.textContent),
  );
  expect(tall).toEqual([]);
  // Y el estado se lee entero, sin que la flecha del desplegable lo corte.
  const statusCut = await page.getByRole("combobox", { name: /^Estado de / }).evaluateAll((els) =>
    els
      .map((el) => {
        const s = getComputedStyle(el);
        const ctx = document.createElement("canvas").getContext("2d")!;
        ctx.font = `${s.fontSize} ${s.fontFamily}`;
        const text = (el as HTMLSelectElement).selectedOptions[0].text;
        const free = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
        return free - ctx.measureText(text).width < 0 ? text : null;
      })
      .filter(Boolean),
  );
  expect(statusCut).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("en el móvil, «Ficha técnica» y «Más datos» llegan abiertas y se pliegan al tocarlas", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/biblioteca");
  await cards(page).getByRole("link", { name: /Stardew/ }).first().click();
  const sheet = page.getByRole("region", { name: "Ficha técnica" });
  await expect(sheet.getByText("Desarrolladora")).toBeVisible();
  const toggle = sheet.getByRole("button", { name: "Ocultar Ficha técnica" });
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(sheet.getByText("Desarrolladora")).toBeHidden();
  await expect(sheet.getByRole("heading", { name: "Ficha técnica" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Mostrar Ficha técnica" })).toHaveAttribute("aria-expanded", "false");
  const more = page.getByRole("region", { name: "Más datos" });
  await expect(more.getByRole("button", { name: /Eliminar/ })).toBeVisible();
  await more.getByRole("button", { name: "Ocultar Más datos" }).click();
  await expect(more.getByRole("button", { name: /Eliminar/ })).toBeHidden();
});

test("en el móvil, el estado es un botón que abre la lista debajo y se cierra al elegir", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/biblioteca");
  await cards(page).getByRole("link", { name: /Hades/ }).first().click();
  const button = page.getByRole("button", { name: "Estado: Jugando" });
  await expect(button).toHaveAttribute("aria-expanded", "false");
  // Las cinco pastillas del ordenador no salen en el móvil.
  await expect(page.getByRole("radiogroup", { name: "Estado" })).toHaveCount(0);
  await button.click();
  const list = page.getByRole("radiogroup", { name: "Estado" });
  await expect(list.getByRole("radio", { name: "Jugando" })).toHaveAttribute("aria-checked", "true");
  expect((await list.boundingBox())!.y).toBeGreaterThan((await button.boundingBox())!.y);
  await list.getByRole("radio", { name: "Pausado" }).click();
  await expect(page.getByRole("radiogroup", { name: "Estado" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Estado: Pausado" })).toBeFocused();
});

test("en el móvil, el campo del perfil de Steam va a lo ancho y se lee entero", async ({ page }) => {
  await openApp(page, "/importar?origen=steam");
  const field = page.getByLabel("Tu perfil de Steam");
  const room = await field.evaluate((el) => {
    const s = getComputedStyle(el);
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.font = `${s.fontSize} ${s.fontFamily}`;
    const free = el.getBoundingClientRect().width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
    return free - ctx.measureText((el as HTMLInputElement).placeholder).width;
  });
  expect(room).toBeGreaterThanOrEqual(0);
  const button = (await page.getByRole("button", { name: "Buscar", exact: true }).boundingBox())!;
  expect(Math.round(button.height)).toBeGreaterThanOrEqual(44);
});

test("en el móvil, copiar desde la copia de seguridad cabe sin desplazarse de lado", async ({ page }) => {
  await openApp(page, "/importar?origen=copia");
  await expect(page.getByRole("region", { name: "Ludoteca" })).toBeVisible();
  // En el móvil no se arrastran archivos: solo el botón para elegirlo.
  await expect(page.getByText("Suelta aquí tu archivo")).toBeHidden();
  await expect(page.getByText("Elegir archivo", { exact: true })).toBeVisible();
  // Si algo no cabe, el móvil ensancha la página entera en vez de desplazarla: se compara con el ancho del aparato.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await expectCarcasaText(page.locator("main"));
});

test("en el móvil, el mapa de una saga con títulos largos y muchas plataformas cabe", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await seedDemo(page);
  const stamp = "2026-12-04T10:00:00.000Z";
  // Hades y Celeste en una saga, y una edición de Hades con título largo y muchas plataformas.
  await page.evaluate(
    (stamp) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("ludoteca", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("library", "readwrite");
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          const cursor = tx.objectStore("library").openCursor();
          cursor.onsuccess = () => {
            const c = cursor.result;
            if (!c) return;
            const value = c.value as { games?: Record<string, unknown>[]; extras?: unknown[] };
            for (const g of value.games ?? []) {
              if (g.title === "Hades") Object.assign(g, { saga: "Prueba", igdbId: 10, versionOf: 0, platforms: ["PC", "Switch", "PS4", "PS5", "Xbox Series", "iOS"] });
              // Celeste, versión tuya de Hades: su estado va en su línea.
              if (g.title === "Celeste") Object.assign(g, { saga: "Prueba", igdbId: 30, versionOf: 10 });
            }
            value.extras = [
              ...(value.extras ?? []),
              {
                id: crypto.randomUUID(), saga: "Prueba", igdbId: 11, versionOf: 10, gameType: "edition", title: "Rayman: 30th Anniversary Edition Deluxe Collector",
                coverUrl: null, releaseDate: "2026-02-10", sagaOrder: null, platforms: ["Super Nintendo Entertainment System", "PS5", "Switch"], createdAt: stamp, updatedAt: stamp,
              },
            ];
            c.update(value);
            c.continue();
          };
        };
      }),
    stamp,
  );
  await openApp(page, "/sagas?saga=Prueba");
  const map = page.getByRole("list", { name: "Juegos de la saga" });
  await expect(map.getByText("Rayman: 30th Anniversary Edition Deluxe Collector")).toBeVisible();
  // Con un nombre de plataforma largo, y con el panel «⋯» de una versión abierto, nada se sale del mapa ni de la ventana.
  const spill = () =>
    map.evaluate((el) => {
      const right = Math.min(el.getBoundingClientRect().right, 360);
      return Math.max(...[...el.querySelectorAll("*")].map((c) => c.getBoundingClientRect().right - right));
    });
  expect(await spill(), "algo del mapa se sale").toBeLessThanOrEqual(0);
  await map.getByRole("button", { name: "Opciones de «Rayman: 30th Anniversary Edition Deluxe Collector»" }).click();
  await expect(map.getByRole("button", { name: "Quitar «Rayman: 30th Anniversary Edition Deluxe Collector» de la saga" })).toBeVisible();
  expect(await spill(), "el panel de una versión se sale").toBeLessThanOrEqual(0);
  // En el móvil, el estado de una versión tuya, corto (como en su parada).
  await expect(map.locator("[data-version] .state b").first()).toBeHidden();
  // Las etiquetas se leen (a 18 px o más, como el resto de datos en el móvil).
  const chip = map.locator("[data-plataforma]").first();
  expect(await chip.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18);
  // La línea de puntos del camino no pasa por encima de los años de las versiones.
  const crossed = await map.evaluate((el) =>
    [...el.querySelectorAll("[data-anio]")].filter((year) => {
      const stop = year.closest("li")!;
      const line = parseFloat(getComputedStyle(stop, "::before").left) + parseFloat(getComputedStyle(stop, "::before").borderLeftWidth);
      return year.getBoundingClientRect().left < stop.getBoundingClientRect().left + line;
    }).length,
  );
  expect(crossed, "años tapados por la línea del camino").toBe(0);
});

test("en el móvil, «+ Plataforma» de un deseo de título largo cabe", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openApp(page, "/deseos");
  await page.getByRole("button", { name: "Añadir deseo" }).first().click();
  const add = page.getByRole("dialog");
  await add.getByLabel("Título").fill(LONG_TITLE);
  await add.getByRole("button", { name: "Añadir deseo" }).click();
  await page.getByRole("button", { name: `Opciones de «${LONG_TITLE}»` }).click();
  await page.getByRole("button", { name: `Añadir otra plataforma a «${LONG_TITLE}»` }).click();
  const dialog = page.getByRole("dialog", { name: `Otra plataforma para «${LONG_TITLE}»` });
  await expect(dialog.getByLabel("Plataforma")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - 360)).toBeLessThanOrEqual(0);
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test("en el móvil, cada plataforma de un deseo: nombre arriba con «⋯» (sin fecha), precios como un tique y «Ya lo tengo» a lo ancho", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/deseos");
  const card = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Hollow Knight: Silksong" });
  // La plataforma y «⋯», en la misma línea; la fecha del precio no va en la tarjeta.
  const name = (await card.getByText("Switch 2", { exact: true }).boundingBox())!;
  const more = card.getByRole("button", { name: "Más acciones de Hollow Knight: Silksong" });
  const moreBox = (await more.boundingBox())!;
  expect(Math.abs(moreBox.y + moreBox.height / 2 - (name.y + name.height / 2))).toBeLessThan(14);
  await expect(card.getByText(/d+ (ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic) d{4}/)).toHaveCount(0);
  // Precio, Editar y Quitar, plegados hasta tocar «⋯».
  await expect(card.getByRole("button", { name: /^Editar/ })).toBeHidden();
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await expect(card.getByRole("button", { name: /^Editar/ })).toBeVisible();
  await expect(card.getByRole("button", { name: /^Quitar/ })).toBeVisible();
  // Los precios, como un tique: sin caja, la tienda y el precio en la misma línea.
  const cell = card.locator("[data-store]").first();
  expect(await cell.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  const store = (await cell.getByText("Nintendo eShop").boundingBox())!;
  const amount = (await cell.getByText("19,50 €", { exact: true }).boundingBox())!;
  expect(Math.abs(store.y + store.height / 2 - (amount.y + amount.height / 2))).toBeLessThan(10);
  // «Ya lo tengo», a todo el ancho de la fila.
  const have = (await card.getByRole("button", { name: "Ya lo tengo" }).boundingBox())!;
  const strip = (await card.locator("[data-store]").first().boundingBox())!;
  expect(Math.abs(have.width - strip.width)).toBeLessThan(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("en el móvil, «Otra plataforma» va en un «⋯» a la altura del nombre del juego, a la derecha", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/deseos");
  const card = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Hollow Knight: Silksong" });
  const addName = "Añadir otra plataforma a «Hollow Knight: Silksong»";
  // Sin fila suelta al pie, y no en el «⋯» de la plataforma.
  await expect(card.getByRole("button", { name: addName })).toBeHidden();
  await card.getByRole("button", { name: "Más acciones de Hollow Knight: Silksong" }).click();
  await expect(card.getByRole("button", { name: addName })).toBeHidden();
  await page.keyboard.press("Escape");
  // El «⋯» del juego, centrado con la primera línea del título y pegado a la derecha de la tarjeta.
  const title = card.locator("strong").first();
  const titleBox = (await title.boundingBox())!;
  const line = await title.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  const gameMore = card.getByRole("button", { name: "Opciones de «Hollow Knight: Silksong»" });
  const dots = (await gameMore.boundingBox())!;
  expect(Math.abs(dots.y + dots.height / 2 - (titleBox.y + line / 2))).toBeLessThan(4);
  const platformMore = (await card.getByRole("button", { name: "Más acciones de Hollow Knight: Silksong" }).boundingBox())!;
  expect(Math.abs(dots.x - platformMore.x)).toBeLessThan(2);
  expect(dots.x).toBeGreaterThan(titleBox.x + titleBox.width - 2);
  // Su menú, bajo el título y antes de las plataformas.
  await gameMore.click();
  await expect(gameMore).toHaveAttribute("aria-expanded", "true");
  const add = card.getByRole("button", { name: addName });
  const addBox = (await add.boundingBox())!;
  expect(addBox.y).toBeGreaterThan(dots.y + dots.height - 4);
  const platformAfter = (await card.getByRole("button", { name: "Más acciones de Hollow Knight: Silksong" }).boundingBox())!;
  expect(addBox.y + addBox.height).toBeLessThanOrEqual(platformAfter.y);
  await add.click();
  const dialog = page.getByRole("dialog", { name: "Otra plataforma para «Hollow Knight: Silksong»" });
  await dialog.getByLabel("Plataforma").selectOption("PC");
  await dialog.getByRole("button", { name: "Añadir plataforma" }).click();
  await expect(dialog).toBeHidden();
  await expect(gameMore).toHaveAttribute("aria-expanded", "false");
  // Con dos plataformas, el «⋯» de cada una, centrado con su nombre.
  const rows = card.getByRole("list", { name: /^Plataformas de/ }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) {
    const name = (await row.locator("p").first().locator("span").first().boundingBox())!;
    const rowDots = (await row.getByRole("button", { name: /^Más acciones de/ }).boundingBox())!;
    expect(Math.abs(rowDots.y + rowDots.height / 2 - (name.y + name.height / 2))).toBeLessThan(4);
  }
});

test("en el móvil, la cabecera de Deseos es el título y «+ Deseo»; los precios se miran desde la hoja de Filtros", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/deseos");
  // Arriba, nada de la línea de los precios ni de su botón: el título y «+ Deseo», en la misma fila.
  await expect(page.getByText(/^Precios del eShop, Steam, Epic, Ubisoft y EA/)).toBeHidden();
  await expect(page.getByRole("button", { name: "Mirar ahora" })).toBeHidden();
  // El título, en una línea; debajo, el recuento y «+ Deseo», centrados en la misma fila.
  const heading = page.getByRole("heading", { name: "Lista de deseos", level: 1 });
  const lineHeight = await heading.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  const title = (await heading.boundingBox())!;
  expect(title.height).toBeLessThan(lineHeight * 1.5);
  const add = page.getByRole("button", { name: "Añadir deseo" });
  expect(await add.innerText()).toBe("Deseo");
  const addBox = (await add.boundingBox())!;
  const count = (await page.getByText(/^\d+ juegos?$/).boundingBox())!;
  expect(addBox.y).toBeGreaterThanOrEqual(title.y + title.height);
  expect(Math.abs(addBox.y + addBox.height / 2 - (count.y + count.height / 2))).toBeLessThan(4);
  expect(addBox.height).toBeGreaterThanOrEqual(44);
  // En la hoja, al final: cuándo se miraron y «Mirar precios».
  await page.getByRole("button", { name: /^Filtros/ }).click();
  const sheet = page.getByRole("dialog", { name: "Filtrar y ordenar" });
  await expect(sheet.getByText(/^Precios/)).toContainText("hace");
  // Los de la demostración no se miran en las tiendas: el aviso dice que están al día.
  await sheet.getByRole("button", { name: "Mirar precios" }).click();
  await expect(page.getByText("Precios al día.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("en el móvil, «⋯» abre un menú bajo su plataforma: una opción por línea, y se cierra al elegir, con Escape o tocando fuera", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/deseos");
  const card = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Hollow Knight: Silksong" });
  const more = card.getByRole("button", { name: "Más acciones de Hollow Knight: Silksong" });
  const menu = page.locator(`#${await more.getAttribute("aria-controls")}`);
  await more.click();
  await expect(menu).toBeVisible();
  // Justo debajo de la línea de la plataforma, antes de los precios.
  const menuBox = (await menu.boundingBox())!;
  const moreBox = (await more.boundingBox())!;
  const price = (await card.locator("[data-store]").first().boundingBox())!;
  expect(menuBox.y).toBeGreaterThanOrEqual(moreBox.y + moreBox.height - 4);
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(price.y);
  // Una opción por línea, todas del ancho del menú y con su sitio para el pulgar.
  const options = await menu.getByRole("button").all();
  expect(options.length).toBeGreaterThanOrEqual(3);
  let last = -Infinity;
  for (const option of options) {
    const b = (await option.boundingBox())!;
    expect(b.y).toBeGreaterThanOrEqual(last);
    expect(Math.abs(b.width - menuBox.width)).toBeLessThan(8);
    expect(b.height).toBeGreaterThanOrEqual(44);
    last = b.y + b.height;
  }
  // Se cierra con Escape (y vuelve a «⋯»), tocando fuera y al elegir una opción.
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(more).toBeFocused();
  await more.click();
  await page.getByRole("heading", { name: "Lista de deseos", level: 1 }).click();
  await expect(menu).toBeHidden();
  await more.click();
  await menu.getByRole("button", { name: "Precio", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(more).toHaveAttribute("aria-expanded", "false");
});

test("en el móvil, entre juegos de Deseos una línea gruesa; entre plataformas, a trazos", async ({ page }) => {
  await loadDemo(page);
  await page.goto("/deseos");
  const card = page.getByRole("region", { name: "Deseos" }).getByRole("listitem").filter({ hasText: "Hollow Knight: Silksong" });
  // Debajo del juego, una línea crema de 4 px (la del marco de la ventana).
  const line = await card.evaluate((el) => {
    const s = getComputedStyle(el);
    const probe = document.createElement("i");
    probe.style.color = "var(--paper)";
    el.append(probe);
    const paper = getComputedStyle(probe).color;
    probe.remove();
    return { width: s.borderBottomWidth, color: s.borderBottomColor, paper };
  });
  expect(line.width).toBe("4px");
  expect(line.color).toBe(line.paper);
  // Con otra plataforma, entre las dos una línea a trazos.
  await card.getByRole("button", { name: "Opciones de «Hollow Knight: Silksong»" }).click();
  await card.getByRole("button", { name: "Añadir otra plataforma a «Hollow Knight: Silksong»" }).click();
  const dialog = page.getByRole("dialog", { name: "Otra plataforma para «Hollow Knight: Silksong»" });
  await dialog.getByLabel("Plataforma").selectOption("PC");
  await dialog.getByRole("button", { name: "Añadir plataforma" }).click();
  const rows = card.getByRole("list", { name: /^Plataformas de/ }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  expect(await rows.nth(1).evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("dashed");
});
