"use client";

import { useEffect } from "react";
import type { LaunchesResponse } from "./catalog";
import { daysBetween, isUpcoming, launchFor, launchPatch } from "./launch";
import { type WishItem, todayIso } from "./model";
import { useLibrary } from "./store";

/*
 * Al abrir la app, pone al día cuándo salen los deseos enlazados con IGDB: los que aún no han salido, una vez al día
 * (las fechas cambian a menudo); los que no tienen fecha (los nuevos, o los que IGDB no fecha), una vez a la semana. Los
 * que ya salieron no se vuelven a mirar. Lo que recuerda (cuándo miró cada juego, con la fecha ya guardada) se queda en
 * este navegador.
 */

// «-2»: las marcas de la primera versión pudieron quedar puestas sin la fecha guardada (antes de la migración 0025);
// con otro nombre, se ignoran y se vuelve a mirar todo una vez. La vieja se borra.
const CHECKED_KEY = "ludoteca:lanzamientos-mirados-2";
const OLD_KEY = "ludoteca:lanzamientos-mirados";
const BATCH = 50;

type UpdateWish = (id: string, patch: Partial<WishItem>) => void;

function readChecked(): Record<string, string> {
  try {
    window.localStorage.removeItem(OLD_KEY);
    return JSON.parse(window.localStorage.getItem(CHECKED_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function writeChecked(value: Record<string, string>) {
  try {
    window.localStorage.setItem(CHECKED_KEY, JSON.stringify(value));
  } catch {
    // Sin almacenamiento: se mirará otra vez, sin más.
  }
}

/** Los deseos que toca mirar hoy (ver arriba). */
export function launchesToCheck(wishlist: WishItem[], checked: Record<string, string>, today: string): WishItem[] {
  return wishlist.filter((w) => {
    if (w.demo || w.igdbId == null) return false;
    const last = checked[String(w.igdbId)];
    if (w.launch == null) return !last || daysBetween(last, today) >= 7;
    return isUpcoming(w.launch, today) && last !== today;
  });
}

let running = false;
/** Los juegos ya mirados desde que se abrió la app: no se repiten (si un guardado falla, se reintenta la próxima vez). */
const askedNow = new Set<number>();

/** Mira las fechas que toque y apunta las que hayan cambiado. Si IGDB no responde, se intentará la próxima vez. */
export async function syncLaunches(wishlist: WishItem[], updateWish: UpdateWish): Promise<void> {
  if (running) return;
  const today = todayIso();
  const checked = readChecked();
  const due = launchesToCheck(wishlist, checked, today).filter((w) => !askedNow.has(w.igdbId!));
  if (!due.length) return;
  running = true;
  try {
    const ids = [...new Set(due.map((w) => w.igdbId!))];
    for (let i = 0; i < ids.length; i += BATCH) {
      const batch = ids.slice(i, i + BATCH);
      const res = (await fetch("/api/catalogo/lanzamientos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ igdbIds: batch }),
      })
        .then((r) => r.json())
        .catch(() => null)) as LaunchesResponse | null;
      if (!res?.ok) break;
      for (const id of batch) askedNow.add(id);
      // Un juego con una fecha nueva no se da por mirado hasta la próxima vez, cuando ya esté guardada: si el guardado
      // falla (y la app deshace el cambio), se vuelve a intentar al abrirla.
      const changed = new Set<number>();
      for (const w of due) {
        const info = w.igdbId != null && batch.includes(w.igdbId) ? res.launches[String(w.igdbId)] : undefined;
        if (!info) continue;
        const launch = launchFor(w, info);
        if (launch !== (w.launch ?? null)) {
          updateWish(w.id, launchPatch(w, launch, today));
          changed.add(w.igdbId!);
        }
      }
      for (const id of batch) if (!changed.has(id)) checked[String(id)] = today;
    }
    // Solo se recuerdan los juegos que siguen en la lista.
    const kept = new Set(wishlist.flatMap((w) => (w.igdbId != null ? [String(w.igdbId)] : [])));
    writeChecked(Object.fromEntries(Object.entries(checked).filter(([id]) => kept.has(id))));
  } finally {
    running = false;
  }
}

/**
 * La fecha de un deseo recién añadido en otra plataforma: la de IGDB para esa plataforma (puede salir otro día que en
 * la que ya tenías). Si IGDB no responde o no tiene fecha, se queda la copiada.
 */
export async function refreshLaunch(wish: WishItem, updateWish: UpdateWish): Promise<void> {
  if (wish.igdbId == null) return;
  const res = (await fetch("/api/catalogo/lanzamientos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ igdbIds: [wish.igdbId] }),
  })
    .then((r) => r.json())
    .catch(() => null)) as LaunchesResponse | null;
  const info = res?.ok ? res.launches[String(wish.igdbId)] : undefined;
  const launch = info ? launchFor(wish, info) : null;
  if (launch && launch !== (wish.launch ?? null)) updateWish(wish.id, { launch });
}

/** Con la biblioteca cargada (y cada vez que cambia la lista de deseos), mira las fechas que toque. */
export function LaunchWatch() {
  const { state, library, actions } = useLibrary();
  useEffect(() => {
    if (state !== "ready") return;
    void syncLaunches(library.wishlist, actions.updateWish);
  }, [state, library.wishlist, actions]);
  return null;
}
