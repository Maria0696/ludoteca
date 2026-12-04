# Sagas con versiones plegadas: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que en cada saga cada juego salga una vez, con sus versiones dentro: en el mapa, en «Buscar los que faltan», en la búsqueda y al crear una saga.

**Architecture:** Funciones puras nuevas en `src/lib/versions.ts`: la regla del título, plegar listas en grupos y sugerir uniones. El servidor añade `versionOf` a los juegos de una serie. La interfaz usa esas funciones en el mapa, en los diálogos y en `IgdbSearch`.

**Tech Stack:** Next.js 16, React, TypeScript, Playwright (las pruebas unitarias también van en `tests/e2e/*.spec.ts`).

**Spec:** `docs/superpowers/specs/2026-12-03-sagas-versiones-design.md`

## Global Constraints

- Sin cambios en Supabase. `versionOf` (0 = parada propia) ya existe.
- Palabras de edición, exactas: hd, remastered, remaster, gold, forever, classic, collector, collectors, edition, deluxe, definitive, complete, goty, game of the year, director s cut, anniversary, ultimate, enhanced, special, platinum (ya normalizadas con `normalizeTitle`).
- Las plataformas no son palabras de edición.
- Nada automático cambia un `versionOf` que ya no sea null.
- Todos los textos de la interfaz, en español.

## Review Focus

1. **Un título que es solo palabras de edición, o igual que el original** («Gold» frente a «Gold»): no se junta consigo mismo ni con otro de título idéntico.
2. **Varios originales posibles** («Rayman 2 HD» con «Rayman» y «Rayman 2» en la saga): gana el título más largo.
3. **Ciclos en `versionOf`** (A versión de B y B de A, por datos viejos): plegar no se cuelga, y cada juego sale una sola vez.
4. **Un juego sin número de IGDB en «Juntar versiones»**: no puede ser el principal; si es el único marcado como principal posible, se avisa y no se junta.
5. **Tienes una versión pero no el original**: en «Buscar los que faltan», ese grupo no sale.

---

### Task 1: La regla del título y plegar listas

**Files:**
- Create: `src/lib/versions.ts`
- Test: `tests/e2e/sagas-versiones.spec.ts`

**Interfaces:**
- Produces:
  - `type Versionable = { igdbId?: number | null; title: string; releaseDate?: string | null; versionOf?: number | null }`
  - `titleVersionOf(candidate: Versionable, others: Versionable[]): number | null`: devuelve el `igdbId` del original, o null.
  - `foldVersions<T extends Versionable>(items: T[]): { lead: T; versions: T[] }[]`: primero usa `versionOf` (de IGDB o el que puso ella) y, si es null o 0, la regla del título. Respeta el orden de entrada de los principales. Resistente a ciclos.

- [ ] Prueba «la regla del título junta las ediciones y no los juegos distintos». Con Rayman (1995), Rayman 2: The Great Escape (1999), Rayman Gold (1997), Rayman Forever (1998), Rayman 2: The Great Escape HD (2011), Rayman Origins (2011), Rayman Advance (2001), Rayman 3D (2011):
  - Gold → Rayman.
  - Forever → Rayman.
  - 2 HD → Rayman 2.
  - Origins, Advance y 3D → null.
  - Una edición con fecha anterior al original → null.
  - Sin fecha → null.
- [ ] Prueba «plegar usa lo que dice IGDB, luego el título, y no se cuelga con ciclos».
- [ ] Implementar. El título corto es la parte antes de « : » o « - » en el título original, antes de normalizar.
- [ ] Ejecutar `npx playwright test tests/e2e/sagas-versiones.spec.ts`. Tiene que pasar.
- [ ] Commit.

### Task 2: El mapa pliega solo al rellenar

**Files:**
- Modify: `src/app/sagas/useVersionLinks.ts` (función `fill`)
- Test: `tests/e2e/sagas-versiones.spec.ts`

- [ ] Prueba e2e: una saga «Rayman» con Rayman (tuyo) y Rayman Gold (no lo tienes), sin `versionOf`, e IGDB simulado devolviendo 0 para los dos. Resultado esperado:
  - 1 parada.
  - El grupo «Versiones de «Rayman»» contiene «Rayman Gold».
  - Tras recargar, sigue igual.
- [ ] En `fill`: si IGDB da 0 y `titleVersionOf(x, paradas de la saga)` da un número, guardar ese número.
- [ ] Ejecutar la prueba, y también `tests/e2e/sagas-a-mano.spec.ts`. Tienen que pasar.
- [ ] Commit.

### Task 3: La serie de IGDB con sus versiones

**Files:**
- Modify: `src/lib/igdb.ts` (`gamesOfSeries`, extraer `originalsFrom`), `src/lib/catalog.ts` (`CatalogGame.versionOf?: number | null`)
- Test: `tests/e2e/sagas-versiones.spec.ts`

**Interfaces:**
- Produces: `originalsFrom(ids: number[], parents: {id:number; remakes?:number[]; remasters?:number[]; ports?:number[]; expanded_games?:number[]}[], own: {id:number; version_parent?: {id:number}|null}[]): Record<string, number>`, una función pura. La usan `originalsByIgdbIds` y `gamesOfSeries`.
- [ ] Prueba unitaria de `originalsFrom`: port, remaster y version_parent; un juego sin original → 0.
- [ ] `gamesOfSeries`: game_type = (0,8,9,10,11). Pide las relaciones de los ids de la serie y pone `versionOf` a cada juego. Si la consulta de relaciones falla, sigue sin ellas.
- [ ] Commit.

### Task 4: «Buscar los que faltan» por grupos

**Files:**
- Modify: `src/lib/sagas.ts` (nueva `missingGroups`), `src/app/sagas/SagasView.tsx` (diálogo de los que faltan)
- Test: `tests/e2e/sagas-a-mano.spec.ts` (actualizar el título esperado), `tests/e2e/sagas-versiones.spec.ts`

**Interfaces:**
- Produces: `missingGroups<T extends CatalogEntry & Versionable>(story: Story, catalog: T[], games: Game[]): { lead: T; versions: T[] }[]`. Pliega el catálogo junto con las paradas de la saga y quita los grupos en los que algún miembro lo tienes o ya está en la saga.
- [ ] Prueba unitaria: tienes Rayman 2 HD → el grupo Rayman 2 no falta.
- [ ] Prueba e2e: la serie simulada trae Rayman, Gold (versionOf Rayman), Rayman 2, Rayman 2 HD y Origins, y tienes Rayman. Resultado esperado:
  - Diálogo «IGDB conoce 2 juegos que te faltan».
  - La fila de Rayman 2 dice «+1 versión: Rayman 2 HD».
  - Añadir mete solo Rayman 2 y Origins.
- [ ] Título del diálogo: `IGDB conoce ${n} ${n === 1 ? "juego que te falta" : "juegos que te faltan"}`. Detalle de cada fila: `año · +N versión/versiones: títulos`.
- [ ] Commit.

### Task 5: La búsqueda pliega y «Traer la serie de IGDB»

**Files:**
- Modify: `src/app/sagas/IgdbSearch.tsx`, `src/app/sagas/SagasView.tsx` (Nueva saga), `src/app/sagas/sagas.module.css`
- Test: `tests/e2e/sagas-versiones.spec.ts`

- [ ] Prueba e2e: buscar «rayman» devuelve Rayman, Rayman Gold y Rayman Forever. Resultado esperado:
  - Sale 1 botón «Rayman» y un botón «+2 versiones».
  - Al pulsar «+2 versiones» se ven «Rayman Gold» y «Rayman Forever», y se pueden elegir.
- [ ] Prueba e2e: en «Nueva saga», con el nombre «Rayman», el botón «Traer la serie de IGDB» rellena un juego por grupo. Si tienes una versión de un grupo, entra la tuya.
- [ ] Implementar con `foldVersions`. En «Traer la serie», usa `/api/catalogo/serie` con el nombre escrito y está desactivado sin nombre.
- [ ] Commit.

### Task 6: «Juntar versiones» (tras la demo)

**Files:**
- Modify: `src/lib/versions.ts` (`suggestJoins`), `src/app/sagas/SagasView.tsx`, `src/app/sagas/sagas.module.css`
- Test: `tests/e2e/sagas-versiones.spec.ts`

**Interfaces:**
- Produces: `suggestJoins(stops: Versionable[]): { item: Versionable; leadIgdbId: number }[]`: las paradas sueltas (`versionOf` 0 o null) que la regla meterá en otra.
- [ ] Antes de programar: demo publicada y aprobada por la propietaria. La forma final sale de ahí.
- [ ] Prueba unitaria de `suggestJoins`.
- [ ] Prueba e2e: sugerencias marcadas → «Juntar las marcadas» → pliega. A mano: marcar 2, elegir principal, «Juntar» → pliega, y se puede deshacer.
- [ ] Commit.

### Final

- [ ] `npm run typecheck`, `npx eslint src tests --quiet` y la suite completa de Playwright.
- [ ] PR (sin borrador: no hay migración).
