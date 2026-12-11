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
- **Migración 0030:**
  - quitar el `unique` de `achievements.game_id` (viene de 0021);
  - crear un índice único sobre `(game_id, (case when psn_id is not null then 'playstation' when steam_app_id is not null then 'steam' else 'mano' end))`;
  - aplicarla en Supabase solo con permiso de María.
- **Supabase** (`repo/supabase.ts`): el `upsert` de logros pasa de `onConflict: "game_id"` a `"id"`.
- **IndexedDB** (`repo/local.ts`): `upsertByGame` pasa a ser «por id».
- **Store** (`saveAchievements`): sustituye por `id` y además quita cualquier otro conjunto del mismo juego y la misma
  plataforma, para que la regla se cumpla también sin la base de datos.
- **Cuando un conjunto cambia de plataforma conserva su `id`, como hoy.** Casos:
  - los de a mano pasan a PlayStation al traer los trofeos;
  - un Steam con 0 de un juego solo de Epic pasa a ser «a mano» al pegar.

  Así se sustituye la fila, en vez de sumar otra.
- **Al importar una copia de seguridad,** si el juego ya tiene un conjunto de esa plataforma, el importado ocupa su `id`
  (lo pisa, como hoy con un juego).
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
- `hasAchievementsPanel` pasa a recibir la lista: hay panel si alguno lo pediría según la regla de hoy.

### Página de Logros y totales

- `AchievementsView`:
  - una fila por conjunto con logros, con `key` = id del conjunto;
  - « · Steam» o « · PlayStation» detrás del título solo si ese juego tiene más de una fila (los de a mano siguen con
    «· a mano» al final);
  - el enlace lleva `?logros=<plataforma>` solo en esos juegos.
- `achievementTotals`, `achievementsOfYear`, `nearlyDone` y Estadísticas ya recorren todos los conjuntos. Hay que comprobar
  que no deduplican por juego. Donde se cuenten «juegos» (si se cuentan), cuenta cada fila.

## No se hace

- No se juntan logros «iguales» de dos plataformas ni se elige el mejor: cada plataforma va aparte.
- No hay botón para quitar una plataforma de un juego (hoy tampoco existe).
- Steam no entra en juegos con logros «a mano», como hoy: se suponen de otra tienda.
- No hay pestaña nueva para Epic: lo de Epic es «a mano».

## Pruebas (Playwright, las de siempre)

- **Datos:**
  - guardar un conjunto de Steam no borra el de PlayStation del mismo juego, ni al revés, en IndexedDB y en
    `libraryToRows`/`libraryFromRows`;
  - convertir «a mano» en PlayStation conserva el `id` y deja un solo conjunto;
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
- **Página de Logros:**
  - dos filas «Hades · Steam» y «Hades · PlayStation», con su %;
  - los juegos con una sola fila, sin plataforma;
  - el enlace lleva a la pestaña.
- **Anuario y Estadísticas:** suman los dos conjuntos.

## Queda a juicio de quien lo construya

El aspecto exacto de las pestañas dentro del estilo de la app (la maqueta manda). El nombre del helper de plataforma. Cómo
partir AchievementsPanel para que no crezca más (se puede sacar la vitrina de cada plataforma a componentes).
