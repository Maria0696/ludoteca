import { launchSortKey } from "./launch";
import { type WishItem, normalizeTitle } from "./model";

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
