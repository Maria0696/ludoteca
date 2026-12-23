# Historial de partidas: plan de trabajo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Guardar cada partida cronometrada (juego, inicio, minutos) y mostrarla en la ficha, en Estadísticas («Horas por mes») y en el Anuario.

**Architecture:**
- Una colección nueva `plays` en `Library`, con su tabla `play_sessions` en Supabase y su sitio en IndexedDB, guardada como los logros (`Changes.plays`).
- Game over llama a una acción nueva `addPlay` además de `addPlayTime`.
- Las sumas por mes y por año son funciones puras en `src/lib/plays.ts`, que usan Estadísticas y el Anuario.

**Tech Stack:** Next.js 16 (App Router), React 19, zod, Supabase, IndexedDB, Playwright (las pruebas puras también van en `tests/e2e/*.spec.ts`).

**Spec:** `docs/superpowers/specs/2026-12-23-historial-de-partidas-design.md`

## Global Constraints

- Textos de la app en español, con el tono de los existentes; comillas «».
- `minutes`: entero de 1 a 1440 (como el cuadro de Game over).
- Las horas totales del juego (`hoursPlayed`) no cambian al borrar una partida ni al añadirla (más allá de lo que ya hace `addPlayTime`).
- Cada partida cuenta en el mes y el año del día en que empezó, en **hora local**.
- «He jugado hoy» no guarda partida.
- La migración `0032_partidas.sql` se aplica en producción **antes de fusionar**, y solo con el permiso explícito de María. El PR queda en borrador hasta entonces.
- La forma de «Tus partidas» y de «Horas por mes» sale de la demo que elija María (Tarea 3). No se construye esa parte antes.

## Review Focus

1. **Borrar un juego y pulsar «Deshacer»** debe devolver también sus partidas, igual que hoy devuelve copias y logros (`deleteGame` en `store.tsx`). Prueba en la Tarea 2.
2. **Una partida que empieza el 31 a las 23:30 y acaba el día 1** cuenta entera en el mes en que empezó, también con la CI en UTC (fijar la hora con zona, como en #225). Prueba en la Tarea 4.
3. **Una copia de seguridad antigua, sin `plays`**, se importa sin errores y deja las partidas como estaban. Una copia nueva lleva las partidas a los juegos con su id traducido. Prueba en la Tarea 1.
4. **Quitar los datos de demostración y «Borrar todos los juegos»** se llevan también sus partidas. Prueba en la Tarea 1.
5. **Una partida en marcha que empezó antes de este cambio** (sin `firstStartedAt`) se guarda igual, con `startedAt(session)` como inicio. Prueba en la Tarea 2.

---

### Task 1: Datos: el modelo, los almacenes, las copias y la migración

**Files:**
- Modify: `src/lib/model.ts`, `src/lib/repo/types.ts`, `src/lib/repo/local.ts`, `src/lib/repo/supabase.ts`, `src/lib/backup.ts`
- Create: `supabase/migrations/0032_partidas.sql`
- Test: `tests/e2e/partidas.spec.ts` (nuevo, pruebas puras)

**Interfaces:**
- Produces:
  - `playRecordSchema`, `type PlayRecord = { id: string; gameId: string; startedAt: string /* ISO con hora */; minutes: number; createdAt: string }` en `model.ts`.
  - `Library.plays: PlayRecord[]` (`emptyLibrary()` con `plays: []`).
  - `Changes.plays?: PlayRecord[]` (upsert por id).
  - `Repository.deletePlay(id: string): Promise<void>`.
  - Columnas en Supabase: `id, owner_id, game_id, started_at, minutes, created_at`.

- [ ] **Step 1: Pruebas que fallan** en `tests/e2e/partidas.spec.ts`:
  - `"las partidas van y vuelven por la copia de seguridad y por las filas de Supabase"`: una biblioteca con un juego y `plays: [{ id, gameId, startedAt: "2026-12-22T17:05:00.000Z", minutes: 100, createdAt }]` → `parseBackup(JSON.stringify(createBackup(lib)))` devuelve la misma partida, y `libraryFromRows(libraryToRows(lib)).plays` la iguala.
  - `"una copia de antes de las partidas se lee sin ellas"`: una copia sin la clave `plays` → `parsed.backup.data.plays` es `[]`.
  - `"al importar, cada partida va a su juego"`: con el plan de importación existente, si el juego de la copia se fusiona con otro de la biblioteca (id distinto), la partida sale con el `gameId` de destino; la de un juego que no entra se descarta. (Mismo patrón que los logros en `backup.ts`, alrededor de la línea 282.)
  - `"los minutos fuera de 1–1440 no valen"`: `playRecordSchema.safeParse({ ...p, minutes: 0 }).success === false`, y lo mismo con `1441`.
  - `"quitar la demo y borrar todos los juegos se llevan sus partidas"`: con `LocalRepository` en la página (patrón de `eliminar-todo.spec.ts`), tras `deleteDemo()` no queda la partida del juego de demo, y tras `deleteAllGames()` no queda ninguna.
- [ ] **Step 2: Ejecutarlas.** `npx playwright test tests/e2e/partidas.spec.ts` → FALLAN (no existe `plays`).
- [ ] **Step 3: Implementar.**
  - **Modelo:** `model.ts`, con la nueva `plays` en `Library`.
  - **`local.ts`:**
    - `load` con `plays: stored?.plays ?? []`;
    - `save` con `upsert(d.plays, changes.plays)`;
    - `deleteGame` filtra sus partidas;
    - `deleteAllGames` deja `plays: []`;
    - `deleteDemo` quita las partidas de juegos demo;
    - `deletePlay` nuevo.
  - **`supabase.ts`:**
    - `playCols`;
    - `load` lee `play_sessions`, y si la tabla falta devuelve `[]` (añadir `play_sessions` al regex de `missingTable`);
    - `save` hace el upsert de `changes.plays` después de los juegos;
    - `deletePlay` con `this.remove("play_sessions", "id", id)`;
    - `LibraryRows.play_sessions`, `libraryFromRows` y `libraryToRows`.
  - **`backup.ts`:** `plays: z.array(playRecordSchema).default([])` en el esquema, en `createBackup` y en el plan de importación (traducción de `gameId` como los logros).
- [ ] **Step 4: Migración** `0032_partidas.sql`:
  - la tabla `public.play_sessions`, con `game_id uuid not null references public.games (id) on delete cascade`, `started_at timestamptz not null` y `minutes integer not null check (minutes between 1 and 1440)`;
  - el índice por `owner_id` y la política «solo la propietaria», con el mismo bloque `do $$` que `0021_logros.sql`;
  - `create or replace function public.copia_de_seguridad`: copiar la última definición (la de `0021`) y añadir `'play_sessions'` a su `jsonb_build_object`.
  - Comprobar que la ruta de copia automática (`src/app/api/copia-de-seguridad`) pasa `play_sessions` a `libraryFromRows`.
- [ ] **Step 5: Ejecutar.** `npx playwright test tests/e2e/partidas.spec.ts tests/e2e/copia-automatica.spec.ts tests/e2e/eliminar-todo.spec.ts` → PASAN. Además, `npm run typecheck` y `npm run lint` sin errores.
- [ ] **Step 6: Commit** «Partidas: se guardan con la biblioteca, en Supabase y en las copias».

### Task 2: Guardar la partida al darle a Game over

**Files:**
- Modify: `src/lib/play-session.ts`, `src/lib/store.tsx`, `src/components/play/PlayLayer.tsx`
- Test: `tests/e2e/cronometro.spec.ts`

**Interfaces:**
- Consumes: `PlayRecord` y `Changes.plays` (Tarea 1).
- Produces:
  - En `PlaySession`: `firstStartedAt?: number`, lo pone `startSession`.
  - `sessionStart(s: PlaySession): number`: `firstStartedAt` si existe; si no, `startedAt(s)`. Si María corrigió la hora de inicio, el ajuste debe actualizar `firstStartedAt`. Mirar `setPlayed` y `HudAdjust.tsx`: la corrección por hora de inicio fija el nuevo `firstStartedAt`, y la corrección solo de minutos no lo toca.
  - En `Actions`:
    - `addPlay(gameId: string, startedAt: string, minutes: number): PlayRecord | null`;
    - `deletePlay(id: string): PlayRecord | null` (devuelve la borrada, para deshacer);
    - `restorePlay(play: PlayRecord): void`.

- [ ] **Step 1: Pruebas que fallan** en `cronometro.spec.ts`. Leer la biblioteca de IndexedDB como `storedWishes` en `ofertas.spec.ts`.
  - `"al sumar a las horas, la partida queda guardada con su inicio y los minutos del cuadro"`:
    - reloj fijado `2026-12-22T18:05:00+01:00`; arrancar; avanzar 100 min; Game over; cambiar el cuadro a `90`; «Sumar a mis horas»;
    - la biblioteca guardada tiene 1 partida con `minutes: 90`, `gameId: hades.id` y `new Date(startedAt).getTime() === Date.parse("2026-12-22T18:05:00+01:00")`.
  - `"descartar no guarda partida"`: `plays` sigue vacío.
  - `"una partida empezada antes de este cambio también se guarda"`: meter en localStorage `ludoteca:partida` sin `firstStartedAt` (con `runningSince`) → Game over → Sumar → 1 partida, con el inicio igual a `startedAt(session)`.
  - `"borrar un juego y deshacer devuelve sus partidas"`: juego con 1 partida → borrar desde la ficha → «Deshacer» → la partida sigue guardada.
- [ ] **Step 2: Ejecutarlas.** `npx playwright test tests/e2e/cronometro.spec.ts` → las nuevas FALLAN.
- [ ] **Step 3: Implementar.**
  - **`play-session.ts`:** `firstStartedAt` en `parse`, `startSession` y el ajuste por hora; `sessionStart`.
  - **`store.tsx`:**
    - `addPlay`, `deletePlay` y `restorePlay`, con `commit` y `persist`, como `saveCopy` y `deleteCopy`;
    - `deleteGame` guarda y devuelve en «Deshacer» sus `plays`.
  - **`PlayLayer.tsx`:** en `add()`, `actions.addPlay(game.id, new Date(sessionStart(session)).toISOString(), minutes)` junto a `addPlayTime`.
- [ ] **Step 4: Ejecutar.** `npx playwright test tests/e2e/cronometro.spec.ts` → PASAN todas.
- [ ] **Step 5: Commit** «Cronómetro: al sumar a las horas, la partida queda guardada».

### Task 3: Demo para elegir cómo se ven las partidas (sin código de la app)

- [ ] **Step 1:** Leer `guide` (temas `pages` y `design`) del servidor de artefactos y el estilo de la app (`globals.css`, `game.module.css`, `stats.module.css`).
- [ ] **Step 2:** Publicar una página privada en español con datos de ejemplo y 2 o 3 opciones jugables de:
  - **(a)** «Tus partidas» en la ficha: por ejemplo, una lista de filas, un calendario de días jugados con las filas debajo, o filas agrupadas por mes;
  - **(b)** «Horas por mes» en Estadísticas: por ejemplo, barras verticales con el juego estrella debajo, o barras horizontales por mes con la carátula del juego estrella.
  Cada opción, en móvil y escritorio.
- [ ] **Step 3:** Pasarle el enlace a María y apuntar lo que elija en el diseño (sección «Lo que decide la demo») y en la memoria. **Parar aquí hasta que elija.**

### Task 4: Las sumas: por juego, por mes y por año

**Files:**
- Create: `src/lib/plays.ts`
- Test: `tests/e2e/partidas.spec.ts`

**Interfaces:**
- Produces:
  - Todas aceptan un último parámetro opcional `timeZone?: string` (por defecto, la del navegador), que se pasa a `Intl.DateTimeFormat`. Así las pruebas puras, que corren en Node con la CI en UTC, fijan `"Europe/Madrid"`.
  - `localMonth(iso: string, timeZone?: string): string` → `"AAAA-MM"`.
  - `playsOfGame(plays: PlayRecord[], gameId: string): PlayRecord[]`, de la más nueva a la más vieja.
  - `type MonthHours = { month: string; minutes: number; top: { gameId: string; title: string; minutes: number } | null }`.
  - `hoursByMonth(library: Library, today: Date, months = 12, timeZone?: string): MonthHours[]`: los `months` meses hasta el de `today`, el más viejo primero, también los meses a 0.
  - `yearPlays(plays: PlayRecord[], year: number, timeZone?: string): { minutes: number; bestMonth: number | null /* 0–11 */ }`.

- [ ] **Step 1: Pruebas que fallan**, todas con `timeZone = "Europe/Madrid"`:
  - `"una partida cuenta en el mes en que empezó, en hora de aquí"`:
    - inicio `2026-11-30T23:30:00+01:00`, 120 min → 120 en `"2026-11"` y 0 en `"2026-12"`, aunque acabe en diciembre;
    - inicio `2026-12-01T00:30:00+01:00` (30 de noviembre en UTC) → `localMonth` da `"2026-12"`.
  - `"horas por mes: 12 meses, el juego estrella de cada uno"`: dos juegos en el mismo mes (30 y 90 min) → `top.title` es el de 90 y `minutes` es 120; los meses sin partidas salen a 0 con `top: null`; hay 12 entradas.
  - `"el año: horas y mejor mes"`: `yearPlays` suma solo las del año pedido, y `bestMonth` es el índice del mes con más minutos; sin partidas, `{ minutes: 0, bestMonth: null }`.
  - `"las partidas de un juego, más nuevas primero"`.
- [ ] **Step 2: Ejecutarlas** → FALLAN.
- [ ] **Step 3: Implementar** `src/lib/plays.ts`. Si el juego ya no está, el título de `top` es «Juego borrado».
- [ ] **Step 4: Ejecutar** → PASAN.
- [ ] **Step 5: Commit** «Partidas: sumas por juego, por mes y por año».

### Task 5: «Tus partidas» en la ficha

**Files:**
- Create: `src/app/juego/[id]/PlaysPanel.tsx` (+ estilos en `game.module.css` o un módulo propio, según el patrón vecino)
- Modify: `src/app/juego/[id]/` (la página que ordena las secciones: ponerla donde diga la demo; si no dice nada, justo después de «Tu partida» y «Tus copias»)
- Test: `tests/e2e/ficha.spec.ts`

**Interfaces:**
- Consumes: `playsOfGame` (Tarea 4) y `actions.deletePlay` / `actions.restorePlay` (Tarea 2).

- [ ] **Step 1: Pruebas que fallan.**
  - `"la ficha enseña las últimas partidas y «Ver las N»"`: un juego con 7 partidas → 5 filas visibles, la primera con el texto `"mar 22 dic · 18:05 · 1 h 40 min"` (de `2026-12-22T18:05:00+01:00`, 100 min, en `Europe/Madrid`) y el botón «Ver las 7»; al pulsarlo salen 7.
  - `"borrar una partida no cambia las horas y se puede deshacer"`: papelera → 6 partidas; `hoursPlayed` igual; el aviso dice «No cambia tus horas»; «Deshacer» → 7.
  - `"sin partidas no sale la sección"`.
- [ ] **Step 2: Ejecutarlas** → FALLAN.
- [ ] **Step 3: Implementar** `PlaysPanel({ game }: { game: Game })` con el aspecto elegido en la demo. Las horas se escriben con `minutesLabel` (ya existe; mirar dónde lo importa `PlayLayer.tsx`).
- [ ] **Step 4: Ejecutar** `npx playwright test tests/e2e/ficha.spec.ts` → PASAN (también las de antes).
- [ ] **Step 5: Commit** «Ficha: «Tus partidas», con las últimas y para borrar una».

### Task 6: «Horas por mes» en Estadísticas

**Files:**
- Modify: `src/app/estadisticas/StatsView.tsx`, `src/app/estadisticas/stats.module.css`
- Test: `tests/e2e/estadisticas.spec.ts`

**Interfaces:**
- Consumes: `hoursByMonth` (Tarea 4).

- [ ] **Step 1: Pruebas que fallan.**
  - `"horas por mes: una barra por mes con sus horas y el juego estrella"`: partidas en noviembre (Hades 90 min, Celeste 30 min) y diciembre (Celeste 60 min) con el reloj en `2026-12-23` → la región «Horas por mes» tiene 12 meses; noviembre dice «2 h» y «Hades»; diciembre, «1 h» y «Celeste»; hay una nota que dice que solo cuenta lo cronometrado.
  - `"sin partidas no sale «Horas por mes»"`.
- [ ] **Step 2: Ejecutarlas** → FALLAN.
- [ ] **Step 3: Implementar** la sección con el aspecto elegido en la demo. Las barras llevan texto accesible: cada mes, con su nombre, sus horas y su juego.
- [ ] **Step 4: Ejecutar** `npx playwright test tests/e2e/estadisticas.spec.ts` → PASAN.
- [ ] **Step 5: Commit** «Estadísticas: horas por mes, de lo cronometrado».

### Task 7: Las horas del año en el Anuario

**Files:**
- Modify: `src/lib/anuario.ts` (`YearWrapData.plays?: { minutes: number; bestMonth: number | null }`, rellenado en `computeYear` solo si `minutes > 0`), `src/app/anuario/YearStory.tsx`
- Test: `tests/e2e/anuario.spec.ts`

**Interfaces:**
- Consumes: `yearPlays` (Tarea 4).

- [ ] **Step 1: Pruebas que fallan.**
  - `"el Anuario cuenta las horas cronometradas del año y el mejor mes"`: partidas de 2026 que suman 300 min, la mayoría en noviembre → la historia del año dice «5 h cronometradas» y «noviembre».
  - `"un año congelado sin partidas se sigue viendo igual"`: un `YearWrap` con `data` sin `plays` → se pinta sin la parte de partidas y sin error.
- [ ] **Step 2: Ejecutarlas** → FALLAN.
- [ ] **Step 3: Implementar.** El texto y el sitio dentro de la historia siguen el estilo de las otras piezas de `YearStory.tsx`.
- [ ] **Step 4: Ejecutar** `npx playwright test tests/e2e/anuario.spec.ts` → PASAN.
- [ ] **Step 5: Commit** «Anuario: las horas cronometradas del año y su mejor mes».

### Task 8: Comprobar todo, abrir el PR y la migración

- [ ] **Step 1:** `npm run check` y `npx playwright test` → todo pasa.
- [ ] **Step 2:** Subir la rama y abrir el PR **en borrador**, explicando que necesita la migración 0032.
- [ ] **Step 3:** Preguntar a María si aplico `0032_partidas.sql` en producción, o si prefiere pegarla ella en el editor SQL de Supabase. Solo con su sí: aplicarla, comprobar que la tabla existe y pasar el PR a «listo».
