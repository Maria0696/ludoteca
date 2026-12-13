import { useEffect, useState, useSyncExternalStore } from "react";

/*
 * El cronómetro de partida: «Inserta moneda» → «Cronometrar la partida». Se guarda en este navegador con la hora a la
 * que empezó (no con un contador), así que sigue contando aunque cierres la app o se apague la pantalla. Solo uno a la vez.
 */

export interface PlaySession {
  gameId: string;
  /** Su título y su carátula al empezar, para la barra de abajo (sin buscar el juego en cada página). */
  title: string;
  cover: string | null;
  /** Desde cuándo corre (ms), o `null` en pausa. */
  runningSince: number | null;
  /** Lo jugado antes de la última pausa (ms). */
  accMs: number;
  /** Con «Game over» pulsado: está parado y se ve el resumen para sumarlo. */
  ending?: boolean;
}

const KEY = "ludoteca:partida";
const EVENT = "ludoteca:partida";

let cachedRaw: string | null = null;
let cached: PlaySession | null = null;

function parse(raw: string | null): PlaySession | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as PlaySession;
    if (typeof s?.gameId !== "string" || typeof s.accMs !== "number") return null;
    return { gameId: s.gameId, title: String(s.title ?? ""), cover: s.cover ?? null, runningSince: typeof s.runningSince === "number" ? s.runningSince : null, accMs: Math.max(0, s.accMs), ending: s.ending === true || undefined };
  } catch {
    return null;
  }
}

function snapshot(): PlaySession | null {
  const raw = localStorage.getItem(KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parse(raw);
  }
  return cached;
}

function save(next: PlaySession | null) {
  if (next) localStorage.setItem(KEY, JSON.stringify(next));
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => e.key === KEY && onChange();
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** La partida en marcha (o en pausa), si hay una; en todas las pestañas a la vez. */
export function usePlaySession(): PlaySession | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}

/** Lo jugado hasta `now` (ms). */
export const elapsedMs = (s: PlaySession, now = Date.now()) => s.accMs + (s.runningSince != null ? Math.max(0, now - s.runningSince) : 0);

/** Empieza a contar la partida de un juego (si ya había otra, la sustituye: quien llama lo evita). */
export function startSession(game: { id: string; title: string; coverUrl?: string | null }) {
  save({ gameId: game.id, title: game.title, cover: game.coverUrl ?? null, runningSince: Date.now(), accMs: 0 });
}

/** Pausa: guarda lo jugado y deja de contar. */
export function pauseSession() {
  const s = snapshot();
  if (!s || s.runningSince == null) return;
  save({ ...s, accMs: elapsedMs(s), runningSince: null });
}

/** Sigue contando (también tras «Seguir jugando» en el resumen). */
export function resumeSession() {
  const s = snapshot();
  if (!s) return;
  save({ ...s, runningSince: s.runningSince ?? Date.now(), ending: undefined });
}

/** «Game over»: para el tiempo y enseña el resumen. */
export function askEndSession() {
  const s = snapshot();
  if (!s) return;
  save({ ...s, accMs: elapsedMs(s), runningSince: null, ending: true });
}

/** Cierra el resumen sin sumar ni descartar: la partida queda en pausa. */
export function closeEndSession() {
  const s = snapshot();
  if (!s) return;
  save({ ...s, ending: undefined });
}

/** Termina la partida (sumada o descartada). */
export function clearSession() {
  save(null);
}

/** El reloj: «01:25:07». */
export function clockLabel(ms: number) {
  const total = Math.floor(ms / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
}

/** «1 h 25 min», «40 min». */
export function minutesLabel(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

/** Vuelve a pintar cada segundo mientras `active`: para el reloj. */
export function useTick(active: boolean) {
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [active]);
}
