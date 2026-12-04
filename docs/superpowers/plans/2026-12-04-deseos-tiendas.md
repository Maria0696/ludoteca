# Deseos: precios por tienda — Plan

**Goal:** En cada fila de plataforma con precios de 2+ tiendas, una línea con el último precio de cada tienda.
**Spec:** `docs/superpowers/specs/2026-12-04-deseos-tiendas-design.md`

### Task 1: Los precios por tienda, agrupados

**Files:** `src/lib/price-watch.ts`, `src/app/deseos/WishlistView.tsx`, `src/app/deseos/wishlist.module.css`; Test `tests/e2e/deseos.spec.ts`

- `export function storePrices(wish: WishItem, now: Date): { stores: string[]; amount: number; percent: number | null; date: string }[]`
  — último precio de cada tienda; del más barato al más caro (empate: por nombre); juntas las de mismo importe, descuento y fecha.
- [ ] Prueba pura que falla: Steam 19,99 y Epic 19,99 (4 dic), Ubisoft 24,99 (4 dic), un Steam anterior a 29,99 que no
  cuenta → `[{stores:["Epic Games","Steam"],amount:19.99,…},{stores:["Ubisoft"],amount:24.99,…}]`; una oferta vigente
  en Steam (regular 19,99, amount 15,99, until mañana) → su grupo con `percent: 20`.
- [ ] Prueba de interfaz que falla: deseo de PC con Steam 19,99, Epic 19,99, Ubisoft 24,99 → la fila contiene
  «Epic Games y Steam 19,99 € · Ubisoft 24,99 €»; un deseo con una sola tienda no tiene esa línea.
- [ ] Implementar; `deseos`, `movil`, `carcasa`, `ofertas` en verde; typecheck y eslint.
- [ ] Commit `Deseos: el precio de cada tienda, de un vistazo`.

### Task 2: La tira unida (sustituye la línea de texto de la Task 1)

- `storePrices(wish, now): { store: string; amount: number; percent: number | null; date: string }[]` — una entrada por
  tienda (sin juntar), de la más barata a la más cara, empate por nombre.
- [ ] Pruebas que fallan: la pura con una entrada por tienda; en la tarjeta, la fila de PC tiene casillas «Steam −20 %
  15,99 €», «Epic Games 19,99 €», «Ubisoft 19,99 €» en ese orden, y solo la de Steam marcada como la más barata
  (`data-best`); con las tres a 19,99 €, ninguna marcada; Switch, una casilla «Nintendo eShop».
- [ ] Ajustar `carcasa` (verdict y meta), `ofertas` («hasta el domingo 29» en la línea de al lado).
- [ ] Implementar; `deseos`, `movil`, `carcasa`, `ofertas`, `avisos`, `flujos` en verde; typecheck y eslint.
- [ ] Commit `Deseos: el precio de cada tienda, en una tira`.
