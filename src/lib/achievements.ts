import { type Achievement, type Game, type GameAchievements, newId, nowIso } from "./model";

/*
 * Logros de Steam: la parte sin red. Cómo se juntan las tres respuestas de Steam (lo tuyo, el esquema del juego y la
 * rareza), en qué orden se enseñan y las cifras del Anuario y de Estadísticas. Las consultas están en
 * steam-achievements.ts (servidor) y la sincronización en achievement-sync.ts (navegador).
 */

/** Un logro tal como lo da GetPlayerAchievements (con `l=spanish`, trae nombre y descripción). */
export type SteamPlayerAchievement = { apiname: string; achieved: number; unlocktime: number; name?: string; description?: string };
/** Un logro del esquema del juego (GetSchemaForGame): su nombre visible, si es oculto y su icono. */
export type SteamSchemaAchievement = { name: string; displayName?: string; hidden?: number; description?: string; icon?: string };

const text = (s: string | undefined | null) => (s && s.trim() ? s.trim() : null);

/**
 * Los logros de un juego, juntando lo que dice Steam de ti, del juego y de todos los jugadores. Manda el esquema (todos
 * los logros del juego, en su orden): un logro que no está entre los tuyos cuenta como no conseguido.
 */
export function mergeAchievements(
  player: SteamPlayerAchievement[],
  schema: SteamSchemaAchievement[],
  percents: Record<string, number>,
): { total: number; unlocked: number; items: Achievement[] } {
  const mine = new Map(player.map((p) => [p.apiname, p]));
  const apis = schema.length ? schema.map((s) => s.name) : player.map((p) => p.apiname);
  const bySchema = new Map(schema.map((s) => [s.name, s]));
  const items = apis.map((api): Achievement => {
    const s = bySchema.get(api);
    const p = mine.get(api);
    return {
      api,
      name: text(s?.displayName) ?? text(p?.name) ?? api,
      description: text(s?.description) ?? text(p?.description),
      hidden: s?.hidden === 1,
      percent: Number.isFinite(percents[api]) ? percents[api] : null,
      unlockedAt: p?.achieved === 1 && p.unlocktime > 0 ? new Date(p.unlocktime * 1000).toISOString() : null,
      icon: text(s?.icon),
    };
  });
  return { total: items.length, unlocked: items.filter((i) => i.unlockedAt).length, items };
}

/** De dónde vienen los logros de un conjunto: Steam, PlayStation o apuntados a mano (también lo pegado desde Epic). */
export type AchievementPlatform = "steam" | "playstation" | "mano";

/** Las plataformas, en el orden de las pestañas. */
export const PLATFORMS: AchievementPlatform[] = ["steam", "playstation", "mano"];
export const PLATFORM_LABEL: Record<AchievementPlatform, string> = { steam: "Steam", playstation: "PlayStation", mano: "A mano" };
/** El nombre corto, para el marcador de la ficha. */
export const PLATFORM_SHORT: Record<AchievementPlatform, string> = { steam: "Steam", playstation: "PS", mano: "A mano" };

/** La plataforma de un conjunto, por lo que guarda: el enlace de PlayStation, el número de Steam o ninguno. */
export function achievementPlatform(rec: GameAchievements): AchievementPlatform {
  if (rec.psnId != null) return "playstation";
  if (rec.steamAppId != null) return "steam";
  return "mano";
}

/**
 * Los conjuntos de un juego que se enseñan, en el orden de las pestañas: el de PlayStation siempre; los demás, si tienen
 * algún logro (un Steam con 0 solo sirve para no volver a preguntar a Steam en un mes).
 */
export function visibleSets(sets: GameAchievements[]): GameAchievements[] {
  return sets
    .filter((s) => achievementPlatform(s) === "playstation" || s.total > 0)
    .sort((a, b) => PLATFORMS.indexOf(achievementPlatform(a)) - PLATFORMS.indexOf(achievementPlatform(b)));
}

/**
 * Los conjuntos de logros tras guardar `items`: uno por juego y plataforma, así que cada uno sustituye al que tenga su
 * mismo `id` o su mismo juego y plataforma. `moved` son los `id` que cambian de plataforma (los de a mano que pasan a
 * PlayStation, por ejemplo): en la base de datos hay que borrarlos antes de volver a escribirlos.
 */
export function mergeAchievementSets(prev: GameAchievements[], items: GameAchievements[]): { list: GameAchievements[]; moved: string[] } {
  const replaced = (p: GameAchievements) =>
    items.some((i) => i.id === p.id || (i.gameId === p.gameId && achievementPlatform(i) === achievementPlatform(p)));
  const moved = items.filter((i) => prev.some((p) => p.id === i.id && achievementPlatform(p) !== achievementPlatform(i))).map((i) => i.id);
  return { list: [...prev.filter((p) => !replaced(p)), ...items], moved };
}

/** Si los logros de un juego los apuntas tú (no vienen de Steam ni de PlayStation). */
export const isManual = (rec: GameAchievements | undefined): boolean => rec != null && rec.steamAppId == null && rec.psnId == null;

/**
 * Los logros apuntados a mano de un juego, con sus cuentas al día: los de `items`, sobre lo que ya había (`prev`) o como
 * registro nuevo.
 */
export function manualRecord(gameId: string, items: Achievement[], prev?: GameAchievements): GameAchievements {
  const now = nowIso();
  return {
    id: prev?.id ?? newId(),
    gameId,
    steamAppId: null,
    total: items.length,
    unlocked: items.filter((i) => i.unlockedAt).length,
    items,
    checkedAt: now,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };
}

/** Un logro nuevo apuntado a mano, aún sin conseguir. */
export const manualAchievement = (name: string, description: string | null = null): Achievement => ({
  api: `mano-${newId()}`,
  name,
  description,
  hidden: false,
  percent: null,
  unlockedAt: null,
  icon: null,
});

/** Los nombres de una lista pegada, uno por línea: sin viñetas ni números delante, sin vacíos ni repetidos (tampoco los que ya hay). */
export function pastedNames(text: string, existing: string[] = []): string[] {
  const seen = new Set(existing.map((n) => n.trim().toLowerCase()));
  const names: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const name = line.replace(/^\s*(?:[-*•·]|\d+[.)])\s+/, "").trim().slice(0, 300);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    names.push(name);
  }
  return names;
}

/** El % completado, hacia abajo: 99,9 % aún no es el 100 %. */
export const completion = (g: { total: number; unlocked: number }) => (g.total ? Math.floor((g.unlocked / g.total) * 100) : 0);

/** Los que te faltan, del más raro al más común; los que no tienen rareza conocida, al final. */
export function missingSorted(items: Achievement[]): Achievement[] {
  return items.filter((i) => !i.unlockedAt).sort((a, b) => (a.percent ?? Infinity) - (b.percent ?? Infinity));
}

/** Los conseguidos, del más reciente al más antiguo. */
export function unlockedSorted(items: Achievement[]): Achievement[] {
  return items.filter((i) => i.unlockedAt).sort((a, b) => b.unlockedAt!.localeCompare(a.unlockedAt!));
}

/**
 * La vista de todos, para elegir qué completar: primero los empezados, del más cerca del 100 % al más lejos (a igualdad,
 * el que tiene menos por conseguir); luego los que tienen logros pero ninguno conseguido; los completos, al final. Los
 * juegos sin logros no salen.
 */
export function nearlyDone(list: GameAchievements[]): GameAchievements[] {
  const group = (g: GameAchievements) => (g.unlocked === g.total ? 2 : g.unlocked === 0 ? 1 : 0);
  return list
    .filter((g) => g.total > 0)
    .sort((a, b) => group(a) - group(b) || b.unlocked / b.total - a.unlocked / a.total || a.total - a.unlocked - (b.total - b.unlocked));
}

const MADRID_DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
/** El año de una fecha y hora, en Madrid. */
const yearOf = (iso: string) => Number(MADRID_DAY.format(new Date(iso)).slice(0, 4));

/**
 * Los logros de un año, para el Anuario: cuántos conseguiste, los juegos que llegaron al 100 % ese año (el día del
 * último logro) y el logro más raro de los del año.
 */
export function achievementsOfYear(
  list: GameAchievements[],
  games: Game[],
  year: number,
): { count: number; completed: { gameId: string; title: string; date: string }[]; rarest: { title: string; name: string; percent: number } | null } {
  const titles = new Map(games.map((g) => [g.id, g.title]));
  let count = 0;
  let rarest: { title: string; name: string; percent: number } | null = null;
  // Los completados del año, por juego: con qué plataformas y cuándo llegó el último al 100 %.
  const done = new Map<string, { platforms: AchievementPlatform[]; date: string }>();
  for (const g of list) {
    const title = titles.get(g.gameId);
    if (!title || g.total === 0) continue;
    for (const i of g.items) {
      if (!i.unlockedAt || i.undated || yearOf(i.unlockedAt) !== year) continue;
      count++;
      if (i.percent != null && (!rarest || i.percent < rarest.percent)) rarest = { title, name: i.name, percent: i.percent };
    }
    if (g.unlocked === g.total) {
      // Si alguno no tiene fecha, no se sabe cuándo llegó al 100 %.
      const last = g.items.some((i) => i.undated) ? null : g.items.reduce<string | null>((max, i) => (i.unlockedAt && (!max || i.unlockedAt > max) ? i.unlockedAt : max), null);
      if (last && yearOf(last) === year) {
        const prev = done.get(g.gameId);
        const platforms = [...(prev?.platforms ?? []), achievementPlatform(g)];
        done.set(g.gameId, { platforms, date: prev && prev.date > last ? prev.date : last });
      }
    }
  }
  // El juego sale una vez; si tiene logros en varias plataformas, entre paréntesis las que completó.
  const sets = (gameId: string) => list.filter((g) => g.gameId === gameId && g.total > 0).length;
  const completed = [...done].map(([gameId, { platforms, date }]) => {
    const title = titles.get(gameId)!;
    // Dentro de la frase, «a mano» va en minúscula: «Hades (Steam y a mano)».
    const names = PLATFORMS.filter((p) => platforms.includes(p)).map((p) => (p === "mano" ? "a mano" : PLATFORM_LABEL[p]));
    return { gameId, title: sets(gameId) > 1 ? `${title} (${names.join(" y ")})` : title, date };
  });
  completed.sort((a, b) => a.date.localeCompare(b.date));
  return { count, completed, rarest };
}

/** Para Estadísticas: logros conseguidos, juegos al 100 %, la media de completado de los empezados y tus 5 más raros. */
export function achievementTotals(list: GameAchievements[]): {
  unlocked: number;
  complete: number;
  average: number;
  rarest: { gameId: string; item: Achievement }[];
} {
  const withAny = list.filter((g) => g.total > 0 && g.unlocked > 0);
  const unlocked = withAny.reduce((n, g) => n + g.unlocked, 0);
  const complete = withAny.filter((g) => g.unlocked === g.total).length;
  const average = withAny.length ? Math.round(withAny.reduce((n, g) => n + (g.unlocked / g.total) * 100, 0) / withAny.length) : 0;
  const rarest = withAny
    .flatMap((g) => g.items.filter((i) => i.unlockedAt && i.percent != null).map((item) => ({ gameId: g.gameId, item })))
    .sort((a, b) => a.item.percent! - b.item.percent!)
    .slice(0, 5);
  return { unlocked, complete, average, rarest };
}

export type RarityTier = "rarisimo" | "raro" | "comun";

/** Lo raro que es un logro por el % de jugadores que lo tienen: rarísimo por debajo del 5 %, raro del 20 %. */
export function rarityTier(percent: number | null): RarityTier | null {
  if (percent == null) return null;
  if (percent < 5) return "rarisimo";
  if (percent < 20) return "raro";
  return "comun";
}

export const RARITY_LABEL: Record<RarityTier, string> = { rarisimo: "Rarísimo", raro: "Raro", comun: "Común" };
