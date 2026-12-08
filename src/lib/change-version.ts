import type { CatalogGame } from "./catalog";
import type { Game, NewExtraInput, SagaExtra } from "./model";
import { storyOf } from "./sagas";

/*
 * «Cambiar de versión»: el juego de tu biblioteca pasa a ser otra versión de IGDB (la Director's Cut en vez del juego
 * base). Cambia lo que dice qué juego es; lo tuyo (copias, estado, partidas, horas, diario, nota…) se queda.
 */

export type VersionChange = {
  /** Lo que cambia en el juego. */
  patch: Partial<Game>;
  /** Las paradas «no lo tienes» de esa versión, que ya es tuya: sobran. */
  drop: string[];
  /** El juego de antes, como parada «no lo tienes» en su saga (si estaba en una). */
  left: NewExtraInput | null;
};

const empty = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

/**
 * Qué cambia al pasar `game` a la versión `to`: su número de IGDB, título, fecha, tipo, de cuál es, plataformas y nota de
 * la crítica; la carátula (y su fondo), solo si se elige la nueva. Lo que la ficha no tenía se rellena del catálogo; lo
 * que tenía se queda. En su saga sigue en el mismo sitio; la parada hueca de esa versión desaparece y la de antes queda
 * como «no lo tienes».
 */
export function versionChange(game: Game, to: CatalogGame, cover: "mine" | "new", extras: SagaExtra[]): VersionChange {
  const stop = extras.find((x) => x.igdbId === to.igdbId);
  const patch: Partial<Game> = {
    igdbId: to.igdbId,
    title: to.title,
    releaseDate: to.releaseDate,
    gameType: to.gameType,
    baseGame: to.baseGame,
    platforms: to.platforms.length ? to.platforms : null,
    criticRating: to.criticRating,
    // De cuál es versión: lo que ya se sabía de su parada; si no, se vuelve a preguntar a IGDB al abrir la saga.
    versionOf: stop?.versionOf ?? null,
  };
  if (cover === "new" && to.coverUrl) {
    patch.coverUrl = to.coverUrl;
    patch.backdropUrl = to.backdropUrl;
  }
  const fill = {
    backdropUrl: to.backdropUrl,
    summary: to.summary,
    developer: to.developer,
    franchise: to.franchise,
    ageRating: to.ageRating,
    genres: to.genres,
    modes: to.modes,
    moods: to.moods,
    lengthHours: to.lengthHours,
  } satisfies Partial<Game>;
  for (const [key, value] of Object.entries(fill) as [keyof typeof fill, unknown][]) {
    if (!(key in patch) && empty(game[key]) && !empty(value)) Object.assign(patch, { [key]: value });
  }
  // Sin saga, toma la de su parada (si la tenía): como al añadir un juego que estaba en una saga.
  if (!storyOf(game) && stop) Object.assign(patch, { saga: stop.saga, sagaOrder: stop.sagaOrder ?? null, sagaHidden: stop.hidden ?? false });

  const saga = storyOf(game);
  const left: NewExtraInput | null =
    saga && game.igdbId != null && game.igdbId !== to.igdbId
      ? {
          saga,
          igdbId: game.igdbId,
          title: game.title,
          coverUrl: game.coverUrl ?? null,
          releaseDate: game.releaseDate ?? null,
          sagaOrder: game.sagaOrder ?? null,
          ...(game.sagaHidden ? { hidden: true } : {}),
          gameType: game.gameType ?? null,
          sagaRole: game.sagaRole ?? null,
          versionOf: game.versionOf ?? null,
          platforms: game.platforms ?? null,
          ...(game.demo ? { demo: true } : {}),
        }
      : null;
  return { patch, drop: extras.filter((x) => x.igdbId === to.igdbId).map((x) => x.id), left };
}
