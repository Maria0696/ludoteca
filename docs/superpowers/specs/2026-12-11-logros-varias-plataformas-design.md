# Logros de un juego en varias plataformas

## Por qué

Hay juegos que María tiene en Steam y en PS5. Hoy cada juego guarda un solo conjunto de logros, y gana el primero que
llega. Lo normal es que Steam lo enlace solo y que «Traer de PlayStation» desaparezca. Si los trofeos de PlayStation
llegaron antes, Steam ya no entra. Ella quiere ver los dos, cada uno con su progreso, porque los ha ganado en los dos sitios.

## Qué se ve (decidido con ella)

- **En la ficha (opción A de la maqueta).** Si un juego tiene logros de más de un sitio, encima del progreso salen pestañas
  con lo que llevas en cada uno: «Steam 30 / 49», «PlayStation 49 / 49 ★». La ★ aparece al 100 %. Debajo, todo como hoy
  para la plataforma elegida: progreso, «Mirados…», resumen de trofeos o XP, filtros y tarjetas. Un juego con un solo
  conjunto se ve exactamente como ahora, sin pestañas.
- **En la página de Logros (opción A de la conversación), una fila por plataforma.**
  - Hades sale dos veces, «Hades · PlayStation» y «Hades · Steam», cada una con su % y su barra.
  - La plataforma solo se escribe en los juegos que salen más de una vez.
  - «· a mano» se sigue escribiendo como hoy.
  - Pulsar una fila abre la ficha con esa pestaña ya elegida.
- **Anuario y Estadísticas** suman todos los conjuntos: un logro conseguido en Steam y en PS5 cuenta dos veces, porque se
  ganó dos veces.

Maqueta: `.superpowers/brainstorm/257-1796975367/content/logros-varias-plataformas.html`.

## Enfoques

- **Un conjunto por juego y plataforma (elegido).** Hay tres plataformas: `steam`, `playstation` y `mano` (también lo pegado
  desde Epic). Se deducen de lo que ya guarda cada fila:
  - `steamAppId` → steam;
  - `psnId` → playstation;
  - ninguno de los dos → mano.

  La regla «uno por juego» pasa a ser «uno por juego y plataforma».
- Meter los dos conjuntos en la misma fila: obliga a duplicar casi todos los campos y cada pantalla tendría que elegir.
  Descartado.
- Una tabla aparte para PlayStation: repetiría tarjetas, vitrina, Anuario y sincronización. Descartado.

## Cómo se construye

### Modelo y guardado

- En `achievements.ts`:
  - `achievementSource(rec): "steam" | "playstation" | "mano"`;
  - la etiqueta de cada una: «Steam», «PlayStation», «A mano».
- **Migración en dos pasos** (decisión mía). Hay que aplicar cada paso en Supabase y pedir permiso a María antes de cada uno.
  - **0030, antes de mergear.** Añade la columna `platform text generated always as (case when psn_id is not null then
    'playstation' when steam_app_id is not null then 'steam' else 'mano' end) stored` y el índice único
    `(game_id, platform)`. Mantiene el `unique` de `game_id`, así que el código desplegado sigue funcionando.
  - **0031, justo después de que se publique.** Quita el `unique` de `game_id`. Mientras tanto solo falla guardar una
    segunda plataforma, cosa que antes no existía.
- **Guardar sin choques** (decisión mía). En Supabase, el `upsert` de logros pasa de `onConflict: "game_id"` a
  `"game_id,platform"`, así que dos aparatos que crean a la vez el conjunto de Steam de un juego se juntan sin error, como
  hoy. La columna `platform` no se envía (la calcula la base de datos) ni se lee en el modelo. En IndexedDB
  (`repo/local.ts`), `upsertByGame` pasa a ser «por juego y plataforma».
- **Cambiar de plataforma un conjunto** sustituye el que había, no suma otro:
  - los de a mano pasan a PlayStation al traer los trofeos;
  - un Steam con 0 de un juego solo de Epic pasa a ser «a mano» al pegar.

  Como en Supabase choca el `id` con el `(juego, plataforma)` nuevo, el conjunto nuevo lleva otro `id` y el viejo se
  borra. Hace falta una forma de borrar logros en el repositorio (por ejemplo, `achievementsRemoved` en los cambios, o un
  método). Lo decide quien lo construya. «Deshacer» devuelve exactamente lo que había antes: el viejo vuelve y el nuevo se
  va.
- **Store** (`saveAchievements`): un conjunto guardado sustituye a cualquier otro del mismo juego y la misma plataforma.
- **Al importar una copia de seguridad,** si el juego ya tiene un conjunto de esa plataforma, el importado lo pisa, como hoy
  con un juego.
- `local.ts` y `store.tsx` ya borran todos los conjuntos de un juego al borrarlo, porque filtran por `gameId`. Se queda igual.

### Sincronización

- **Steam** (`achievement-sync.ts`):
  - los juegos con trofeos de PlayStation ya no se saltan; solo se saltan los que tienen un conjunto «a mano»;
  - el mapa `records` pasa a ser solo de los conjuntos de Steam;
  - sigue sin tocar juegos solo de Epic.
- **PlayStation** (`trophy-sync.ts`): busca el conjunto de PlayStation del juego, no «el del juego». Sigue sin mirar más que
  los enlazados.
- **«Traer de PlayStation» también aparece en un juego que ya tiene logros de Steam,** si tiene alguna copia de PlayStation
  (`hasTrophies`) y aún no tiene conjunto de PlayStation.
  - Va como botón discreto junto a «Mirados…», como «Elegir otro».
  - Al traerlos, nace un conjunto nuevo y aparecen las pestañas. Los de Steam no se tocan, así que no hace falta preguntar.
  - Si el juego tiene un conjunto «a mano», sigue la confirmación de hoy («¿Cambiar por los de PlayStation?»), que
    sustituye el de a mano.

### Ficha (AchievementsPanel)

- `GameDetail` y `AchievementsPanel` reciben la lista de conjuntos del juego, no uno.
- **Conjuntos visibles:**
  - el de PlayStation, siempre;
  - el de a mano, si tiene algún logro;
  - el de Steam, si tiene algún logro (`total > 0`). Un Steam con 0 no se ve: sigue sirviendo para no volver a preguntar a
    Steam en un mes.
- **Con un conjunto visible o ninguno:** la lógica de hoy, con ese conjunto. Si no hay ninguno, la de Steam.
- **Con dos o más:**
  - pestañas en orden Steam → PlayStation → A mano, con `role="tablist"`, flechas izquierda y derecha, y el panel con
    `role="tabpanel"`;
  - cada pestaña: nombre y `unlocked / total`, más «★» si está completo;
  - por defecto, la de `?logros=steam|playstation|mano` en la URL; si no hay, la primera;
  - al cambiar de pestaña se actualiza la URL sin recargar (`replace`), para que «atrás» no recorra pestañas.
- **Debajo de las pestañas, la vitrina de esa plataforma tal como hoy.**
  - Steam: «Mirados…» con recargar y, si hace falta, «Traer de PlayStation».
  - PlayStation: `PsnHeader`.
  - A mano: `ManualTools`.
- `hasAchievementsPanel` pasa a recibir la lista y las copias. Hay panel si alguno lo pediría según la regla de hoy, o si el
  juego tiene copia de PlayStation sin conjunto de PlayStation (decisión mía). Así, un juego con un Steam vacío (Steam dice
  que no tiene logros o que no es tuyo) y una copia de PS5 sigue ofreciendo «Traer de PlayStation».
- **Si el único conjunto visible es el de PlayStation y el juego tiene copia de PC** (no solo de Epic), en esa vista sale
  también, discreto, lo que haga falta de Steam (decisión mía):
  - «Elegir en Steam» si hay varios títulos y está por elegir;
  - el aviso de perfil privado;
  - «Mirar ahora» si está enlazado y aún sin mirar.

  Cuando lleguen logros de Steam, saldrán las pestañas.
- **El marcador de la ficha** (Scoreboard, la casilla «Logros X / Y»), decidido con María (opción a): con más de un
  conjunto visible, uno por plataforma en el orden de las pestañas, «Steam 30/49 · PS 49/49 ★». Con uno, como hoy.

### Página de Logros y totales

- `AchievementsView`:
  - una fila por conjunto con logros, con `key` = id del conjunto;
  - « · Steam» o « · PlayStation» detrás del título solo si ese juego tiene más de una fila (los de a mano siguen con
    «· a mano» al final);
  - el enlace lleva `?logros=<plataforma>` solo en esos juegos.
- `achievementTotals`, `achievementsOfYear`, `nearlyDone` y Estadísticas ya recorren todos los conjuntos. Hay que comprobar
  que no deduplican por juego. En los números (logros conseguidos, juegos al 100 %), cuenta cada conjunto.
- **Las listas con nombres de juegos** (decidido con María, opción a) nombran cada juego una vez, con las plataformas entre
  paréntesis solo si el juego tiene más de un conjunto:
  - «Completaste al 100 %: Hades (Steam y PlayStation)» si lo completó en las dos;
  - «Hades (PlayStation)» si solo en una de sus dos;
  - «Hades» si solo tiene un conjunto.

  Esto vale en el Anuario y en «Juegos al 100 %» de Estadísticas.

## No se hace

- No se juntan logros «iguales» de dos plataformas ni se elige el mejor: cada plataforma va aparte.
- No hay botón para quitar una plataforma de un juego (hoy tampoco existe).
- Steam no entra en juegos con logros «a mano», como hoy: se suponen de otra tienda.
- No hay pestaña nueva para Epic: lo de Epic es «a mano».

## Pruebas (Playwright, las de siempre)

- **Datos:**
  - guardar un conjunto de Steam no borra el de PlayStation del mismo juego, ni al revés, en IndexedDB y en
    `libraryToRows`/`libraryFromRows`;
  - convertir «a mano» en PlayStation deja un solo conjunto (el viejo se borra);
  - una copia de seguridad con un conjunto ya presente lo pisa.
- **Sincronización:**
  - un juego de PC con trofeos de PlayStation se enlaza con Steam y guarda sus logros, y los trofeos siguen;
  - un juego con logros de Steam y copia de PS5 ofrece «Traer de PlayStation», y al traerlos salen las pestañas.
- **Ficha:**
  - con los dos, las pestañas con «30 / 49» y «49 / 49 ★»;
  - al cambiar de pestaña se ven sus tarjetas;
  - funcionan las flechas;
  - `?logros=playstation` abre esa pestaña;
  - con un solo conjunto no hay pestañas (las pruebas actuales de `logros.spec`, `trofeos.spec` y `epic.spec` siguen
    pasando).
- **Marcador, panel y guardado:**
  - marcador de la ficha con «Steam 30/49 · PS 49/49 ★»;
  - juego con Steam vacío y copia de PS5: sale «Traer de PlayStation»;
  - juego con solo trofeos y copia de PC por elegir: sale «Elegir en Steam»;
  - el conjunto de Steam de un juego con trofeos se guarda en Supabase (`onConflict` por juego y plataforma);
  - al convertir «a mano» en PlayStation queda uno solo, y «Deshacer» lo devuelve.
- **Página de Logros:**
  - dos filas «Hades · Steam» y «Hades · PlayStation», con su %;
  - los juegos con una sola fila, sin plataforma;
  - el enlace lleva a la pestaña.
- **Anuario y Estadísticas:** suman los dos conjuntos; «Hades (Steam y PlayStation)» en las listas de completados.

## Queda a juicio de quien lo construya

El aspecto exacto de las pestañas dentro del estilo de la app (la maqueta manda). El nombre del helper de plataforma. Cómo
partir AchievementsPanel para que no crezca más (se puede sacar la vitrina de cada plataforma a componentes).
