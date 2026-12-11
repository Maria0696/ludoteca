# Logros de un juego en varias plataformas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un juego puede tener un conjunto de logros por plataforma (Steam, PlayStation, a mano). La ficha los enseña en
pestañas, la página de Logros saca una fila por plataforma, y Anuario y Estadísticas suman todos.

**Architecture:**
- La plataforma se deduce de cada conjunto con `achievementPlatform`. Una función pura, `mergeAchievementSets`, aplica la
  regla «uno por juego y plataforma» y la usan el store y el repositorio local.
- En Supabase:
  - una columna generada `platform` y el `upsert` por `(game_id, platform)`;
  - un conjunto que cambia de plataforma (mismo `id`) se borra antes de volver a escribirse.
- La ficha parte la vitrina por plataforma y pone pestañas encima.

**Tech Stack:** Next.js 16, React 19, Supabase (PostgREST), Playwright (también para la lógica pura).

**Spec:** `docs/superpowers/specs/2026-12-11-logros-varias-plataformas-design.md`

## Global Constraints

- **Plataformas:** `type AchievementPlatform = "steam" | "playstation" | "mano"`.
  - Se deduce así: `psnId` → playstation; si no, `steamAppId` → steam; si no, mano.
  - Orden: steam → playstation → mano.
  - Nombres en las pestañas: «Steam», «PlayStation», «A mano».
  - Nombres en el marcador: «Steam», «PS», «A mano».
- **Conjunto visible:** el de PlayStation siempre; los demás si `total > 0`.
- **Pestañas:**
  - solo con 2 o más conjuntos visibles;
  - texto «Steam 30 / 49», y «★» al final si `unlocked === total`;
  - `role="tablist"`, `role="tab"` con `aria-selected` y `role="tabpanel"`, y flechas izquierda y derecha;
  - la de `?logros=steam|playstation|mano` o, si no hay, la primera;
  - al cambiar de pestaña, `router.replace` sin hacer scroll.
- **Marcador de la ficha con 2 o más visibles:** «Steam 30/49 · PS 49/49 ★».
- **Página de Logros:**
  - « · Steam» o « · PlayStation» tras el título, y `?logros=<plataforma>` en el enlace, solo si el juego tiene más de una
    fila;
  - «· a mano» al final, como hoy.
- **Anuario:** «Completaste al 100 %: Hades (Steam y PlayStation)»; «Hades (PlayStation)» si solo uno de sus conjuntos;
  «Hades» si solo tiene uno.
- **Migraciones:**
  - 0030 (columna generada `platform` + índice único `(game_id, platform)`, mantiene el `unique` de `game_id`) se aplica
    antes de mergear;
  - 0031 (quita el `unique` de `game_id`) se aplica justo después de publicar;
  - las dos, solo con permiso de María.
- No pasar prettier: se formatea a mano.
- Pruebas locales: solo los specs tocados, `--project=escritorio --reporter=line`.
- Commits con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. «Deshacer» tras pegar desde Epic sobre un Steam con 0, o tras traer trofeos sobre unos «a mano», deja exactamente el
   conjunto de antes, en memoria y en la base de datos, sin dos conjuntos. → Task 1 (pura) y Task 3 (ficha).
2. Un juego con un conjunto «a mano» sigue sin enlazarse con Steam, y uno solo de Epic sigue igual que tras #218/#219.
   → Task 2.
3. Si la plataforma elegida en `?logros=` no existe (por ejemplo, `?logros=playstation` en un juego solo de Steam), se ve
   la primera pestaña o la vista de hoy, nunca un panel vacío. → Task 3.
4. Borrar un juego borra todos sus conjuntos (ya filtran por `gameId`): comprobarlo con dos. → Task 1.
5. Con un Steam con 0 y trofeos de PlayStation no salen pestañas (solo un conjunto visible) y el marcador está como hoy.
   → Task 3.

---

### Task 1: Plataforma de cada conjunto y guardado «uno por juego y plataforma»

**Files:**
- Modify: `src/lib/achievements.ts` (helpers nuevos)
- Modify: `src/lib/store.tsx:580-586` (`saveAchievements`)
- Modify: `src/lib/repo/types.ts` (`Changes.achievementsRemoved`)
- Modify: `src/lib/repo/local.ts:56-61,120` (`upsertByGame` → `mergeAchievementSets`)
- Modify: `src/lib/repo/supabase.ts:115` (borrar `achievementsRemoved`, `upsert` con `"game_id,platform"`)
- Create: `supabase/migrations/0030_logros_por_plataforma.sql`, `supabase/migrations/0031_logros_sin_unico_por_juego.sql`
- Test: `tests/e2e/varias-plataformas.spec.ts` (nuevo)

**Interfaces:**
- Produces, en `achievements.ts`:
  - `type AchievementPlatform`;
  - `PLATFORMS: AchievementPlatform[]`;
  - `PLATFORM_LABEL: Record<AchievementPlatform, string>`;
  - `PLATFORM_SHORT: Record<AchievementPlatform, string>`;
  - `achievementPlatform(rec: GameAchievements): AchievementPlatform`;
  - `visibleSets(sets: GameAchievements[]): GameAchievements[]`: filtrados y en orden;
  - `mergeAchievementSets(prev: GameAchievements[], items: GameAchievements[]): { list: GameAchievements[]; moved: string[] }`.
    `moved` son los `id` de `items` que ya existían con otra plataforma.
- Produces: `Changes.achievementsRemoved?: string[]`, que se borran antes de guardar `achievements`.

- [ ] **Step 1: Write the failing tests.**
  - Helpers `set(gameId, platform, total, unlocked, id?)` y `seed`/`stored`, copiados de `trofeos.spec.ts`.
  - `test("achievementPlatform y visibleSets")`:
    - `psnId` → `"playstation"`, `steamAppId` → `"steam"`, ninguno → `"mano"`;
    - `visibleSets` con un Steam a 0, un PlayStation a 0 y un «a mano» a 3 da `[PlayStation, A mano]`, en ese orden.
  - `test("mergeAchievementSets: uno por juego y plataforma")`:
    - guardar Steam sobre [PlayStation] deja los dos;
    - guardar otro Steam (otro `id`) sobre [Steam] deja uno, el nuevo;
    - guardar `{...aMano, psnId}` (mismo `id`) da `moved: [id]` y un solo conjunto;
    - volver a guardar el `aMano` original (deshacer) da `moved: [id]` y deja solo el `aMano`.
  - `test("en la app, guardar los trofeos de un juego con logros de Steam no borra los de Steam")`:
    - siembra Hades con un Steam a 49 y un PlayStation a 49;
    - abre `/juego/<id>` y comprueba con `stored` que hay 2 conjuntos;
    - se borra el juego (como en otras pruebas de borrar) y `stored().achievements` queda vacío.

- [ ] **Step 2: Run** `npx playwright test tests/e2e/varias-plataformas.spec.ts --project=escritorio --reporter=line`.
  Expected: falla porque no existen `achievementPlatform` ni `mergeAchievementSets`.

- [ ] **Step 3: Implement.**
  - **Store:** `saveAchievements` usa `mergeAchievementSets(now.achievements, items)` y `persist(r => r.save({ achievements: items, achievementsRemoved: moved }))`.
  - **Local:** `local.ts` guarda con `mergeAchievementSets(...).list` y descarta `achievementsRemoved` (ya los sustituye por
    `id`).
  - **Supabase:**
    1. primero `delete().in("id", achievementsRemoved)` si hay alguno;
    2. después, el `upsert` con `onConflict "game_id,platform"`;
    3. `toRow` no envía `platform`, y `fromRow` lo ignora porque no está en `achievementCols`.
  - **Comentarios:** se pone al día el de `Changes.achievements` («uno por juego y plataforma»).
  - **Migración 0030:** `alter table public.achievements add column if not exists platform text generated always as (case when psn_id is not null then 'playstation' when steam_app_id is not null then 'steam' else 'mano' end) stored;`
    y `create unique index if not exists achievements_game_platform on public.achievements (game_id, platform);`.
  - **Migración 0031:** `alter table public.achievements drop constraint if exists achievements_game_id_key;`.
  - Cada migración lleva un comentario de cuándo se aplica.

- [ ] **Step 4: Run** lo mismo + `logros.spec.ts` + `trofeos.spec.ts` + `epic.spec.ts`. Expected: todo pasa. Además,
  `npx tsc --noEmit` limpio.

- [ ] **Step 5: Commit** «Varias plataformas: un conjunto de logros por juego y plataforma».

### Task 2: Las sincronizaciones conviven

**Files:**
- Modify: `src/lib/achievement-sync.ts:98,120` (`byHand` solo «a mano»; `records` solo Steam)
- Modify: `src/lib/trophy-sync.ts:142` (busca el de PlayStation del juego)
- Test: `tests/e2e/varias-plataformas.spec.ts`

**Interfaces:**
- Consumes: `achievementPlatform` (Task 1).

- [ ] **Step 1: Write the failing tests.** Copia `fakeSteam` de `logros.spec.ts:256` y `fakePsn` de `trofeos.spec.ts`.
  - `test("un juego de PC con trofeos de PlayStation se enlaza con Steam y guarda sus logros; los trofeos siguen")`:
    - Hades con copias PC (Steam) y PS5, un conjunto de PlayStation y `steamId`;
    - `seedFresh`;
    - `fakeSteam` con search Hades 1145360 y sus logros;
    - `expect.poll` de que `stored().achievements` tiene plataformas `["playstation", "steam"]` (ordenadas).
  - `test("un juego con logros a mano sigue sin enlazarse con Steam")`: ya existe en `logros.spec.ts:715`. Se ejecuta como
    regresión; no se duplica.

- [ ] **Step 2: Run.** Expected: el nuevo falla (Steam se salta el juego porque `byHand` incluye los de PlayStation).

- [ ] **Step 3: Implement.**
  - `byHand` = conjuntos con `achievementPlatform === "mano"`.
  - `records` = solo los de Steam.
  - En `trophy-sync.ts:142`, `current` busca `a.gameId === game.id && a.psnId != null`.
  - Repasar los demás `find((a) => a.gameId === …)` de los dos archivos con el mismo criterio.

- [ ] **Step 4: Run** `varias-plataformas` + `logros` + `trofeos` + `epic`. Expected: todo pasa.

- [ ] **Step 5: Commit** «Varias plataformas: Steam y PlayStation se sincronizan a la vez».

### Task 3: La ficha con pestañas

**Files:**
- Modify: `src/app/juego/[id]/AchievementsPanel.tsx` (pestañas; `hasAchievementsPanel(sets, copies)`; «Traer de
  PlayStation» en la vista de Steam; lo de Steam en la vista de PlayStation)
- Create: `src/app/juego/[id]/PlatformTabs.tsx` (las pestañas) y sus estilos en `achievements.module.css`
- Modify: `src/app/juego/[id]/GameDetail.tsx:137,290` (lista de conjuntos)
- Modify: `src/app/juego/[id]/panels.tsx:293-304` (marcador)
- Modify: `src/app/juego/[id]/PsnTrophies.tsx` (si hace falta para `PsnBring` sin conjunto a mano)
- Test: `tests/e2e/varias-plataformas.spec.ts`

**Interfaces:**
- Consumes: `visibleSets`, `achievementPlatform`, `PLATFORM_LABEL`, `PLATFORM_SHORT` y `PLATFORMS` (Task 1).
- Produces:
  - `hasAchievementsPanel(sets: GameAchievements[], copies: Copy[]): boolean`;
  - `PlatformTabs({ sets, selected, onSelect })`.

- [ ] **Step 1: Write the failing tests.**
  - `test("con logros de Steam y de PlayStation, la ficha los enseña en pestañas")`:
    - Hades con Steam 30/49 y PlayStation 49/49;
    - `getByRole("tablist")` con los tabs «Steam 30 / 49» y «PlayStation 49 / 49 ★»;
    - Steam `aria-selected="true"`, con sus tarjetas;
    - clic en PlayStation: sus tarjetas y `resumen-trofeos`; la URL lleva `logros=playstation`;
    - `ArrowLeft` vuelve a Steam;
    - el marcador contiene «Steam 30/49 · PS 49/49 ★».
  - `test("?logros=playstation abre esa pestaña, y una que no existe abre la primera")`.
  - `test("un juego con logros de Steam y copia de PS5 ofrece «Traer de PlayStation» y al traerlos salen las pestañas")`:
    - usa `fakePsn`;
    - no sale el diálogo de confirmar;
    - después hay 2 conjuntos y el tablist.
  - `test("un Steam vacío no tapa «Traer de PlayStation»")`: un Steam con 0 y copia PS5 → el panel se ve, con «Traer de
    PlayStation», y sin tablist.
  - `test("solo trofeos y copia de PC por elegir en Steam: sale «Elegir en Steam»")`: PlayStation 10/20, copia PC, `steamId`
    y el juego en `ludoteca:steam-por-elegir`. Copiar cómo lo siembra `logros.spec`.
  - `test("traer trofeos sobre logros a mano y deshacer deja los a mano")`, si `PsnBring` ofrece deshacer. Si no, se
    comprueba que queda un solo conjunto, el de PlayStation.

- [ ] **Step 2: Run.** Expected: los nuevos fallan, porque no hay tablist.

- [ ] **Step 3: Implement.**
  - `AchievementsPanel`:
    - `sets` = todos los conjuntos del juego;
    - `shown = visibleSets(sets)`;
    - con `shown.length >= 2`: head + `PlatformTabs` + `PanelBody` con el elegido;
    - si no: `PanelBody` con `shown[0] ?? el de Steam ?? undefined`, como hoy.
  - Los diálogos «a mano» usan el conjunto «a mano», o el elegido si es el que se convierte (Steam a 0 de un juego solo de
    Epic).
  - **En la vista de Steam:** `PsnBring` discreto junto a «Mirados…» si `hasTrophies(copies)` y no hay conjunto de
    PlayStation, con `rec` = el conjunto «a mano» (normalmente no hay, así que no pregunta).
  - **En la vista de PlayStation:** si el juego tiene copia de PC (no solo de Epic), `steamId` y ningún Steam visible, va
    una línea discreta según el estado de Steam:
    - «Elegir en Steam» si está pendiente;
    - el aviso de perfil privado;
    - «Mirar ahora» si está enlazado y sin mirar.

    Se reutilizan `SteamChooser`, `look` y `PRIVATE_HINT`.
  - Partir la vitrina de cada plataforma en componentes si `PanelBody` crece.

- [ ] **Step 4: Run** `varias-plataformas` + `logros` + `trofeos` + `epic` + `ficha`. Expected: todo pasa.

- [ ] **Step 5: Commit** «Varias plataformas: pestañas en la ficha».

### Task 4: Página de Logros, una fila por plataforma

**Files:**
- Modify: `src/app/logros/AchievementsView.tsx:96-115`
- Test: `tests/e2e/varias-plataformas.spec.ts`

- [ ] **Step 1: Write the failing test** `test("la página de Logros saca una fila por plataforma y lleva a su pestaña")`:
  - Hades con Steam 30/49 y PlayStation 49/49, y Celeste solo con Steam;
  - la lista tiene los links «Hades · Steam» (con «61 %») y «Hades · PlayStation» (con «100 %»);
  - Celeste sin « · »;
  - el link de PlayStation tiene `href` con `logros=playstation`.

- [ ] **Step 2: Run.** Expected: falla (dos filas con `key` repetido y sin plataforma).

- [ ] **Step 3: Implement.**
  - `key={a.id}`;
  - contar las filas por `gameId` en `list`;
  - con más de una: `<em>` con « · {PLATFORM_LABEL}» tras el título, y `?logros=` en el `href`.

- [ ] **Step 4: Run** `varias-plataformas` + `logros`. Expected: pasa.

- [ ] **Step 5: Commit** «Varias plataformas: la página de Logros, una fila por plataforma».

### Task 5: Anuario y Estadísticas

**Files:**
- Modify: `src/lib/achievements.ts` (`achievementsOfYear`: `completed` agrupado por juego, con título con plataformas)
- Modify: `src/lib/anuario.ts:142` (usa `c.title` en vez del título del juego)
- Test: `tests/e2e/varias-plataformas.spec.ts`

- [ ] **Step 1: Write the failing tests.**
  - `test("achievementsOfYear suma los dos conjuntos y nombra el juego una vez con sus plataformas")`:
    - Hades con Steam y PlayStation completados en 2026 → `count` suma los dos, y `completed` tiene un solo
      `{ title: "Hades (Steam y PlayStation)" }`, con la fecha más tardía;
    - con solo PlayStation completado → «Hades (PlayStation)»;
    - con un juego de un solo conjunto → «Celeste».
  - `test("achievementTotals cuenta cada conjunto al 100 %")`: Hades con los dos completos → `complete === 2`.

- [ ] **Step 2: Run.** Expected: el primero falla (sale «Hades» dos veces). El segundo puede pasar ya: es regresión.

- [ ] **Step 3: Implement.**
  - En `achievementsOfYear`, se agrupan los completados del año por `gameId`.
  - Las plataformas se nombran con `PLATFORM_LABEL`, unidas con « y », y en orden.
  - El paréntesis solo va si el juego tiene más de un conjunto con `total > 0` en `list`.
  - `anuario.ts`: `{ ...wrapGame(...), title: c.title }`.

- [ ] **Step 4: Run** `varias-plataformas` + `anuario` + `estadisticas` + `logros`. Expected: pasa.

- [ ] **Step 5: Commit** «Varias plataformas: Anuario y Estadísticas suman todas».

### Task 6: Migración 0030 en Supabase (antes de mergear)

- [ ] Pedir permiso a María para aplicar 0030 en Supabase. Con su sí, aplicarla con `apply_migration` y comprobar con
  `execute_sql`:
  - que existe la columna `platform`;
  - que sus filas tienen `steam`, `playstation` o `mano`;
  - que hay índice único `(game_id, platform)`.
- [ ] Tras el merge y el despliegue: pedir permiso y aplicar 0031. Comprobar que ya no está `achievements_game_id_key`.
