import { findSameTitle } from "./filters";
import { launchSortKey } from "./launch";
import { type Game, type Library, type WishItem, DEFAULT_PLATFORMS, normalizeTitle, sortPlatforms } from "./model";

/**
 * Los deseos agrupados por juego: los del mismo título (sin mayúsculas, tildes ni signos) o el mismo juego de IGDB van
 * juntos, uno por plataforma. Cada grupo conserva el orden de la lista: queda donde está el primero de los suyos, así que
 * con la lista ya ordenada (por prioridad, por objetivo…) cada juego se coloca por su mejor plataforma.
 */
export function groupWishes(list: WishItem[]): WishItem[][] {
  const groups: WishItem[][] = [];
  const byKey = new Map<string, WishItem[]>();
  for (const w of list) {
    const keys = [`titulo:${normalizeTitle(w.title)}`, ...(w.igdbId != null ? [`igdb:${w.igdbId}`] : [])];
    let group = keys.map((k) => byKey.get(k)).find(Boolean);
    if (!group) {
      group = [];
      groups.push(group);
    }
    group.push(w);
    for (const k of keys) if (!byKey.has(k)) byKey.set(k, group);
  }
  return groups;
}

const samePlatform = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Las plataformas ya deseadas de un juego (su grupo), sin repetir; «Cualquier plataforma» no cuenta. */
export function wishedPlatforms(group: WishItem[]): string[] {
  const out: string[] = [];
  for (const w of group) if (w.platform?.trim() && !out.some((p) => samePlatform(p, w.platform!))) out.push(w.platform.trim());
  return out;
}

/** Si el juego ya se desea en esa plataforma (sin mirar mayúsculas ni espacios de los lados). */
export function isWishedPlatform(group: WishItem[], platform: string): boolean {
  return wishedPlatforms(group).some((p) => samePlatform(p, platform));
}

/**
 * El deseo del mismo juego en otra plataforma: copia el título de su tarjeta (el más corto), la carátula, el enlace con
 * IGDB y los géneros (del primero que los tenga), la prioridad (del primero) y la fecha de salida (la más tardía: si en
 * alguna aún no ha salido, el nuevo va también a «Próximamente» hasta que IGDB diga la suya). Las notas, los precios y
 * los enlaces de tienda son de cada plataforma: no se copian.
 */
export function platformWish(group: WishItem[], platform: string, targetPrice: number | null): Partial<WishItem> & { title: string } {
  const title = [...group].sort((a, b) => a.title.length - b.title.length)[0].title;
  return {
    title,
    platform: platform.trim(),
    targetPrice,
    coverUrl: group.find((w) => w.coverUrl)?.coverUrl ?? null,
    igdbId: group.find((w) => w.igdbId != null)?.igdbId ?? null,
    genres: group.find((w) => w.genres.length)?.genres ?? [],
    priority: group[0].priority,
    launch: group.map((w) => w.launch ?? null).reduce<string | null>((late, l) => (l && (!late || launchSortKey(l) > launchSortKey(late)) ? l : late), null),
  };
}

/**
 * El juego de la biblioteca que es este (por su número de IGDB o, si no, por el título) y en qué plataformas lo tienes,
 * en el orden de sus familias. Sin él, `null`.
 */
export function ownedGame(library: Pick<Library, "games" | "copies">, igdbIds: (number | null | undefined)[], title: string): { game: Game; platforms: string[] } | null {
  const ids = new Set(igdbIds.filter((id): id is number => id != null));
  const game = library.games.find((g) => g.igdbId != null && ids.has(g.igdbId)) ?? findSameTitle(library as Library, title);
  if (!game) return null;
  const platforms = sortPlatforms([...new Set(library.copies.filter((c) => c.gameId === game.id).map((c) => c.platform.trim()).filter(Boolean))]);
  return { game, platforms };
}

/** «PS5, Switch y PC». */
export const platformList = (platforms: string[]) => (platforms.length > 1 ? `${platforms.slice(0, -1).join(", ")} y ${platforms.at(-1)}` : (platforms[0] ?? ""));

/** Las de Xbox: no tienes ninguna, así que se proponen sin marcar. */
const isXbox = (platform: string) => /^xbox/i.test(platform.trim());

/**
 * Las plataformas que se proponen al desear un juego: en las que salió según IGDB y que conoce la Ludoteca (sin Mac,
 * iOS…), menos las que ya deseas, en el orden de sus familias. Marcadas todas, salvo Xbox y las que ya tienes.
 */
export function platformChoices(gamePlatforms: string[], owned: string[], wished: string[]): { platform: string; checked: boolean }[] {
  return sortPlatforms(gamePlatforms)
    .filter((p) => DEFAULT_PLATFORMS.includes(p) && !wished.some((w) => samePlatform(w, p)))
    .map((platform) => ({ platform, checked: !isXbox(platform) && !owned.some((o) => samePlatform(o, platform)) }));
}

/**
 * Los juegos de la lista a los que les faltan plataformas en las que salieron (según IGDB, por su número), con lo que se
 * propone para cada uno (ver `platformChoices`). Los que no tienen número de IGDB, o no les falta nada, no salen.
 */
export function missingPlatforms(
  groups: WishItem[][],
  igdbPlatforms: Record<string, string[]>,
  ownedOf: (group: WishItem[]) => string[],
): { group: WishItem[]; choices: { platform: string; checked: boolean }[] }[] {
  return groups.flatMap((group) => {
    const id = group.find((w) => w.igdbId != null)?.igdbId;
    const platforms = id != null ? igdbPlatforms[String(id)] : undefined;
    if (!platforms) return [];
    const choices = platformChoices(platforms, ownedOf(group), wishedPlatforms(group));
    return choices.length ? [{ group, choices }] : [];
  });
}
