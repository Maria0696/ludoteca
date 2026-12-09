# Colecciones con sus juegos dentro: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** En la Biblioteca, un juego cuyas copias vienen todas «En un pack con» otro juego tuyo va dentro de ese juego (la colección), igual que el DLC va dentro de su juego desde #202.

**Architecture:** Una regla pura nueva en `src/lib/collections.ts` reúne en una sola estructura (`nesting`) lo que va dentro de cada juego: el DLC por `versionOf` (de `dlc.ts`, sin cambios), el DLC sin juego que viene en un pack tuyo y los juegos de una colección. `buildEntries` y la ficha (`GameDetail`) usan esa estructura en lugar de llamar a `dlcBases`/`dlcByGame` directamente. La marca de la carátula, la línea de la tabla y el panel de la ficha copian el patrón del DLC.

**Tech Stack:** Next.js 16 (client components), TypeScript, CSS Modules, Playwright (e2e y tests de funciones puras en el mismo runner).

**Spec:** `docs/superpowers/specs/2026-12-09-colecciones-dentro-design.md`

## Global Constraints

- Va dentro: todas sus copias tienen `priceKind === "pack"` y el mismo `bundleWith`, y ese `bundleWith` es el título de otro juego tuyo que no sea DLC. El título se compara con `normalizeTitle` de `src/lib/model.ts`, que ignora mayúsculas, espacios, acentos y puntuación («Kingdom Hearts HD 1.5 + 2.5 ReMIX» = «Kingdom Hearts HD 1.5 + 2.5 Remix»).
- No hay cadenas: un juego que va dentro de otro no recibe juegos, y lo que viene en su pack sigue suelto.
- El DLC con juego por `versionOf` sigue esa regla aunque venga en un pack. El DLC sin juego por `versionOf` que viene en un pack tuyo va a la lista de DLC de ese pack.
- Textos exactos:
  - Marca: «+N juegos», o «+1 juego» si es uno.
  - Panel: título «Incluye» y resumen «N juegos · M superados», en singular «1 juego» y «1 superado».
  - Enlace: «En «<título de la colección>»».
  - Tabla: «Rol, Acción · +3 juegos · +1 DLC», en ese orden y sin las partes vacías.
- En la lista del panel, el nombre de cada juego va entero.
- Inicio, Sagas, ¿A qué juego?, Logros y Estadísticas no cambian: siguen viendo los juegos de dentro como juegos.
- El título del panel se ve con mayúsculas como los demás («INCLUYE») porque lo pone la clase `panelHead`, pero el texto se escribe «Incluye».

## Review Focus

1. **Datos reales con copias mezcladas.** Un juego con una copia de pack y otra comprada aparte, como «The Vanishing of Ethan Carter Redux», sigue suelto. Lo prueba el test unitario de la tarea 1.
2. **El mismo juego en dos packs distintos.** Un juego con copias en dos packs diferentes, como «Resident Evil Village», sigue suelto. Test unitario de la tarea 1.
3. **El DLC de un juego que va dentro.** «Kingdom Hearts III: Re Mind» tiene `versionOf` de KH III, y KH III va dentro de «KH III + Re Mind». Re Mind aparece en el panel de DLC de la ficha de KH III. En la Biblioteca no se ve suelto ni cuenta, porque `buildEntries` quita todo lo que tiene `parent`. Lo prueba el test unitario de la tarea 1 (`parent` de Re Mind = KH III).
4. **Inicio no pierde partidas.** Un juego de dentro que estás jugando sigue en «Partidas guardadas». Test de la tarea 2.
5. **Una colección sin copias.** Un juego sin copias no va dentro de nada ni rompe nada. Test unitario de la tarea 1.

---

### Task 1: La regla, en `src/lib/collections.ts`

**Files:**
- Create: `src/lib/collections.ts`
- Test: `tests/e2e/coleccion.spec.ts`. Al principio del archivo, después de los imports, va un `test.describe("colecciones en la Biblioteca", …)`. Los datos van dentro del describe porque el archivo ya tiene `khfm`, `com` y otros a nivel de módulo.

**Interfaces:**
- Consumes: `dlcBases`, `dlcByGame` y `isDlc` de `src/lib/dlc.ts`; `normalizeTitle`, `Game` y `Copy` de `src/lib/model.ts`.
- Produces:
  ```ts
  export interface Nesting {
    /** Dentro de qué juego va cada uno, por id: su juego si es DLC, o su colección. */
    parent: Map<string, Game>;
    /** El DLC de cada juego, por id del juego (por versionOf y por pack), ordenado por fecha y título. */
    dlc: Map<string, Game[]>;
    /** Los juegos (no DLC) de cada colección, por id de la colección, ordenados por fecha y título. */
    included: Map<string, Game[]>;
  }
  export function nesting(games: Game[], copies: Copy[]): Nesting;
  ```

- [ ] **Step 1: Escribir los tests unitarios que fallan**

  Datos de prueba (con `game` y `createCopy` como en `tests/e2e/dlc.spec.ts`; `pack(id, name) = createCopy(id, { platform: "PC", format: "digital", priceKind: "pack", bundleWith: name })`):
  - `remix`: «Kingdom Hearts HD 1.5 + 2.5 Remix», gameType «bundle». Copia sin pack.
  - `finalMix`: «Kingdom Hearts Final Mix», releaseDate «2013-03-14». Copia de pack «Kingdom Hearts HD 1.5 + 2.5 ReMIX».
  - `chain`: «Kingdom Hearts Re:Chain of Memories», con la misma fecha y el mismo pack.
  - `kh2`: «Kingdom Hearts II Final Mix», releaseDate «2014-10-02». Mismo pack.
  - `kh3Bundle`: «Kingdom Hearts III + Re Mind», bundle. Copia de pack «Kingdom Hearts», que no es un juego tuyo.
  - `kh3`: «Kingdom Hearts III», igdbId 1, main. Copia de pack «Kingdom Hearts III + Re Mind».
  - `reMind`: «Kingdom Hearts III: Re Mind», expansion, versionOf 1. Copia de pack «Kingdom Hearts III + Re Mind».
  - `origins`: «Batman: Arkham Origins», main.
  - `heart`: «Batman: Arkham Origins - Cold, Cold Heart», dlc, sin versionOf. Copia de pack «Batman: Arkham Origins».
  - `ethan`: «The Vanishing of Ethan Carter», main.
  - `redux`: «The Vanishing of Ethan Carter Redux». Dos copias: una de pack «The Vanishing of Ethan Carter» y otra comprada (`createCopy(id, { platform: "PS4", format: "digital" })`).
  - `village`: «Resident Evil Village». Copias de pack con dos packs distintos: «Resident Evil Village: Gold Edition» y «The Vanishing of Ethan Carter».
  - `wars`: «Star Wars: Republic Commando». Copia de pack «Star Wars Collection».
  - `lonely`: «Hades», sin copias.

  ```ts
  test("un juego con todas sus copias en el pack de otro juego tuyo va dentro de él", () => {
    const n = nesting(GAMES, COPIES);
    expect(n.parent.get(finalMix.id)?.id).toBe(remix.id);
    expect(n.included.get(remix.id)?.map((g) => g.title)).toEqual([finalMix.title, chain.title, kh2.title]);
    expect(n.parent.get(kh3.id)?.id).toBe(kh3Bundle.id);
    // Su pack no es un juego tuyo, o tiene una copia aparte, o dos packs: sueltos.
    for (const g of [kh3Bundle, wars, redux, village, lonely, remix]) expect(n.parent.has(g.id)).toBe(false);
  });

  test("el DLC sigue su versionOf; sin él, va al DLC del pack tuyo en el que viene", () => {
    const n = nesting(GAMES, COPIES);
    expect(n.parent.get(reMind.id)?.id).toBe(kh3.id);
    expect(n.dlc.get(kh3.id)?.map((g) => g.id)).toEqual([reMind.id]);
    expect(n.parent.get(heart.id)?.id).toBe(origins.id);
    expect(n.dlc.get(origins.id)?.map((g) => g.id)).toEqual([heart.id]);
    expect(n.included.has(origins.id)).toBe(false);
  });

  test("sin cadenas: lo que va dentro de otro no recibe juegos", () => {
    const lote = game("Lote All-In-One de KINGDOM HEARTS", { gameType: "bundle" });
    const copies = [...COPIES.filter((c) => c.gameId !== remix.id), pack(remix.id, lote.title)];
    const n = nesting([...GAMES, lote], copies);
    expect(n.parent.get(remix.id)?.id).toBe(lote.id);
    expect(n.parent.has(finalMix.id)).toBe(false);
    expect(n.included.has(remix.id)).toBe(false);
  });
  ```

- [ ] **Step 2: Comprobar que fallan**

  Run: `npx playwright test tests/e2e/coleccion.spec.ts --project=escritorio -g "colecciones en la Biblioteca"`
  Expected: FAIL. No se puede importar `nesting` de `src/lib/collections.ts`.

- [ ] **Step 3: Implementar `nesting(games, copies)` en `src/lib/collections.ts`**

  Encabezado con un comentario en el tono de `dlc.ts`. Algoritmo:
  - `hostOf(g)`: el pack de `g` como juego. Vale `undefined` si `g` no tiene copias, si alguna copia no tiene `priceKind === "pack"` o `bundleWith`, o si las copias apuntan a más de un `normalizeTitle(bundleWith)`. Si no, es el primer juego no DLC cuyo `normalizeTitle(title)` coincide, siempre que no sea el propio `g`.
  - `bases = dlcBases(games)`. Para cada `g`:
    - Si `bases.has(g.id)`: `parent = bases.get(g.id)`.
    - Si no, si `h = hostOf(g)` y `hostOf(h) === undefined`: `parent = h`. `g` va a `dlc[h]` si `isDlc(g)` y a `included[h]` si no.
  - `dlc` parte de `dlcByGame(games)`, se le suman los DLC de pack y se reordena cada lista modificada con la misma clave que `dlcByGame` (`${releaseDate ?? "9999"}|${title}`, `localeCompare(…, "es")`). Si conviene, se exporta esa comparación desde `dlc.ts` y se reutiliza.

- [ ] **Step 4: Comprobar que pasan**

  Run: el mismo comando del paso 2.
  Expected: los 3 tests en verde. Run: `npm run typecheck`. Expected: sin errores.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/collections.ts src/lib/dlc.ts tests/e2e/coleccion.spec.ts
  git commit -m "Colecciones: la regla de qué juego va dentro de cuál"
  ```

### Task 2: Biblioteca (entradas, búsqueda, marca, tabla) e Inicio

**Files:**
- Modify:
  - `src/lib/filters.ts`, en `LibraryEntry`, `buildEntries` y `filterEntries`.
  - `src/app/biblioteca/Cabinet.tsx`, en la marca.
  - `src/app/biblioteca/library.module.css`, en `.dlcMark`.
  - `src/app/biblioteca/LibraryView.tsx`, en la línea pequeña de la fila de la tabla.
  - `src/components/shell/QuickSearch.tsx`.
  - `src/app/HomeView.tsx`.
- Modify: `tests/e2e/helpers.ts`. Se mueve aquí `withLibrary` de `tests/e2e/dlc.spec.ts` como `export async function seedLibrary(page: Page, data: { games: Game[]; copies: Copy[] })`, y `dlc.spec.ts` pasa a usarlo.
- Test: `tests/e2e/coleccion.spec.ts`, dentro del mismo describe.

**Interfaces:**
- Consumes: `nesting(games, copies): Nesting` (tarea 1).
- Produces:
  - `LibraryEntry` gana `included: Game[]`.
  - `buildEntries(library: Library, opts?: { collections?: boolean }): LibraryEntry[]`. Por defecto `collections` vale `true`. Con `false`, los juegos de una colección siguen siendo entradas propias y `included` queda vacío. El DLC sigue dentro en los dos casos.
  - La tarea 3 no usa `LibraryEntry`.

- [ ] **Step 1: Escribir el test e2e que falla**

  Datos (copias con `createCopy`; `pack` como en la tarea 1):
  - `remix`: con `genres: ["Rol", "Acción"]` y dos copias sin pack, una de PS4 y otra de PC.
  - `finalMix`, `chain`, `kh2`: con copias de pack «Kingdom Hearts HD 1.5 + 2.5 ReMIX»; `kh2` con `status: "completado"`.
  - `kh3Bundle`: copia de pack «Kingdom Hearts».
  - `kh3`: con `status: "jugando"`, `lastPlayedAt` de hoy y copia de pack del bundle.
  - `reMind`: con `versionOf: null` y copia de pack «Kingdom Hearts III + Re Mind». Así va al DLC del bundle, no al de KH III.
  - `wars`: copia de pack «Star Wars Collection».
  - Hades: con una copia normal.

  ```ts
  test("la colección lleva sus juegos dentro: «+N juegos», no cuentan, y buscar uno encuentra su colección", async ({ page }) => {
    await seedLibrary(page, { games: LIB, copies: LIB_COPIES });
    await page.goto("/biblioteca?agrupar=ninguno");
    // Remix (2 copias), KH III + Re Mind, Star Wars y Hades.
    await expect(page.getByText("4 títulos · 5 copias")).toBeVisible();
    const grid = page.getByRole("list", { name: "Juegos" });
    await expect(grid.getByRole("link", { name: /Re:Chain/ })).toHaveCount(0);
    await expect(grid.getByRole("link", { name: /^Kingdom Hearts III(?! \+)/ })).toHaveCount(0);
    await expect(grid.getByRole("link", { name: /^Kingdom Hearts HD 1\.5/ })).toContainText("+3 juegos");
    const bundle = grid.getByRole("link", { name: /^Kingdom Hearts III \+ Re Mind/ });
    await expect(bundle).toContainText("+1 juego");
    await expect(bundle).toContainText("+1 DLC");
    await expect(grid.getByRole("link", { name: /^Star Wars/ })).not.toContainText("juego");

    await page.getByRole("searchbox", { name: /Buscar/ }).first().fill("re:chain");
    await expect(grid.getByRole("link")).toHaveCount(1);
    await expect(grid.getByRole("link", { name: /^Kingdom Hearts HD 1\.5/ })).toBeVisible();

    await page.goto("/biblioteca?vista=lista&agrupar=ninguno");
    await expect(page.getByRole("row", { name: /Kingdom Hearts HD 1\.5/ })).toContainText("Rol, Acción · +3 juegos");

    // Inicio los sigue viendo como juegos.
    await page.goto("/");
    await expect(page.getByLabel("Partidas guardadas").getByText("Kingdom Hearts III", { exact: true })).toBeVisible();
  });
  ```

- [ ] **Step 2: Comprobar que falla**

  Run: `npx playwright test tests/e2e/coleccion.spec.ts tests/e2e/dlc.spec.ts --project=escritorio`
  Expected:
  - El test nuevo falla en «4 títulos · 5 copias»: hoy salen 9 títulos y 9 copias.
  - Los de `dlc.spec.ts` siguen en verde, ya con `seedLibrary`.

- [ ] **Step 3: Implementar**

  - **`buildEntries`:** usa `nesting(library.games, library.copies)`. Con `collections`, quita los juegos con `parent` y rellena `dlc` e `included` desde la estructura. Sin `collections`, quita solo los que están en una lista `dlc`.
  - **`filterEntries`:** busca en `[game, ...dlc, ...included]`.
  - **`Cabinet`:** las marcas van dentro de un contenedor nuevo `.marks` (absolute, arriba a la derecha, columna alineada a la derecha, separación de 4px). Primero «+N juegos», luego «+N DLC». `.dlcMark` pierde el posicionamiento y conserva el aspecto.
  - **`LibraryView`:** la línea pequeña es `[géneros, included ? "+N juego(s)" : "", dlc ? "+N DLC" : ""]`, filtrada y unida con « · ».
  - **`QuickSearch`:** filtra por `[e.game, ...e.dlc, ...e.included]` y mantiene el orden por el título de `e.game`.
  - **`HomeView`:** `buildEntries(library, { collections: false })`, con un comentario de por qué.

- [ ] **Step 4: Comprobar que pasa**

  Run: el mismo comando del paso 2.
  Expected: todos en verde. Run: `npm run typecheck && npm run lint`. Expected: sin errores.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/filters.ts src/app/biblioteca src/components/shell/QuickSearch.tsx src/app/HomeView.tsx tests/e2e
  git commit -m "Biblioteca: los juegos de una colección van dentro de ella"
  ```

### Task 3: Ficha: panel «Incluye» y enlace «En «…»»

**Files:**
- Create: `src/app/juego/[id]/StatusList.tsx`, la lista con el select de estado sacada de `DlcPanel.tsx`.
- Create: `src/app/juego/[id]/IncludedPanel.tsx`.
- Modify: `src/app/juego/[id]/DlcPanel.tsx`, que pasa a usar `StatusList`.
- Modify: `src/app/juego/[id]/GameDetail.tsx`, líneas 123-124, 217-221 y 260-264.
- Test: `tests/e2e/coleccion.spec.ts`, en el mismo describe y con los datos de la tarea 2.

**Interfaces:**
- Consumes: `nesting(games, copies): Nesting` (tarea 1) y `seedLibrary` (tarea 2).
- Produces:
  - `StatusList({ label, items, name }: { label: string; items: Game[]; name: (g: Game) => React.ReactNode })`: es la `<ul aria-label={label}>` actual de `DlcPanel`. Cada `li` lleva `--sc`, `name(g)` dentro de `.dlcName` y el select `Estado de ${g.title}`.
  - `IncludedPanel({ included }: { included: Game[] })`. El encabezado `<h2 id="incluye">` dice «Incluye». Debajo van el resumen, `StatusList` con el label «Incluye» y, de nombre, un enlace con el título entero a `/juego/${g.id}`.

- [ ] **Step 1: Escribir el test e2e que falla**

  ```ts
  test("en la ficha de la colección, «Incluye» con el estado de cada juego; desde uno se vuelve a la colección", async ({ page }) => {
    await seedLibrary(page, { games: LIB, copies: LIB_COPIES });
    await page.goto(`/juego/${remix.id}`);
    const panel = page.getByRole("region", { name: "Incluye" });
    await expect(panel.getByText("3 juegos · 1 superado")).toBeVisible();
    const list = panel.getByRole("list", { name: "Incluye" });
    await expect(list.getByRole("link")).toHaveText([finalMix.title, chain.title, kh2.title]);
    await panel.getByRole("combobox", { name: `Estado de ${chain.title}` }).selectOption("completado");
    await expect(panel.getByText("3 juegos · 2 superados")).toBeVisible();
    await list.getByRole("link", { name: chain.title }).click();
    await expect(page.getByRole("heading", { level: 1, name: chain.title })).toBeVisible();
    await page.getByRole("link", { name: `En «${remix.title}»` }).click();
    await expect(page.getByRole("heading", { level: 1, name: remix.title })).toBeVisible();

    // Con juegos y DLC, «Incluye» va antes; el DLC de pack vuelve a su pack.
    await page.goto(`/juego/${kh3Bundle.id}`);
    const inc = await page.getByRole("region", { name: "Incluye" }).boundingBox();
    const dlc = await page.getByRole("region", { name: "Contenido descargable" }).boundingBox();
    expect(inc!.y).toBeLessThan(dlc!.y);
    await page.goto(`/juego/${reMind.id}`);
    await expect(page.getByRole("link", { name: `DLC de «${kh3Bundle.title}»` })).toBeVisible();
    // Sin juegos dentro, no hay panel.
    await page.goto(`/juego/${wars.id}`);
    await expect(page.getByRole("heading", { level: 1, name: wars.title })).toBeVisible();
    await expect(page.getByRole("region", { name: "Incluye" })).toHaveCount(0);
  });
  ```

- [ ] **Step 2: Comprobar que falla**

  Run: `npx playwright test tests/e2e/coleccion.spec.ts tests/e2e/dlc.spec.ts --project=escritorio`
  Expected: el test nuevo falla porque no encuentra la región «Incluye».

- [ ] **Step 3: Implementar**

  - **`GameDetail`:** usa `const n = nesting(library.games, library.copies)` en lugar de `dlcByGame`/`dlcBases`, y lo memoiza con `useMemo` si en el archivo se memoizan cosas parecidas. Calcula `dlc = n.dlc.get(game.id) ?? []`, `included = n.included.get(game.id) ?? []` y `parent = n.parent.get(game.id)`.
  - **El enlace:** donde ahora está «DLC de», un solo `<Link className={styles.action}>` a `parent` que dice «DLC de «…»» si `isDlc(game)` y «En «…»» si no.
  - **El panel:** `<Foldable label="Incluye" labelledBy="incluye"><IncludedPanel included={included} /></Foldable>` justo antes del de «Contenido descargable», y solo si `included.length > 0`.
  - **`DlcPanel`:** pasa a usar `StatusList` y su aspecto no cambia.

- [ ] **Step 4: Comprobar que pasa**

  Run: el mismo comando del paso 2.
  Expected: todo en verde, incluidos los dos tests de la ficha del DLC. Run: `npm run typecheck && npm run lint`. Expected: sin errores.

- [ ] **Step 5: Commit**

  ```bash
  git add "src/app/juego/[id]" tests/e2e/coleccion.spec.ts
  git commit -m "Ficha: «Incluye» en la colección y «En «…»» en sus juegos"
  ```

### Al terminar

- Run: `npx playwright test tests/e2e/coleccion.spec.ts tests/e2e/dlc.spec.ts tests/e2e/biblioteca.spec.ts --project=escritorio`, añadiendo cualquier otro spec que use la Biblioteca, la ficha o el buscador rápido según `grep -l "biblioteca\|QuickSearch\|/juego/" tests/e2e`. La suite completa la pasa CI.
- Capturas de la carátula con las dos marcas y del panel «Incluye» (escritorio y móvil) para la usuaria.
