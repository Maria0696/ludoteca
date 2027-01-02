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
  /** Cuándo (en tiempo jugado, ms) preguntar «¿Sigues jugando?»; sin él, a las 3 h. */
  checkAt?: number;
  /** Con «No, ya paré»: lo jugado se cuenta hasta la pregunta, no hasta ahora. */
  capped?: boolean;
  /** Cuándo se pausó (ms): para proponer «Paré a las…» al ajustar el tiempo con la hora. */
  pausedAt?: number;
  /**
   * Cuándo empezó de verdad (ms), con pausas y todo: para guardar la partida. Lo cambia corregir con la hora de empezar;
   * corregir solo los minutos, no. Las partidas empezadas antes de guardarlo no lo tienen (ver `sessionStart`).
   */
  firstStartedAt?: number;
  /** Su id, el mismo que llevará en el historial al sumarla: así se sabe si es la misma partida en otro dispositivo. */
  id?: string;
}

/**
 * Lo que se guarda: la partida (o `null`, ya terminada) con la hora de su último cambio (ms, en el dispositivo que lo
 * hizo) y si ese cambio ya se subió a Supabase. Entre dispositivos gana el cambio más reciente.
 */
export interface StoredTimer {
  session: PlaySession | null;
  updatedAt: number;
  pushed: boolean;
}

/** Cada cuánto tiempo jugado se pregunta «¿Sigues jugando?», por si se olvidó pararlo. */
export const CHECK_MS = 3 * 3600_000;

const KEY = "ludoteca:partida";
const EVENT = "ludoteca:partida";

/** Solo los cambios hechos en esta pestaña (no los que llegan de Supabase): para subirlos. */
const LOCAL_EVENT = "ludoteca:partida-local";

const EMPTY: StoredTimer = { session: null, updatedAt: 0, pushed: true };

let cachedRaw: string | null = null;
let cached: StoredTimer = EMPTY;

/** Una partida leída de fuera (este navegador o Supabase), o `null` si no lo es. */
export function parseSession(value: unknown): PlaySession | null {
  const s = value as PlaySession | null;
  if (typeof s?.gameId !== "string" || typeof s.accMs !== "number") return null;
  return {
    gameId: s.gameId,
    title: String(s.title ?? ""),
    cover: s.cover ?? null,
    runningSince: typeof s.runningSince === "number" ? s.runningSince : null,
    accMs: Math.max(0, s.accMs),
    ending: s.ending === true || undefined,
    checkAt: typeof s.checkAt === "number" ? s.checkAt : undefined,
    capped: s.capped === true || undefined,
    pausedAt: typeof s.pausedAt === "number" ? s.pausedAt : undefined,
    firstStartedAt: typeof s.firstStartedAt === "number" ? s.firstStartedAt : undefined,
    id: typeof s.id === "string" ? s.id : undefined,
  };
}

/** Lee el sobre de ahora (`v: 2`) o, como se guardaba antes, la partida suelta: esa cuenta como el cambio más viejo. */
function parse(raw: string | null): StoredTimer {
  if (!raw) return EMPTY;
  try {
    const data = JSON.parse(raw) as { v?: unknown; session?: unknown; updatedAt?: unknown; pushed?: unknown } | null;
    if (data?.v === 2) {
      return { session: parseSession(data.session), updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : 0, pushed: data.pushed === true };
    }
    const session = parseSession(data);
    return session ? { session, updatedAt: 0, pushed: false } : EMPTY;
  } catch {
    return EMPTY;
  }
}

/** Lo guardado en este navegador para la partida en marcha. */
export function readStoredTimer(): StoredTimer {
  const raw = localStorage.getItem(KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parse(raw);
  }
  return cached;
}

/** Lo escribe tal cual, sin cambiar su hora, y avisa a esta pestaña (las demás se enteran por el evento `storage`). */
export function writeStoredTimer(t: StoredTimer) {
  localStorage.setItem(KEY, JSON.stringify({ v: 2, session: t.session, updatedAt: t.updatedAt, pushed: t.pushed }));
  window.dispatchEvent(new Event(EVENT));
}

/** Avisa de cada cambio hecho aquí (empezar, pausar, sumar…), para subirlo. */
export function onLocalTimerChange(cb: () => void) {
  window.addEventListener(LOCAL_EVENT, cb);
  return () => window.removeEventListener(LOCAL_EVENT, cb);
}

function snapshot(): PlaySession | null {
  return readStoredTimer().session;
}

/** Un cambio hecho aquí: con su hora y pendiente de subir. */
function save(next: PlaySession | null) {
  writeStoredTimer({ session: next, updatedAt: Date.now(), pushed: false });
  window.dispatchEvent(new Event(LOCAL_EVENT));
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

/** Cuándo toca preguntar «¿Sigues jugando?» (en tiempo jugado, ms). */
export const checkpoint = (s: PlaySession) => s.checkAt ?? CHECK_MS;

/** Si ahora toca preguntar «¿Sigues jugando?»: corriendo y pasada la hora de la pregunta. */
export const isAsking = (s: PlaySession, now = Date.now()) => s.runningSince != null && !s.ending && elapsedMs(s, now) >= checkpoint(s);

/** Desde qué hora habría que contar lo jugado, sin pausas: para proponerla al ajustar el tiempo con la hora. */
export const startedAt = (s: PlaySession, now = Date.now()) => (s.runningSince != null ? now : (s.pausedAt ?? now)) - elapsedMs(s, now);

/**
 * Cuándo empezó la partida (ms, redondeado al minuto), para guardarla: la hora real si se sabe; si no, como si no hubiera
 * habido pausas.
 */
export const sessionStart = (s: PlaySession, now = Date.now()) => Math.round((s.firstStartedAt ?? startedAt(s, now)) / 60000) * 60000;

/**
 * Corrige lo jugado («se me olvidó pausar», «empecé antes»): en pausa sigue en pausa; corriendo, sigue contando desde ahí.
 * Devuelve cómo estaba, para «Deshacer».
 */
export function setPlayed(ms: number, start?: number): PlaySession | null {
  const s = snapshot();
  if (!s) return null;
  const played = Math.max(0, Math.round(ms));
  const running = s.runningSince != null;
  // Si lo pone por encima de la pregunta de las 3 h, la siguiente, dentro de otras 3 h.
  const checkAt = played >= checkpoint(s) ? played + CHECK_MS : s.checkAt;
  save({ ...s, accMs: running ? 0 : played, runningSince: running ? Date.now() - played : null, checkAt, firstStartedAt: start ?? s.firstStartedAt });
  return s;
}

/** «Deshacer» un ajuste: vuelve a como estaba, si sigue siendo la misma partida. */
export function restoreSession(prev: PlaySession) {
  if (snapshot()?.gameId === prev.gameId) save(prev);
}

/** «Sí, sigo»: la próxima pregunta, dentro de otras 3 h jugadas. */
export function keepPlaying() {
  const s = snapshot();
  if (!s) return;
  save({ ...s, checkAt: elapsedMs(s) + CHECK_MS });
}

/** «No, ya paré»: se para y se cuenta hasta la pregunta (la mejor suposición), para corregirlo en el resumen. */
export function stoppedEarlier() {
  const s = snapshot();
  if (!s) return;
  save({ ...s, accMs: Math.min(elapsedMs(s), checkpoint(s)), runningSince: null, ending: true, capped: true });
}

/** Empieza a contar la partida de un juego (si ya había otra, la sustituye: quien llama lo evita). */
export function startSession(game: { id: string; title: string; coverUrl?: string | null }) {
  const now = Date.now();
  save({ gameId: game.id, title: game.title, cover: game.coverUrl ?? null, runningSince: now, accMs: 0, firstStartedAt: now, id: crypto.randomUUID() });
}

/** Pausa: guarda lo jugado y deja de contar. */
export function pauseSession() {
  const s = snapshot();
  if (!s || s.runningSince == null) return;
  save({ ...s, accMs: elapsedMs(s), runningSince: null, pausedAt: Date.now() });
}

/** Sigue contando (también tras «Seguir jugando» en el resumen). */
export function resumeSession() {
  const s = snapshot();
  if (!s) return;
  // Si lo jugado ya pasa de la pregunta (tras «No, ya paré» y «Seguir jugando»), la siguiente, dentro de 3 h.
  const checkAt = s.accMs >= checkpoint(s) ? s.accMs + CHECK_MS : s.checkAt;
  save({ ...s, runningSince: s.runningSince ?? Date.now(), ending: undefined, capped: undefined, checkAt, pausedAt: undefined });
}

/** «Game over»: para el tiempo y enseña el resumen. */
export function askEndSession() {
  const s = snapshot();
  if (!s) return;
  save({ ...s, accMs: elapsedMs(s), runningSince: null, ending: true, capped: undefined, pausedAt: s.runningSince != null ? Date.now() : s.pausedAt });
}

/** Cierra el resumen sin sumar ni descartar: la partida queda en pausa. */
export function closeEndSession() {
  const s = snapshot();
  if (!s) return;
  save({ ...s, ending: undefined });
}

/** Termina la partida (sumada o descartada): queda `null` con su hora, para que gane a la partida en otros dispositivos. */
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
