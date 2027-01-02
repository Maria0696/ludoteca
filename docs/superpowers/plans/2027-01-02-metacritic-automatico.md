# Nota de Metacritic automática: plan de trabajo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que los juegos sin nota de Metacritic la reciban sola desde Steam, y que en la ficha haya una marca «nota de PC» y un botón «Buscar en Metacritic».

**Architecture:**
- Una ruta nueva del servidor, `/api/metacritic`, pide a Steam `appdetails?filters=metacritic`, un juego por consulta.
- En el cliente, `MetacriticWatch` (montado en `AppShell`, como `AchievementWatch`) elige unos pocos juegos sin nota.
  - Si no tienen número de Steam, lo consigue por IGDB con la ruta que ya existe, `/api/precios/steam`.
  - Guarda la nota con `updateGame`, solo si el juego sigue sin nota.
- El juego guarda de dónde salió su nota en `metacriticSource`, que va en la columna nueva `metacritic_source` (migración 0034).

**Tech Stack:** Next.js 16 (leer `node_modules/next/dist/docs/` antes de tocar rutas), React 19, zod 4, Supabase, Playwright (las pruebas puras también van en `tests/e2e/*.spec.ts`).

**Spec:** `docs/superpowers/specs/2027-01-02-metacritic-automatico-design.md`

## Global Constraints

- Textos en español, comillas «», y ningún texto de la carcasa por debajo de 18 px (`expectCarcasaText`).
- **Nunca se sobrescribe una nota:** solo se escribe si el juego sigue con `metacritic == null` al guardarla. Escribir la nota a mano deja `metacriticSource: null`.
- La marca «nota de PC» se ve solo si `metacriticSource === "steam"` y el juego no tiene ninguna copia con plataforma `PC`.
- No se busca en Steam por el nombre. No se usa OpenCritic ni se lee la web de Metacritic.
- «No tiene nota en Steam» y «no está en Steam» se recuerdan 30 días en `localStorage` (`ludoteca:metacritic-mirado`, con `{ [gameId]: iso }`). Si falla la red, no se recuerda nada.
- Como mucho **20 juegos por vuelta**. Una vuelta al cargar la biblioteca y otra cada vez que cambia el número de juegos. Nunca dos vueltas a la vez.
- La migración `0034_nota_de_donde.sql` se aplica en producción **antes de fusionar** y solo con el permiso explícito de María. Hasta entonces, guardar juegos en Supabase fallaría por la columna nueva, así que el PR queda en borrador.

## Review Focus

1. **Escribir a mano mientras la vuelta está en marcha**: si María escribe la nota entre la consulta y el guardado, gana la suya. Prueba en la Tarea 3 (la nota se mira en `libRef` al guardar).
2. **Sin Steam configurado en el servidor** (las pruebas y el modo local sin claves): la ruta responde `no-configurado`, la vuelta se para en silencio y no se recuerda nada. Prueba en las Tareas 2 y 3.
3. **Juego de consola con una copia de PC añadida después**: la marca desaparece sola, porque se calcula al pintar. Prueba en la Tarea 1.
4. **Steam responde `success: false`** (un número que no es de un juego) o sin `metacritic`: cuenta como «sin nota», no como error. Prueba en la Tarea 2.
5. **Una importación grande** (muchos juegos de golpe): cada vuelta sigue siendo de 20 como mucho y no se solapan. Prueba en la Tarea 3 (`metacriticCandidates` corta en 20).

---

### Task 1: El origen de la nota, la marca y el botón

**Files:**
- Create: `supabase/migrations/0034_nota_de_donde.sql`
- Modify: `src/lib/model.ts`, `src/lib/repo/supabase.ts` (`gameCols`), `src/app/juego/[id]/panels.tsx`, `src/app/juego/[id]/detail.module.css`
- Test: `tests/e2e/metacritic.spec.ts` (nuevo)

**Interfaces:**
- Produces: `Game.metacriticSource?: "steam" | null` (zod `z.enum(["steam"]).nullish()`), que se guarda en la columna `metacritic_source`.

- [ ] **Step 1: Pruebas que fallan** (navegador, con `seedLibrary` y `openApp`):
  - `"una nota de Steam en un juego de Switch lleva la marca «nota de PC»"`: juego con `metacritic: 88`, `metacriticSource: "steam"` y una copia `Switch`. En la ficha, la fila «Metacritic» contiene `88` y «nota de PC». Además, `expectCarcasaText` sobre esa fila.
  - `"con una copia de PC, la nota de Steam no lleva marca"`: lo mismo, con una copia `PC` → no aparece «nota de PC».
  - `"escribir la nota a mano quita la marca"`: el juego de Switch de la primera prueba. Se edita la nota a 90 → no aparece «nota de PC», y tras `reloadApp` sigue 90 sin marca.
  - `"sin nota, la ficha ofrece «Buscar en Metacritic»"`: juego «Hades» sin nota → un enlace con ese nombre, `href` igual a `https://www.metacritic.com/search/Hades/?category=13` y `target="_blank"`. Con nota no aparece.
- [ ] **Step 2:** `npx playwright test tests/e2e/metacritic.spec.ts` → FALLAN.
- [ ] **Step 3: Implementar:**
  - **Migración:** `alter table public.games add column if not exists metacritic_source text check (metacritic_source in ('steam'));`. La copia automática ya la incluye, porque usa `to_jsonb`.
  - **Base de datos:** `["metacriticSource", "metacritic_source"]` en `gameCols`.
  - **Ficha:** la edición a mano en `panels.tsx` guarda `{ metacritic: v, metacriticSource: null }`. La marca es un texto «nota de PC» junto a la nota, de 18 px como mínimo.
  - **Enlace:** va junto al «Añadir» cuando no hay nota; el título va con `encodeURIComponent`, con `rel="noreferrer"`.
- [ ] **Step 4:** `npx playwright test tests/e2e/metacritic.spec.ts tests/e2e/ficha.spec.ts` → PASAN.
- [ ] **Step 5: Commit** «Metacritic: de dónde sale la nota, la marca «nota de PC» y «Buscar en Metacritic»».

### Task 2: La ruta `/api/metacritic`

**Files:**
- Create: `src/lib/metacritic.ts`, `src/app/api/metacritic/route.ts`
- Test: `tests/e2e/metacritic.spec.ts`

**Interfaces:**
- Produces:
  - `parseSteamMetacritic(json: unknown, appId: number): number | null`: `null` si falta la nota o `success` no es `true`; la nota si es un entero de 0 a 100.
  - `type MetacriticReply = { ok: true; scores: Record<string, number | null> } | { ok: false; reason: "no-configurado" | "no-autorizado" | "mal-pedido"; message: string }`.
  - **Ruta:**
    - `POST /api/metacritic` con `{ appIds: number[] }` (1–20) → `MetacriticReply`.
    - En `scores`, los juegos en los que Steam falló (red o un estado distinto de 200) **no aparecen**; `null` significa que Steam respondió sin nota.
    - Sin `STEAM_API_KEY`, responde `no-configurado`: así las pruebas y las instalaciones sin Steam no salen a internet.

- [ ] **Step 1: Pruebas puras que fallan:**
  - `"la nota de Metacritic se lee de la respuesta de Steam"`:
    - `{ "1145360": { success: true, data: { metacritic: { score: 93 } } } }` → `93`;
    - `{ "5": { success: false } }` → `null`;
    - `{ "7": { success: true, data: [] } }` → `null`;
    - una nota de 140 → `null`.
- [ ] **Step 2:** `npx playwright test tests/e2e/metacritic.spec.ts` → FALLA (no existe el módulo).
- [ ] **Step 3: Implementar.**
  - `https://store.steampowered.com/api/appdetails?appids=<id>&filters=metacritic&cc=es`.
  - Una consulta por juego, de una en una, con `AbortSignal.timeout(10_000)`.
  - Autorización con `authorizeRequest`, como `api/precios/steam`, y el cuerpo validado con zod.
- [ ] **Step 4:** el mismo comando → PASA.
- [ ] **Step 5: Commit** «Metacritic: la nota de cada juego, desde Steam».

### Task 3: La vuelta en segundo plano

**Files:**
- Create: `src/lib/metacritic-sync.ts`
- Modify: `src/components/shell/AppShell.tsx`
- Test: `tests/e2e/metacritic.spec.ts`

**Interfaces:**
- Consumes: `MetacriticReply` (Tarea 2), `Game.metacriticSource` (Tarea 1), la ruta existente `POST /api/precios/steam` `{ igdbIds }` → `{ ok, steam: { [igdbId]: appId } }`.
- Produces:
  - `metacriticCandidates(games: Game[], seen: Record<string, string>, now: number): Game[]` (pura).
    - Entran los juegos con `metacritic == null`, no `demo`, con `steamAppId` o `igdbId`, y que no estén en `seen` con menos de 30 días.
    - Primero los de `steamAppId`, y como mucho 20.
  - `MetacriticWatch(): null`.

- [ ] **Step 1: Pruebas que fallan:**
  - Pura, `"elige como mucho 20 juegos sin nota y con enlace, sin los mirados hace poco"`:
    - Entran 25 juegos con `steamAppId` y sin nota.
    - Se quedan fuera uno con nota, uno sin enlaces, una demo y uno mirado hace 3 días.
    - Vuelven 20, todos sin nota y con enlace.
    - Uno mirado hace 31 días vuelve a entrar.
  - Navegador, `"un juego enlazado con Steam recibe su nota sola"`: `page.route("**/api/metacritic")` responde `{ ok: true, scores: { "1145360": 93 } }`. La ficha de Hades (`steamAppId: 1145360`, con copia `Switch`) acaba enseñando `93` y «nota de PC».
  - Navegador, `"un juego de PC sin Steam consigue su número por IGDB"`:
    - El juego tiene `igdbId: 1` y una copia `PC`.
    - `**/api/precios/steam` responde `{ ok: true, steam: { "1": 1145360 } }` y `**/api/metacritic` responde `93`.
    - Se ve `93` sin marca.
  - Navegador, `"sin nota en Steam, no se vuelve a preguntar al recargar"`: la ruta devuelve `{ "1145360": null }`; tras `reloadApp`, la ruta se ha llamado una sola vez.
  - Navegador, `"sin Steam en el servidor, no se recuerda nada"`:
    - Sin `page.route`, la ruta real responde `no-configurado`.
    - `localStorage["ludoteca:metacritic-mirado"]` sigue vacío y el juego sigue sin nota.
- [ ] **Step 2:** ejecutar `tests/e2e/metacritic.spec.ts` → FALLAN.
- [ ] **Step 3: Implementar.**
  - **La vuelta:**
    - Un indicador a nivel de módulo para que no haya dos vueltas a la vez.
    - Con `no-configurado` o `no-autorizado`, se para hasta recargar.
    - Se recuerdan en `seen` los juegos que no salen en la respuesta de IGDB y los que Steam devuelve con `null`.
  - **Al guardar:** `updateGame(id, { metacritic, metacriticSource: "steam" })`, solo si el juego de la biblioteca actual sigue con `metacritic == null`.
  - **Dónde va:** `<MetacriticWatch />` junto a `<AchievementWatch />`, y se dispara con `[state, library.games.length]`.
- [ ] **Step 4:** `npx playwright test tests/e2e/metacritic.spec.ts tests/e2e/estadisticas.spec.ts tests/e2e/ficha.spec.ts` → PASAN.
- [ ] **Step 5: Commit** «Metacritic: los juegos sin nota la reciben solos».

### Task 4: Comprobar todo, PR y migración

- [ ] **Step 1:** `npm run check` y `npx playwright test` → todo pasa.
- [ ] **Step 2:** subir la rama y abrir el PR **en borrador**, explicando que necesita la migración 0034 antes de fusionar.
- [ ] **Step 3:** pedir permiso a María para aplicar la 0034 en producción. Solo con su sí: aplicarla, comprobar la columna y su `check`, y pasar el PR a «listo».
