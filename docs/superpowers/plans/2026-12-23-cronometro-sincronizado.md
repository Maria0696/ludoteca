# Cronómetro sincronizado: plan de trabajo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que la partida en marcha del cronómetro se vea y se maneje desde cualquier dispositivo de la cuenta.

**Architecture:**
- `localStorage` sigue siendo la fuente inmediata, ahora con un sobre `{ v: 2, session, updatedAt, pushed }`.
- Un módulo nuevo, `src/lib/timer-sync.ts`, decide con una fusión pura (gana el cambio más reciente) y sincroniza contra un «remoto». El remoto real es la tabla `play_timer` de Supabase (migración 0033).
- El `LibraryProvider` arranca la sincronización solo en modo Supabase.
- «Sumar a mis horas» se pone al día antes de sumar y no suma una partida que ya no existe.

**Tech Stack:** Next.js 16, React 19, Supabase, Playwright (las pruebas puras también van en `tests/e2e/*.spec.ts`).

**Spec:** `docs/superpowers/specs/2026-12-23-cronometro-sincronizado-design.md`

## Global Constraints

- Textos en español, tono de la app, comillas «».
- Sin cuenta (modo local) todo sigue como ahora: ninguna llamada de red.
- Lo guardado antes de este cambio (una `PlaySession` suelta en `ludoteca:partida`) se sigue leyendo; cuenta como `updatedAt: 0`.
- «Gana lo último que hiciste»: se compara `updatedAt` (ms del dispositivo que hizo el cambio).
- La migración `0033_cronometro_compartido.sql` se aplica en producción **antes de fusionar** y solo con el permiso explícito de María. El PR queda en borrador hasta entonces.
- Ponerse al día: al cargar, con `visibilitychange` (visible), `focus`, `online` y cada 60 s mientras la página está visible. Nada de Realtime.

## Review Focus

1. **Una partida empezada antes de este cambio** (formato viejo en `localStorage`) sigue contando y se sube a Supabase la primera vez. Prueba en las Tareas 1 y 2.
2. **«Sumar» en los dos dispositivos**: el segundo no suma horas ni guarda otra partida, y avisa. Prueba en la Tarea 3 (`stillCurrent`).
3. **Sin conexión**: un cambio local que no se pudo subir (`pushed: false`) se sube al volver, salvo que Supabase tenga uno más nuevo. Prueba en la Tarea 2.
4. **Terminar en un dispositivo** (sesión `null`) borra la barra en el otro: `null` más reciente gana a una sesión más vieja. Prueba en la Tarea 2.
5. **Supabase sin la tabla** (antes de la migración): la sincronización falla en silencio y el cronómetro sigue en local. Prueba en la Tarea 2 (remoto que lanza error).

---

### Task 1: El sobre en `localStorage` y el id de la partida

**Files:**
- Modify: `src/lib/play-session.ts`, `src/lib/store.tsx` (`addPlay` con id opcional), `src/components/play/PlayLayer.tsx`
- Test: `tests/e2e/cronometro.spec.ts`

**Interfaces:**
- Produces:
  - `PlaySession.id?: string`, que pone `startSession` con `crypto.randomUUID()`.
  - `type StoredTimer = { session: PlaySession | null; updatedAt: number; pushed: boolean }`.
  - `readStoredTimer(): StoredTimer` (formato viejo → `{ session, updatedAt: 0, pushed: false }`; vacío → `{ session: null, updatedAt: 0, pushed: true }`).
  - `writeStoredTimer(t: StoredTimer): void` (escribe y avisa a las pestañas; no cambia `updatedAt`).
  - `onLocalTimerChange(cb: () => void): () => void` (solo cambios hechos en esta pestaña con `save`).
  - `save()` interno: `updatedAt: Date.now()`, `pushed: false`.
  - `clearSession()` deja `session: null` con hora, en vez de borrar la clave.
  - `actions.addPlay(gameId, startedAt, minutes, id?)`.

- [ ] **Step 1: Pruebas que fallan** (en `cronometro.spec.ts`):
  - `"la partida guardada lleva su hora de cambio y un id"`: al pulsar «Cronometrar la partida», `JSON.parse(localStorage["ludoteca:partida"])` tiene `v: 2`, `updatedAt` numérico, `pushed: false` y `session.id` con forma de uuid. Tras «Descartar», `session` es `null` y `updatedAt` es mayor.
  - `"al sumar, la partida del historial usa el id de la partida"`: el `PlayRecord` guardado tiene `id === session.id`.
  - La prueba existente de la línea ~364 (formato viejo) sigue pasando sin cambios.
- [ ] **Step 2:** `npx playwright test tests/e2e/cronometro.spec.ts` → FALLAN las dos nuevas.
- [ ] **Step 3: Implementar.** `parse` acepta los dos formatos. `snapshot()` devuelve `readStoredTimer().session`, con la misma caché por texto. Ninguna firma pública existente cambia.
- [ ] **Step 4:** `npx playwright test tests/e2e/cronometro.spec.ts tests/e2e/partidas.spec.ts` → PASAN.
- [ ] **Step 5: Commit** «Cronómetro: la partida guardada lleva su hora de cambio y su id».

### Task 2: La fusión y la sincronización (`timer-sync.ts`)

**Files:**
- Create: `src/lib/timer-sync.ts`
- Test: `tests/e2e/cronometro-sincronizado.spec.ts`

**Interfaces:**
- Consumes: `StoredTimer`, `PlaySession` (Tarea 1).
- Produces:
  - `type RemoteTimer = { session: PlaySession | null; updatedAt: number }`.
  - `interface TimerRemote { get(): Promise<RemoteTimer | null>; put(t: RemoteTimer): Promise<void> }`.
  - `interface TimerLocal { read(): StoredTimer; write(t: StoredTimer): void }`.
  - `mergeTimer(local: StoredTimer, remote: RemoteTimer | null): { adopt: RemoteTimer | null; push: boolean }` (pura).
  - `syncTimer(local: TimerLocal, remote: TimerRemote): Promise<void>`.
  - `browserTimerLocal: TimerLocal` (sobre `readStoredTimer` / `writeStoredTimer`).

- [ ] **Step 1: Pruebas que fallan** (puras, con un local en memoria y un remoto falso):
  - `"gana lo más reciente: Supabase más nuevo se adopta"`: local `{s1, 100, pushed:true}` y remoto `{s2, 200}` → `adopt` = remoto, `push: false`. Tras `syncTimer`, el local es `{s2, 200, pushed:true}`.
  - `"un cambio local sin subir y más nuevo se sube"`: local `{s1, 300, pushed:false}` y remoto `{s2, 200}` → `push: true`. Tras `syncTimer`, el remoto es `{s1, 300}` y el local queda `pushed: true`.
  - `"terminar en otro dispositivo borra la partida aquí"`: local `{s1, 100, pushed:true}` y remoto `{null, 150}` → el local queda con `session: null`.
  - `"sin fila en Supabase, la partida local se sube; sin partida, nada"`: remoto `null` con local `{s1, 0, pushed:false}` → `put`. Con local `{null, 0, pushed:true}` no hay llamada.
  - `"una partida de antes del cambio pierde ante Supabase"`: local `{s1, 0, pushed:false}` y remoto `{s2, 50}` → adopta `s2`.
  - `"si Supabase falla, el local no cambia y no se lanza error"`: `get` rechaza → `syncTimer` resuelve sin tocar el local.
  - `"empate: no se toca nada"`: mismo `updatedAt` → ni `adopt` ni `push`.
- [ ] **Step 2:** `npx playwright test tests/e2e/cronometro-sincronizado.spec.ts` → FALLAN (no existe el módulo).
- [ ] **Step 3: Implementar.** `syncTimer` atrapa cualquier error de `get`/`put`. Tras un `put` correcto, marca `pushed: true` solo si el local sigue siendo el mismo `updatedAt` que se subió.
- [ ] **Step 4:** el mismo comando → PASAN.
- [ ] **Step 5: Commit** «Cronómetro: fusión con Supabase, gana el cambio más reciente».

### Task 3: Supabase, arranque en el `LibraryProvider` y una sola suma

**Files:**
- Create: `supabase/migrations/0033_cronometro_compartido.sql`
- Modify: `src/lib/timer-sync.ts`, `src/lib/store.tsx`, `src/components/play/PlayLayer.tsx`
- Test: `tests/e2e/cronometro-sincronizado.spec.ts`, `tests/e2e/cronometro.spec.ts`

**Interfaces:**
- Consumes: Tarea 2.
- Produces:
  - `supabaseTimerRemote(db: SupabaseClient): TimerRemote`, sobre la tabla `play_timer` (`select session, updated_at`; `upsert` por `owner_id`).
  - `startTimerSync(remote: TimerRemote): () => void`: sincroniza ya, con los disparadores de Global Constraints, y tras cada cambio local (`onLocalTimerChange`).
  - `setTimerRemote(r: TimerRemote | null)` / `currentTimerRemote()`.
  - `stillCurrent(before: PlaySession, now: PlaySession | null): boolean` (pura): `true` si `now` tiene el mismo `id`. Sin ids (formato viejo), compara `gameId` y `firstStartedAt`.

- [ ] **Step 1: Pruebas que fallan:**
  - Pura, `"una partida ya sumada en otro dispositivo no se vuelve a sumar"`: `stillCurrent(s, null) === false`; `stillCurrent(s, {...s}) === true`; `stillCurrent(s, {...s, id: "otro"}) === false`; sin ids, con el mismo `gameId` y `firstStartedAt` → `true`.
  - Navegador, en `cronometro.spec.ts`, `"sin cuenta, el cronómetro no llama a Supabase"`: se cuentan las peticiones a `/rest/v1/play_timer` durante empezar, pausar y sumar → 0.
- [ ] **Step 2:** ejecutar los dos archivos → la pura FALLA (no existe `stillCurrent`).
- [ ] **Step 3: Implementar:**
  - **Migración:** `play_timer(owner_id uuid primary key default auth.uid() references auth.users on delete cascade, session jsonb, updated_at timestamptz not null)`, con RLS «solo la propietaria» igual que `play_sessions` en 0032, `revoke all` a anon/authenticated, `grant select, insert, update, delete` a authenticated. No va en `copia_de_seguridad` (es efímera). `updated_at` guarda el `updatedAt` del cliente (ISO con ms).
  - **`LibraryProvider`:** en modo Supabase, cuando ya está cargado, llama a `setTimerRemote(supabaseTimerRemote(db))` y `startTimerSync`, y los limpia al desmontar.
  - **`PlayLayer.add`:** pasa a ser `async`. Si hay remoto, hace `await syncTimer(...)` y mira `stillCurrent(session, snapshot)`. Si es `false`, no suma y avisa con el toast «Esta partida ya se sumó o se descartó en otro dispositivo.». Si es `true`, suma como hoy, con `addPlay(..., session.id)`.
- [ ] **Step 4:** `npx playwright test tests/e2e/cronometro-sincronizado.spec.ts tests/e2e/cronometro.spec.ts tests/e2e/partidas.spec.ts` → PASAN.
- [ ] **Step 5: Commit** «Cronómetro: la partida en marcha, en Supabase y en todos tus dispositivos».

### Task 4: Comprobar todo, PR y migración

- [ ] **Step 1:** `npm run check` y `npx playwright test` → todo pasa.
- [ ] **Step 2:** subir la rama y abrir el PR **en borrador**, explicando que necesita la migración 0033.
- [ ] **Step 3:** pedir permiso a María para aplicar la 0033 en producción. Solo con su sí: aplicarla, comprobar la tabla y RLS, y pasar el PR a «listo».
