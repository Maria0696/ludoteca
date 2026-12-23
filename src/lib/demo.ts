import { demoBackdropUrl, demoCoverUrl } from "./demo-art";
import type { Copy, Game, GameStatus, Library, Mood, PlayMode, PlayRecord, WishItem } from "./model";
import { newId } from "./model";

/*
 * Datos de demostración. Todo lo que crea este módulo lleva `demo: true`
 * y se retira de una vez desde Ajustes, sin tocar tu colección real.
 * Las carátulas son obras de arte de dominio público (ver demo-art.ts),
 * no arte oficial de los juegos.
 */

const ART_KEY: Record<string, string> = {
  "Kirby y la tierra olvidada": "kirby",
  "The Legend of Zelda: Tears of the Kingdom": "zelda-tears-of-the-kingdom",
};

/** Clave del arte de demostración: el título en minúsculas y con guiones. */
export function demoArtKey(title: string): string {
  return (
    ART_KEY[title] ??
    title
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
  );
}

interface DemoGame {
  title: string;
  status: GameStatus;
  genres: string[];
  modes: PlayMode[];
  moods: Mood[];
  session?: number;
  length?: number;
  rating?: number;
  hours?: number;
  favorite?: boolean;
  completed100?: boolean;
  /** Sin final: no se completa, se juega. */
  endless?: boolean;
  finishedMonthsAgo?: number;
  lastPlayedDaysAgo?: number;
  copies: { platform: string; format: "fisico" | "digital"; acquiredMonthsAgo: number; price?: number; store?: string; edition?: string; availability?: Copy["availability"]; hasCase?: boolean; hasFullArtwork?: boolean; shelf?: string; lentTo?: string }[];
}

const GAMES: DemoGame[] = [
  { title: "Hades", status: "jugando", genres: ["Roguelike", "Acción"], modes: ["solo"], moods: ["accion", "reto", "rapida"], session: 30, length: 22, rating: 9.5, hours: 41, favorite: true, lastPlayedDaysAgo: 1,
    copies: [{ platform: "Switch", format: "digital", acquiredMonthsAgo: 30, price: 24.99, store: "Nintendo eShop", hasCase: true, hasFullArtwork: false, shelf: "Balda 2" }] },
  { title: "Hollow Knight", status: "pausado", genres: ["Metroidvania", "Plataformas"], modes: ["solo"], moods: ["reto", "accion"], session: 60, length: 30, rating: 9, hours: 18, lastPlayedDaysAgo: 120,
    copies: [{ platform: "Switch", format: "digital", acquiredMonthsAgo: 40, price: 14.99, store: "Nintendo eShop", hasCase: true, hasFullArtwork: true, shelf: "Balda 2" }] },
  { title: "Spiritfarer", status: "jugando", genres: ["Gestión", "Aventura"], modes: ["solo", "coop_local"], moods: ["tranquila", "historia"], session: 45, length: 30, rating: 8.5, hours: 12, lastPlayedDaysAgo: 4,
    copies: [{ platform: "Switch", format: "digital", acquiredMonthsAgo: 8, price: 29.99, store: "Nintendo eShop" }] },
  { title: "Metroid Dread", status: "pendiente", genres: ["Metroidvania"], modes: ["solo"], moods: ["accion", "reto"], session: 60, length: 9,
    copies: [{ platform: "Switch", format: "fisico", acquiredMonthsAgo: 26, price: 49.95, store: "GAME", shelf: "Balda 1" }] },
  { title: "Kirby y la tierra olvidada", status: "pendiente", genres: ["Plataformas"], modes: ["solo", "coop_local"], moods: ["tranquila", "accion"], session: 40, length: 12,
    copies: [{ platform: "Switch", format: "fisico", acquiredMonthsAgo: 14, price: 44.9, store: "El Corte Inglés", shelf: "Balda 1" }] },
  { title: "Overcooked! 2", status: "pendiente", genres: ["Cooperativo", "Fiesta"], modes: ["coop_local", "coop_online"], moods: ["rapida", "accion"], session: 20, length: 10,
    copies: [{ platform: "Switch", format: "fisico", acquiredMonthsAgo: 20, price: 19.99, store: "Amazon", shelf: "Balda 1" }] },
  { title: "The Legend of Zelda: Tears of the Kingdom", status: "completado", genres: ["Aventura", "Mundo abierto"], modes: ["solo"], moods: ["historia", "tranquila"], session: 90, length: 60, rating: 10, hours: 132, favorite: true, finishedMonthsAgo: 10,
    copies: [{ platform: "Switch", format: "fisico", acquiredMonthsAgo: 29, price: 69.99, store: "GAME", edition: "Edición coleccionista", shelf: "Balda 1" }] },
  { title: "Celeste", status: "completado", genres: ["Plataformas"], modes: ["solo"], moods: ["reto", "rapida", "historia"], session: 30, length: 8, rating: 9, hours: 14, completed100: true, finishedMonthsAgo: 3,
    copies: [{ platform: "Switch", format: "fisico", acquiredMonthsAgo: 36, price: 29.99, store: "Amazon", shelf: "Balda 1" }, { platform: "PC", format: "digital", acquiredMonthsAgo: 50, price: 4.99, store: "Steam" }] },
  { title: "Unpacking", status: "completado", genres: ["Puzles"], modes: ["solo"], moods: ["tranquila", "rapida"], session: 25, length: 4, rating: 8, hours: 5, finishedMonthsAgo: 2,
    copies: [{ platform: "Switch", format: "digital", acquiredMonthsAgo: 6, price: 19.99, store: "Nintendo eShop" }] },
  { title: "Astro Bot", status: "jugando", genres: ["Plataformas"], modes: ["solo"], moods: ["tranquila", "accion"], session: 30, length: 12, rating: 9, hours: 6, lastPlayedDaysAgo: 2,
    copies: [{ platform: "PS5", format: "fisico", acquiredMonthsAgo: 2, price: 59.99, store: "MediaMarkt", shelf: "Balda 3" }] },
  { title: "It Takes Two", status: "pendiente", genres: ["Aventura", "Cooperativo"], modes: ["coop_local", "coop_online"], moods: ["historia", "accion"], session: 60, length: 14,
    copies: [{ platform: "PS5", format: "fisico", acquiredMonthsAgo: 18, price: 29.99, store: "GAME", shelf: "Balda 3" }, { platform: "PC", format: "digital", acquiredMonthsAgo: 12, availability: "suscripcion" }] },
  { title: "Outer Wilds", status: "pendiente", genres: ["Exploración", "Misterio"], modes: ["solo"], moods: ["historia"], session: 60, length: 18,
    copies: [{ platform: "PS5", format: "digital", acquiredMonthsAgo: 34, price: 12.49, store: "PlayStation Store" }] },
  { title: "Final Fantasy VII Remake", status: "pendiente", genres: ["Rol", "Acción"], modes: ["solo"], moods: ["historia", "accion"], session: 90, length: 35,
    copies: [{ platform: "PS5", format: "fisico", acquiredMonthsAgo: 22, price: 24.95, store: "CEX", edition: "Intergrade", shelf: "Balda 3" }] },
  { title: "Ghost of Tsushima", status: "pausado", genres: ["Acción", "Mundo abierto"], modes: ["solo"], moods: ["historia", "accion"], session: 60, length: 40, rating: 8, hours: 23, lastPlayedDaysAgo: 200,
    copies: [{ platform: "PS5", format: "fisico", acquiredMonthsAgo: 31, price: 39.99, store: "GAME", edition: "Director's Cut", shelf: "Balda 3" }] },
  { title: "Returnal", status: "abandonado", genres: ["Roguelike", "Disparos"], modes: ["solo"], moods: ["reto", "accion"], session: 45, length: 25, rating: 6, hours: 9,
    copies: [{ platform: "PS5", format: "digital", acquiredMonthsAgo: 28, availability: "suscripcion" }] },
  { title: "Red Dead Redemption 2", status: "pausado", genres: ["Aventura", "Mundo abierto"], modes: ["solo"], moods: ["historia", "tranquila"], session: 120, length: 50, rating: 9, hours: 37, lastPlayedDaysAgo: 400,
    copies: [{ platform: "PS4", format: "fisico", acquiredMonthsAgo: 60, price: 19.9, store: "Wallapop", shelf: "Balda 4", lentTo: "Lucía" }] },
  { title: "Inside", status: "completado", genres: ["Puzles", "Plataformas"], modes: ["solo"], moods: ["historia"], session: 60, length: 4, rating: 8.5, hours: 4, finishedMonthsAgo: 26,
    copies: [{ platform: "PS4", format: "digital", acquiredMonthsAgo: 48, price: 4.99, store: "PlayStation Store" }] },
  { title: "Stardew Valley", status: "jugando", endless: true, genres: ["Gestión", "Granja"], modes: ["solo", "coop_online"], moods: ["tranquila", "rapida"], session: 30, length: 60, rating: 9, hours: 88, favorite: true, lastPlayedDaysAgo: 6,
    copies: [{ platform: "PC", format: "digital", acquiredMonthsAgo: 70, price: 13.99, store: "Steam" }] },
  { title: "Disco Elysium", status: "abandonado", genres: ["Rol", "Narrativo"], modes: ["solo"], moods: ["historia"], session: 90, length: 25, rating: 7, hours: 11,
    copies: [{ platform: "PC", format: "digital", acquiredMonthsAgo: 44, price: 9.99, store: "GOG" }] },
  { title: "Baldur's Gate 3", status: "pendiente", genres: ["Rol"], modes: ["solo", "coop_online"], moods: ["historia"], session: 120, length: 75,
    copies: [{ platform: "PC", format: "digital", acquiredMonthsAgo: 11, price: 59.99, store: "Steam" }] },
  { title: "Mario Kart 8 Deluxe", status: "jugando", endless: true, genres: ["Carreras"], modes: ["solo", "competitivo", "coop_local"], moods: ["rapida", "accion"], session: 15, rating: 8, hours: 60, lastPlayedDaysAgo: 9,
    copies: [{ platform: "Switch", format: "fisico", acquiredMonthsAgo: 66, price: 49.99, store: "GAME", shelf: "Balda 1" }] },
  { title: "A Short Hike", status: "pendiente", genres: ["Aventura"], modes: ["solo"], moods: ["tranquila", "rapida"], session: 30, length: 3,
    copies: [{ platform: "PC", format: "digital", acquiredMonthsAgo: 16, price: 6.99, store: "Steam" }] },
];

/** Nota de Metacritic y fecha de salida de cada juego de demostración, para que Estadísticas tenga qué contar. */
const FACTS: Record<string, [metacritic: number, released: string]> = {
  Hades: [93, "2020-09-17"],
  "Hollow Knight": [87, "2017-02-24"],
  Spiritfarer: [84, "2020-08-18"],
  "Metroid Dread": [88, "2021-10-08"],
  "Kirby y la tierra olvidada": [85, "2022-03-25"],
  "Overcooked! 2": [81, "2018-08-07"],
  "The Legend of Zelda: Tears of the Kingdom": [96, "2023-05-12"],
  Celeste: [92, "2018-01-25"],
  Unpacking: [84, "2021-11-02"],
  "Astro Bot": [94, "2024-09-06"],
  "It Takes Two": [89, "2021-03-26"],
  "Outer Wilds": [85, "2019-05-28"],
  "Final Fantasy VII Remake": [87, "2020-04-10"],
  "Ghost of Tsushima": [83, "2020-07-17"],
  Returnal: [86, "2021-04-30"],
  "Red Dead Redemption 2": [97, "2018-10-26"],
  Inside: [87, "2016-06-29"],
  "Stardew Valley": [89, "2016-02-26"],
  "Disco Elysium": [91, "2019-10-15"],
  "Baldur's Gate 3": [96, "2023-08-03"],
  "Mario Kart 8 Deluxe": [92, "2017-04-28"],
  "A Short Hike": [85, "2019-07-30"],
};

const WISHES: { title: string; platform: string; priority: WishItem["priority"]; target?: number; notes?: string; genres: string[]; prices?: { amount: number; store: string; daysAgo: number }[] }[] = [
  { title: "Hollow Knight: Silksong", platform: "Switch 2", priority: "alta", target: 15, genres: ["Metroidvania"], prices: [{ amount: 19.5, store: "Nintendo eShop", daysAgo: 12 }] },
  { title: "Split Fiction", platform: "PS5", priority: "alta", target: 30, notes: "Para jugar en pareja después de It Takes Two.", genres: ["Cooperativo"], prices: [{ amount: 49.99, store: "PlayStation Store", daysAgo: 40 }, { amount: 37.9, store: "Amazon", daysAgo: 3 }] },
  { title: "Okami HD", platform: "Switch", priority: "media", target: 12, genres: ["Aventura"] },
  { title: "Pentiment", platform: "PC", priority: "baja", genres: ["Narrativo"], notes: "Esperar a una rebaja." },
];

function isoDaysAgo(today: Date, days: number): string {
  const d = new Date(today);
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export function createDemoLibrary(today = new Date()): Library {
  const games: Game[] = [];
  const copies: Copy[] = [];

  GAMES.forEach((d, index) => {
    const id = newId();
    const created = new Date(today.getTime() - (GAMES.length - index) * 86_400_000 * 9).toISOString();
    games.push({
      id,
      title: d.title,
      coverUrl: demoCoverUrl(demoArtKey(d.title)),
      backdropUrl: demoBackdropUrl(demoArtKey(d.title)),
      igdbId: null,
      genres: d.genres,
      tags: [],
      status: d.status,
      completed100: d.completed100 ?? false,
      endless: d.endless ?? false,
      favorite: d.favorite ?? false,
      rating: d.rating ?? null,
      hoursPlayed: d.hours ?? null,
      notes: null,
      // Empezado siempre antes de la última partida y de la fecha de fin.
      startedAt:
        d.status !== "pendiente"
          ? isoDaysAgo(today, Math.max(d.lastPlayedDaysAgo ?? 0, (d.finishedMonthsAgo ?? 0) * 30) + 40)
          : null,
      finishedAt: d.finishedMonthsAgo != null ? isoDaysAgo(today, d.finishedMonthsAgo * 30) : null,
      pastRuns: [],
      saga: null,
      sagaOrder: null,
      lastPlayedAt: d.lastPlayedDaysAgo != null ? isoDaysAgo(today, d.lastPlayedDaysAgo) : d.finishedMonthsAgo != null ? isoDaysAgo(today, d.finishedMonthsAgo * 30) : null,
      modes: d.modes,
      moods: d.moods,
      sessionMinutes: d.session ?? null,
      lengthHours: d.length ?? null,
      metacritic: FACTS[d.title]?.[0] ?? null,
      releaseDate: FACTS[d.title]?.[1] ?? null,
      createdAt: created,
      updatedAt: created,
      demo: true,
    });
    for (const c of d.copies) {
      copies.push({
        id: newId(),
        gameId: id,
        platform: c.platform,
        edition: c.edition ?? null,
        format: c.format,
        availability: c.availability ?? "comprado",
        subscriptionService: c.availability === "suscripcion" ? (c.platform === "PC" ? "PC Game Pass" : "PlayStation Plus") : null,
        acquiredAt: isoDaysAgo(today, c.acquiredMonthsAgo * 30),
        pricePaid: c.price ?? null,
        store: c.store ?? null,
        hasCase: c.hasCase ?? (c.format === "fisico" ? true : null),
        hasFullArtwork: c.hasFullArtwork ?? (c.format === "fisico" ? true : null),
        artworkUrl: null,
        shelfLocation: c.shelf ?? null,
        lentTo: c.lentTo ?? null,
        lentAt: c.lentTo ? isoDaysAgo(today, 20) : null,
        createdAt: created,
        updatedAt: created,
        demo: true,
      });
    }
  });

  const stamp = today.toISOString();
  const wishlist: WishItem[] = WISHES.map((w) => ({
    id: newId(),
    title: w.title,
    coverUrl: demoCoverUrl(demoArtKey(w.title)),
    igdbId: null,
    platform: w.platform,
    priority: w.priority,
    targetPrice: w.target ?? null,
    notes: w.notes ?? null,
    genres: w.genres,
    prices: (w.prices ?? []).map((p) => ({ id: newId(), amount: p.amount, store: p.store, date: isoDaysAgo(today, p.daysAgo) })),
    createdAt: stamp,
    updatedAt: stamp,
    demo: true,
  }));

  return { games, copies, wishlist, extras: [], wraps: [], achievements: [], plays: demoPlays(games, today), settings: { steamId: null } };
}

/**
 * Unas partidas cronometradas de los juegos de la demo que estás jugando, repartidas por los últimos meses (siempre
 * las mismas, para que la demo se vea igual cada vez): para ver «Tus partidas» y las horas por mes.
 */
const DEMO_PLAYS: { title: string; daysAgo: number; hour: number; minutes: number }[] = [
  { title: "Hades", daysAgo: 1, hour: 21, minutes: 45 },
  { title: "Hades", daysAgo: 3, hour: 22, minutes: 60 },
  { title: "Hades", daysAgo: 9, hour: 18, minutes: 35 },
  { title: "Hades", daysAgo: 40, hour: 20, minutes: 90 },
  { title: "Hades", daysAgo: 75, hour: 19, minutes: 50 },
  { title: "Spiritfarer", daysAgo: 4, hour: 17, minutes: 70 },
  { title: "Spiritfarer", daysAgo: 33, hour: 16, minutes: 55 },
  { title: "Astro Bot", daysAgo: 2, hour: 12, minutes: 40 },
  { title: "Astro Bot", daysAgo: 60, hour: 11, minutes: 120 },
  { title: "Stardew Valley", daysAgo: 6, hour: 23, minutes: 100 },
  { title: "Stardew Valley", daysAgo: 100, hour: 22, minutes: 150 },
  { title: "Stardew Valley", daysAgo: 130, hour: 21, minutes: 80 },
  { title: "Mario Kart 8 Deluxe", daysAgo: 9, hour: 20, minutes: 25 },
  { title: "Mario Kart 8 Deluxe", daysAgo: 150, hour: 19, minutes: 45 },
];

function demoPlays(games: Game[], today: Date): PlayRecord[] {
  const byTitle = new Map(games.map((g) => [g.title, g.id]));
  return DEMO_PLAYS.flatMap((p) => {
    const gameId = byTitle.get(p.title);
    if (!gameId) return [];
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - p.daysAgo, p.hour, 5);
    return [{ id: newId(), gameId, startedAt: start.toISOString(), minutes: p.minutes, createdAt: start.toISOString() }];
  });
}
