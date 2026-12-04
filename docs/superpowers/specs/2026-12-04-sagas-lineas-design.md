# Sagas: líneas más limpias en el mapa (diseño corto)

## Por qué

Con las plataformas (#141), cada parada del mapa de Sagas lleva año, tipo, plataformas y estado o «No lo tienes», y
cada versión repite lo mismo con tres botones. En sagas con muchas versiones (Rayman) se ve saturado: líneas que se
parten, botones que bajan a su propia fila y «No lo tienes» y el tipo repetidos.

De un vistazo, ella busca **qué le falta**, **en qué plataformas salió** y el **orden** (de lanzamiento o
cronológico). Lo demás puede pasar a segundo plano.

## Objetivos

- Que se lea de un vistazo qué falta, en qué plataformas y en qué orden.
- Que ninguna línea se parta ni deje botones sueltos en el ordenador.

**No es objetivo:** cambiar qué datos se guardan ni cómo se agrupan las versiones. **Sería un fracaso** que esconder
cosas obligue a abrir menús para saber qué te falta, o que en el móvil no se pueda quitar ni marcar nada.

## Opciones consideradas

- **A. Una línea por versión, con el año delante (elegida).** Los años en columna a la izquierda: el orden se lee
  bajando la vista. Mantiene a la vista todas las versiones que faltan.
- **B. Versiones plegadas («+7 versiones»).** El mapa más corto, pero esconde justo lo que ella busca (qué versiones
  faltan).
- **C. Una fila por plataforma.** Responde a «¿en qué consola?», pero necesita fechas por plataforma que no se guardan
  y pierde el orden de las versiones.

## Diseño

**Parada principal**
- Título; debajo, «año · tipo» y, si es tuyo, su estado (como ahora, con «▶ Siguiente»).
- Debajo, las plataformas como **etiquetas**: rellenas (color papel) las que tienes; con borde discontinuo las que no
  (en verde en los que no tienes; en el tono apagado en los tuyos).
- Fuera el texto «No lo tienes»: lo dicen el verde y la parada hueca. Para lectores de pantalla se mantiene oculto.

**Versiones** (una línea cada una, en rejilla de tres columnas)
- `año | título + etiquetas de plataforma | acciones`. El año, en el tono apagado y de ancho fijo, alineado.
- Sin tipo a la vista: está en «⋯» (donde ya se cambia) y al pasar el ratón por el título.
- Si es tuya, su estado tras las etiquetas.

**Botones**
- En cada parada y versión, un solo botón «⋯» que abre el panel de opciones de siempre, al que pasan «Añadir a
  deseos» / «Quitar de deseos» y «Quitar de la saga».
- El corazón relleno sigue a la vista si ya está en deseos (para ver de un vistazo qué tienes apuntado). En la parada
  principal de un juego que no tienes, el corazón hueco también queda a la vista, para añadirlo rápido.

## Decisiones mías (para revisar)

- Etiquetas: hasta 6 a la vista; con más, «+N» con la lista entera al pasar el ratón y para lectores de pantalla.
- Orden de las etiquetas: el actual (por familias; las desconocidas al final).
- En el móvil, la misma rejilla: el año sigue delante y las etiquetas bajan debajo del título si no caben.
- Las flechas y el asa para mover (en Cronología) no cambian.

## Lo que queda al que lo construya

Ajustar los estilos a los del mapa (`sagas.module.css`), y actualizar las pruebas de `sagas-a-mano.spec.ts` que buscan
los botones de deseos y quitar (ahora dentro de «⋯») y los textos de plataformas.
