import type { SupabaseClient } from "@supabase/supabase-js";
import { type PlaySession, type StoredTimer, onLocalTimerChange, parseSession, readStoredTimer, writeStoredTimer } from "./play-session";

/*
 * La partida en marcha en todos tus dispositivos (idea 51). Este navegador guarda la suya al momento; al volver a la app
 * se pone al día con Supabase y gana el cambio más reciente: lo de Supabase se adopta, o lo de aquí se sube.
 */

/** La partida tal como está en Supabase: la sesión (o `null`, terminada) y la hora de su último cambio (ms). */
export interface RemoteTimer {
  session: PlaySession | null;
  updatedAt: number;
}

/** Dónde vive la partida compartida (la tabla `play_timer`, o uno de mentira en las pruebas). */
export interface TimerRemote {
  /** `null` si aún no hay fila. */
  get(): Promise<RemoteTimer | null>;
  put(t: RemoteTimer): Promise<void>;
  /** Si una partida con ese id ya está en el historial (sumada en otro dispositivo). */
  hasPlay?(id: string): Promise<boolean>;
}

/** Lo guardado en este navegador. */
export interface TimerLocal {
  read(): StoredTimer;
  write(t: StoredTimer): void;
}

/**
 * Qué hacer: adoptar lo de Supabase si es más nuevo, o subir lo de aquí si lo es. Sin fila en Supabase, se sube lo de aquí
 * si hay algo que contar (una partida, o un cambio sin subir). Con la misma hora, nada.
 */
export function mergeTimer(local: StoredTimer, remote: RemoteTimer | null): { adopt: RemoteTimer | null; push: boolean } {
  if (!remote) return { adopt: null, push: local.session != null || !local.pushed };
  if (remote.updatedAt > local.updatedAt) return { adopt: remote, push: false };
  return { adopt: null, push: local.updatedAt > remote.updatedAt };
}

/** Se pone al día con Supabase. Si falla (sin conexión, o sin la tabla), no cambia nada y el cronómetro sigue aquí. */
export async function syncTimer(local: TimerLocal, remote: TimerRemote): Promise<void> {
  try {
    const { adopt, push } = mergeTimer(local.read(), await remote.get());
    if (adopt) local.write({ session: adopt.session, updatedAt: adopt.updatedAt, pushed: true });
    if (!push) return;
    const sent = local.read();
    await remote.put({ session: sent.session, updatedAt: sent.updatedAt });
    // Subido: si mientras tanto no ha cambiado nada aquí, queda marcado.
    const now = local.read();
    if (now.updatedAt === sent.updatedAt && !now.pushed) local.write({ ...now, pushed: true });
  } catch {
    // Ya se intentará al volver a la app.
  }
}

/** Lo guardado en `localStorage`. */
export const browserTimerLocal: TimerLocal = { read: readStoredTimer, write: writeStoredTimer };

/**
 * Si `now` sigue siendo la partida `before`: la misma por su id o, en las de antes de tenerlo, por el juego y cuándo
 * empezó. Antes de sumar: si ya no lo es, se sumó o se descartó en otro dispositivo.
 */
export function stillCurrent(before: PlaySession, now: PlaySession | null): boolean {
  if (!now) return false;
  if (before.id || now.id) return before.id === now.id;
  return before.gameId === now.gameId && before.firstStartedAt === now.firstStartedAt;
}

/** La fila de la usuaria en `play_timer` (una por cuenta; la protege RLS). */
export function supabaseTimerRemote(db: SupabaseClient): TimerRemote {
  return {
    async get() {
      const { data, error } = await db.from("play_timer").select("session, updated_at").maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      const updatedAt = Date.parse(data.updated_at as string);
      return { session: parseSession(data.session), updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0 };
    },
    async put(t) {
      const row = { session: t.session, updated_at: new Date(t.updatedAt).toISOString() };
      const { error } = await db.from("play_timer").upsert(row, { onConflict: "owner_id" });
      if (error) throw new Error(error.message);
    },
    async hasPlay(id) {
      const { data, error } = await db.from("play_sessions").select("id").eq("id", id).maybeSingle();
      if (error) throw new Error(error.message);
      return data != null;
    },
  };
}

let current: TimerRemote | null = null;

/** El remoto con el que se sincroniza ahora (solo con cuenta); `null` sin cuenta. */
export function setTimerRemote(r: TimerRemote | null) {
  current = r;
}

export function currentTimerRemote(): TimerRemote | null {
  return current;
}

/** Cada cuánto se pone al día mientras la app está a la vista. */
const EVERY_MS = 60_000;

/**
 * Se pone al día ya, al volver a la app (a la vista, con el foco o con conexión), cada minuto mientras se ve y tras cada
 * cambio hecho aquí. De una en una: si se pide otra mientras corre, se hace al acabar. Devuelve cómo pararlo.
 */
export function startTimerSync(remote: TimerRemote): () => void {
  let running = false;
  let again = false;
  const run = () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    void syncTimer(browserTimerLocal, remote).finally(() => {
      running = false;
      if (again) {
        again = false;
        run();
      }
    });
  };
  const onVisible = () => document.visibilityState === "visible" && run();
  run();
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", run);
  window.addEventListener("online", run);
  const stopLocal = onLocalTimerChange(run);
  const tick = window.setInterval(onVisible, EVERY_MS);
  return () => {
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", run);
    window.removeEventListener("online", run);
    stopLocal();
    window.clearInterval(tick);
  };
}
