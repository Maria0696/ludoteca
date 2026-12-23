# Historial de partidas (idea 50)

## Por qué

El cronómetro (#223–#225) suma los minutos a las horas del juego y pone la última partida en hoy, pero luego olvida la
sesión: no queda cuándo jugaste ni cuánto rato cada vez. María quiere un diario de lo que juega: cada partida con su día y
sus minutos, en la ficha del juego, y cuántas horas juega cada mes.

## Objetivos

- Cada partida cronometrada que se suma con «Sumar a mis horas» queda guardada: juego, día y hora de inicio, minutos.
- **Ficha del juego:** «Tus partidas», con las últimas 5 y «Ver las N». Cada fila: «mar 22 dic · 18:05 · 1 h 40 min», con
  papelera y «Deshacer», por si una sobra.
- **Estadísticas:** «Horas por mes», con barras de los últimos 12 meses y el juego al que más jugó cada mes.
- **Anuario:** las horas cronometradas del año y el mes en que más jugó.
- Las partidas viajan con la biblioteca (Supabase y este navegador) y van en las copias de seguridad, la manual y la
  automática.

## Fuera de alcance

- «He jugado hoy» no guarda partida, porque no tiene minutos.
- Las horas que ya había no se reparten en partidas: el historial empieza el día que esto exista.
- El cronómetro sigue en este dispositivo (la sincronización es la idea 51). Solo la partida ya terminada se guarda con la
  biblioteca.
- No se apuntan partidas a mano ni se editan. Solo se pueden borrar.

## Nada de esto debe pasar

- Que cambien las horas totales del juego. Siguen como ahora: las partidas son un registro aparte. Borrar una partida no
  resta horas, y cambiar las horas a mano no toca las partidas.
- Que se pierdan partidas al importar o exportar una copia.

## Enfoques

- **A. Una fila por partida en una tabla nueva `play_sessions` (elegido).** Es como el resto de la biblioteca: se guarda,
  se borra con su juego (`on delete cascade`) y entra en las copias. Sumar por mes es inmediato.
- B. Una lista de partidas dentro de cada juego (un campo jsonb en `games`): no necesita tabla nueva, pero cada partida
  reescribe el juego entero, y sumar por mes obliga a recorrer todos los juegos.
- C. Guardarlas solo en este navegador: descartado, porque María usa el móvil y el ordenador.

## Cómo se construye

1. **Modelo** (`model.ts`): `PlayRecord { id, gameId, startedAt (fecha y hora ISO), minutes (entero 1–1440), createdAt }` y
   `Library.plays: PlayRecord[]`.
2. **Hora de inicio:** `startSession` guarda también `firstStartedAt`, la hora real de la primera vez que corrió. Si una
   partida en marcha no lo tiene (empezó antes de este cambio), se usa `startedAt(session)`. Si María corrigió la hora de
   inicio («dime a qué hora empezaste»), manda esa.
3. **Game over:** «Sumar a mis horas» llama a `addPlayTime` como hoy y, además, a `addPlay`, con los minutos que quedan en
   el cuadro (los corregidos, si los cambió). «Descartar» no guarda nada.
4. **Guardado:**
   - Supabase: migración `0032_partidas.sql`, con la tabla `play_sessions` (owner_id, game_id con cascade, started_at,
     minutes con check 1–1440), la política «solo la propietaria» como en 0021 y la función `copia_de_seguridad`
     ampliada.
   - Hay que aplicar la migración en producción **antes de fusionar**: el PR queda en borrador y se le pide permiso a María
     para aplicarla.
   - Si la tabla aún no existe, leer devuelve `[]`, como `missingTable` con los logros.
   - Local (IndexedDB), «Borrar todos los juegos» y los datos de demostración: igual que los logros. La demo trae unas
     cuantas partidas de los juegos de prueba.
5. **Copias de seguridad** (`backup.ts`): se añade `plays` (por defecto `[]`, así las copias antiguas siguen valiendo). Al
   importar, cada partida va al juego al que corresponda (`gameId` traducido, como los logros). Las de juegos que no
   entran se descartan.
6. **Ficha:** «Tus partidas», más nuevas primero. La papelera borra la partida sin preguntar, con «Deshacer» en el aviso,
   que dice «No cambia tus horas». Sin partidas, la sección no sale.
7. **Estadísticas:** «Horas por mes», los 12 meses hasta el actual, contando cada partida en el mes del día en que empezó
   (hora local). Cada barra lleva sus horas y el juego con más minutos ese mes. Una nota dice que solo cuenta lo
   cronometrado. Sin partidas, la sección no sale.
8. **Anuario:** las horas cronometradas del año y el mejor mes. Los años ya congelados guardan su resumen: los campos nuevos
   son opcionales y no se recalculan.

## Lo que eligió María en la demo (2026-12-23)

Demo: https://claude.ai/artifact/WCgh7KAABwEmQdHd9qWC29

- **Ficha: B, el calendario.**
  - El mes con los días jugados en verde, más claro cuanto más rato.
  - Encima, ‹ › para cambiar de mes, con el nombre del mes y su resumen («6 partidas · 7 h 30 min»).
  - Al tocar un día, salen debajo sus partidas, cada una con su papelera.
  - Esto sustituye a «las últimas 5 y Ver las N» del punto 6.
  - Se abre en el mes y el día de la última partida.
- **Estadísticas: A, las barras de pie.**
  - 12 barras con las horas encima y el mes debajo.
  - Al tocar una, debajo salen su total y lo que más jugaste.
  - Empieza elegido el mes de ahora.
- Descartadas: en la ficha, A (lista) y C (por meses); en Estadísticas, B (filas por mes).

## Lo que queda a quien lo construya

Los nombres exactos, el sitio de «Tus partidas» dentro del orden de la ficha (salvo lo que diga la demo) y los textos de
los avisos, siguiendo el tono de la app.
