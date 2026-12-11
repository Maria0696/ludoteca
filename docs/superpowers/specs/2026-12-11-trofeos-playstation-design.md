# Trofeos de PlayStation

## Por qué

Los logros de Steam llegan solos, pero los trofeos de PlayStation hay que apuntarlos a mano. La usuaria quiere tener
cada trofeo con su imagen, su nombre y su descripción en español, su % de rareza y la fecha en que lo consiguió. Buscamos
una web que exportara todo eso y no hay ninguna:

- PS Trophy Extractor (CSV) y PSNProfiles dan el texto solo en inglés.
- Exophase lo muestra todo en español, pero no exporta y bloquea a los programas que leen la web.

La única fuente completa es PlayStation, con un código de la sesión de la usuaria (NPSSO). Lo usan PSNProfiles,
Exophase y muchas apps de trofeos, aunque Sony no lo publica.

## Qué se hace

**«Traer de PlayStation»** en la ficha. Trae los trofeos oficiales del juego y los mantiene al día, igual que se hace con
Steam. Maqueta: `.superpowers/brainstorm/257-1796975367/content/trofeos-psn.html`.

### El código

- Va en la variable `PSN_NPSSO` del servidor (Vercel, sin `NEXT_PUBLIC_`). Ya está puesta en Production.
- Sin ella, el panel dice: «Falta el código de PlayStation (PSN_NPSSO) en el servidor.»
- Si PlayStation lo rechaza (caduca cada unos dos meses), dice: «El código de PlayStation ha caducado. Saca uno nuevo
  (entra en playstation.com y abre ca.account.sony.com/api/v1/ssocookie) y cámbialo en Vercel, en PSN_NPSSO.»
- El código nunca llega al navegador. Solo lo usan las rutas del servidor, que exigen sesión de la dueña, como las de
  Steam (`authorizeRequest`).

### Dónde sale

- En el panel «Logros» de los juegos con alguna copia en PS5, PS4, PS3, PS Vita, PS VR2 o PS VR. PSP, PS2 y PS1 no
  tienen trofeos.
- Si el juego aún no tiene trofeos de PlayStation, sale el botón principal «Traer de PlayStation» junto a «Añadir logro»
  y «Pegar una lista». Texto: «Trae sus trofeos de PlayStation, o apúntalos tú a mano.»
- Si ya tiene logros apuntados a mano, el botón sale igual, más discreto, junto a las herramientas.
- Un juego que es a la vez de PC y de PlayStation sigue con Steam si ya está enlazado con Steam. Si no lo está, ofrece
  los dos caminos.

### Enlazar el juego

- El servidor pide la lista de juegos con trofeos de la usuaria. PlayStation solo incluye los que ha abierto alguna vez.
- **Uno con el mismo título** (sin distinguir mayúsculas, signos ni ™/®): se enlaza solo y se traen sus trofeos.
- **Varios o ninguno:** se abre la hoja «¿Cuál es «Título»?» con la lista entera: imagen, nombre, plataforma y «12 de
  42». Arriba van los parecidos y debajo una caja para filtrar. Pie: «Solo salen los juegos que ya has empezado:
  PlayStation no enseña los trofeos de uno que nunca has abierto.»
- Si ya había logros apuntados a mano, antes de sustituirlos se pide confirmación: «Tienes N logros apuntados a mano.
  Los de PlayStation los sustituyen.» Con los botones «Traer de PlayStation» y «Cancelar».
- Junto a «Mirar ahora» va **«Elegir otro»**, para corregir un enlace equivocado (abre la misma hoja).

### Qué se trae de cada trofeo

Se pide todo el juego, DLC incluidos, y el texto en `es-ES`:

| De PlayStation | En el logro |
|---|---|
| trophyId | `api` (texto) |
| trophyName / trophyDetail | `name` / `description`, en español |
| trophyIconUrl | `icon` (enlace) |
| trophyHidden | `hidden` |
| trophyType bronze/silver/gold/platinum | **`type` nuevo:** `"bronce" \| "plata" \| "oro" \| "platino"` |
| trophyEarnedRate | `percent` |
| earned + earnedDateTime | `unlockedAt` (fecha y hora), o `null` |

### Cómo se ve

- **La etiqueta de rareza va del color del trofeo** y lleva delante el tipo: «Oro · Común · 75 %». Colores: bronce
  `#d08a52`, plata `#c9d1dc`, oro `#f2c84b`, platino `#9fd8ff`, con texto oscuro. Hay que comprobar el contraste AA.
- Encima de las tarjetas va un resumen por tipos, cada uno en su color: «0/1 platino · 1/4 oro · 3/9 plata · 8/28
  bronce».
- La cabecera dice «De PlayStation · mirado hoy a las 10:42», con «Mirar ahora» y «Elegir otro».
- Lo demás es igual que en Steam: imagen apagada si te falta, filtros, orden y «Ver todos».
- Los logros de Steam y los apuntados a mano no cambian. El color solo sale en logros que tienen `type`.

### Al día

- Al abrirse la app, como mucho una vez al día y como con Steam, se pide la lista de juegos de PlayStation. Se vuelven a
  traer los trofeos de los juegos enlazados que hayan cambiado allí desde la última vez (`lastUpdatedDateTime` posterior
  a `checkedAt`).
- «Mirar ahora» trae ese juego en el momento.
- Si falla (PlayStation caído o código caducado), lo guardado se queda como estaba y el panel lo avisa.

### Lo que se guarda

- La fila de `achievements` de ese juego, con `steamAppId: null` y el enlace nuevo `psnId` (el `npCommunicationId` y su
  servicio, `trophy` o `trophy2`).
- Migración `0029`: añadir una columna para `psnId`. Mapear la columna en `repo/supabase.ts` y que funcione también en
  modo local.
- «Apuntado a mano» pasa a ser: sin `steamAppId` y sin `psnId`.
- Los trofeos con fecha cuentan en el Anuario y en las estadísticas igual que los logros de Steam.

## Enfoques

- **PlayStation con NPSSO (elegido).** Es lo único que da todos los datos, en español oficial y con fechas. Pegas: no es
  oficial y el código hay que renovarlo cada unos dos meses.
- **Importar el CSV de PS Trophy Extractor.** No trae imágenes ni fechas, y el texto está en inglés. Habría que
  traducirlo con un servicio de pago o a mano. Queda aparcado.
- **Leer Exophase.** Lo bloquea, y saltarse el bloqueo no es aceptable.

## Lo que queda al constructor

- Usar la librería `psn-api` (MIT): `exchangeNpssoForAccessCode`, `exchangeAccessCodeForAuthTokens`, `getUserTitles`,
  `getTitleTrophies` y `getUserTrophiesEarnedForTitle`, con `npServiceName` y `headerOverrides` para el idioma.
  - Si hace falta, se puede guardar el token en memoria del servidor mientras dure.
- Las rutas, siguiendo el estilo de `/api/logros`:
  - una para la lista de juegos;
  - otra para los trofeos de un juego.
- Los tests e2e simulan esas rutas (`page.route`). Nunca llaman a PlayStation.
- El parecido de títulos para ordenar la hoja puede reutilizar lo que ya se usa para elegir en Steam, si encaja.

## No

- Aquí no se añade el CSV ni la traducción.
- No se enlazan juegos solos en el repaso diario. Solo se refrescan los que ya están enlazados.
- No se tocan los logros de Steam.
- No se guarda el NPSSO en la base de datos ni en el navegador.
