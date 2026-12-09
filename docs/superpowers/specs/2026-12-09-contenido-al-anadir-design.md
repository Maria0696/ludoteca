# Al añadir un juego: «¿Tienes también algo de esto?»

## Por qué

Hoy, al añadir un juego, entra solo él. Lo que trae (los juegos de una colección, el DLC de un juego) hay que apuntarlo
después a mano, juego a juego, o desde Sagas con «Lo tengo en una colección», que solo sirve para juegos de una saga. Con
#202 y #203 la Biblioteca ya mete el DLC y los juegos de una colección dentro de su tarjeta; lo que falta es que entren
sin trabajo. La usuaria quiere que, al añadir cualquier juego, la app busque qué DLC o juegos contiene y se los proponga.

## Objetivos

- Al añadir un juego elegido de IGDB, la app pregunta a IGDB qué trae y, si trae algo, lo propone en una lista para
  marcar.
- Lo marcado entra en la biblioteca de forma que la Biblioteca lo meta dentro de su tarjeta (#202, #203).
- Si IGDB no encuentra nada, nada cambia: ni un paso más.

**No objetivos.** Buscar el contenido de juegos que ya tienes (un botón «Buscar su contenido» en la ficha, más adelante).
La importación de Steam (serían cientos de preguntas). Un juego escrito a mano sin elegirlo de IGDB (no hay qué buscar).

**Anti-objetivos.** Que se cuele un DLC que no tienes (por eso el DLC de un juego normal sale desmarcado). Que añadir un
juego sin contenido se vuelva más lento o tenga un paso más. Duplicar lo que ya tienes.

## Enfoques

- **A. La lista ocupa el lado del formulario.** Elegida (maqueta en el navegador). Al abrirse el cofre de «Añadir juego»,
  el formulario de la derecha, que ya no sirve, se cambia por la lista; el premio sigue a la izquierda.
- B. La lista bajo el premio, en la escena del cofre. Descartada: más apretada y deja el formulario apagado sin uso.
- (Antes de la maqueta.) Preguntar solo por colecciones y ediciones, no por el DLC de un juego normal. Descartado por la
  usuaria: quiere que pregunte siempre.

## Diseño

### Qué se busca (según lo que añades)

| Lo que añades (tipo en IGDB) | Qué se propone | Sale marcado |
|---|---|---|
| Colección (`bundle`) | Lo que trae (si trae otra colección, lo de esa): juegos, DLC y packs | Juegos y DLC sí; packs no |
| Edición (`edition`, GOTY, Gold, Complete…) | El DLC del juego del que es edición | No |
| Cualquier otro juego (`main`, remaster, port…) | Su DLC | No |
| DLC, expansión, pack | Nada | — |

«Su DLC» son los juegos de IGDB cuyo juego padre (`parent_game`) es ese, de tipo DLC, expansión o pack. Se agrupan en
**«Historias y expansiones»** (DLC y expansiones, por fecha de salida) y los **packs** (trajes, mapas), plegados al final
en «▸ N packs más (trajes, mapas)». En una colección, primero **«Juegos que trae»**, luego «Historias y expansiones» si
trae DLC, y los packs plegados.

### Qué se ve

Al abrirse el cofre («¡Has conseguido …!»), si la búsqueda trae algo, el lado derecho cambia el formulario por:

- Título «¿Tienes también algo de esto?» y una línea: «Su contenido descargable, según IGDB. Marca lo que tengas: entra en
  PS4 · Digital, dentro de su juego.» (con una colección: «Los juegos que trae, según IGDB. Entran en PS4 · Físico, dentro
  de la colección.»).
- La lista con casillas, agrupada como arriba; en cada DLC, su tipo a la derecha («expansión», «DLC», «pack»). El nombre
  del DLC sin lo que repite su juego (`dlcName`).
- Lo que ya está en tu biblioteca (mismo `igdbId`) sale como «Ya lo tienes», sin casilla.
- Lo que está en tu lista de deseos (mismo `igdbId`) sale con «En tus deseos» al lado y se puede marcar; al añadirlo,
  su deseo se quita, como con «Ya lo tengo» (y «Deshacer» lo devuelve).
- Botones «Añadir N» (N = marcados; apagado con 0) y «No tengo ninguno».
- Mientras busca, el formulario sigue como hoy (apagado); si no encuentra nada o falla, se queda así. Nunca aparece un
  aviso de error: si IGDB falla, es como si no hubiera nada.
- Los botones del premio («Apuntar detalles», «Añadir otro», «Ver ficha») siguen funcionando: usarlos sin contestar la
  lista es como «No tengo ninguno».
- En el móvil, el cofre queda arriba, pequeño, y la lista debajo, en la misma pantalla con scroll.

### Qué se guarda

Cada uno marcado entra como juego nuevo, en estado Pendiente, con su ficha de IGDB (como `newGame` en Sagas), y una copia
en la misma plataforma y formato que el juego añadido:

- Lo de una colección (juegos, DLC y packs): copia «En un pack con» la colección (`priceKind: "pack"`, `bundleWith`: su
  título), sin `versionOf` al añadirlo. Así va dentro de ella (#203): los juegos, en «Incluye»; el DLC y los packs, en
  su «Contenido descargable».
- El DLC de un juego normal: copia sin pack (lo compraste aparte); su `versionOf` es el `igdbId` del juego, así que va
  dentro de él (#202).
- El DLC de una edición: copia «En un pack con» la edición; su `versionOf` es el del juego original, así que va con la
  edición (#202). Si también tienes el juego original, va dentro del original: es la regla de #202 (el juego de su
  `versionOf` gana) y no se cambia aquí.

Todo en una sola acción con «Deshacer» en un aviso: «2 DLC añadidos a Batman: Arkham Knight» / «3 juegos añadidos a
BioShock: The Collection». Tras añadir, la lista se cierra y vuelve el lado derecho del cofre, con el premio intacto.

### Dónde pregunta

- En «Añadir juego» (el cofre), al añadir un juego nuevo elegido de IGDB. No al añadir otra copia de un juego que ya
  tienes.
- En «Ya lo tengo» de Deseos, si el deseo tiene `igdbId` y pasa a ser un juego nuevo: tras «Pasar a la biblioteca», el
  mismo diálogo cambia su contenido por la lista, con los mismos botones. Si pasa a ser otra copia de un juego que ya
  tienes, no pregunta (como en el cofre).

## Decisiones mías (para revisar)

- Los nombres de los grupos («Historias y expansiones», «packs») y que los packs vayan plegados.
- Que lo que ya tienes salga como «Ya lo tienes» y no se toque (aunque no vaya dentro de nada).
- El DLC de un juego normal entra sin pack; el de una edición, «En un pack con» la edición.
- Que usar los botones del premio sin contestar cuente como «No tengo ninguno».
- En Deseos, la lista en el mismo diálogo de «Ya lo tengo», como segundo paso.
- No preguntar al añadir otra copia de un juego que ya tienes (tampoco desde Deseos).
- En una colección, los DLC salen marcados como sus juegos y los packs desmarcados (como «Lo tengo en una colección»); todo
  entra «En un pack con» la colección, sin `versionOf`.
- Lo que está en tus deseos se puede marcar y, al añadirlo, su deseo se quita.
- El DLC de una edición va dentro del juego original si también lo tienes (regla de #202, sin cambiarla).

## Para quien lo construya

- Ruta nueva junto a `/api/catalogo/colecciones` (p. ej. `/api/catalogo/contenido?id=`), con una función en
  `src/lib/igdb.ts` junto a `collectionsWith`: según `game_type`, juegos con `bundles = id` (y los de una colección
  anidada, como ya hace `collectionsWith`), o juegos con `parent_game = id` (o el `version_parent` si es una edición) y
  `game_type` de DLC, expansión o pack. Límite razonable (unos 60) para no traer cientos de packs.
- La lista, un componente propio que usen el cofre (`AddGameDialog`) y `ConvertDialog` de Deseos.
- Añadir en grupo con `actions.addGames` (como `InCollectionDialog`), que ya da «Deshacer».
- Tests e2e con IGDB simulado por `page.route`, como `coleccion.spec.ts`: colección (marcados), juego normal
  (desmarcados, packs plegados), «Ya lo tienes», «No tengo ninguno», sin contenido (sin cambios), y Deseos.
