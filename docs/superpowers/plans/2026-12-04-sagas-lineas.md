# Sagas: líneas más limpias en el mapa — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que cada parada del mapa de Sagas se lea de un vistazo (qué falta, en qué plataformas, en qué orden) sin líneas partidas ni botones sueltos.

**Architecture:** Una función pura en `src/lib/sagas.ts` decide qué etiquetas de plataforma se ven; `StoryMap` (en `SagasView.tsx`) pinta la parada principal con «año · tipo · estado» y una fila de etiquetas, y cada versión en una rejilla `año | título + etiquetas | acciones`. Los botones de deseos y «Quitar de la saga» pasan al panel de «⋯».

**Tech Stack:** Next.js (App Router, cliente), React, CSS Modules, Playwright (también para pruebas de funciones puras), lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-04-sagas-lineas-design.md`

## Global Constraints

- Textos de la interfaz en español, con comillas «».
- Las etiquetas: rellenas (color papel) las que tienes; borde discontinuo las que no (verde en los que no tienes, tono apagado en los tuyos).
- Hasta 6 etiquetas a la vista; con más, 5 y «+N», con la lista entera en `title` y para lectores de pantalla.
- Orden de las etiquetas: el de `stopPlatforms` (por familias; desconocidas al final). No se toca.
- «No lo tienes» ya no se ve, pero queda en un `<span className="sr-only">` (las pruebas existentes con `toContainText("No lo tienes")` siguen valiendo).
- Nombres accesibles que no cambian: «Opciones de «X»», «Añadir «X» a deseos», «Quitar «X» de deseos», «Quitar «X» de la saga», «Subir/Bajar «X»».
- Nunca dos botones con el mismo nombre accesible a la vez en una parada.
- Pruebas: en local solo los specs tocados (`sagas-a-mano`, `sagas`, `sagas-versiones`, `movil`); la suite completa, en CI.

## Review Focus

- Título largo («Rayman: 30th Anniversary Edition») con 4+ etiquetas en un móvil de 360 px: nada se sale de la ventana (prueba en Tarea 2, `movil.spec.ts`).
- Juego sin plataformas conocidas ni copias: no queda una fila vacía ni un hueco (prueba en Tarea 2).
- Parada principal de un juego que no tienes con el panel abierto: el corazón no se duplica dentro del panel (prueba en Tarea 3).
- Versión tuya dentro de un grupo: su estado se ve en su línea y su título enlaza a la ficha (prueba en Tarea 2).
- Versión sin fecha: la columna del año muestra «—» y no descuadra (prueba en Tarea 2).

---

### Task 1: Qué etiquetas se ven

**Files:**
- Modify: `src/lib/sagas.ts` (junto a `stopPlatforms`)
- Test: `tests/e2e/sagas-a-mano.spec.ts`

**Interfaces:**
- Consumes: `stopPlatforms(s: Stop, copies: Copy[]): { mine: string[]; rest: string[] }` (ya existe).
- Produces: `export type PlatformChip = { name: string; mine: boolean }` y `export function platformChips(mine: string[], rest: string[], max = 6): { shown: PlatformChip[]; hidden: string[] }`.

- [ ] **Step 1: Prueba que falla** — `test("las etiquetas de plataforma: hasta 6; con más, 5 y el resto aparte, primero las tuyas")`:

```ts
expect(platformChips([], [])).toEqual({ shown: [], hidden: [] });
expect(platformChips(["PC"], ["PS1", "N64"])).toEqual({ shown: [{ name: "PC", mine: true }, { name: "PS1", mine: false }, { name: "N64", mine: false }], hidden: [] });
const six = ["PS5", "PS4", "PS3", "Switch", "PC", "iOS"];
expect(platformChips([], six).shown.map((c) => c.name)).toEqual(six);
expect(platformChips([], six).hidden).toEqual([]);
expect(platformChips(["Switch"], ["PS5", "PS4", "PS3", "PC", "iOS", "Android"])).toEqual({
  shown: [{ name: "Switch", mine: true }, ...["PS5", "PS4", "PS3", "PC"].map((name) => ({ name, mine: false }))],
  hidden: ["iOS", "Android"],
});
```

- [ ] **Step 2:** `npx playwright test tests/e2e/sagas-a-mano.spec.ts -g "etiquetas de plataforma"` → FALLA (`platformChips` no existe).
- [ ] **Step 3:** Implementar `platformChips` en `src/lib/sagas.ts`: tuyas primero, luego las demás; si caben (≤ `max`), todas; si no, las `max - 1` primeras y el resto en `hidden`.
- [ ] **Step 4:** Repetir el comando → PASA.
- [ ] **Step 5:** Commit `Sagas: qué etiquetas de plataforma se ven`.

### Task 2: Las líneas — parada principal y versiones

**Files:**
- Modify: `src/app/sagas/SagasView.tsx` (`StoryMap`: `platformsTag`, `metaOf`, render de `<li>` y de `group.versions`)
- Modify: `src/app/sagas/sagas.module.css` (quitar `.platforms`, `.otherPlatforms`; nuevas clases abajo; rehacer `.versionLine`)
- Test: `tests/e2e/sagas-a-mano.spec.ts`, `tests/e2e/movil.spec.ts`

**Interfaces:**
- Consumes: `platformChips` (Tarea 1), `stopPlatforms`, `gameTypeLabel` de `@/lib/game-type`.
- Produces (para pruebas y Tarea 3): cada etiqueta es `<span data-plataforma="tuya" | "falta" | "mas">`; la fila, `<span className={styles.plats} title={todas}>` con `aria-hidden` en las etiquetas y un `sr-only` con la lista leída; la columna del año de una versión lleva `data-anio`.

Decisiones:
- Etiquetas: componente local `PlatformChips({ mine, rest }: { mine: string[]; rest: string[] })` en `SagasView.tsx`; no pinta nada si no hay ninguna. Texto oculto: «Lo tienes en X, Y.» (si hay tuyas) y «Salió en Z.» / «También salió en Z.» (en un juego que no tienes / tuyo). `title` con todas, tuyas primero.
- Parada principal: `stopMeta` = `año · tipo` y, si es tuyo, `<StatusMark>`; en un juego que no tienes, `año · tipo` en verde más `<span className="sr-only">No lo tienes</span>`. Debajo, `PlatformChips`. Luego `nextTag` como hoy.
- Versión: rejilla de tres columnas `4ch minmax(0,1fr) auto`: `<span data-anio>{yearOf(...)}</span>`, luego título (enlace si es tuyo; `title={gameTypeLabel(tipo)}` si hay tipo) + `PlatformChips` + (si es tuya) `<StatusMark>` / (si no) `sr-only` «No lo tienes»; las acciones a la derecha. El tipo no se pinta en la línea.
- CSS: `.plats` (flex-wrap, gap 4px); `.plat` (inline-block, `padding: 0 5px`, `font-size: 11px`, `line-height: 17px`, `border: 1px solid currentColor`); `[data-plataforma="tuya"]` fondo `var(--paper)`, color `var(--window)`, borde `var(--paper)`; `[data-plataforma="falta"]` borde discontinuo, color heredado (verde en `[data-hueca]`/línea de una versión que falta, `var(--faint)` en los tuyos); `[data-plataforma="mas"]` sin borde, `var(--faint)`. Año: `var(--faint)`, `font-variant-numeric: tabular-nums`.

- [ ] **Step 1: Reescribir la prueba del mapa** (la de «en el mapa cada juego dice sus plataformas…»), mismo sembrado, con estas aserciones:

```ts
const celeste = stopsOf(page).filter({ hasText: "Celeste" });
await expect(celeste.locator('[data-plataforma="tuya"]')).toHaveText(["Switch", "PC"]);
await expect(celeste.locator('[data-plataforma="falta"]')).toHaveText(["PS4", "Xbox Series"]);
const hades = stopsOf(page).filter({ has: page.getByRole("link", { name: "Hades", exact: true }) });
await expect(hades.locator('[data-plataforma="tuya"]')).toHaveText(["Switch"]);
await expect(hades.locator('[data-plataforma="falta"]')).toHaveCount(0);
const hades2 = stopsOf(page).filter({ hasText: "Hades II" }).filter({ hasNotText: "Hades III" });
// 5 plataformas caben (≤ 6): todas, sin «+N».
await expect(hades2.locator('[data-plataforma="falta"]')).toHaveText(["PS5", "Switch 2", "PC", "Jaguar", "Saturn"]);
await expect(hades2.locator('[data-plataforma="mas"]')).toHaveCount(0);
// «No lo tienes» solo para lectores de pantalla.
await expect(hades2.getByText("No lo tienes")).toHaveClass(/sr-only/);
await expect(stopsOf(page).filter({ hasText: "Hades III" }).locator('[data-plataforma="falta"]')).toHaveText(["PS1", "GBA"]);
await expect(stopsOf(page).filter({ hasText: "Hollow Knight" }).locator('[data-plataforma="falta"]')).toHaveText(["PS4", "PC"]);
expect(asked.sort()).toEqual([103, 556]);
```

- [ ] **Step 2: Prueba nueva** `test("cada versión, en una línea: el año delante, sin el tipo a la vista; las tuyas con su estado")`: sembrar `Hades` (`saga: "Prueba", igdbId: 10, versionOf: 0, gameType: "main", platforms: ["PC"]`) y `Celeste` (`saga: "Prueba", igdbId: 30, versionOf: 10, gameType: "port", platforms: ["Switch"]`, estado del demo «completado»), y extras `Hades Gold` (`igdbId: 11, versionOf: 10, gameType: "edition", releaseDate: "2021-05-01", platforms: ["PS5","PS4","PS3","Switch","PC","iOS","Android"]`) y `Hades Beta` (`igdbId: 12, versionOf: 10, gameType: "port", releaseDate: null, platforms: []`). Aserciones:

```ts
const group = page.getByRole("group", { name: "Versiones de «Hades»" });
const line = (title: string) => group.locator("[data-version]").filter({ hasText: title });
const gold = line("Hades Gold");
await expect(gold.locator("[data-anio]")).toHaveText("2021");
await expect(gold).not.toContainText("Edición");                     // el tipo no se pinta
await expect(gold.getByText("Hades Gold")).toHaveAttribute("title", "Edición");
await expect(gold.locator("[data-plataforma]")).toHaveText(["PS5", "PS4", "PS3", "Switch", "PC", "+2"]);
await expect(gold.locator('[data-plataforma="mas"]').locator("..")).toHaveAttribute("title", "PS5, PS4, PS3, Switch, PC, iOS, Android");
const beta = line("Hades Beta");
await expect(beta.locator("[data-anio]")).toHaveText("—");
await expect(beta.locator("[data-plataforma]")).toHaveCount(0);       // sin fila vacía
await expect(line("Celeste").getByRole("link", { name: "Celeste" })).toBeVisible(); // la tuya enlaza a su ficha
await expect(line("Celeste")).toContainText("Completado");
```

  Cada línea de versión (`<span className={styles.version}>`) lleva `data-version=""`.
- [ ] **Step 3: Prueba móvil** en `tests/e2e/movil.spec.ts`: `test("en el móvil, el mapa de una saga con títulos largos y muchas plataformas cabe")` — a 360×740, sembrar (con el mismo `seed` de IndexedDB; copiarlo como ayuda local del spec) `Hades` y `Celeste` en saga «Prueba» y un extra «Rayman: 30th Anniversary Edition» con `versionOf` de Hades y 7 plataformas; abrir `/sagas?saga=Prueba`; `document.documentElement.scrollWidth - window.innerWidth <= 0` y, para el `<ol aria-label="Juegos de la saga">`, ningún hijo con `right` mayor que el del `<ol>`.
- [ ] **Step 4:** `npx playwright test tests/e2e/sagas-a-mano.spec.ts tests/e2e/movil.spec.ts -g "plataformas|una línea|títulos largos"` → FALLAN.
- [ ] **Step 5:** Implementar las decisiones de arriba en `SagasView.tsx` y `sagas.module.css`; borrar `platformsTag`.
- [ ] **Step 6:** Repetir el comando → PASAN. Luego `npx playwright test tests/e2e/sagas-a-mano.spec.ts tests/e2e/sagas.spec.ts tests/e2e/sagas-versiones.spec.ts` → todas PASAN (las que buscan «No lo tienes», «Juego base», «DLC», «Remake» en paradas principales siguen valiendo).
- [ ] **Step 7:** `npm run typecheck` y `npx eslint src tests` limpios. Commit `Sagas: cada versión en una línea, con el año delante y etiquetas de plataforma`.

### Task 3: Un solo «⋯» por línea

**Files:**
- Modify: `src/app/sagas/SagasView.tsx` (`wishControl`, `optionsButton`, `dropButton`, `optionsPanel`, render de acciones)
- Modify: `src/app/sagas/sagas.module.css` (fila de acciones del panel)
- Test: `tests/e2e/sagas-a-mano.spec.ts`

**Interfaces:**
- Consumes: el panel `optionsPanel(s: Stop, group: StopGroup)` y los callbacks `onWish`, `onUnwish`, `onDropGame`, `onDropExtra` (ya existen).

Decisiones:
- Botón de opciones: icono `Ellipsis` de lucide-react (en lugar de `SlidersHorizontal`); mismo `aria-label` «Opciones de «X»» y `aria-expanded`.
- A la vista, fuera del panel: flechas/asa (si Cronología), el corazón **relleno** si está en deseos (parada o versión), el corazón **hueco** solo en la parada principal de un juego que no tienes, y «⋯». Fuera la «✕».
- Dentro del panel, una fila primera de botones con texto: «♡ Añadir a deseos» (solo si es un juego que no tienes, no es la parada principal y no está en deseos; `aria-label` «Añadir «X» a deseos») y «✕ Quitar de la saga» (`aria-label` «Quitar «X» de la saga»). Al usarlos, el panel se cierra.

- [ ] **Step 1: Ajustar pruebas existentes** — en «los que faltan se enseñan u ocultan…» y «quitar de la saga un juego tuyo…», antes de pulsar «Quitar «X» de la saga», pulsar `page.getByRole("button", { name: "Opciones de «X»" })`.
- [ ] **Step 2: Prueba nueva** `test("los botones de cada versión van en «⋯»; a la vista, solo el corazón de lo que ya está en deseos")` — Hades y Celeste en «Prueba» (Hades `igdbId: 10, versionOf: 0`), extra `Hades Gold` (`igdbId: 11, versionOf: 10`) y extra `Hades II` (parada propia):

```ts
const group = page.getByRole("group", { name: "Versiones de «Hades»" });
await expect(group.getByRole("button", { name: "Añadir «Hades Gold» a deseos" })).toHaveCount(0);
await expect(page.getByRole("button", { name: /de la saga$/ })).toHaveCount(0);
await expect(page.getByRole("button", { name: "Añadir «Hades II» a deseos" })).toBeVisible(); // parada principal que falta
await group.getByRole("button", { name: "Opciones de «Hades Gold»" }).click();
await page.getByRole("button", { name: "Añadir «Hades Gold» a deseos" }).click();
await expect(group.getByRole("button", { name: "Quitar «Hades Gold» de deseos" })).toBeVisible();   // corazón rojo, fuera del panel
await expect(page.getByRole("button", { name: "Quitar «Hades Gold» de la saga" })).toHaveCount(0); // el panel se cerró
// Con el panel de la parada principal abierto, su corazón no se repite.
await page.getByRole("button", { name: "Opciones de «Hades II»" }).click();
await expect(page.getByRole("button", { name: "Añadir «Hades II» a deseos" })).toHaveCount(1);
await expect(page.getByRole("button", { name: "Quitar «Hades II» de la saga" })).toBeVisible();
```

- [ ] **Step 3:** `npx playwright test tests/e2e/sagas-a-mano.spec.ts -g "«⋯»"` → FALLA.
- [ ] **Step 4:** Implementar las decisiones de arriba.
- [ ] **Step 5:** `npx playwright test tests/e2e/sagas-a-mano.spec.ts tests/e2e/sagas.spec.ts tests/e2e/sagas-versiones.spec.ts tests/e2e/movil.spec.ts` → PASAN; `npm run typecheck` y eslint limpios.
- [ ] **Step 6:** Commit `Sagas: un solo «⋯» por línea, con deseos y quitar dentro`.
