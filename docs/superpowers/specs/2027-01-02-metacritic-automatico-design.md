# Nota de Metacritic automática

## Para qué
A muchos juegos les falta la nota de Metacritic porque hay que escribirla a mano: 182 de 741 juegos (sin contar los DLC) no la tienen. Metacritic no ofrece ninguna forma oficial de pedirle las notas, pero Steam sí da la nota de Metacritic de cada juego que vende.

## Lo que pidió María
- **Juegos de PC:** la nota es la de Steam, sin importar en qué tienda se comprara el juego (Steam, Epic, GOG…). «Al final PC es lo mismo que Steam.»
- **Consolas (PS5, Switch…):**
  - **A.** Si el juego también está en Steam, se usa su nota de PC, con una marca pequeña de «nota de PC».
  - **B.** Si sigue sin nota, la ficha ofrece un botón «Buscar en Metacritic».

## Cómo funciona
- **De dónde sale el juego de Steam.** Si el juego está enlazado con Steam (`steamAppId`), se usa ese enlace. Si no, IGDB dice cuál es su juego de Steam (`steamIdsByIgdbIds`, en `src/lib/igdb.ts`), así que no se busca por el nombre. Sin enlace con Steam ni con IGDB no hay nota automática.
- **La nota.** Sale de `store.steampowered.com/api/appdetails?appids=<id>&filters=metacritic`, que devuelve `metacritic.score`. La pide el servidor mediante una ruta nueva de la app, porque el navegador no puede preguntar a Steam directamente. Con ese filtro Steam responde a un solo juego por consulta.
- **Cuándo.**
  - Al añadir un juego con enlace a Steam o a IGDB.
  - En segundo plano al abrir la app: una vuelta que rellena los juegos sin nota, unos pocos cada vez, para no pasarse del límite de Steam, y sigue en la siguiente apertura hasta acabar.
  - Los juegos que Steam dice que no tienen nota no se vuelven a preguntar hasta pasados 30 días. Eso se recuerda en este navegador, igual que la caché de «Contenido»; no va a la base de datos.
  - Funciona con cuenta y sin ella.
- **Nunca sobrescribe.** Solo se escribe la nota si el juego sigue sin ella en el momento de guardarla. La nota escrita a mano se respeta siempre, y escribirla o corregirla a mano borra la marca.
- **La marca «nota de PC».** El juego guarda de dónde salió su nota (`metacriticSource: "steam"`, o nada si la escribiste tú). La marca se ve junto a la nota solo si el juego no tiene ninguna copia de PC; en los de PC es su nota de verdad. Para guardar de dónde salió hace falta una columna nueva en `games` (migración 0034), que **solo se aplica con el permiso de María**.
- **El botón «Buscar en Metacritic».** Sale en la ficha junto a la casilla de Metacritic cuando el juego no tiene nota. Abre en otra pestaña la búsqueda de Metacritic con el título del juego.
- **«Crítica IGDB»** se queda como está, como respaldo, y Estadísticas sigue usándola cuando falta la de Metacritic.

## Lo que no se hace
- Buscar en Steam por el nombre.
- OpenCritic: necesita clave y es de pago o muy limitado.
- Leer la página de Metacritic: se rompe cada vez que la cambian.

## Enfoques considerados
1. **Steam, con el enlace directo o el que da IGDB (elegido).** Es gratis, no necesita clave y no se equivoca de juego. Solo da la nota de PC.
2. **OpenCritic.** Tiene notas de consola, pero necesita clave y es de pago o muy limitado.
3. **Leer la web de Metacritic.** Tendría la nota de cada plataforma, pero es frágil y Metacritic no lo permite.

## Lo que queda a quien lo construya
Cuántos juegos mira cada vuelta y cada cuánto, siempre por debajo del límite de Steam de unas 200 consultas cada 5 minutos. También cómo se ve exactamente la marca, siguiendo el estilo de la ficha (texto de 18 px como mínimo).
