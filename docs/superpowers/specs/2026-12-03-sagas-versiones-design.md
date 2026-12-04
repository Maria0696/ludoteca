# Sagas: cada juego una vez, con sus versiones dentro

Fecha: 03/12/2026 · Estado: aprobado (en «Juntar versiones», la forma B de la demo: un cuadro aparte)

## Por qué

Hay sagas, como Rayman, que tienen muchísimas versiones de cada juego: el original, el de GBA, el de DS, la edición Gold, la Forever, el HD… La propietaria se encuentra con dos problemas:

- **Crear la saga es infumable.** La búsqueda de IGDB devuelve cada versión como un juego más, y hay que ir eligiendo una a una.
- **No sabe si le faltan juegos.** En el mapa, cada versión sale como una parada propia, y «Buscar los que faltan» también enseña cada versión como si fuera un juego que falta. Con tanto ruido, no se fía del resultado.

Lo que ya hay:

- Cada juego tuyo y cada «no lo tienes» guarda `versionOf`: el número de IGDB de su original, o 0 si es una parada propia. Al abrir una saga, `useVersionLinks` rellena lo que falta con lo que dice IGDB (`version_parent`, `remakes`, `remasters`, `ports`, `expanded_games`). Lo que ya está decidido no se toca.
- El mapa ya agrupa cada versión dentro de su original (`groupStops`), y una parada cuenta como superada si lo está cualquiera de sus versiones.
- Para corregirlo a mano está el desplegable «Es versión de», que va juego a juego.
- En sagas antiguas, IGDB a menudo no relaciona las versiones, así que salen sueltas.

## Objetivos

1. En el mapa, **cada juego sale una vez**, con sus versiones plegadas dentro.
2. La app **junta sola lo que es seguro**: lo que dice IGDB y lo que tiene el mismo título más una palabra de edición (ver «La regla del título»).
3. Lo que la app no acierte se arregla **de golpe**: se marcan varias paradas, se elige la principal y se pulsa «Juntar».
4. **«Buscar los que faltan» cuenta juegos, no versiones.** Muestra una fila por juego con «+N versiones», y si tienes cualquier versión de un juego, ese juego ya no falta.
5. La búsqueda al crear una saga o al añadir un juego también **pliega las versiones**.

## Fuera del alcance

- Cambiar qué sagas propone «Traer sagas de IGDB».
- Corregir series de IGDB que estén mal hechas, por ejemplo Rabbids mezclado con Rayman.
- Cambios en la base de datos. `version_of` ya existe y basta.

## Lo que no debe pasar

- **Que la app junte dos juegos distintos.** Una versión mal juntada esconde un juego, y entonces el recuento de «los que faltan» vuelve a ser falso. Ante la duda, no se junta.
- **Que pise una decisión suya.** Lo que ella haya juntado o separado a mano no lo cambia nada automático.
- **Que cambie algo en Supabase.**

## Enfoques considerados

- **A. Solo reglas automáticas.** No le da trabajo, pero se equivoca sin remedio cómodo. Por ejemplo, «Rayman DS» y «Rayman 3D» son versiones de Rayman 2, y por el título irían a Rayman 1.
- **B. Solo juntar a mano, de golpe.** Siempre acierta, pero en sagas con mucho ruido sigue siendo mucho trabajo.
- **C. Reglas seguras más juntar a mano de golpe.** ← **Elegido por la propietaria.** Las reglas quitan la mayor parte del ruido, y el modo de juntar arregla el resto en un momento.

## Diseño

### La regla del título

Una función pura en `src/lib/sagas.ts`, por ejemplo `titleVersionOf(candidate, others)`, devuelve el original de un juego o null. Para que un juego B se considere versión de un juego A, se tienen que cumplir las tres condiciones:

- B se lanzó el mismo día que A o después. Si a alguno le falta la fecha, no se junta.
- Al quitar del título de B (normalizado con `normalizeTitle`) las **palabras de edición**, queda el título de A, o su título corto (la parte antes de «:» o « - »).
- B tiene al menos una palabra de edición, y todo lo que le sobra respecto a A son palabras de edición.

**Palabras de edición:** hd, remastered, remaster, gold, forever, classic, collector, collector's, edition, deluxe, definitive, complete, goty, «game of the year», «director's cut», anniversary, ultimate, enhanced, special, platinum.

Las **plataformas** (ds, 3d, 3ds, advance, gba, psp, mobile…) quedan fuera a propósito. Con ellas la regla se equivoca justo en los casos difíciles, como «Rayman 3D», que es Rayman 2. Esas versiones se juntan si IGDB las relaciona y, si no, a mano.

Si B encaja con varios A, se queda con el de título más largo. Así, «Rayman 2 HD» va a «Rayman 2» y no a «Rayman».

Ejemplos de lo que la regla junta y lo que no:
- «Rayman Gold» y «Rayman Forever» se juntan con «Rayman».
- «Rayman 2: The Great Escape HD» se junta con «Rayman 2: The Great Escape».
- «Rayman Origins», «Rayman 2» y «Rayman Advance» no se juntan con «Rayman».

### En el mapa

- **Al rellenar** (en `useVersionLinks`): cuando IGDB devuelve 0 para un juego sin decidir, se aplica la regla contra las demás paradas de la saga y se guarda el resultado en `versionOf`. Lo ya decidido no se vuelve a calcular, igual que ahora.
- **Lo que ya estaba rellenado** con 0 no se toca solo, porque 0 también puede ser un «Parada propia» que ella eligió a mano. Para eso está el modo de juntar.
- **Botón «Juntar versiones»** en el pie de la saga, junto a «Buscar los que faltan». Abre un modo de selección:
  - Arriba, las **sugerencias**: las paradas que la regla, o IGDB, juntaría y que ahora están sueltas. Cada una tiene una casilla, marcada de entrada, y un botón «Juntar las marcadas».
  - Debajo, **a mano**: cada parada lleva una casilla. Con dos o más marcadas, se elige cuál es la principal (por defecto, la más antigua) y se pulsa «Juntar». Las demás quedan con `versionOf` igual al número de IGDB de la principal.
  - Una parada sin número de IGDB no puede ser la principal, porque `versionOf` necesita ese número. Si es la única candidata, se avisa.
- **Separar** sigue siendo la opción «Parada propia» del desplegable que ya existe.
- Antes de construir esta pantalla, se le enseña una **demo jugable** para que la vea y la corrija.

### En «Buscar los que faltan»

- **Servidor** (`gamesOfSeries`): además de juegos principales, remakes y remasterizaciones, trae también ports (11) y versiones ampliadas (10), para poder plegarlos. A cada juego le añade `versionOf`, calculado con las relaciones de IGDB dentro de la propia serie, reutilizando la lógica de `originalsByIgdbIds`.
- **Cliente:** junta los resultados en grupos usando las relaciones de IGDB, la regla del título y lo que ya hay en la saga. Un grupo no falta si tienes cualquiera de sus juegos o si ya está en la saga.
- El título del cuadro cuenta **grupos**: «IGDB conoce 2 juegos que te faltan». Cada fila muestra el original con «+N versiones», y se puede desplegar para ver cuáles son.
- **Añadir** un grupo mete solo el original, como parada hueca. Si luego te compras una versión, la añades tú y se pliega dentro.

### En la búsqueda (Nueva saga y Añadir a la saga)

- `IgdbSearch` pliega los resultados con la regla del título. Muestra una fila por juego con «+N versiones», que se puede desplegar para elegir una versión concreta, por ejemplo la que tienes.
- **Propuesta mía:** en «Nueva saga», al escribir el nombre, un botón «Traer la serie de IGDB» que rellena la lista con un juego por grupo, todos marcados, y tú quitas lo que sobre. Reutiliza lo de «Buscar los que faltan». Si no lo quieres, se quita sin afectar al resto.

## Pruebas

- Unitarias de la regla del título: los ejemplos de arriba, el caso de varios candidatos y las fechas que faltan.
- Unitarias de cómo se agrupan y se cuentan los que faltan: si tienes una versión, el grupo no falta.
- E2E, con IGDB simulado:
  - Una saga de Rayman con Gold, Forever y HD sale plegada en el mapa.
  - «Juntar versiones» junta las sugeridas y las elegidas a mano.
  - «Buscar los que faltan» cuenta los grupos.
  - La búsqueda pliega los resultados.

## Decisiones tomadas por mí (para que las revise)

- Las plataformas no cuentan como palabras de edición. Prefiero que se quede algo sin juntar antes que juntar mal.
- Lo que ya estaba rellenado con 0 no se recalcula solo, para no pisar un «Parada propia» suyo. Se arregla con «Juntar versiones», que lo sugiere.
- Al añadir desde «Buscar los que faltan», entra solo el original, no todas sus versiones.
- Lo de «Traer la serie de IGDB» en «Nueva saga».
