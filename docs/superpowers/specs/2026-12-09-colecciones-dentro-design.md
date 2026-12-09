# Biblioteca: los juegos de una colección van dentro de la colección

## Por qué

Al marcar en Sagas «Lo tengo en una colección», cada juego de la colección entra en la biblioteca con su propia copia
(«En un pack con» la colección). Si la colección también está en la biblioteca, se ve dos veces: las colecciones de
Kingdom Hearts y, sueltos, sus 8 juegos, cada uno con «PC · Digital» y «Nueva partida». Las horas y el estado están en la
colección (236 h en «Kingdom Hearts HD 1.5 + 2.5 Remix»), así que los sueltos estorban.

## Enfoques

- **A. La colección se queda y sus juegos van dentro, como los DLC (#202).** Elegido: no se pierde lo apuntado en la
  colección y es el mismo patrón que ya tienen los DLC.
- B. Los juegos se quedan y la colección se esconde. Descartado: habría que repartir horas y estado de la colección.

## Diseño

**Qué va dentro.** Un juego tuyo va dentro de otro juego tuyo (la colección) cuando todas sus copias son «En un pack
con» y el texto del pack es el título de ese juego (sin distinguir mayúsculas ni espacios de más). Con una copia
comprada aparte (no de pack), sigue suelto. Si el pack no es un juego tuyo («Star Wars Collection», «Batman: Arkham
Collection»), sigue suelto: no hay tarjeta donde meterlo. Sin cadenas: la colección que va dentro de otra no recibe
juegos (Kingdom Hearts III + Re Mind viene en «Kingdom Hearts», que no tienes, así que sigue con su tarjeta y sus
juegos).

**Los DLC siguen su regla** (su `versionOf`). Un DLC sin juego por `versionOf` que venga en un pack tuyo va también dentro
de ese pack, en su lista de DLC.

**Biblioteca.**
- Los juegos de dentro no tienen tarjeta ni fila propia, y no cuentan como títulos ni sus copias como copias.
- En la carátula de la colección, una marca «+4 juegos», junto a «+N DLC» si también tiene DLC (la misma marca que el
  DLC). En la tabla, en la línea pequeña bajo el título: «Rol, Acción · +4 juegos».
- Buscar uno de dentro («Re:Chain») encuentra su colección.
- Los filtros miran la colección (su estado, sus plataformas), como con el DLC.

**Ficha de la colección.** Un panel «Incluye», como «Contenido descargable»: «4 juegos · 1 superado» y la lista, cada uno
con su nombre (lleva a su ficha) y su estado, que se cambia desde ahí. Va antes de «Contenido descargable».

**Ficha de un juego de dentro.** Junto a la saga, un enlace «En «Kingdom Hearts HD 1.5 + 2.5 Remix»» que vuelve a la
colección, como «DLC de «…»».

**El resto no cambia.** En Sagas siguen siendo juegos tuyos; Inicio, ¿A qué juego?, Logros y Estadísticas los siguen
viendo como juegos (se pueden jugar uno a uno).

## Decisiones mías (para revisar)

- El texto de la marca: «+4 juegos» («+1 juego» con uno).
- El nombre del panel: «Incluye».
- El nombre de cada juego en la lista, entero (los de Kingdom Hearts no repiten el título de la colección, así que no se
  recorta como en los DLC).
- Si se borra la colección, sus juegos vuelven a salir sueltos (sus copias siguen siendo suyas).

## Para quien lo construya

- La regla, en `src/lib/` junto a `dlc.ts` (p. ej. `collections.ts`): de juegos y copias, el anfitrión de cada juego y
  los juegos de cada anfitrión. `buildEntries` añade `included: Game[]` a cada entrada y quita los de dentro.
- Tests e2e en `coleccion.spec.ts`, al lado de los del DLC.
