import { expect, test } from "@playwright/test";
import type { PlaySession, StoredTimer } from "../../src/lib/play-session";
import { type RemoteTimer, type TimerLocal, type TimerRemote, mergeTimer, stillCurrent, syncTimer } from "../../src/lib/timer-sync";

/* La partida en marcha en todos tus dispositivos (idea 51): gana el cambio más reciente. */

const session = (gameId: string): PlaySession => ({ gameId, title: gameId, cover: null, runningSince: 1000, accMs: 0, firstStartedAt: 1000, id: `id-${gameId}` });
const s1 = session("hades");
const s2 = session("celeste");

/** Un navegador de mentira: lo que hay guardado. */
function memoryLocal(start: StoredTimer): TimerLocal & { value: StoredTimer } {
  const local = {
    value: start,
    read: () => local.value,
    write: (t: StoredTimer) => {
      local.value = t;
    },
  };
  return local;
}

/** Un Supabase de mentira: la fila, y cuántas veces se subió. */
function memoryRemote(start: RemoteTimer | null, fail = false): TimerRemote & { value: RemoteTimer | null; puts: number } {
  const remote = {
    value: start,
    puts: 0,
    get: async () => {
      if (fail) throw new Error("relation play_timer does not exist");
      return remote.value;
    },
    put: async (t: RemoteTimer) => {
      if (fail) throw new Error("relation play_timer does not exist");
      remote.puts++;
      remote.value = t;
    },
  };
  return remote;
}

test("gana lo más reciente: Supabase más nuevo se adopta", async () => {
  const start: StoredTimer = { session: s1, updatedAt: 100, pushed: true };
  expect(mergeTimer(start, { session: s2, updatedAt: 200 })).toEqual({ adopt: { session: s2, updatedAt: 200 }, push: false });
  const local = memoryLocal(start);
  await syncTimer(local, memoryRemote({ session: s2, updatedAt: 200 }));
  expect(local.value).toEqual({ session: s2, updatedAt: 200, pushed: true });
});

test("un cambio local sin subir y más nuevo se sube", async () => {
  const start: StoredTimer = { session: s1, updatedAt: 300, pushed: false };
  expect(mergeTimer(start, { session: s2, updatedAt: 200 })).toEqual({ adopt: null, push: true });
  const local = memoryLocal(start);
  const remote = memoryRemote({ session: s2, updatedAt: 200 });
  await syncTimer(local, remote);
  expect(remote.value).toEqual({ session: s1, updatedAt: 300 });
  expect(local.value).toEqual({ session: s1, updatedAt: 300, pushed: true });
});

test("terminar en otro dispositivo borra la partida aquí", async () => {
  const local = memoryLocal({ session: s1, updatedAt: 100, pushed: true });
  await syncTimer(local, memoryRemote({ session: null, updatedAt: 150 }));
  expect(local.value.session).toBeNull();
  expect(local.value.updatedAt).toBe(150);
});

test("sin fila en Supabase, la partida local se sube; sin partida, nada", async () => {
  const remote = memoryRemote(null);
  await syncTimer(memoryLocal({ session: s1, updatedAt: 0, pushed: false }), remote);
  expect(remote.puts).toBe(1);
  expect(remote.value?.session).toEqual(s1);
  const empty = memoryRemote(null);
  await syncTimer(memoryLocal({ session: null, updatedAt: 0, pushed: true }), empty);
  expect(empty.puts).toBe(0);
});

test("una partida de antes del cambio pierde ante Supabase", async () => {
  const local = memoryLocal({ session: s1, updatedAt: 0, pushed: false });
  await syncTimer(local, memoryRemote({ session: s2, updatedAt: 50 }));
  expect(local.value).toEqual({ session: s2, updatedAt: 50, pushed: true });
});

test("si Supabase falla, el local no cambia y no se lanza error", async () => {
  const start: StoredTimer = { session: s1, updatedAt: 300, pushed: false };
  const local = memoryLocal(start);
  await expect(syncTimer(local, memoryRemote({ session: s2, updatedAt: 500 }, true))).resolves.toBeUndefined();
  expect(local.value).toBe(start);
});

test("una partida ya sumada en otro dispositivo no se vuelve a sumar", () => {
  expect(stillCurrent(s1, null)).toBe(false);
  expect(stillCurrent(s1, { ...s1 })).toBe(true);
  expect(stillCurrent(s1, { ...s1, id: "otro" })).toBe(false);
  expect(stillCurrent(s1, s2)).toBe(false);
  // Las de antes del cambio no tienen id: cuenta el juego y cuándo empezó.
  const old: PlaySession = { ...s1, id: undefined };
  expect(stillCurrent(old, { ...old, accMs: 5000 })).toBe(true);
  expect(stillCurrent(old, { ...old, firstStartedAt: 2000 })).toBe(false);
});

test("empate: no se toca nada", async () => {
  const start: StoredTimer = { session: s1, updatedAt: 200, pushed: false };
  expect(mergeTimer(start, { session: s2, updatedAt: 200 })).toEqual({ adopt: null, push: false });
  const local = memoryLocal(start);
  const remote = memoryRemote({ session: s2, updatedAt: 200 });
  await syncTimer(local, remote);
  expect(local.value).toBe(start);
  expect(remote.puts).toBe(0);
});
