# Logros de Epic con un marcador — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** María pulsa un marcador en su página de logros de Epic, pega lo copiado en «Pegar una lista» de la ficha y los
logros quedan con imagen, descripción, %, XP y fecha. En las tarjetas, «30 EXP» va junto a la fecha (opción B).

**Architecture:** El marcador (`src/lib/epic-bookmarklet.ts`) solo lee el DOM y copia textos en bruto. Una lógica pura
(`src/lib/epic.ts`) los convierte en `Achievement` y los cruza con los que ya hay. PasteList detecta lo pegado. La
tarjeta pinta `xp`. Ajustes ofrece el enlace para arrastrar. No toca el servidor.

**Tech Stack:** Next.js 16 (app router, client components), React 19, zod, Playwright (todas las pruebas, también las de
lógica pura, como en `trofeos.spec.ts`).

**Spec:** `docs/superpowers/specs/2026-12-11-logros-epic-design.md`

## Global Constraints

- Todo el texto de la interfaz va en español. Copias exactas:
  - «Desde Epic · <juego>»;
  - «33 logros · 16 conseguidos · 465 / 1000 EXP»;
  - «Con su imagen, descripción, %, XP y el día en que lo conseguiste. Los que ya tengas con el mismo nombre se ponen al
    día; los demás se añaden.»;
  - «Lo copiado es de «X», no de «Y».»;
  - toast «33 logros de Epic en Trine», con «Deshacer»;
  - «30 EXP»;
  - «465 / 1000 EXP»;
  - «Logros de Epic»;
  - «Copiar para la Ludoteca»;
  - «Arrástralo a la barra de marcadores; se usa en la web de Epic».
- Mensajes del marcador:
  - «Copiados N logros de «J». Pégalos en su ficha de la Ludoteca.»;
  - «Aquí no veo logros. Abre los logros de un juego en Epic.»;
  - «Solo veo N de T: baja hasta el final y vuelve a pulsar.»
- Nada de peticiones a Epic desde la app ni desde el servidor. No usar clases CSS con hash (`css-…`) en el marcador.
- Formato del JSON: `{"ludoteca":"logros-epic","v":1,"juego":string,"total":number|null,"logros":[{"nombre","descripcion","imagen","exp","rareza","desbloqueado"}]}`.
  Los cuatro últimos son textos en bruto o `null`.
- `xp: z.number().int().min(0).max(100000).optional()`, con el comentario «Los puntos de experiencia del logro, en los de
  Epic.». Sin migración.
- Fecha de Epic «Desbloqueado: 20 ene 2026» → `"2026-01-20T12:00:00.000Z"`.
- Formato a mano: el repo no tiene configuración de prettier, así que no hay que pasarlo.
- Pruebas en local: solo `tests/e2e/epic.spec.ts` y los specs que se toquen, con `--project=escritorio --reporter=line`.
- Los commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Volver a pegar los mismos datos (o con un logro más conseguido) no duplica nada, conserva el `api` y no desmarca uno
   que ella marcó a mano. → prueba en Task 3.
2. Que en un texto pegado normal (una lista de nombres) aparezca la palabra «ludoteca» o un `{` no debe confundir la
   detección: solo cuenta un JSON válido con `ludoteca === "logros-epic"`. → prueba en Task 1.
3. Logros sin descripción, sin imagen o sin %. Los ocultos en Epic pueden venir así; no deben romper el marcador ni la
   tarjeta. → la página de prueba de Task 2 incluye uno así.
4. Rareza con coma («0,4 %») y «sept.» con punto. → Task 1.
5. Si ningún logro trae XP, no aparece «0 / 0 EXP» ni ningún «EXP»; un logro con xp 0 sí muestra «0 EXP» (`xp != null`, no `xp`).
   → Task 4.

---

### Task 1: `xp` en el modelo y la lógica pura de Epic

**Files:**
- Modify: `src/lib/model.ts:296-312` (añadir `xp` a `achievementSchema`)
- Create: `src/lib/epic.ts`
- Test: `tests/e2e/epic.spec.ts` (nuevo)

**Interfaces:**
- Produces:
  - `type EpicPaste = { game: string; total: number | null; items: Achievement[] }`;
  - `parseEpicPaste(text: string): EpicPaste | null`;
  - `epicDate(raw: string | null): string | null`;
  - `epicPercent(raw: string | null): number | null`;
  - `epicXp(raw: string | null): number | null`;
  - `mergeEpic(existing: Achievement[], incoming: Achievement[]): Achievement[]`;
  - `xpTotals(items: Achievement[]): { got: number; total: number } | null`. Devuelve `null` si ningún logro tiene `xp`.

- [ ] **Step 1: Write the failing tests** en `tests/e2e/epic.spec.ts`, importando de `../../src/lib/epic`:

```ts
test("epicDate lee el día de Epic, con los meses en español", () => {
  expect(epicDate("Desbloqueado: 20 ene 2026")).toBe("2026-01-20T12:00:00.000Z");
  expect(epicDate("Desbloqueado: 3 sept. 2025")).toBe("2025-09-03T12:00:00.000Z");
  expect(epicDate("Desbloqueado: 3 sep 2025")).toBe("2025-09-03T12:00:00.000Z");
  expect(epicDate(null)).toBeNull();
  expect(epicDate("Desbloqueado: mañana")).toBeNull();
});
test("epicPercent y epicXp sacan el número con punto o con coma", () => {
  expect(epicPercent("Desbloqueado por el 0.4 % de los jugadores")).toBe(0.4);
  expect(epicPercent("Desbloqueado por el 0,4 % de los jugadores")).toBe(0.4);
  expect(epicPercent(null)).toBeNull();
  expect(epicXp("30 de EXP")).toBe(30);
  expect(epicXp(null)).toBeNull();
});
test("parseEpicPaste arma los logros y rechaza lo que no es del marcador", () => {
  const raw = JSON.stringify({ ludoteca: "logros-epic", v: 1, juego: "Trine Enchanted Edition", total: 33, logros: [
    { nombre: "Tower Master", descripcion: "Collect all experience in Tower of Sarek", imagen: "https://shared-static-prod.epicgames.com/epic-achievements/a.png", exp: "30 de EXP", rareza: "Desbloqueado por el 1 % de los jugadores", desbloqueado: "Desbloqueado: 20 ene 2026" },
    { nombre: "Treasure Hunter", descripcion: null, imagen: null, exp: "80 de EXP", rareza: null, desbloqueado: null },
  ] });
  const p = parseEpicPaste(raw)!;
  expect(p.game).toBe("Trine Enchanted Edition");
  expect(p.total).toBe(33);
  expect(p.items[0]).toEqual({ api: "epic-tower master", name: "Tower Master", description: "Collect all experience in Tower of Sarek", hidden: false, percent: 1, unlockedAt: "2026-01-20T12:00:00.000Z", icon: "https://shared-static-prod.epicgames.com/epic-achievements/a.png", xp: 30 });
  expect(p.items[1]).toMatchObject({ description: null, icon: null, percent: null, unlockedAt: null, xp: 80 });
  expect(parseEpicPaste("Primeros pasos\nludoteca {")).toBeNull();
  expect(parseEpicPaste('{"ludoteca":"otra","logros":[]}')).toBeNull();
  expect(parseEpicPaste(`  ${raw}\n`)).not.toBeNull(); // con espacios alrededor
});
test("mergeEpic pone al día por nombre, añade los nuevos y no desmarca ni borra los tuyos", () => {
  const mine = [
    { ...manualAchievement("tower master"), api: "mano-1", unlockedAt: "2026-01-01T10:00:00.000Z", undated: true },
    { ...manualAchievement("Mi logro"), api: "mano-2" },
  ];
  const epic = parseEpicPaste(/* el raw de arriba, con Tower Master sin desbloquear */)!.items;
  const merged = mergeEpic(mine, epic);
  expect(merged.map((a) => a.name)).toEqual(["Tower Master", "Mi logro", "Treasure Hunter"]);
  expect(merged[0]).toMatchObject({ api: "mano-1", xp: 30, percent: 1, unlockedAt: "2026-01-01T10:00:00.000Z", undated: true });
  expect(mergeEpic(merged, epic)).toHaveLength(3); // pegar dos veces no duplica
});
test("xpTotals suma lo conseguido y el total, y es null si no hay XP", () => {
  // dos con xp 30 (conseguido) y 80 (no) → { got: 30, total: 110 }; con manualAchievement sin xp → null
});
```

Hay que completar los dos comentarios con datos de verdad: `raw` con `desbloqueado: null` en Tower Master, y los items de
`xpTotals`.

- [ ] **Step 2: Run** `npx playwright test tests/e2e/epic.spec.ts --project=escritorio --reporter=line`.
  Expected: falla, porque no se resuelve el módulo `src/lib/epic`.

- [ ] **Step 3: Implement** `src/lib/epic.ts` y el campo `xp`.
  - Validar lo pegado con un esquema zod: `ludoteca: z.literal("logros-epic")`, `logros` array de 1 a 5000, y los campos en
    bruto `string | null` con longitudes como las de `achievementSchema`. Si `JSON.parse` falla o el esquema no valida,
    devuelve `null`.
  - `api` = `"epic-" + nombre.trim().toLowerCase().replace(/\s+/g, " ")`.
  - En `mergeEpic`, el cruce usa esa misma clave sobre `name`. Si el logro existe, se queda con `{...entrante, api: existente.api}`.
    Si el entrante no está desbloqueado y el existente sí, se conservan `unlockedAt` y `undated` del existente.
  - El orden es el de los existentes y, al final, los nuevos en el orden de Epic.
  - `epicDate` usa un mapa `{ene:0,feb:1,mar:2,abr:3,may:4,jun:5,jul:6,ago:7,sep:8,sept:8,oct:9,nov:10,dic:11}` y la regex
    `/(\d{1,2})\s+([a-zñ]+)\.?\s+(\d{4})/i`.

- [ ] **Step 4: Run** lo mismo. Expected: pasan las 5 pruebas. Además, `npm run typecheck` sin errores.

- [ ] **Step 5: Commit**: `git add src/lib/model.ts src/lib/epic.ts tests/e2e/epic.spec.ts`, mensaje
  «Logros de Epic: leer lo copiado por el marcador y cruzarlo por nombre».

### Task 2: El marcador

**Files:**
- Create: `src/lib/epic-bookmarklet.ts`
- Create: `tests/e2e/fixtures/epic-logros.html` (imita la página de Epic)
- Test: `tests/e2e/epic.spec.ts`

**Interfaces:**
- Consumes: el formato JSON de Global Constraints. `parseEpicPaste` de Task 1 se usa para comprobar el resultado.
- Produces:
  - `EPIC_BOOKMARKLET_SOURCE: string`: una expresión `(() => { … })()` sin dependencias;
  - `EPIC_BOOKMARKLET_HREF: string` = `"javascript:" + encodeURIComponent(EPIC_BOOKMARKLET_SOURCE)`.

- [ ] **Step 1: Write the fixture.**
  - En la cabecera, un `<h1>Trine Enchanted Edition</h1>` y el texto «16/33 logros».
  - Tres tarjetas. Cada una es un `div` con un `img` (src en shared-static-prod.epicgames.com/epic-achievements/…) y, dentro,
    `strong`, `[data-testid="achievement-description"] > p[data-testid="description"]`, un span «Desbloqueado: 20 ene 2026»
    (solo en las conseguidas), un span «30 de EXP», `[data-testid="icon"]` y `[data-testid="rarity-message"]`.
  - Tarjetas: Tower Master (conseguido 20 ene 2026, 30 EXP, 1 %), Hallways Master (12 ene 2026, 25 EXP, 4 %) y «Undead have
    rights, too!» (sin conseguir, 20 EXP, 0.3 %, **sin descripción ni imagen**).
  - Clases con hash de mentira (`css-pd5zqt`), para que no sirvan de asidero.

- [ ] **Step 2: Write the failing tests.**
  - Helper `runBookmarklet(page, html)`:
    1. `page.setContent(html)`;
    2. `page.evaluate` que sustituye `navigator.clipboard.writeText` por uno que guarda el texto en `window.__copied` y
       `window.alert` por uno que guarda el mensaje en `window.__alert`;
    3. `page.evaluate(EPIC_BOOKMARKLET_SOURCE)`;
    4. devuelve `{ copied, alert }`.
  - `test("el marcador copia los logros de la página de Epic")`:
    - `parseEpicPaste(copied)` da `game === "Trine Enchanted Edition"`, `total === 33` y 3 items;
    - el primero, con `unlockedAt` 2026-01-20 y `xp` 30; el tercero, con `description` e `icon` null;
    - `alert` es «Solo veo 3 de 33: baja hasta el final y vuelve a pulsar.»
  - `test("el marcador avisa si no hay logros")`: con `<p>Hola</p>`, `alert` es «Aquí no veo logros. Abre los logros de un
    juego en Epic.» y no copia nada.
  - `test("con todos a la vista, el marcador lo confirma")`: la misma página con «3/3 logros» da «Copiados 3 logros de
    «Trine Enchanted Edition». Pégalos en su ficha de la Ludoteca.»
  - El aviso de «Solo veo» sale **además** de copiar: copia lo que ve y avisa.

- [ ] **Step 3: Run** `npx playwright test tests/e2e/epic.spec.ts --project=escritorio --reporter=line`. Expected: los 3
  nuevos fallan porque no se resuelve `src/lib/epic-bookmarklet`.

- [ ] **Step 4: Implement** `EPIC_BOOKMARKLET_SOURCE`.
  - Para encontrar las tarjetas, se parte de cada `[data-testid="rarity-message"]`, o de `[data-testid="achievement-description"]`
    si no hay rareza (deduplicar). Desde ahí se sube por los antepasados mientras el siguiente contenga **un solo** `strong`.
    Esa es la tarjeta.
  - Dentro de la tarjeta:
    - `strong` → nombre;
    - `[data-testid="description"]` → descripción;
    - el primer elemento hoja cuyo texto empiece por «Desbloqueado:» y no sea el de rareza → `desbloqueado`;
    - la hoja con `/\d+\s*de\s*EXP/i` → `exp`;
    - `img` cuyo `src` contenga `epic-achievements` → `imagen`.
  - Juego: `h1` o, si no hay, `document.title`. Total: `/(\d+)\s*\/\s*(\d+)\s+logros/` sobre `document.body.innerText`.
  - Para copiar: `navigator.clipboard.writeText(json).then(aviso, fallback)`. El fallback prueba con textarea y
    `execCommand("copy")`; si devuelve false, usa `prompt("Copia esto y pégalo en la Ludoteca:", json)`.

- [ ] **Step 5: Run** lo mismo. Expected: pasan los 8.

- [ ] **Step 6: Commit** «Logros de Epic: el marcador que los copia de su web».

### Task 3: Pegar lo de Epic en «Pegar una lista»

**Files:**
- Modify: `src/app/juego/[id]/ManualAchievements.tsx:321-381` (PasteList)
- Modify: `src/app/juego/[id]/achievements.module.css` (recuadro `.epicFound`)
- Test: `tests/e2e/epic.spec.ts`

**Interfaces:**
- Consumes: `parseEpicPaste`, `mergeEpic` (Task 1) y `normalizeTitle` de `src/lib/model.ts`.

- [ ] **Step 1: Write the failing tests.** Copia el patrón de `seed` y `openApp` de `logros.spec.ts:687`, con un juego
  «Trine Enchanted Edition» de PC.
  - `test("pegar lo del marcador de Epic añade los logros con su XP y su fecha")`:
    - fill con el JSON de 3 logros;
    - el diálogo contiene «Desde Epic · Trine Enchanted Edition» y «3 logros · 2 conseguidos · 55 / 75 EXP»;
    - `getByLabel(/Ya los tengo todos/)` tiene `toHaveCount(0)`;
    - clic en «Añadir 3»;
    - toast «3 logros de Epic en Trine Enchanted Edition»;
    - el panel contiene «2 de 3».
  - `test("volver a pegar lo de Epic pone al día sin duplicar y respeta lo apuntado a mano")`:
    - siembra un registro a mano con «Tower Master» (sin conseguir) y «Mi logro»;
    - al pegar, el botón dice «Añadir 3» (cuenta los de Epic);
    - después hay 4 logros, «Tower Master» una sola vez y «Mi logro» sigue.
  - `test("si lo copiado es de otro juego, avisa pero deja añadirlos")`: con juego «Hades», el diálogo contiene «Lo copiado
    es de «Trine Enchanted Edition», no de «Hades».» y el botón «Añadir 3» está habilitado.

- [ ] **Step 2: Run** los tests de `epic.spec.ts`. Expected: los 3 nuevos fallan (no aparece «Desde Epic»).

- [ ] **Step 3: Implement** en PasteList: `const epic = useMemo(() => parseEpicPaste(text), [text])`.
  - Con `epic`:
    - el hint pasa a ser el recuadro con las dos líneas y la nota;
    - se oculta la casilla;
    - el botón dice `Añadir ${epic.items.length}`;
    - `submit` guarda `mergeEpic(items, epic.items)` con el toast de Global Constraints y «Deshacer».
  - El aviso de juego distinto sale solo si `epic.game` no está vacío y `normalizeTitle(epic.game) !== normalizeTitle(game.title)`.
  - El conteo del resumen sale de `epic.items`; el XP, de `xpTotals(epic.items)`, y solo se muestra si no es null.

- [ ] **Step 4: Run** lo mismo, más `tests/e2e/logros.spec.ts -g "Pegar una lista"`. Expected: todo pasa.

- [ ] **Step 5: Commit** «Logros de Epic: «Pegar una lista» reconoce lo del marcador».

### Task 4: El XP en la tarjeta y el total en la vitrina (opción B)

**Files:**
- Modify: `src/components/ui/AchievementCard.tsx`, `src/components/ui/achievement-card.module.css`
- Modify: `src/app/juego/[id]/AchievementsPanel.tsx` (Showcase, junto a `resumen-trofeos`; y la vitrina a mano, si no usa
  Showcase)
- Modify: `src/app/globals.css` (`--epic-xp`, junto a `--trophy-*`)
- Test: `tests/e2e/epic.spec.ts`

**Interfaces:**
- Consumes: `Achievement.xp` y `xpTotals` (Task 1).

- [ ] **Step 1: Write the failing tests.**
  - `test("las tarjetas de Epic llevan el XP junto a la fecha y la vitrina el total")`:
    - siembra el registro a mano ya fusionado (3 logros de Task 3);
    - la tarjeta de «Tower Master» contiene «30 EXP» y la fecha `formatDate("2026-01-20T12:00:00.000Z")`, y su pegatina es
      exactamente «Rarísimo · 1 %», sin EXP;
    - la de «Undead have rights, too!» contiene «20 EXP»;
    - el panel contiene «55 / 75 EXP».
  - `test("sin XP no aparece ningún EXP")`: con un registro a mano sin `xp`, el panel tiene `getByText(/EXP/)` con
    `toHaveCount(0)`.

- [ ] **Step 2: Run.** Expected: los 2 nuevos fallan (falta «30 EXP»).

- [ ] **Step 3: Implement.**
  - En AchievementCard, si `item.xp != null` y la tarjeta no está oculta, `<span className={styles.xp}>{formatNumber(item.xp)} EXP</span>`
    va dentro de la línea `meta`. La línea se pinta si hay `meta` o `xp`, con `display:flex; justify-content:space-between`
    y el XP a la derecha (`margin-left:auto`), en color `var(--epic-xp)`.
  - `--epic-xp: #e8a35c`.
  - En la vitrina, `<p data-testid="resumen-exp" className={\`${styles.summary} num\`}>{got} / {total} EXP</p>`, con
    `formatNumber`, cuando `xpTotals(rec.items)` no es null.

- [ ] **Step 4: Run** `epic.spec.ts` + `trofeos.spec.ts` + `logros.spec.ts`. Expected: todo pasa.

- [ ] **Step 5: Commit** «Logros de Epic: el XP junto a la fecha y el total en la vitrina».

### Task 5: Ajustes → Traer juegos: el marcador para arrastrar

**Files:**
- Create: `src/app/ajustes/EpicBookmarklet.tsx`
- Modify: `src/app/ajustes/SettingsView.tsx:191-210` (debajo de `<CompleteTypes />`)
- Modify: `src/app/ajustes/settings.module.css`
- Test: `tests/e2e/epic.spec.ts`

**Interfaces:**
- Consumes: `EPIC_BOOKMARKLET_HREF` (Task 2).

- [ ] **Step 1: Write the failing test** `test("Ajustes ofrece el marcador de Epic para arrastrar")`:
  - `openAjustes(page, "traer")`;
  - la región o el título «Logros de Epic» está visible;
  - `getByRole("link", { name: "Copiar para la Ludoteca" })` tiene un `href` que empieza por `javascript:`;
  - al hacer clic, sigue en `/ajustes` y aparece «Arrástralo a la barra de marcadores; se usa en la web de Epic».

- [ ] **Step 2: Run.** Expected: falla porque no hay «Logros de Epic».

- [ ] **Step 3: Implement** `EpicBookmarklet`:
  - un `<section aria-labelledby>` con `<h3>Logros de Epic</h3>`, el texto, el `<ol>` de tres pasos de la spec y un `<a>`
    con clase de botón amarillo (`btn btn-ink`) y un trofeo de lucide;
  - el `href` se pone en `useEffect` con `ref.current.setAttribute("href", EPIC_BOOKMARKLET_HREF)`, porque React bloquea
    `javascript:`;
  - `onClick={e => { e.preventDefault(); setHint(true) }}` muestra la nota, en un `aria-live="polite"`.

- [ ] **Step 4: Run** `epic.spec.ts` + `ajustes.spec.ts`. Expected: todo pasa. Además, `npm run typecheck` y `npm run lint`
  limpios.

- [ ] **Step 5: Commit** «Logros de Epic: el marcador en Ajustes → Traer juegos».
