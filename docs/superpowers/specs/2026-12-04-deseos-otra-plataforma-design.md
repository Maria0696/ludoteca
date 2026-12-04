# Deseos: añadir otra plataforma a un deseo (diseño corto)

## Por qué

Con el Laufey deseado en PS5, desearlo también en PC obliga a abrir «Añadir deseo» y rellenarlo todo de nuevo. Ella
quiere partir del deseo que ya tiene y elegir solo la plataforma nueva.

Cada plataforma es un deseo aparte (con su precio, su objetivo y sus notas); la lista los junta en una tarjeta por
título. Lo que más importa copiar es el enlace con IGDB: sin él, un deseo de PC no se enlaza solo con Steam
(`price-sync.ts` lo exige) y no recibe precios.

## Objetivos

- Desear un juego en otra plataforma eligiendo solo la plataforma (y, si quiere, el precio objetivo).

**No es objetivo:** elegir varias plataformas al crear un deseo; cambiar cómo se agrupan las tarjetas. **Sería un
fracaso** que el deseo nuevo salga en otra tarjeta, sin carátula o sin enlace con IGDB, o que se pueda duplicar una
plataforma ya deseada.

## Opciones consideradas

- **«+ Plataforma» en cada tarjeta (elegida):** parte del deseo que ya tienes; resuelve justo su caso.
- **Varias plataformas al crear el deseo:** no sirve cuando la plataforma nueva se decide después.

## Diseño

- Un botón **«+ Plataforma»** en cada tarjeta de deseo, junto al título; en una tarjeta con varias plataformas, una
  sola vez, en su cabecera.
- Abre un cuadro **«Otra plataforma para «Título»»** con:
  - **Plataforma** (obligatoria): la misma lista que en «Añadir deseo», con las ya deseadas de ese juego desactivadas;
    «Otra…» deja escribirla, y si coincide con una ya deseada lo dice («Ya lo deseas en PS5.»).
  - **Precio objetivo (€)** (opcional).
- Al guardar, un deseo nuevo que copia del de la tarjeta: **título, carátula, enlace con IGDB, géneros y prioridad**.
  No copia notas, precios ni enlaces de tienda (eShop, Steam, IsThereAnyDeal), que son de cada plataforma. Aviso:
  «Laufey: añadido para PC».

## Decisiones mías (para revisar)

- El título que se copia es el que se muestra en la tarjeta (el más corto del grupo), y la prioridad, la del primer
  deseo del grupo en su orden.
- Si la tarjeta es de «Cualquier plataforma», el botón también sale: añade una plataforma concreta al lado.
