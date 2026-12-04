# Deseos: añadir otra plataforma — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Desear un juego en otra plataforma desde su tarjeta, eligiendo solo la plataforma (y el objetivo, si quiere).

**Architecture:** Una función pura en `src/lib/wish-groups.ts` arma el deseo nuevo a partir del grupo; un cuadro
`AddPlatformDialog` en `WishDialogs.tsx` lo pide; `WishlistView.tsx` pone el botón «+ Plataforma» en cada tarjeta.
`PlatformField` acepta plataformas desactivadas.

**Tech Stack:** Next.js (cliente), React, CSS Modules, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-deseos-otra-plataforma-design.md`

## Global Constraints

- Textos en español con «». Botón: «+ Plataforma» (icono `Plus` + texto «Plataforma»), `aria-label` «Añadir otra plataforma a «Título»».
- Cuadro: título «Otra plataforma para «Título»»; campos «Plataforma» y «Precio objetivo (€)»; botones «Cancelar» y «Añadir plataforma».
- Error sin plataforma: «Elige una plataforma.»; plataforma ya deseada (escrita con «Otra…»): «Ya lo deseas en X.»; objetivo no válido: «Escribe un importe, por ejemplo 19,99.».
- Aviso al guardar: «Título: añadido para X».
- Se copia: título (el de la tarjeta), `coverUrl` (el primero que tenga), `igdbId` (el primero que tenga), `genres` (del primero con géneros), `priority` (del primer deseo del grupo). No: notas, precios, `eshopNsuid`, `steamAppId`, `itadId`.
- En local, solo los specs tocados (`deseos`, `movil`).

## Review Focus

- Grupo donde solo una de las filas tiene `igdbId`/carátula: el nuevo los toma igualmente (prueba en Tarea 1).
- Plataforma escrita a mano con otras mayúsculas («pc» con PC ya deseado): se rechaza (prueba en Tarea 1, con `normalizeTitle`-like comparación sin mayúsculas ni espacios).
- Tarjeta de «Cualquier plataforma»: el botón sale y añade (prueba en Tarea 2).
- El nuevo deseo cae en la misma tarjeta (prueba en Tarea 2).
- Móvil: el botón y el cuadro caben a 360 px (prueba en Tarea 2, `movil.spec.ts`).

---

### Task 1: El deseo nuevo, a partir del grupo

**Files:** Modify `src/lib/wish-groups.ts`; Test `tests/e2e/deseos.spec.ts`

**Interfaces — Produces:**
- `export function wishedPlatforms(group: WishItem[]): string[]` — las plataformas no vacías del grupo, sin repetir.
- `export function isWishedPlatform(group: WishItem[], platform: string): boolean` — sin distinguir mayúsculas ni espacios de los lados.
- `export function platformWish(group: WishItem[], platform: string, targetPrice: number | null): Partial<WishItem> & { title: string }`.

- [ ] **Step 1: Prueba que falla** — `test("otra plataforma de un deseo copia título, carátula, IGDB, géneros y prioridad; no notas, precios ni tiendas")`: un grupo con `ps5` (`title: "God of War Laufey"`, `platform: "PS5"`, `priority: "alta"`, `notes: "edición física"`, `prices: [un precio]`, `eshopNsuid: null`, `coverUrl: null`, `igdbId: null`, `genres: []`) y `sw` (`title: "God of War: Laufey"`… mismo juego por `igdbId: 77`, `platform: "Switch"`, `coverUrl: "c.jpg"`, `genres: ["Acción"]`, `steamAppId: 5`, `priority: "baja"`). Esperar `platformWish([ps5, sw], "PC", 30)` toEqual `{ title: "God of War Laufey", platform: "PC", targetPrice: 30, coverUrl: "c.jpg", igdbId: 77, genres: ["Acción"], priority: "alta" }`; `wishedPlatforms([ps5, sw])` = `["PS5", "Switch"]`; `isWishedPlatform([ps5, sw], " ps5 ")` = true; `isWishedPlatform([ps5, sw], "PC")` = false; con un deseo `platform: null`, `wishedPlatforms` = `[]`.
- [ ] **Step 2:** `npx playwright test tests/e2e/deseos.spec.ts -g "otra plataforma de un deseo"` → FALLA.
- [ ] **Step 3:** Implementar. El título, el más corto del grupo (como la tarjeta).
- [ ] **Step 4:** Repetir → PASA.
- [ ] **Step 5:** Commit `Deseos: el deseo de otra plataforma, a partir del que ya tienes`.

### Task 2: El botón y el cuadro

**Files:** Modify `src/components/game/PlatformField.tsx` (prop `disabledOptions?: string[]`: esas opciones, `disabled`), `src/app/deseos/WishDialogs.tsx` (nuevo `AddPlatformDialog({ group, onClose }: { group: WishItem[]; onClose: () => void })`), `src/app/deseos/WishlistView.tsx` (estado `dialog` admite `{ kind: "platform"; group: WishItem[] }`; botón en la tarjeta suelta junto al título y en la cabecera de la agrupada), `src/app/deseos/wishlist.module.css` (fila título + botón); Test `tests/e2e/deseos.spec.ts`, `tests/e2e/movil.spec.ts`

**Interfaces — Consumes:** Tarea 1; `actions.addWish`; `parseDecimal` de `@/lib/format`.

- [ ] **Step 1: Prueba que falla** — `test("«+ Plataforma» desea el juego en otra plataforma sin rellenarlo todo")`: con un deseo «God of War Laufey» en PS5 (`igdbId: 77`, prioridad alta, notas), pulsar «Añadir otra plataforma a «God of War Laufey»»; en el cuadro, la opción «PS5» del campo «Plataforma» está desactivada (`toBeDisabled` sobre `option[value="PS5"]`); «Añadir plataforma» sin elegir muestra «Elige una plataforma.»; elegir «PC», objetivo «29,99», «Añadir plataforma»; aviso «God of War Laufey: añadido para PC»; la tarjeta (lista «Plataformas de God of War Laufey») tiene dos filas, PC con «Objetivo 29,99 €» y prioridad alta, y sin las notas.
- [ ] **Step 2: Prueba** `test("con «Otra…», una plataforma ya deseada se rechaza; y «Cualquier plataforma» también admite otra")`: deseo en «PC» y otro deseo suelto «Hollow Knight» sin plataforma. En el primero, «Otra…» y escribir « pc » → «Ya lo deseas en PC.» y no se añade. En «Hollow Knight», añadir «Switch» → su tarjeta con filas «Cualquier plataforma» y «Switch».
- [ ] **Step 3: Prueba móvil** en `movil.spec.ts`: a 360×740, con un deseo de título largo, abrir «+ Plataforma»; ni la página ni el cuadro se salen (`scrollWidth - clientWidth <= 0` en el diálogo y en el documento).
- [ ] **Step 4:** `npx playwright test tests/e2e/deseos.spec.ts tests/e2e/movil.spec.ts -g "Plataforma|ya deseada|otra plataforma"` → FALLAN.
- [ ] **Step 5:** Implementar.
- [ ] **Step 6:** Repetir → PASAN; luego `npx playwright test tests/e2e/deseos.spec.ts tests/e2e/movil.spec.ts tests/e2e/ofertas.spec.ts` → PASAN; `npm run typecheck` y eslint limpios.
- [ ] **Step 7:** Commit `Deseos: «+ Plataforma» en cada tarjeta`.
