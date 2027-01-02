# Cronómetro sincronizado entre dispositivos (idea 51)

Aprobado por María el 2026-12-23 («sí, así me parece bien, sigue»).

## Para qué

María juega en la consola o el ordenador y mira Ludoteca en otro sitio. Quiere empezar el cronómetro en un dispositivo
y pausarlo, corregirlo o terminarlo («Game over») en el otro. Hoy la partida en marcha vive solo en el navegador donde
empezó (`localStorage`, `src/lib/play-session.ts`): otras pestañas del mismo navegador la ven, otro dispositivo no.

## Cómo se vive

- Empiezas en el móvil; abres Ludoteca en el ordenador y la barra de abajo ya cuenta la misma partida, con el mismo tiempo
  (el cronómetro guarda la hora de inicio, no un contador: quien se entera tarde marca igual).
- Pausa, Seguir, corregir el tiempo, «Sí, sigo / No, ya paré» y «Game over» hechos en uno se ven en el otro en cuanto
  vuelves a mirar la app, sin recargar.
- «Sumar a mis horas» guarda la partida una sola vez aunque esté abierta en los dos; en el otro, la barra desaparece.
- Si empiezas un juego en el ordenador mientras otro corre en el móvil, avisa como hoy («ya hay una partida en marcha»).
- Sin conexión sigue funcionando en ese dispositivo y se pone al día al volver; si tocaste los dos sin conexión, gana lo
  último que hiciste.
- El aviso de «¿Sigues jugando?» sale en el dispositivo que tengas abierto.
- Sin cuenta (modo local) todo sigue como ahora.

## No es

- No es en vivo al segundo: el otro dispositivo se pone al día al volver a la app (y cada poco mientras está a la vista).
- No cambia cómo se ve el cronómetro ni sus botones.
- No sincroniza el resto de la biblioteca en vivo (eso sigue como hoy: se ve al recargar).

## Enfoques considerados

1. **Al volver a la app (elegido).** Cada dispositivo lee la partida de Supabase al abrir la app, al volver a la pestaña o
   a la app, al recuperar la conexión y cada minuto mientras está a la vista. Simple, sin conexión abierta permanente.
2. **En vivo con Supabase Realtime.** Al instante, pero exige publicar la tabla en Realtime, mantener una conexión abierta
   y gestionar sus caídas; para un cronómetro que guarda la hora de inicio, unos segundos de retraso no se notan.
3. **Solo al recargar.** Lo más barato, pero obliga a recargar: justo lo que María no quiere.

## Decisiones

- **Base de datos (migración 0033, con el permiso de María antes de aplicarla):** tabla `play_timer`, una fila por
  propietaria (`owner_id` clave, por defecto `auth.uid()`), con `session jsonb` (la `PlaySession` tal cual, o `null` cuando
  no hay partida) y `updated_at`. RLS «solo la propietaria», como `play_sessions`. Borrar la partida deja la fila con
  `session = null` y su hora: así «la última acción gana» también al terminar.
- **El navegador sigue siendo la fuente inmediata:** cada cambio se guarda primero en `localStorage` (como hoy, para que
  funcione sin conexión y entre pestañas) junto con la hora del cambio, y después se sube. Lo guardado antes de este
  cambio (sin hora) cuenta como más viejo que cualquier cosa de Supabase.
- **Ponerse al día:** se compara la hora del último cambio local con la de Supabase; gana la más reciente. Si el local es
  más nuevo y no se había subido, se sube.
- **Una sola suma:** cada partida lleva un id propio desde que empieza. Antes de «Sumar a mis horas» se mira Supabase: si
  esa partida ya no está (se sumó o descartó en otro dispositivo), no se suma otra vez y se avisa. La partida guardada usa
  ese id, así que tampoco se duplicaría en el historial.
- Los relojes de los dispositivos pueden diferir unos segundos: se acepta.

## Lo que queda para quien lo construya

Dónde engancha la sincronización (el `LibraryProvider` ya sabe si hay Supabase), los nombres y el texto exacto del aviso
de «ya se sumó en otro dispositivo», y las pruebas (dos contextos de navegador contra la misma cuenta no son posibles en
las pruebas locales: se prueba la lógica de fusión pura y el modo Supabase con un falso).
