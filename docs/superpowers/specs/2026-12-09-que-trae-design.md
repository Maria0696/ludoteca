# En la ficha: «¿Qué trae?»

## Por qué

La pregunta «¿Tienes también algo de esto?» (#204) solo sale al añadir un juego. Los juegos que ya están en la
biblioteca se quedan sin ella. La usuaria quiere poder preguntarlo después, juego a juego, cuando le apetezca, sin que
nada cambie solo.

## Qué se hace

Un botón **«¿Qué trae?»** en la ficha que busca en IGDB lo que trae el juego y abre la misma lista del cofre para marcar
lo que tengas. Maqueta elegida: opción A (`.superpowers/brainstorm/…/que-trae.html`).

- **Dónde:** en la cabecera de la ventana «Contenido descargable», al lado del título, con el estilo punteado de
  «Traer de IGDB». En una colección (tipo `bundle`, o con juegos dentro) va en la ventana «Incluye».
  - Si aún no hay nada dentro, la ventana sale igualmente, pequeña: título, «Ninguno apuntado. Mira en IGDB qué tiene y
    marca lo que tengas.» y el botón.
  - En el móvil esas ventanas empiezan plegadas: el botón se ve también plegada (mi decisión: si no, nadie lo encuentra).
- **Cuándo sale:** solo en juegos con `igdbId` que no son DLC, expansión, pack ni actualización.
- **Al pulsarlo:** el botón dice «Buscando…» y se apaga; al llegar la respuesta se abre una hoja (diálogo normal, como
  la de Deseos) titulada «¿Qué trae «Título»?».
  - **Con algo que añadir:** la lista de #204 (`ContentsPicker` con `inSheet`), con las mismas reglas: grupos, packs
    plegados, marcado por defecto, «Ya lo tienes», «En tus deseos» y lo que se guarda en cada caso.
  - **Varias copias:** encima de la lista, «Entra en» con una casilla por copia (plataforma · formato); de entrada, la
    copia que está elegida en el inventario. Con una sola copia no sale, y el texto dice «entra en PS4 · Físico».
  - **«Añadir N»:** añade, cierra la hoja y avisa con «Deshacer» (el aviso normal, ya sin diálogo encima).
  - **«No tengo ninguno»:** cierra.
- **Sin nada que añadir** (aquí lo pides tú, así que lo dice; en el cofre se calla):
  - IGDB no trae nada: «IGDB no tiene nada más de este juego.»
  - Todo lo que trae ya lo tienes: «Ya tienes todo lo que trae según IGDB.»
  - IGDB falla o no responde: «IGDB no responde ahora; prueba en un rato.»
  - En los tres, la hoja con el mensaje y «Cerrar».

## Enfoques

- **A (elegido):** en la ventana del contenido, donde se mira lo que trae un juego.
- **B:** en «Más datos», con las otras acciones. Más escondido; descartado por la usuaria.

## Lo que queda al constructor

- Distinguir «nada» de «falla» exige que la búsqueda en el cliente diga por qué no trae nada (hoy `fetchContents`
  devuelve `null` en los dos casos). El plazo de 4 s del cofre aquí puede ser más largo, porque lo pides tú.
- La API y lo que se guarda no cambian.

## No

- No se recorre la biblioteca ni se añade nada sin que la usuaria lo marque.
- No cambia el cofre ni Deseos.
