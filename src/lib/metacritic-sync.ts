"use client";

import { useEffect, useRef } from "react";
import type { MetacriticReply } from "./metacritic";
import type { Copy, Game } from "./model";
import { useLibrary } from "./store";

/*
 * La nota de Metacritic de los juegos de PC, sola: unos pocos juegos sin nota cada vez, con la de su ficha de Steam.
 * Los que solo tienes en consola no la reciben (en su ficha está «Buscar en Metacritic»). Nunca se cambia una nota
 * que ya esté puesta.
 */

/** Los juegos ya mirados sin nota (o que no están en Steam): `{ id del juego: cuándo }`. */
const SEEN_KEY = "ludoteca:metacritic-mirado";
/** Pasado este tiempo se vuelven a mirar, por si Steam ya tiene su nota. */
const RETRY_MS = 30 * 24 * 60 * 60 * 1000;
/** Juegos por vuelta: lejos del límite de Steam (unas 200 consultas cada 5 minutos). */
const PER_RUN = 20;

/** Los que toca mirar ahora: de PC, sin nota, con enlace a Steam o a IGDB y no mirados hace poco. Primero los de Steam. */
export function metacriticCandidates(games: Game[], copies: Copy[], seen: Record<string, string>, now: number): Game[] {
  const onPc = new Set(copies.filter((c) => c.platform === "PC").map((c) => c.gameId));
  const recent = (id: string) => {
    const at = seen[id] ? Date.parse(seen[id]) : NaN;
    return Number.isFinite(at) && now - at < RETRY_MS;
  };
  return games
    .filter((g) => g.metacritic == null && !g.demo && onPc.has(g.id) && (g.steamAppId || g.igdbId) && !recent(g.id))
    .sort((a, b) => Number(!a.steamAppId) - Number(!b.steamAppId))
    .slice(0, PER_RUN);
}

function readSeen(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function remember(ids: string[]) {
  if (!ids.length) return;
  const stamp = new Date().toISOString();
  const seen = readSeen();
  for (const id of ids) seen[id] = stamp;
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // Sin almacenamiento: se volverán a mirar, sin más.
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return (await res.json()) as T;
}

let running = false;
/** Sin Steam en el servidor (o sin permiso), no se vuelve a intentar hasta recargar. */
let stopped = false;

/** Una vuelta: devuelve las notas encontradas, `{ id del juego: nota }`. */
async function lookUp(candidates: Game[]): Promise<Record<string, number>> {
  const appOf = new Map<string, number>();
  const notOnSteam: string[] = [];
  for (const g of candidates) if (g.steamAppId) appOf.set(g.id, g.steamAppId);

  // Los que no están enlazados con Steam: IGDB dice cuál es su juego de Steam.
  const viaIgdb = candidates.filter((g) => !g.steamAppId && g.igdbId);
  if (viaIgdb.length) {
    const links = await post<{ ok: boolean; steam?: Record<string, number> }>("/api/precios/steam", { igdbIds: viaIgdb.map((g) => g.igdbId) }).catch(() => null);
    if (links?.ok) {
      for (const g of viaIgdb) {
        const appId = links.steam?.[String(g.igdbId)];
        if (appId) appOf.set(g.id, appId);
        else notOnSteam.push(g.id);
      }
    }
  }
  remember(notOnSteam);
  if (!appOf.size) return {};

  const reply = await post<MetacriticReply>("/api/metacritic", { appIds: [...new Set(appOf.values())] }).catch(() => null);
  if (!reply) return {};
  if (!reply.ok) {
    if (reply.reason !== "mal-pedido") stopped = true;
    return {};
  }
  const found: Record<string, number> = {};
  const noScore: string[] = [];
  for (const [gameId, appId] of appOf) {
    if (!(String(appId) in reply.scores)) continue;
    const score = reply.scores[String(appId)];
    if (score == null) noScore.push(gameId);
    else found[gameId] = score;
  }
  remember(noScore);
  return found;
}

/** Va en la carcasa: al cargar la biblioteca y al añadir juegos o copias, busca la nota de unos pocos juegos de PC. */
export function MetacriticWatch() {
  const { state, library, actions } = useLibrary();
  const latest = useRef(library);
  // La biblioteca al día, para mirar al guardar si el juego sigue sin nota (antes que la vuelta, que va detrás).
  useEffect(() => {
    latest.current = library;
  });

  useEffect(() => {
    if (state !== "ready" || running || stopped) return;
    const candidates = metacriticCandidates(latest.current.games, latest.current.copies, readSeen(), Date.now());
    if (!candidates.length) return;
    running = true;
    void lookUp(candidates)
      .then((found) => {
        // Solo si sigue sin nota: la que pongas tú, aunque sea mientras se miraba, gana.
        const patches = Object.entries(found)
          .filter(([id]) => latest.current.games.find((g) => g.id === id)?.metacritic == null)
          .map(([id, metacritic]) => ({ id, patch: { metacritic } }));
        if (patches.length) actions.updateGames(patches);
      })
      .catch(() => {})
      .finally(() => {
        running = false;
      });
    // Una vez al cargar y cada vez que cambia el número de juegos o de copias, no a cada cambio.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, library.games.length, library.copies.length]);

  return null;
}
