# Trofeos de PlayStation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** «Traer de PlayStation» en la ficha. Trae los trofeos oficiales de un juego, en español y con imagen, tipo, % y fecha, y los mantiene al día.

**Architecture:**
- **Servidor:** dos rutas nuevas (`/api/trofeos/juegos` y `/api/trofeos`) hablan con PlayStation mediante `psn-api`, con el código `PSN_NPSSO`.
- **Lógica sin red:** lo que convierte la respuesta de PlayStation en logros va en `src/lib/trophies.ts`, que se prueba sin red.
- **Navegador:** `src/lib/trophy-sync.ts` enlaza, trae y repasa una vez al día. La ficha usa un componente nuevo, `PsnTrophies.tsx`.
- **Datos:** los trofeos se guardan en la misma tabla `achievements`, con `steamAppId: null` y un enlace nuevo `psnId`.

**Tech Stack:** Next.js 16 (léase `node_modules/next/dist/docs/` antes de tocar rutas), React cliente, CSS Modules, zod, `psn-api` 2.18 (MIT, sin dependencias), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-trofeos-playstation-design.md`

## Global Constraints

- **Rama:** `trofeos-playstation`, que sale de `main`.
- **El código `PSN_NPSSO`:** solo lo leen las rutas del servidor, y siempre detrás de `authorizeRequest()`. Nunca se manda al navegador, ni se guarda en la base de datos ni en `localStorage`.
- **Los tests nunca llaman a PlayStation:**
  - las rutas se simulan con `page.route`;
  - las funciones puras se prueban directamente;
  - en el servidor de pruebas no hay `PSN_NPSSO`.
- **Plataformas con trofeos:** `PS5`, `PS4`, `PS3`, `PS Vita`, `PS VR2` y `PS VR`. PSP, PS2 y PS1 no tienen.
- **Textos exactos:**
  - Botón: «Traer de PlayStation». Mientras trabaja: «Buscando en PlayStation…».
  - Texto en la ventana vacía: «Trae sus trofeos de PlayStation, o apúntalos tú a mano.»
  - Hoja para elegir: «¿Cuál es «Título»?». Caja: «Filtrar». Pie: «Solo salen los juegos que ya has empezado: PlayStation no enseña los trofeos de uno que nunca has abierto.»
  - Hoja de confirmación:
    - título: «¿Cambiar por los de PlayStation?»;
    - texto: «Tienes N logros apuntados a mano. Los de PlayStation los sustituyen.»;
    - botones: «Traer de PlayStation» y «Cancelar».
  - Cabecera del panel: «De PlayStation · mirados {checkedLabel}», con el botón de icono «Mirar ahora» y el enlace «Elegir otro».
  - Sin código: «Falta el código de PlayStation (PSN_NPSSO) en el servidor.»
  - Código caducado: «El código de PlayStation ha caducado. Saca uno nuevo (entra en playstation.com y abre ca.account.sony.com/api/v1/ssocookie) y cámbialo en Vercel, en PSN_NPSSO.»
  - PlayStation no responde: «PlayStation no responde ahora; prueba en un rato.»
- **Tipos:**
  - Se guardan como `"bronce" | "plata" | "oro" | "platino"`.
  - Etiquetas: «Bronce», «Plata», «Oro», «Platino».
  - Colores: bronce `#d08a52`, plata `#c9d1dc`, oro `#f2c84b`, platino `#9fd8ff`, con texto oscuro y contraste AA.
- **Pegatina de un logro con `type`:** «Oro · Común · 75 %», del color del tipo. Sin %, solo «Oro».
- **Resumen por tipos:** «0/1 platino · 1/4 oro · 3/9 plata · 8/28 bronce», en ese orden. Se omite un tipo con 0 en total, y solo sale si algún logro tiene `type`.
- **Logros de Steam y apuntados a mano:** se ven igual que hoy.
- **En local:** `--reporter=line` siempre y solo los specs afectados (`trofeos.spec.ts`, `logros.spec.ts`, `logros-a-mano*.spec.ts`).

## Review Focus

1. **Código caducado a mitad de uso, al pulsar «Mirar ahora» o en el repaso diario:** lo guardado no se toca y el panel enseña el aviso de caducado. Lo prueba la tarea 4 (y la 5 para el repaso).
2. **El mismo juego en PS4 y en PS5, los dos con el mismo título:**
   - si el juego tiene copia solo en una de las dos, se elige esa;
   - si las tiene en las dos (o en ninguna), se abre la hoja para elegir.
   Lo prueba la tarea 1 (`pickPsn`).
3. **Juego de PC enlazado con Steam y con copia en PS5:** el panel sigue con Steam y no ofrece «Traer de PlayStation». Además, el repaso de Steam no pisa una fila de PlayStation. Lo prueba la tarea 4.
4. **Trofeo sin nombre, sin descripción o sin rareza:**
   - si llega sin nombre, sale «Trofeo N»;
   - `trophyEarnedRate` `"0.0"` da 0 % (no `null`); si falta, `null`.
   Lo prueba la tarea 1 (`mergeTrophies`).
5. **Migración sin aplicar en Supabase:** si se publica el código antes que la columna `psn_id`, cada guardado de logros falla. Hay que aplicarla antes de mergear (tarea 6).

---

### Task 1: Datos y lógica sin red

**Files:**
- Modify: `src/lib/model.ts` (`achievementSchema.type`, `gameAchievementsSchema.psnId`).
- Create:
  - `src/lib/trophies.ts`;
  - `supabase/migrations/0029_trofeos_playstation.sql`.
- Modify:
  - `src/lib/achievements.ts`: `isManual` pasa a ser «sin `steamAppId` y sin `psnId`»;
  - `src/lib/price-watch.ts`: exporta `uniqueSameTitle`;
  - `src/lib/repo/supabase.ts`: añade `["psnId", "psn_id"]` a `achievementCols`.
- Test: `tests/e2e/trofeos.spec.ts` (nuevo).

**Interfaces:**
- Produces:
  - En `model.ts`:
    - `TROPHY_TYPES = ["bronce","plata","oro","platino"] as const`;
    - `type TrophyType = (typeof TROPHY_TYPES)[number]`;
    - `achievementSchema` con `type: z.enum(TROPHY_TYPES).optional()`;
    - `gameAchievementsSchema` con `psnId: z.string().regex(/^NPWR\d{5}_\d{2}:trophy2?$/).nullish()`. El enlace es `"<npCommunicationId>:<npServiceName>"`.
  - En `trophies.ts` (sin red, importable desde el servidor y desde los tests):
    - `TROPHY_LABEL: Record<TrophyType,string>`.
    - `PSN_PLATFORMS = ["PS5","PS4","PS3","PS Vita","PS VR2","PS VR"]`.
    - `hasTrophies(copies: Copy[]): boolean`. Cuenta alguna copia no demo en esas plataformas.
    - `type PsnTitle = { link: string; name: string; icon: string | null; platform: string; total: number; earned: number; updatedAt: string }`. `link` es `"NPWR…:trophy2"`; `total` y `earned` suman las cuatro cuentas.
    - `toPsnTitle(t: { npCommunicationId; npServiceName; trophyTitleName; trophyTitleIconUrl; trophyTitlePlatform; definedTrophies; earnedTrophies; lastUpdatedDateTime }): PsnTitle`.
    - `mergeTrophies(defs: PsnDef[], mine: PsnEarned[]): { total: number; unlocked: number; items: Achievement[] }`, donde:
      - `PsnDef = { trophyId: number; trophyHidden: boolean; trophyType: "bronze"|"silver"|"gold"|"platinum"; trophyName?: string; trophyDetail?: string; trophyIconUrl?: string }`;
      - `PsnEarned = { trophyId: number; earned?: boolean; earnedDateTime?: string; trophyEarnedRate?: string }`.
      - Mandan las definiciones, en su orden.
      - Cada campo sale así: `api` = `String(trophyId)`; `name` = nombre, o «Trofeo N»; `description` = detalle o `null`; `hidden`; `percent` = `parseFloat` de la rareza o `null`; `unlockedAt` = `earnedDateTime` si `earned`, si no `null`; `icon` = imagen o `null`; `type` traducido.
    - `pickPsn(title: string, titles: PsnTitle[], platforms: string[]): PsnTitle | null`:
      - primero, el único con el mismo título (`uniqueSameTitle`);
      - si hay varios iguales, el único de ellos cuya plataforma está en `platforms` (con `"Vita"` ≙ `"PS Vita"`);
      - si no, `null`.
    - `rankPsn(title: string, titles: PsnTitle[]): PsnTitle[]`. Pone primero los parecidos (el título normalizado de uno contiene al del otro, en cualquier sentido) y luego el resto, cada grupo por nombre.
    - `trophySummary(items: Achievement[]): { type: TrophyType; got: number; total: number }[]`. Orden platino, oro, plata, bronce; sin los de 0 en total.

- [ ] **Step 1: Escribir los tests (fallan)** en `tests/e2e/trofeos.spec.ts`, al estilo de los tests puros de `logros.spec.ts`:
  - `"los trofeos salen de juntar las definiciones con lo tuyo"`. Tres definiciones (oro con nombre y detalle; bronce oculto sin nombre; platino) y lo tuyo (el oro `earned: true, earnedDateTime: "2026-12-03T21:15:00Z", trophyEarnedRate: "75.3"`; el bronce `trophyEarnedRate: "0.0"`; el platino sin rareza). Debe dar:
    - `total 3, unlocked 1`;
    - el oro con `percent 75.3, unlockedAt "2026-12-03T21:15:00Z", type "oro"`;
    - el bronce con `name "Trofeo 2"`, `percent 0` y `hidden true`;
    - el platino con `percent null` y `unlockedAt null`.
  - `"un título de PlayStation se resume con sus cuentas"`. `toPsnTitle` da `link "NPWR12345_00:trophy2"`, `total` igual a la suma de `definedTrophies` y `earned` igual a la suma de `earnedTrophies`.
  - `"se enlaza solo si hay uno con el mismo título, o uno de tu plataforma"`:
    - «Marvel's Wolverine™» enlaza con «Marvel’s Wolverine»;
    - con PS4 y PS5 iguales y `platforms ["PS5"]`, se elige el de PS5;
    - con `["PS4","PS5"]` da `null`;
    - con ninguno igual da `null`;
    - con `["PS Vita"]` se elige el `"Vita"`.
  - `"en la hoja salen primero los parecidos"`. `rankPsn("Spider-Man", …)` pone «Marvel's Spider-Man 2» y «Marvel's Spider-Man: Miles Morales» antes de «Astro Bot».
  - `"el resumen por tipos va de platino a bronce y sin los que no hay"`.
  - `"un juego con copia de PS5 tiene trofeos; uno de PSP o de PC, no"`.
  - `"los trofeos se apuntan a mano solo si no tienen ni Steam ni PlayStation"`. `isManual` con `psnId` da `false`; sin ninguno de los dos, `true`.
  - `"el enlace con PlayStation va y vuelve de Supabase"`. `libraryToRows`/`libraryFromRows` conservan `psnId` y el `type` de los items.
- [ ] **Step 2:** `npx tsc --noEmit`.
  Expected: errores por `trophies.ts`, `psnId` y `type` inexistentes.
- [ ] **Step 3:** implementar lo de Interfaces.
  - La migración: `alter table public.achievements add column if not exists psn_id text;`, con un comentario de una línea en el estilo de `0028`.
  - En `achievement-sync.ts:89`, el comentario de `byHand` dice ahora que excluye los logros a mano y los de PlayStation. El filtro `steamAppId == null` ya los cubre a los dos, así que no se cambia.
- [ ] **Step 4:** `npx playwright test tests/e2e/trofeos.spec.ts tests/e2e/logros.spec.ts --project=escritorio --reporter=line`.
  Expected: todo pasa.
- [ ] **Step 5: Commit** «Trofeos de PlayStation: el tipo, el enlace y cómo se juntan».

### Task 2: Las rutas del servidor

**Files:**
- Modify: `package.json` / `package-lock.json`, con `npm install psn-api@^2.18.1`.
- Create:
  - `src/lib/psn.ts` (solo servidor, con `import "server-only"` si el proyecto ya lo usa; si no, un comentario);
  - `src/app/api/trofeos/juegos/route.ts`;
  - `src/app/api/trofeos/route.ts`.
- Test: `tests/e2e/trofeos.spec.ts`.

**Interfaces:**
- Consumes: `toPsnTitle`, `mergeTrophies` y `PsnTitle` (tarea 1).
- Produces:
  - Las dos rutas responden igual cuando algo falla: `{ ok:false, reason, message }`. `reason` es uno de:
    - `"no-configurado"`, con status 200;
    - `"caducado"`, con status 200;
    - `"falla"`, con status 502;
    - `"no-autorizado"` / `"mal-pedido"`.
    Los `message` son los textos exactos de Global Constraints.
  - `GET /api/trofeos/juegos` → `{ ok:true, titles: PsnTitle[] }`.
  - `POST /api/trofeos` con `{ link }` (la misma regex que `psnId`) → `{ ok:true, total, unlocked, items }`.
  - En `psn.ts`:
    - `class PsnExpired extends Error`;
    - `psnAuth(npsso: string): Promise<{ accessToken: string }>`. Cachea en memoria del módulo el `accessToken` (hasta `expiresIn` menos 60 s) y el `refreshToken`. Lanza `PsnExpired` si el canje del NPSSO falla.
    - `fetchPsnTitles(auth): Promise<PsnTitle[]>`. Llama a `getUserTitles(auth, "me", { limit: 800, offset })` mientras haya `nextOffset`.
    - `fetchPsnTrophies(auth, link): Promise<{ total; unlocked; items }>`. Hace a la vez `getTitleTrophies(auth, id, "all", { npServiceName, headerOverrides: { "Accept-Language": "es-ES" } })` y `getUserTrophiesEarnedForTitle(auth, "me", id, "all", { npServiceName })`, y los junta con `mergeTrophies`.
  - Un error con status 401/403 de PlayStation, después del canje, también cuenta como `PsnExpired` y se borra la caché.

- [ ] **Step 1: Escribir el test (falla)** `"las rutas de trofeos comprueban lo que se les pide y, sin código, lo dicen"`:
  - `POST /api/trofeos` con `{ link: "x" }` da 400;
  - con `{ link: "NPWR12345_00:trophy2" }` da `{ ok:false, reason:"no-configurado" }`;
  - `GET /api/trofeos/juegos` da `{ ok:false, reason:"no-configurado" }`.
- [ ] **Step 2:** ejecutarlo.
  Expected: falla con 404, porque las rutas no existen.
- [ ] **Step 3:** implementar `psn.ts` y las dos rutas, con `export const maxDuration = 60` y el estilo de `src/app/api/logros/route.ts`.
- [ ] **Step 4:** `npx playwright test tests/e2e/trofeos.spec.ts --project=escritorio --reporter=line` y `npx tsc --noEmit`.
  Expected: todo pasa.
- [ ] **Step 5: Probar contra PlayStation de verdad**, una vez y solo en local. Se crea `.env.local` con `PSN_NPSSO`, que se pide a la usuaria.
  - Si no lo da, se deja anotado como pendiente y se sigue con la tarea 3.
  - Si lo da, se llama a `GET /api/trofeos/juegos` y se comprueba que vienen sus juegos.
  - Luego `POST /api/trofeos` con el enlace de un juego, y se comprueba que el nombre y la descripción llegan en español y que hay fechas.
  - Nunca se imprime el código.
- [ ] **Step 6: Commit** «Rutas de trofeos de PlayStation».

### Task 3: Cómo se ve un trofeo

**Files:**
- Modify:
  - `src/components/ui/AchievementCard.tsx`: si hay `type`, la pegatina lleva `data-type` y el tipo delante;
  - `src/components/ui/achievement-card.module.css`: `.tier[data-type="…"]`, con los cuatro colores;
  - `src/app/juego/[id]/AchievementsPanel.tsx`: `Showcase` enseña `trophySummary` bajo la barra si no está vacío;
  - `src/app/juego/[id]/achievements.module.css`.
- Test: `tests/e2e/trofeos.spec.ts`.

**Interfaces:**
- Consumes: `TROPHY_LABEL` y `trophySummary` (tarea 1).
- Produces: el resumen es `<p data-testid="resumen-trofeos">`. Cada parte va en un `<span data-type>` con su color.

- [ ] **Step 1: Escribir el test (falla)** `"un trofeo enseña su tipo en la pegatina, de su color, y el panel el resumen por tipos"`:
  - Siembra un juego con copia PS5 y una fila con `psnId` y cuatro trofeos (platino sin conseguir 52 %, oro conseguido 75 %, plata conseguida 98 %, bronce sin conseguir sin %).
  - Abre la ficha y comprueba:
    - el texto de la pegatina «Oro · Común · 75 %» y su `data-type="oro"`;
    - el bronce sin % enseña «Bronce»;
    - `resumen-trofeos` contiene «0/1 platino · 1/1 oro · 1/1 plata · 0/1 bronce»;
    - un logro de Steam (otro juego, en otra página) sigue con «Común · 52 %» y sin `data-type`.
  - Captura de pantalla de escritorio y de móvil en `test-results/`, para revisarlas.
- [ ] **Step 2:** ejecutarlo.
  Expected: falla porque no encuentra el texto.
- [ ] **Step 3:** implementar.
  - El panel aún no distingue las filas de PlayStation. Para que la siembra se vea, en `PanelBody` una fila con `psnId` va ya por la rama de la vitrina; la cabecera propia llega en la tarea 4.
  - Comprobar el contraste AA de los cuatro colores con su texto.
- [ ] **Step 4:** ejecutar el test y mirar las capturas.
  Expected: pasa, y las capturas cuadran con la maqueta.
- [ ] **Step 5: Commit** «Los trofeos llevan su tipo y su color».

### Task 4: «Traer de PlayStation» en la ficha

**Files:**
- Create:
  - `src/lib/trophy-sync.ts` (la parte de un juego; el repaso diario llega en la tarea 5);
  - `src/app/juego/[id]/PsnTrophies.tsx`.
- Modify: `src/app/juego/[id]/AchievementsPanel.tsx`.
- Test: `tests/e2e/trofeos.spec.ts`.

**Interfaces:**
- Consumes: las rutas (tarea 2), `pickPsn`, `rankPsn`, `hasTrophies` y `isManual` (tarea 1).
- Produces:
  - En `trophy-sync.ts`:
    - `listPsnTitles(): Promise<PsnTitle[]>`. Lanza `Error(message)` si `ok:false`.
    - `bringTrophies(game: Game, link: string, rec: GameAchievements | undefined, actions): Promise<void>`. Pide `/api/trofeos` y guarda la fila con `steamAppId: null`, `psnId: link`, `checkedAt` de ahora, y conserva `id`/`createdAt` de `rec` si existía. Lanza `Error(message)` si `ok:false`.
    - Guarda el último error en `localStorage["ludoteca:trofeos-error"]` y lo borra al acertar.
    - `usePsnError(): string | null`.
  - En `PsnTrophies.tsx`:
    - `PsnBring({ game, rec, quiet })`. Botón «Traer de PlayStation». Al pulsarlo:
      1. pide la lista;
      2. busca con `pickPsn(game.title, titles, plataformas de sus copias)`;
      3. si hay elegido y `rec` tiene items a mano, abre la confirmación; si no hay items, trae directamente;
      4. sin elegido, abre `PsnChooser`.
    - `PsnChooser({ game, titles, onChoose, onClose })`. Usa `Dialog`. Cada opción es un botón con imagen, nombre y «PS5 · 12 de 42».
    - `PsnHeader({ game, rec })`. Muestra «De PlayStation · mirados …», «Mirar ahora» (llama a `bringTrophies` con el mismo `link`) y «Elegir otro» (lista y `PsnChooser`).
  - Cambios en `PanelBody`:
    - una fila con `psnId` muestra la vitrina con `PsnHeader` arriba y, si hay, el aviso de `usePsnError()` (`role="alert"`);
    - si no hay fila de Steam ni enlace con Steam y `hasTrophies(copies)`, sale `PsnBring` junto a `ManualTools`, con el texto de la ventana vacía. Eso incluye las ramas de juego de PC sin enlazar o sin perfil de Steam, donde va junto a `byHand`: la usuaria tiene los dos caminos;
    - con logros a mano, sale discreto.

- [ ] **Step 1: Escribir los tests (fallan).** Todos usan `fakePsn(page, { titles, trophies, fail })`, que simula `**/api/trofeos/juegos` y `**/api/trofeos` y apunta lo que se pide.
  - `"con un solo juego del mismo título, se enlaza solo y se traen sus trofeos"`. Se guarda la fila con `psnId` y sus items. La ficha enseña «De PlayStation · mirados».
  - `"con varios, se elige en la hoja; el filtro y el pie están"`. Pide «Spider-Man» con dos opciones; se elige la segunda y se guarda su `psnId`.
  - `"si ya hay logros a mano, pide confirmación antes de cambiarlos"`. Con «Cancelar» no cambia nada. Con «Traer de PlayStation» se sustituyen.
  - `"«Elegir otro» cambia el juego enlazado"` y `"«Mirar ahora» vuelve a traerlos"`.
  - `"si el código ha caducado, lo guardado se queda y sale el aviso"`. La fila con `psnId` está sembrada; «Mirar ahora» responde `caducado`. Los items siguen y se ve el texto exacto de caducado.
  - `"un juego de PC enlazado con Steam y con copia de PS5 sigue con Steam"`. No sale «Traer de PlayStation».
  - `"un juego de PSP no ofrece traer trofeos"`.
- [ ] **Step 2:** ejecutarlos.
  Expected: fallan porque no encuentran el botón.
- [ ] **Step 3:** implementar. El foco vuelve al botón que abrió cada hoja, como en `AchievementsPanel.close`.
- [ ] **Step 4:** `npx playwright test tests/e2e/trofeos.spec.ts tests/e2e/logros.spec.ts tests/e2e/logros-a-mano*.spec.ts --reporter=line`, en los tres proyectos.
  Expected: todo pasa.
- [ ] **Step 5: Commit** «Traer los trofeos de PlayStation desde la ficha».

### Task 5: El repaso diario

**Files:**
- Modify:
  - `src/lib/trophy-sync.ts`: `syncTrophies` y `TrophyWatch`;
  - `src/components/shell/AppShell.tsx`: monta `<TrophyWatch />` junto a `<AchievementWatch />`.
- Test: `tests/e2e/trofeos.spec.ts`.

**Interfaces:**
- Consumes: `listPsnTitles` y `bringTrophies` (tarea 4).
- Produces:
  - `syncTrophies(library, actions): Promise<void>`. Pide la lista una vez. Por cada fila con `psnId` cuyo título tenga `updatedAt > checkedAt`, llama a `bringTrophies`, de uno en uno. Una fila cuyo título ya no aparece no se toca.
  - Guarda `localStorage["ludoteca:trofeos-mirados"]` al terminar, aunque falle; así no reintenta cada vez que se abre la app.
  - `TrophyWatch()` se ejecuta con la biblioteca `ready`, si hay alguna fila con `psnId` y si hace más de un día de la última vez.
  - No enlaza juegos nuevos.

- [ ] **Step 1: Escribir los tests (fallan):**
  - `"al abrir la app, solo se vuelven a traer los juegos que han cambiado en PlayStation"`. Dos filas enlazadas; solo una tiene `updatedAt` posterior. Solo se pide esa.
  - `"el repaso no se repite el mismo día"`.
  - `"sin juegos enlazados con PlayStation, no se pregunta nada"`.
  - `"si el repaso falla, lo guardado se queda y la ficha lo avisa"`.
- [ ] **Step 2:** ejecutarlos.
  Expected: fallan porque no se pide nada.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `npx playwright test tests/e2e/trofeos.spec.ts tests/e2e/logros.spec.ts --reporter=line`.
  Expected: todo pasa.
- [ ] **Step 5: Commit** «Los trofeos de PlayStation se repasan una vez al día».

### Task 6: Migración y PR

- [ ] **Step 1:** `npm run lint`, `npx tsc --noEmit` y los specs de las tareas 1–5 en los tres proyectos.
  Expected: todo limpio.
- [ ] **Step 2:** pedir permiso a la usuaria para aplicar `0029_trofeos_playstation.sql` en Supabase. Con su sí, aplicarla con `apply_migration` y comprobar con `list_migrations`. **Antes de mergear**: sin la columna, cada guardado de logros falla.
- [ ] **Step 3:** revisión final de toda la rama y PR con capturas. Cuerpo terminado en «🤖 Generated with [Claude Code](https://claude.com/claude-code)».
