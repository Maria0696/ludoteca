# Logros de Epic con un marcador

## Por qué

Los logros de Epic Games no se pueden pedir desde el servidor: Cloudflare bloquea la tienda, y no se va a intentar saltar esa
protección. Pero la página de logros de Epic, abierta en el navegador de María con su sesión, sí tiene todo: imagen, nombre,
descripción, % de jugadores, XP y el día en que lo consiguió. Un marcador (bookmarklet) lee esa página y lo copia; ella lo
pega en la ficha del juego. El objetivo es no tener que apuntarlos a mano.

## Enfoques

- **A. Marcador + «Pegar una lista» (elegido).** Un botón en Ajustes se arrastra una vez a la barra de marcadores. En Epic se
  pulsa, copia los datos y se pegan en la ficha. Cuesta un clic y un pegado por juego, y no hace falta nada en el servidor.
- B. Pedírselo a Epic desde el servidor: descartado, porque Cloudflare lo bloquea (403).
- C. Copiar y pegar el texto de la página tal cual: es frágil (el texto mezcla cabeceras, menús y totales) y pierde las imágenes.

## Qué se construye

1. **El marcador** (`src/lib/epic-bookmarklet.ts`: el código fuente y el `javascript:` ya armado).
   - En la página de logros de un juego en store.epicgames.com, recorre las tarjetas:
     - `strong`: el nombre;
     - `[data-testid="description"]`: la descripción;
     - el texto que empieza por «Desbloqueado:»;
     - el texto «N de EXP»;
     - `[data-testid="rarity-message"]`: el %;
     - la imagen de shared-static-prod.epicgames.com dentro de la tarjeta.
   - No usa clases como `css-pd5zqt`: cambian solas.
   - Saca los textos en bruto y la app los interpreta. Así, si Epic cambia una frase, se arregla en la app sin reinstalar el
     marcador.
   - Copia un JSON `{"ludoteca":"logros-epic","v":1,"juego":"…","total":33,"logros":[{"nombre","descripcion","imagen","exp","rareza","desbloqueado"}]}`
     al portapapeles. Si `navigator.clipboard` falla, prueba con un textarea + `execCommand("copy")`; si eso también falla,
     abre un `prompt()` con el texto seleccionado.
   - Avisa con `alert`: «Copiados 33 logros de «Trine Enchanted Edition». Pégalos en su ficha de la Ludoteca.»
   - Si no encuentra ninguno: «Aquí no veo logros. Abre los logros de un juego en Epic.»
   - Si encuentra menos de los que dice la cabecera («16/33 logros»): «Solo veo 20 de 33: baja hasta el final y vuelve a
     pulsar.»
2. **Interpretar lo pegado** (`src/lib/epic.ts`, lógica pura):
   - `parseEpicPaste(text)` devuelve los logros o `null` si el texto no es del marcador.
   - Fecha: «Desbloqueado: 20 ene 2026» se guarda como `2026-01-20T12:00:00.000Z`. Las abreviaturas de los meses van en
     español; con «sept» y «sep» valen las dos.
   - Rareza: «Desbloqueado por el 0.4 % de los jugadores» → `0.4`. El decimal puede venir con punto o con coma.
   - XP: «30 de EXP» → `30`.
   - Con cada logro se arma un `Achievement` con `api: "epic-<nombre normalizado>"`, `hidden: false`, `icon` (el enlace de la
     imagen) y el campo nuevo `xp`.
3. **Modelo:** en `achievementSchema` va el campo nuevo `xp: z.number().int().min(0).max(100000).optional()`, explicado como
   «Los puntos de experiencia del logro, en los de Epic». No hace falta migración, porque `items` es jsonb.
4. **«Pegar una lista»** (PasteList, ManualAchievements.tsx):
   - Si lo pegado es del marcador, en vez de «Entran N» se ve un recuadro «Desde Epic · <juego>» con «33 logros · 16
     conseguidos · 465 / 1000 EXP».
   - Debajo: «Con su imagen, descripción, %, XP y el día en que lo conseguiste. Los que ya tengas con el mismo nombre se ponen
     al día; los demás se añaden.»
   - La casilla «Ya los tengo todos» se oculta.
   - Botón «Añadir 33».
   - Si el juego copiado no es el de la ficha (comparado con el título normalizado, como en el resto de la app), se avisa: «Lo
     copiado es de «X», no de «Y».». Aun así deja añadirlos.
   - Al añadir, se cruzan por nombre (sin mayúsculas ni espacios de más):
     - un logro que ya existe se pone al día con descripción, imagen, %, XP y fecha, y conserva su `api`. Si Epic no lo da por
       conseguido y ella lo tenía marcado, se queda marcado;
     - los nuevos se añaden;
     - los que ya había y no vienen en lo pegado no se tocan.
   - El aviso dice «33 logros de Epic en Trine» y tiene «Deshacer».
   - Desde que un logro viene de Epic queda unido a él por su `api` (`epic-<nombre>`). Si le cambias el nombre (para
     traducirlo, porque muchos estudios no los traducen), al volver a pegar se reconoce por el `api`, se quedan tu nombre y
     tu descripción, y se ponen al día la imagen, el %, el XP y la fecha.
   - Sigue siendo un registro a mano: no se añade `epicId` ni sincronización.
5. **Tarjeta (opción B de la maqueta):**
   - La pegatina no cambia.
   - Si el logro tiene `xp`, en la línea de la fecha aparece «30 EXP» a la derecha, en un color propio (`--epic-xp`, naranja
     tostado como en la maqueta). Si no lo ha conseguido, el XP sale solo, sin fecha.
   - En la vitrina, bajo el resumen, aparece «465 / 1000 EXP» (lo conseguido / el total) si algún logro tiene XP.
6. **Ajustes → Traer juegos:** un bloque «Logros de Epic» con:
   - el texto «Epic no deja que la Ludoteca los pida, pero tú puedes copiarlos desde su web con este botón:»;
   - los tres pasos de la maqueta;
   - el botón amarillo «Copiar para la Ludoteca», que es el enlace `javascript:`.
   React bloquea `href="javascript:…"`, así que el enlace se pone con `setAttribute` en un efecto. Pulsarlo en la Ludoteca no
   hace nada (`preventDefault`) y muestra la nota «Arrástralo a la barra de marcadores; se usa en la web de Epic».

## No se hace

- Nada en el servidor, ni peticiones a Epic desde la app.
- No se mira solo cada día, a diferencia de Steam y PlayStation: hay que volver a pulsar el marcador.
- No se traducen los textos de los logros: vienen en el idioma que puso el estudio.
- No hay marcador para el móvil: la barra de marcadores es del navegador del ordenador.

## Pruebas

- Una página HTML de prueba que imita la de Epic, con 3 tarjetas: dos conseguidas y una sin conseguir. Sobre ella se ejecuta
  el código del marcador y se comprueba el JSON copiado.
- `parseEpicPaste`: fechas (con «sept»), % con punto y con coma, XP, y un texto que no es del marcador.
- En la ficha: pegar → el resumen → añadir → las tarjetas con «30 EXP» y la fecha. Volver a pegar actualiza y no duplica, y
  conserva un logro que se había añadido a mano.
- El aviso de juego distinto.
- Ajustes: el botón lleva un `href` que empieza por `javascript:`.

## Queda a juicio de quien lo construya

El tono exacto de `--epic-xp`, el texto de error del `prompt()` y cómo se esperan las imágenes que cargan tarde (se toma el
`src` que tenga la imagen, y si no tiene, `null`).
