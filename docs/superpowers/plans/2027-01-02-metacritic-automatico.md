# Nota de Metacritic automática: plan de trabajo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que los juegos que tienes en PC reciban solos la nota de Metacritic desde Steam, y que la ficha ofrezca «Buscar en Metacritic» cuando falta la nota.

**Architecture:**
- Una ruta nueva del servidor, `/api/metacritic`, pide a Steam `appdetails?filters=metacritic`, un juego por consulta.
- En el cliente, `MetacriticWatch` (montado en `AppShell`, como `AchievementWatch`) elige unos pocos juegos de PC sin nota.
  - Si no tienen número de Steam, lo consigue por IGDB con la ruta que ya existe, `/api/precios/steam`.
  - Guarda la nota con `updateGame`, solo si el juego sigue sin nota.
- No hay cambios en la base de datos.

**Tech Stack:** Next.js 16 (leer `node_modules/next/dist/docs/` antes de tocar rutas), React 19, zod 4, Playwright (las pruebas puras también van en `tests/e2e/*.spec.ts`).

**Spec:** `docs/superpowers/specs/2027-01-02-metacritic-automatico-design.md`

## Global Constraints

- Textos en español, comillas «», y ningún texto de la carcasa por debajo de 18 px (`expectCarcasaText`).
- **Solo juegos con alguna copia de plataforma `PC`.** Los que solo tienes en consola no reciben nota automática.
- **Nunca se sobrescribe una nota:** solo se escribe si el juego sigue con `metacritic == null` al guardarla.
- No se busca en Steam por el nombre. No se usa OpenCritic ni se lee la web de Metacritic.
- «No tiene nota en Steam» y «no está en Steam» se recuerdan 30 días en `localStorage` (`ludoteca:metacritic-mirado`, con `{ [gameId]: iso }`). Si falla la red, no se recuerda nada.
- Como mucho **20 juegos por vuelta**. Una vuelta al cargar la biblioteca y otra cada vez que cambia el número de juegos o de copias. Nunca dos vueltas a la vez.

## Review Focus

1. **Escribir a mano mientras la vuelta está en marcha**: si María escribe la nota entre la consulta y el guardado, gana la suya. Prueba en la Tarea 3 (la nota se mira en la biblioteca actual al guardar).
2. **Sin Steam configurado en el servidor** (las pruebas, o una instalación sin claves): la ruta responde `no-configurado`, la vuelta se para en silencio y no se recuerda nada. Prueba en la Tarea 3.
3. **Un juego de consola al que se le añade después una copia de PC**: entra en la siguiente vuelta. Prueba en la Tarea 3 (`metacriticCandidates` con y sin copia de PC).
4. **Steam responde `success: false`** (un número que no es de un juego) o sin `metacritic`: cuenta como «sin nota», no como error. Prueba en la Tarea 2.
5. **Una importación grande** (muchos juegos de golpe): cada vuelta sigue siendo de 20 como mucho y no se solapan. Prueba en la Tarea 3 (`metacriticCandidates` corta en 20).

---

### Task 1: «Buscar en Metacritic» en la ficha

**Files:**
- Modify: `src/app/juego/[id]/panels.tsx` (la fila «Metacritic»), `src/app/juego/[id]/detail.module.css`
- Test: `tests/e2e/metacritic.spec.ts` (nuevo)

- [ ] **Step 1: Prueba que falla** (navegador, con `seedLibrary` y `openApp`):
  - `"sin nota, la ficha ofrece «Buscar en Metacritic»"`:
    - Juego «Hades» sin nota → un enlace con ese nombre, `href` igual a `https://www.metacritic.com/search/Hades/?category=13` y `target="_blank"`.
    - `expectCarcasaText` sobre la fila.
    - Con `metacritic: 88` el enlace no aparece.
- [ ] **Step 2:** `npx playwright test tests/e2e/metacritic.spec.ts` → FALLA.
- [ ] **Step 3: Implementar.** El enlace va junto al «Añadir» de la casilla, con `encodeURIComponent(title)` y `rel="noreferrer"`.
- [ ] **Step 4:** `npx playwright test tests/e2e/metacritic.spec.ts tests/e2e/ficha.spec.ts` → PASAN.
- [ ] **Step 5: Commit** «Ficha: «Buscar en Metacritic» cuando falta la nota».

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

- [ ] **Step 1: Prueba pura que falla:**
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
- Consumes: `MetacriticReply` (Tarea 2), la ruta existente `POST /api/precios/steam` `{ igdbIds }` → `{ ok, steam: { [igdbId]: appId } }`.
- Produces:
  - `metacriticCandidates(games: Game[], copies: Copy[], seen: Record<string, string>, now: number): Game[]` (pura).
    - Entran los juegos con `metacritic == null`, no `demo`, con alguna copia `PC`, con `steamAppId` o `igdbId`, y que no estén en `seen` con menos de 30 días.
    - Primero los de `steamAppId`, y como mucho 20.
  - `MetacriticWatch(): null`.

- [ ] **Step 1: Pruebas que fallan:**
  - Pura, `"elige como mucho 20 juegos de PC sin nota y con enlace, sin los mirados hace poco"`:
    - Entran 25 juegos de PC con `steamAppId` y sin nota.
    - Se quedan fuera uno con nota, uno sin enlaces, una demo, uno mirado hace 3 días y uno que solo está en `Switch`.
    - Vuelven 20, todos de PC, sin nota y con enlace.
    - Uno mirado hace 31 días vuelve a entrar.
    - El de `Switch`, con una copia `PC` añadida, entra.
  - Navegador, `"un juego de PC enlazado con Steam recibe su nota sola"`:
    - `page.route("**/api/metacritic")` responde `{ ok: true, scores: { "1145360": 93 } }`.
    - La ficha de Hades (`steamAppId: 1145360`, con copia `PC`) acaba enseñando `93`.
  - Navegador, `"un juego de PC sin Steam consigue su número por IGDB"`:
    - El juego tiene `igdbId: 1` y una copia `PC`.
    - `**/api/precios/steam` responde `{ ok: true, steam: { "1": 1145360 } }` y `**/api/metacritic` responde `93`.
    - Se ve `93`.
  - Navegador, `"un juego solo de consola no pide nota"`: Hades con `steamAppId` y solo una copia `Switch` → la ruta no se llama y la ficha ofrece «Buscar en Metacritic».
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
  - **Al guardar:** `updateGame(id, { metacritic })`, solo si el juego de la biblioteca actual sigue con `metacritic == null`.
  - **Dónde va:** `<MetacriticWatch />` junto a `<AchievementWatch />`, y se dispara con `[state, library.games.length, library.copies.length]`.
- [ ] **Step 4:** `npx playwright test tests/e2e/metacritic.spec.ts tests/e2e/estadisticas.spec.ts tests/e2e/ficha.spec.ts` → PASAN.
- [ ] **Step 5: Commit** «Metacritic: los juegos de PC sin nota la reciben solos».

### Task 4: Comprobar todo y PR

- [ ] **Step 1:** `npm run check` y `npx playwright test` → todo pasa.
- [ ] **Step 2:** subir la rama y abrir el PR. Como no hay migración, queda listo para fusionar.
