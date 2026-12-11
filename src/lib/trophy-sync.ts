"use client";

import { useSyncExternalStore } from "react";
import { type Game, type GameAchievements, type Library, newId, nowIso } from "./model";
import type { PsnTitle } from "./trophies";
import type { useLibrary } from "./store";

/*
 * Trofeos de PlayStation, en el navegador: la lista de tus juegos con trofeos (para enlazar uno) y traer los trofeos de un
 * juego enlazado. El último fallo (código caducado, PlayStation caído) se recuerda en este navegador para avisar en la
 * ficha, y se borra al traerlos bien.
 */

const ERROR_KEY = "ludoteca:trofeos-error";
const CHANGE_EVENT = "ludoteca:trofeos-cambiados";
const DOWN = "PlayStation no responde ahora; prueba en un rato.";

export type TrophyActions = Pick<ReturnType<typeof useLibrary>["actions"], "saveAchievements">;
type Failure = { ok: false; reason?: string; message?: string };

function setError(message: string | null) {
  try {
    if (message) window.localStorage.setItem(ERROR_KEY, message);
    else window.localStorage.removeItem(ERROR_KEY);
  } catch {
    // Sin almacenamiento: el aviso se queda en lo que se ve ahora.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Pregunta a una ruta de trofeos; si no contesta o contesta con un fallo, lanza un Error con lo que hay que decir. */
async function call<T>(url: string, body?: unknown): Promise<T> {
  let res: (T & { ok: true }) | Failure;
  try {
    const r = await fetch(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    res = await r.json();
  } catch {
    throw new Error(DOWN);
  }
  if (!res.ok) throw new Error(res.message || DOWN);
  return res;
}

/** Tus juegos con trofeos de PlayStation. Si falla, lo recuerda para avisar. */
export async function listPsnTitles(): Promise<PsnTitle[]> {
  try {
    return (await call<{ titles: PsnTitle[] }>("/api/trofeos/juegos")).titles;
  } catch (e) {
    setError((e as Error).message);
    throw e;
  }
}

/**
 * Trae los trofeos de un juego enlazado (`link`, `"NPWR…:trophy2"`) y los guarda en su fila: la misma si ya tenía logros
 * (a mano o de PlayStation), que se sustituyen. Si falla, lo guardado no se toca.
 */
export async function bringTrophies(game: Game, link: string, rec: GameAchievements | undefined, actions: TrophyActions): Promise<void> {
  try {
    const got = await call<{ total: number; unlocked: number; items: GameAchievements["items"] }>("/api/trofeos", { link });
    const stamp = nowIso();
    actions.saveAchievements([
      {
        id: rec?.id ?? newId(),
        gameId: game.id,
        steamAppId: null,
        psnId: link,
        total: got.total,
        unlocked: got.unlocked,
        items: got.items,
        checkedAt: stamp,
        createdAt: rec?.createdAt ?? stamp,
        updatedAt: stamp,
      },
    ]);
    setError(null);
  } catch (e) {
    setError((e as Error).message);
    throw e;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** El último fallo al hablar con PlayStation, o `null` si la última vez fue bien. */
export function usePsnError(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(ERROR_KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
}

/** Los juegos con trofeos de PlayStation enlazados. */
export const psnLinked = (library: Library) => library.achievements.filter((a) => a.psnId);
