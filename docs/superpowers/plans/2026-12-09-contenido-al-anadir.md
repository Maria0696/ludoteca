# «¿Tienes también algo de esto?» al añadir un juego: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Al añadir un juego nuevo elegido de IGDB, en el cofre de «Añadir juego» o en «Ya lo tengo» de Deseos, la app pregunta a IGDB qué trae (juegos de una colección o DLC) y lo propone en una lista. Lo marcado entra en la biblioteca dentro de su tarjeta.

**Architecture:**
- **Servidor:** una ruta nueva, `/api/catalogo/contenido?id=`, usa una función nueva `contentsOf` de `src/lib/igdb.ts` que comparte con `collectionsWith` cómo se lee lo que trae una colección.
- **Cliente:** una lógica pura en `src/lib/contents.ts` hace las filas de la lista y las entradas que se guardan. La muestra un componente `ContentsPicker`, que usan el cofre (`AddGameDialog`) y `ConvertDialog`.
- **Guardado:** con `actions.addGames`, que gana la opción de quitar deseos y devolverlos con «Deshacer».

**Tech Stack:** Next.js 16 (route handlers, client components), TypeScript, CSS Modules, Playwright (e2e, con IGDB simulado por `page.route`, y tests de funciones puras).

**Spec:** `docs/superpowers/specs/2026-12-09-contenido-al-anadir-design.md`

## Global Constraints

- **Qué se busca:**
  - Colección (IGDB `game_type` 3): todo lo que trae (juegos, DLC y packs); si trae otra colección, lo de esa.
  - Edición (tiene `version_parent`): el DLC de su `version_parent`.
  - DLC, expansión, pack o actualización (`game_type` 1, 2, 13, 14): nada.
  - Cualquier otro juego: su DLC, es decir, los juegos con `parent_game` = él y `game_type` 1, 2 o 13. Como mucho, unos 60.
- **Marcado de entrada:**
  - En una colección, los juegos y el DLC salen marcados y los packs desmarcados.
  - En una edición o un juego normal, todo sale desmarcado.
- **Grupos, en este orden:**
  - «Juegos que trae»: lo que no es DLC.
  - «Historias y expansiones»: `dlc` y `expansion`.
  - Los packs, plegados tras el botón «▸ N packs más (trajes, mapas)».
- **Textos de la lista:**
  - Título: «¿Tienes también algo de esto?».
  - Línea bajo el título, en una colección: «Los juegos que trae, según IGDB. Entran en {Plataforma} · {Formato}, dentro de la colección.».
  - Línea bajo el título, en los demás casos: «Su contenido descargable, según IGDB. Marca lo que tengas: entra en {Plataforma} · {Formato}, dentro de su juego.».
  - Lo que ya tienes (mismo `igdbId` en la biblioteca) sale como «Ya lo tienes», sin casilla.
  - Lo que está en tus deseos (mismo `igdbId`) lleva al lado «En tus deseos» y se puede marcar. Al añadirlo, su deseo se quita y «Deshacer» lo devuelve.
  - Botones: «Añadir N», apagado si N es 0, y «No tengo ninguno».
- **Nombres en la lista:**
  - El DLC va sin lo que repite su juego: `dlcName(title, hostTitle)`.
  - En cada DLC, su tipo a la derecha: «DLC», «expansión» o «pack».
- **Qué se guarda:** un juego nuevo por cada marcado, en Pendiente, con su ficha de IGDB. Su copia tiene la plataforma y el formato del juego añadido, y además:
  - De una colección: copia `priceKind: "pack"`, `bundleWith: <título de la colección>`, sin `versionOf`.
  - DLC de un juego normal: copia sin pack, con `versionOf` = `igdbId` del juego.
  - DLC de una edición: copia `priceKind: "pack"`, `bundleWith: <título de la edición>`, con `versionOf` = `version_parent` de la edición.
- **Aviso:**
  - Texto: «{N} juegos añadidos a {título}», «{N} DLC añadidos a {título}» o «{N} juegos y {M} DLC añadidos a {título}». En singular: «1 juego añadido a …» y «1 DLC añadido a …».
  - Los packs cuentan como DLC.
  - Lleva «Deshacer».
- **Cuándo no pregunta:**
  - Si IGDB falla o no encuentra nada. Tampoco sale ningún aviso de error.
  - Si se añade otra copia de un juego que ya tienes.
  - Si el título se escribe a mano sin elegirlo de IGDB.
- **El cofre:** la lista ocupa el lado derecho, en lugar del formulario, al abrirse el cofre. «Añadir N» y «No tengo ninguno» la cierran y vuelve el formulario apagado. Los botones del premio siguen funcionando.
- **Deseos:** en «Ya lo tengo», la lista es un segundo paso del mismo diálogo, solo si el deseo tiene `igdbId` y pasa a ser un juego nuevo.

## Review Focus

1. **IGDB responde mal o tarda.** Si la ruta devuelve un error o un 502, no aparece la lista y el cofre funciona igual. Lo prueba la tarea 3 («si IGDB falla o no trae nada…»).
2. **Cerrar el cofre o pulsar «Añadir otro» mientras aún se busca.** La respuesta que llega tarde no abre la lista sobre otro juego. Lo prueba la tarea 3, con una respuesta retrasada y «Añadir otro».
3. **Añadir otra copia de un juego que ya tienes** no pregunta: no hay petición a `/contenido`. Lo prueba la tarea 3.
4. **«Deshacer» devuelve también los deseos** que se quitaron al marcar algo «En tus deseos». Lo prueba la tarea 3.
5. **Lo que trae incluye el propio juego que añades** (algunas colecciones de IGDB se listan a sí mismas). Sale como «Ya lo tienes», porque el juego acaba de entrar. Lo prueba el test puro de la tarea 2.

---

### Task 1: La ruta `/api/catalogo/contenido`

**Files:**
- Modify: `src/lib/catalog.ts`, después de `CollectionsResponse`: `ContentSource` y `ContentsResponse`.
- Modify: `src/lib/igdb.ts`:
  - Se saca de `collectionsWith` la lectura de lo que trae una colección, en `bundleContents(bundleIds: number[]): Promise<Map<number, number[]>>`. `collectionsWith` pasa a usarla, sin cambiar cómo se comporta.
  - `contentsOf` nueva.
- Create: `src/app/api/catalogo/contenido/route.ts`, igual que `colecciones/route.ts`.
- Test: `tests/e2e/acceso.spec.ts`, dentro de «sin sesión, la API del catálogo responde 401».

**Interfaces:**
- Produces:
  ```ts
  // src/lib/catalog.ts
  export type ContentSource = "coleccion" | "edicion" | "juego" | "nada";
  export type ContentsResponse =
    | { ok: true; source: ContentSource; baseIgdbId: number | null; items: CatalogGame[] }
    | { ok: false; reason: "no-autorizado" | "no-configurado" | "error"; message: string };
  // src/lib/igdb.ts
  export async function contentsOf(id: number): Promise<{ source: ContentSource; baseIgdbId: number | null; items: CatalogGame[] }>;
  ```
  - `baseIgdbId` es el `versionOf` que llevará el DLC.
  - En un juego normal es `id`; en una edición, su `version_parent`; en una colección o en «nada», `null`.
  - `items` va ordenado por fecha y título (`byRelease` de `igdb.ts`).

- [ ] **Step 1: Test que falla.** En el test de acceso, añadir:
  ```ts
  const contenido = await request.get("/api/catalogo/contenido?id=1");
  expect(contenido.status()).toBe(401);
  expect(await contenido.json()).toMatchObject({ ok: false, reason: "no-autorizado" });
  ```
- [ ] **Step 2:** Run: `npx playwright test tests/e2e/acceso.spec.ts --project=acceso --reporter=line -g "API del catálogo"`. Expected: FAIL, porque la ruta no existe (404).
- [ ] **Step 3: Implementar** los tipos, `bundleContents`, `contentsOf` y la ruta. `contentsOf`:
  - Primero: `games` con `fields game_type,version_parent; where id = ${id}; limit 1;`.
  - Si es tipo 3: lo que trae, con `bundleContents([id])`, y `fetchCatalogGames` de esos ids, con un máximo de 60.
  - Si es tipo 1, 2, 13 o 14: `{ source: "nada", baseIgdbId: null, items: [] }`.
  - Si no: `base = version_parent ?? id`, y `games` con `fields id; where parent_game = ${base} & game_type = (1,2,13); limit 60;`, luego `fetchCatalogGames`. `source` es `"edicion"` si hay `version_parent` y `"juego"` si no.
- [ ] **Step 4:** Run: el mismo comando del paso 2, y luego `npx playwright test tests/e2e/coleccion.spec.ts --project=escritorio --reporter=line`, porque `collectionsWith` ha cambiado por dentro. Además, `npm run typecheck`. Expected: todo en verde.
- [ ] **Step 5: Commit** «Catálogo: lo que trae un juego (sus juegos o su DLC), en /api/catalogo/contenido».

### Task 2: La lógica de la lista, en `src/lib/contents.ts`

**Files:**
- Create: `src/lib/contents.ts`
- Test: `tests/e2e/contenido.spec.ts`, nuevo, con tests puros.

**Interfaces:**
- Consumes: `ContentSource` y `CatalogGame` (tarea 1); `Library`, `Game`, `WishItem`, `NewGameInput`, `NewCopyInput` y `Format` de `model.ts`; `dlcName` de `dlc.ts`.
- Produces:
  ```ts
  export type ContentGroup = "juegos" | "historias" | "packs";
  export interface ContentRow {
    item: CatalogGame;
    group: ContentGroup;
    /** El nombre que se ve: el del DLC, sin lo que repite su juego. */
    name: string;
    owned: boolean;
    wish: WishItem | null;
    /** Si sale marcado de entrada. */
    checked: boolean;
  }
  export function contentRows(source: ContentSource, items: CatalogGame[], host: Pick<Game, "title">, library: Pick<Library, "games" | "wishlist">): ContentRow[];
  export function contentEntries(
    source: ContentSource,
    host: Pick<Game, "title">,
    baseIgdbId: number | null,
    rows: ContentRow[],
    copy: { platform: string; format: Format },
  ): { game: NewGameInput; copy: NewCopyInput }[];
  /** «3 juegos y 1 DLC añadidos a …», «1 DLC añadido a …». */
  export function contentsAdded(rows: ContentRow[], hostTitle: string): string;
  ```
  - `newGame` (de `CatalogGame` a `NewGameInput`) se mueve aquí desde `InCollectionDialog.tsx` como `catalogGameInput(c: CatalogGame): NewGameInput`, y Sagas pasa a importarla.
  - `contentRows` devuelve las filas ya ordenadas por grupo («juegos», «historias», «packs») y, dentro de cada grupo, en el orden de `items`.

- [ ] **Step 1: Tests que fallan** en `tests/e2e/contenido.spec.ts`. Datos: `cat(igdbId, title, gameType)` construye un `CatalogGame` con el resto de campos vacíos.
  ```ts
  test("en una colección, juegos y DLC marcados, packs desmarcados; lo que tienes, «Ya lo tienes»; lo deseado, con su deseo", () => {
    const bio = { title: "BioShock: The Collection" };
    const items = [cat(1, "BioShock Remastered", "remaster"), cat(2, "BioShock 2 Remastered", "remaster"), cat(3, "BioShock Infinite: The Complete Edition", "edition"), cat(4, "Minerva's Den", "dlc"), cat(5, "Skins", "pack"), cat(9, bio.title, "bundle")];
    const library = { games: [{ ...createGame({ title: "BioShock Infinite: The Complete Edition" }), igdbId: 3 }, { ...createGame({ title: bio.title }), igdbId: 9 }], wishlist: [{ ...wish, igdbId: 2 }] };
    const rows = contentRows("coleccion", items, bio, library);
    expect(rows.map((r) => [r.group, r.item.igdbId, r.checked, r.owned])).toEqual([
      ["juegos", 1, true, false], ["juegos", 2, true, false], ["juegos", 3, false, true], ["juegos", 9, false, true],
      ["historias", 4, true, false], ["packs", 5, false, false],
    ]);
    expect(rows.find((r) => r.item.igdbId === 2)?.wish?.igdbId).toBe(2);
  });

  test("en un juego normal, su DLC desmarcado y sin lo que repite su nombre", () => {
    const ak = { title: "Batman: Arkham Knight" };
    const rows = contentRows("juego", [cat(11, "Batman: Arkham Knight - A Matter of Family", "dlc"), cat(12, "Batman: Arkham Knight - Batgirl Skin", "pack")], ak, { games: [], wishlist: [] });
    expect(rows.map((r) => [r.group, r.name, r.checked])).toEqual([["historias", "A Matter of Family", false], ["packs", "Batgirl Skin", false]]);
  });

  test("lo que se guarda: copia en pack en colecciones y ediciones, versionOf en el DLC", () => {
    const copy = { platform: "PS4", format: "digital" as const };
    const col = contentEntries("coleccion", { title: "BioShock: The Collection" }, null, [row(1, "remaster"), row(4, "dlc")], copy);
    expect(col.map((e) => [e.game.versionOf ?? null, e.copy.priceKind, e.copy.bundleWith])).toEqual([[null, "pack", "BioShock: The Collection"], [null, "pack", "BioShock: The Collection"]]);
    const game = contentEntries("juego", { title: "Batman: Arkham Knight" }, 501, [row(11, "dlc")], copy);
    expect(game[0].game.versionOf).toBe(501);
    expect(game[0].copy.priceKind ?? null).toBeNull();
    const ed = contentEntries("edicion", { title: "Batman: Arkham City - Game of the Year Edition" }, 501, [row(21, "dlc")], copy);
    expect([ed[0].game.versionOf, ed[0].copy.priceKind, ed[0].copy.bundleWith]).toEqual([501, "pack", "Batman: Arkham City - Game of the Year Edition"]);
    expect(game.every((e) => e.game.status === "pendiente" && e.copy.platform === "PS4" && e.copy.format === "digital")).toBe(true);
  });

  test("el aviso cuenta juegos y DLC (los packs, como DLC)", () => {
    expect(contentsAdded([row(1, "remaster"), row(2, "main"), row(3, "remaster"), row(4, "pack")], "BioShock: The Collection")).toBe("3 juegos y 1 DLC añadidos a BioShock: The Collection");
    expect(contentsAdded([row(11, "dlc")], "Batman: Arkham Knight")).toBe("1 DLC añadido a Batman: Arkham Knight");
    expect(contentsAdded([row(1, "main")], "X")).toBe("1 juego añadido a X");
  });
  ```
  `row(igdbId, gameType)` es un `ContentRow` mínimo, armado con `cat`. Si `NewGameInput` no admite `versionOf`, se comprueba y se amplía en el paso 3.
- [ ] **Step 2:** Run: `npx playwright test tests/e2e/contenido.spec.ts --project=escritorio --reporter=line`. Expected: FAIL, porque no existe `src/lib/contents.ts`. Si el servidor de la web no arranca por el error de tipos, se confirma con `npx tsc --noEmit`.
- [ ] **Step 3: Implementar** `contents.ts` y mover `catalogGameInput`, con un comentario de cabecera en el tono de `dlc.ts`.
  - **Grupos:** van a «historias» los de tipo `dlc` y `expansion`; a «packs», los de tipo `pack`; a «juegos», el resto.
  - **Nombre:** `dlcName(title, host.title)` en «historias» y «packs»; el título entero en «juegos».
  - **`owned`:** el `igdbId` ya está en `library.games`.
  - **`wish`:** el deseo con ese `igdbId`.
  - **`checked`:** solo si `source === "coleccion"`, el grupo no es «packs» y no es `owned`.
- [ ] **Step 4:** Run: el mismo comando del paso 2, más `npx playwright test tests/e2e/coleccion.spec.ts --project=escritorio --reporter=line`, porque `catalogGameInput` se ha movido, y `npm run typecheck`. Expected: todo en verde.
- [ ] **Step 5: Commit** «Contenido al añadir: qué se propone y qué se guarda».

### Task 3: El cofre de «Añadir juego» con la lista, y `addGames` con deseos

**Files:**
- Create: `src/components/game/ContentsPicker.tsx` (y sus estilos en `loot.module.css`, junto a los del cofre).
- Modify:
  - `src/components/game/AddGameDialog.tsx`.
  - `src/lib/store.tsx`: `addGames(items, opts?: { wishIds?: string[] })`, en la interfaz (línea 47) y en la implementación (línea 312).
- Test: `tests/e2e/contenido.spec.ts`.

**Interfaces:**
- Consumes: `ContentsResponse` (tarea 1); `contentRows`, `contentEntries` y `contentsAdded` (tarea 2).
- Produces:
  ```ts
  /** Lo que trae un juego, de IGDB; null si falla o no trae nada. Ignora respuestas que lleguen tarde con `signal`. */
  export function fetchContents(igdbId: number, signal?: AbortSignal): Promise<Extract<ContentsResponse, { ok: true }> | null>;
  export function ContentsPicker(props: {
    source: ContentSource; baseIgdbId: number | null; items: CatalogGame[];
    host: Game; copy: { platform: string; format: Format };
    onDone: () => void; // tras «Añadir N» o «No tengo ninguno»
  }): React.ReactElement;
  ```
  - `ContentsPicker` se envuelve en `<section aria-labelledby>`, con un `h2` «¿Tienes también algo de esto?».
  - Cada grupo es un `role="group"` con su nombre: «Juegos que trae» o «Historias y expansiones». Los packs se muestran tras el botón «▸ N packs más (trajes, mapas)».
  - Cada fila marcable es un `<input type="checkbox">` con su etiqueta, que es el nombre.
  - «Añadir N» llama a `actions.addGames(contentEntries(…), { wishIds })` y muestra `toast(contentsAdded(…), { action: { label: "Deshacer", onClick: undo } })`.
  - `addGames` con `wishIds` quita esos deseos al añadir, y su «Deshacer» los vuelve a guardar.

- [ ] **Step 1: Tests e2e que fallan.** Los datos van en `contenido.spec.ts`:
  - **Búsqueda simulada:** `page.route("**/api/catalogo?*", …)` devuelve resultados para la búsqueda (como `ficha.spec.ts`).
  - **Contenido simulado:** `page.route("**/api/catalogo/contenido?*", …)` responde según `id`:
    - 9 (BioShock: The Collection): `source: "coleccion"`, con tres juegos (1, 2 y 3) y el pack 5.
    - 501 (Batman: Arkham Knight): `source: "juego"`, `baseIgdbId: 501`, con dos DLC y tres packs.
    - 7 (Hades): `source: "nada"`.
  - **Biblioteca de partida:** con `seedLibrary`, BioShock Infinite (`igdbId` 3), y en `wishlist` un deseo con `igdbId` 2.
  - **Ayudante** `addFromCatalog(page, title, platform)`: igual que el de `ficha.spec.ts`, pero se queda en el cofre.

  Tests:
  - «al añadir una colección, sus juegos salen marcados y entran dentro de ella»:
    - El cofre muestra «¡Has conseguido BioShock: The Collection!».
    - La sección «¿Tienes también algo de esto?» tiene el grupo «Juegos que trae», con «BioShock Remastered» marcado y «BioShock 2 Remastered» marcado y con «En tus deseos».
    - «BioShock Infinite: The Complete Edition» sale con «Ya lo tienes» y sin casilla.
    - Se pulsa «Añadir 2». Sale el aviso «2 juegos añadidos a BioShock: The Collection» y la sección desaparece.
    - En `/biblioteca?agrupar=ninguno`, la tarjeta de la colección contiene «+2 juegos».
    - En `/deseos`, el deseo ya no está.
  - «"Deshacer" quita los juegos y devuelve el deseo»: tras «Añadir 2», se pulsa «Deshacer». En la Biblioteca, la tarjeta ya no tiene «+2 juegos»; en `/deseos`, el deseo vuelve.
  - «en un juego normal, su DLC sale desmarcado y los packs, plegados»:
    - El grupo «Historias y expansiones» tiene sus casillas desmarcadas.
    - «Añadir 0» está apagado.
    - «▸ 3 packs más (trajes, mapas)» muestra los 3 packs al pulsarlo.
    - Se marca uno y se pulsa «Añadir 1». Sale «1 DLC añadido a Batman: Arkham Knight».
    - La tarjeta tiene «+1 DLC».
  - «"No tengo ninguno" cierra la lista sin añadir»: la sección desaparece, el formulario vuelve y la biblioteca no ha cambiado (mismo recuento de títulos).
  - «si IGDB falla o no trae nada, el cofre funciona como siempre»:
    - Con Hades (`nada`) y con una respuesta 502, no aparece la sección y «Añadir otro» funciona.
    - Con una respuesta retrasada 1,5 s y «Añadir otro» pulsado antes, la sección no aparece.
  - «otra copia de un juego que ya tienes, o un título escrito a mano, no preguntan»: se cuentan las peticiones a `/contenido` y deben ser 0 en los dos casos.

- [ ] **Step 2:** Run: `npx playwright test tests/e2e/contenido.spec.ts --project=escritorio --reporter=line`. Expected: los tests nuevos fallan porque no encuentran la sección; los de la tarea 2 siguen en verde.
- [ ] **Step 3: Implementar.**
  - **`AddGameDialog`:**
    - Al enviar, si se crea un juego nuevo con `picked?.igdbId`, llama a `fetchContents(igdbId, controller.signal)` sin esperar.
    - Guarda la respuesta en el estado si trae algún elemento y el cofre sigue siendo de ese juego. `addAnother`, cerrar y desmontar abortan la petición.
    - Con `phase === "open"` y contenido pendiente, en lugar del `<form>` se muestra `<ContentsPicker host={juego añadido} copy={copia} onDone={() => setContents(null)} />`.
  - **Estilos:** los del lado derecho del cofre, con la maqueta elegida (A) como guía. En el móvil, la lista va bajo la escena, que es como ya se apila el formulario.
  - **`store.tsx`:** se amplía `addGames`.
- [ ] **Step 4:** Run: el mismo comando del paso 2, más `npx playwright test tests/e2e/anadir.spec.ts tests/e2e/coleccion.spec.ts tests/e2e/ficha.spec.ts --project=escritorio --reporter=line`, y luego `npm run typecheck && npm run lint`. Expected: todo en verde.
- [ ] **Step 5: Commit** «Añadir juego: el cofre pregunta qué más trae».

### Task 4: «Ya lo tengo» de Deseos, con la lista como segundo paso

**Files:**
- Modify: `src/app/deseos/WishDialogs.tsx` (`ConvertDialog`).
- Test: `tests/e2e/contenido.spec.ts`.

**Interfaces:**
- Consumes: `fetchContents` y `ContentsPicker` (tarea 3).

- [ ] **Step 1: Test que falla.** «"Ya lo tengo" de un deseo de IGDB pregunta qué más trae»:
  - Se siembra un deseo «Batman: Arkham Knight» con `igdbId` 501 y plataforma PS4, y se usa la simulación de la tarea 3.
  - En `/deseos`, se pulsa «Ya lo tengo» y luego «Pasar a la biblioteca».
  - El mismo diálogo muestra «¿Tienes también algo de esto?» con «Historias y expansiones».
  - Se marca uno y se pulsa «Añadir 1». Sale «1 DLC añadido a Batman: Arkham Knight» y el diálogo se cierra.
  - En la Biblioteca, la tarjeta tiene «+1 DLC».
  - **Segundo caso:** un deseo de un juego que ya tienes, pasado como «Añadir como otra copia», cierra el diálogo como hoy y no hace ninguna petición a `/contenido`.
- [ ] **Step 2:** Run: `npx playwright test tests/e2e/contenido.spec.ts --project=escritorio --reporter=line -g "Ya lo tengo"`. Expected: FAIL, porque el diálogo se cierra sin la sección.
- [ ] **Step 3: Implementar** el segundo paso en `ConvertDialog`.
  - **Al pasar a la biblioteca:** tras `convertWish`, si el juego es nuevo (`!asCopy || !existing`) y `wish.igdbId` existe, el diálogo no se cierra: espera a `fetchContents`.
  - **Mientras busca:** el botón de pasar se apaga con el texto «Pasando…».
  - **Si trae algo:** muestra `ContentsPicker` en lugar del formulario, con `onDone={onClose}`.
  - **Si no trae nada:** se cierra como hoy. El aviso «… ya está en tu biblioteca» sale en los dos casos.
  - **Pie del diálogo:** con la lista, se oculta el pie de «Cancelar / Pasar a la biblioteca».
- [ ] **Step 4:** Run: `npx playwright test tests/e2e/contenido.spec.ts tests/e2e/deseos.spec.ts tests/e2e/flujos.spec.ts --project=escritorio --reporter=line`, y luego `npm run typecheck && npm run lint`. Expected: todo en verde.
- [ ] **Step 5: Commit** «Deseos: "Ya lo tengo" también pregunta qué más trae».

### Al terminar

- Run: `npx playwright test tests/e2e/contenido.spec.ts tests/e2e/anadir.spec.ts tests/e2e/coleccion.spec.ts tests/e2e/deseos.spec.ts tests/e2e/flujos.spec.ts tests/e2e/ficha.spec.ts tests/e2e/movil.spec.ts --reporter=line`, con escritorio y móvil, y el proyecto `acceso` para `acceso.spec.ts`.
- Capturas del cofre con la lista, en escritorio y en el móvil (360 px), para la usuaria.
