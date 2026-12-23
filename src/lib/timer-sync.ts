import { type PlaySession, type StoredTimer, readStoredTimer, writeStoredTimer } from "./play-session";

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
