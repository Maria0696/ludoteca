"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { type WishItem, newId, todayIso } from "./model";
import {
  ESHOP,
  ITAD_SHOPS,
  STEAM,
  type EshopCandidate,
  type StorePrices,
  type SteamCandidate,
  type StoreLow,
  isEshopPlatform,
  newPriceRecords,
  pickEshop,
  pickSteam,
  quotesFor,
} from "./price-watch";
import { useLibrary } from "./store";

/*
 * La app mira sola los precios de la lista de deseos (eShop de Nintendo España, Steam y, por IsThereAnyDeal, Epic Games
 * y Ubisoft), como mucho cada 6 horas al abrirse, y también al pulsar «Mirar ahora». Primero enlaza los deseos que aún
 * no lo están (Steam por IGDB y, si no, por título; el eShop por título, y si hay dudas, «por elegir»; IsThereAnyDeal
 * por el número de Steam o por título) y luego apunta los precios que hayan cambiado. Lo que recuerda (cuándo miró, a
 * quién ya intentó enlazar hoy, quién está por elegir, el mínimo histórico de cada juego en IsThereAnyDeal) se queda
 * en este navegador.
 */

const LAST_KEY = "ludoteca:precios-mirados";
const TRIED_KEY = "ludoteca:precios-intentados";
const PENDING_KEY = "ludoteca:eshop-por-elegir";
const CHANGE_EVENT = "ludoteca:precios-cambiados";
const LOWS_KEY = "ludoteca:minimos-historicos";
const EVERY_MS = 6 * 60 * 60 * 1000;
/** Las tiendas cuyo precio llega por IsThereAnyDeal (Epic, Ubisoft, EA). */
const ITAD_STORES = Object.values(ITAD_SHOPS);

type UpdateWish = (id: string, patch: Partial<WishItem>) => void;
type Links = Map<string, { eshop: string | null; steam: number | null; itad: string | null }>;
/**
 * Lo que ha hecho una pasada. `failed`: las tiendas que no han respondido («el eShop», «Steam», «IsThereAnyDeal»), sin
 * repetir. `pendingTitles`: los deseos que quedan por elegir en el eShop, por su título.
 */
export type SyncResult = { linkedEshop: number; linkedSteam: number; pending: number; pendingTitles: string[]; updated: number; failed: string[]; itadOff?: boolean };

/** Cómo se nombra cada tienda que puede fallar, en el aviso. */
const STORE_NAME: Record<string, string> = { eshop: "el eShop", steam: "Steam", itad: "IsThereAnyDeal" };

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sin almacenamiento: se repetirá la próxima vez, sin más.
  }
}

async function call<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return (await res.json()) as T;
}

/** Pide los precios de ahora de estos deseos y apunta los que hayan cambiado. */
async function refreshPrices(wishes: WishItem[], links: Links, updateWish: UpdateWish): Promise<{ updated: number; failed: string[]; itadOff?: boolean }> {
  const linked = wishes.filter((w) => links.get(w.id)?.eshop || links.get(w.id)?.steam || links.get(w.id)?.itad);
  const eshop = [...new Set(linked.flatMap((w) => links.get(w.id)?.eshop ?? []))];
  const steam = [...new Set(linked.flatMap((w) => links.get(w.id)?.steam ?? []))];
  const itad = [...new Set(linked.flatMap((w) => links.get(w.id)?.itad ?? []))];
  if (!eshop.length && !steam.length && !itad.length) return { updated: 0, failed: [] };
  const res = await call<StorePrices & { ok: boolean; failed?: string[]; itadOff?: boolean; lows?: Record<string, StoreLow> }>("/api/precios", { eshop, steam, itad });
  if (!res.ok) return { updated: 0, failed: ["las tiendas"] };
  if (res.lows && Object.keys(res.lows).length) {
    writeJson(LOWS_KEY, { ...readJson<Record<string, StoreLow>>(LOWS_KEY, {}), ...res.lows });
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
  const today = todayIso();
  let updated = 0;
  for (const w of linked) {
    const link = links.get(w.id)!;
    const records = newPriceRecords(w, quotesFor({ eshopNsuid: link.eshop, steamAppId: link.steam, itadId: link.itad }, res), today, newId);
    if (records.length) {
      updateWish(w.id, { prices: [...w.prices, ...records] });
      updated++;
    }
  }
  return { updated, failed: (res.failed ?? []).map((s) => STORE_NAME[s] ?? s), itadOff: Boolean(res.itadOff) };
}

async function run(wishlist: WishItem[], updateWish: UpdateWish, force: boolean): Promise<SyncResult> {
  const today = todayIso();
  const tried = readJson<Record<string, string>>(TRIED_KEY, {});
  const pending = new Set(readJson<string[]>(PENDING_KEY, []));
  const own = wishlist.filter((w) => !w.demo);
  const links: Links = new Map(own.map((w) => [w.id, { eshop: w.eshopNsuid ?? null, steam: w.steamAppId ?? null, itad: w.itadId ?? null }]));
  // Cada deseo se intenta enlazar una vez al día (salvo al pulsar «Buscar en las tiendas»).
  const due = (kind: string, w: WishItem) => force || tried[`${kind}:${w.id}`] !== today;
  const result: SyncResult = { linkedEshop: 0, linkedSteam: 0, pending: 0, pendingTitles: [], updated: 0, failed: [] };
  const fail = (store: string) => {
    if (!result.failed.includes(store)) result.failed.push(store);
  };

  const steamTodo = own.filter((w) => w.platform === "PC" && w.igdbId != null && w.steamAppId == null && due("steam", w));
  if (steamTodo.length) {
    try {
      const res = await call<{ ok: boolean; steam?: Record<string, number> }>("/api/precios/steam", { igdbIds: [...new Set(steamTodo.map((w) => w.igdbId!))] });
      if (res.ok) {
        for (const w of steamTodo) {
          const appId = res.steam?.[String(w.igdbId)];
          if (appId) {
            updateWish(w.id, { steamAppId: appId });
            links.get(w.id)!.steam = appId;
            result.linkedSteam++;
          }
          tried[`steam:${w.id}`] = today;
        }
      }
    } catch {
      fail("Steam");
    }
  }

  // Los de PC que IGDB no ha enlazado (escritos a mano, o sin su número de Steam): por título, si solo hay un juego igual.
  for (const w of own.filter((w) => w.platform === "PC" && links.get(w.id)!.steam == null && due("steamtitulo", w))) {
    try {
      const res = await call<{ ok: boolean; candidates?: SteamCandidate[] }>(`/api/precios/steam/buscar?q=${encodeURIComponent(w.title)}`);
      if (!res.ok) {
        fail("Steam");
        continue;
      }
      const pick = pickSteam(w.title, res.candidates ?? []);
      if (pick) {
        updateWish(w.id, { steamAppId: pick.appId });
        links.get(w.id)!.steam = pick.appId;
        result.linkedSteam++;
      }
      tried[`steamtitulo:${w.id}`] = today;
    } catch {
      fail("Steam");
    }
  }

  // Los de PC, con IsThereAnyDeal (para Epic Games y Ubisoft): por su número de Steam, que es lo más seguro, y si no,
  // por título. Sin la clave de IsThereAnyDeal en el servidor, no se apunta como intentado: se probará otro día.
  const itadTodo = own.filter((w) => w.platform === "PC" && w.itadId == null && due("itad", w));
  if (itadTodo.length) {
    try {
      const steam = [...new Set(itadTodo.flatMap((w) => links.get(w.id)!.steam ?? []))];
      const titles = [...new Set(itadTodo.map((w) => w.title))];
      const res = await call<{ ok: boolean; reason?: string; steam?: Record<string, string>; titles?: Record<string, string> }>("/api/precios/itad", { steam, titles });
      if (res.ok) {
        for (const w of itadTodo) {
          const appId = links.get(w.id)!.steam;
          const id = (appId != null ? res.steam?.[String(appId)] : undefined) ?? res.titles?.[w.title];
          if (id) {
            updateWish(w.id, { itadId: id });
            links.get(w.id)!.itad = id;
          }
          tried[`itad:${w.id}`] = today;
        }
      } else if (res.reason === "no-configurado") result.itadOff = true;
      else fail("IsThereAnyDeal");
    } catch {
      fail("IsThereAnyDeal");
    }
  }

  for (const w of own.filter((w) => isEshopPlatform(w.platform) && w.eshopNsuid == null && due("eshop", w))) {
    try {
      const res = await call<{ ok: boolean; candidates?: EshopCandidate[] }>(`/api/precios/eshop?q=${encodeURIComponent(w.title)}&plataforma=${encodeURIComponent(w.platform!)}`);
      if (!res.ok) {
        fail("el eShop");
        continue;
      }
      const pick = pickEshop(w.title, res.candidates ?? []);
      if (pick) {
        updateWish(w.id, { eshopNsuid: pick.nsuid });
        links.get(w.id)!.eshop = pick.nsuid;
        pending.delete(w.id);
        result.linkedEshop++;
      } else if (res.candidates?.length) pending.add(w.id);
      else pending.delete(w.id);
      tried[`eshop:${w.id}`] = today;
    } catch {
      fail("el eShop");
    }
  }

  try {
    const prices = await refreshPrices(own, links, updateWish);
    result.updated = prices.updated;
    prices.failed.forEach(fail);
    result.itadOff ||= prices.itadOff;
  } catch {
    fail("las tiendas");
  }

  const ids = new Set(own.map((w) => w.id));
  const stillPending = [...pending].filter((id) => ids.has(id) && !links.get(id)?.eshop);
  result.pending = stillPending.length;
  result.pendingTitles = stillPending.map((id) => own.find((w) => w.id === id)!.title);
  writeJson(TRIED_KEY, Object.fromEntries(Object.entries(tried).filter(([key]) => ids.has(key.split(":")[1]))));
  writeJson(PENDING_KEY, stillPending);
  writeJson(LAST_KEY, new Date().toISOString());
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return result;
}

let running: Promise<SyncResult> | null = null;

/** Enlaza y mira los precios. Si ya hay una vuelta en marcha, devuelve esa. */
export function syncPrices(wishlist: WishItem[], updateWish: UpdateWish, { force = false } = {}): Promise<SyncResult> {
  running ??= run(wishlist, updateWish, force).finally(() => {
    running = null;
  });
  return running;
}

/** Productos del eShop que podrían ser este deseo, con su precio, para elegir. */
export async function eshopOptions(wish: WishItem): Promise<EshopCandidate[]> {
  const res = await call<{ ok: boolean; candidates?: EshopCandidate[] }>(`/api/precios/eshop?q=${encodeURIComponent(wish.title)}&plataforma=${encodeURIComponent(wish.platform ?? "")}`);
  if (!res.ok) throw new Error("El eShop no responde ahora.");
  return res.candidates ?? [];
}

/** Juegos de la tienda de Steam que podrían ser este título, con su precio, para elegir. */
export async function steamOptions(title: string): Promise<SteamCandidate[]> {
  const res = await call<{ ok: boolean; candidates?: SteamCandidate[] }>(`/api/precios/steam/buscar?q=${encodeURIComponent(title)}`);
  if (!res.ok) throw new Error("Steam no responde ahora.");
  return res.candidates ?? [];
}

/** Enlaza un deseo con el juego de Steam elegido y mira su precio enseguida. */
export async function chooseSteam(wish: WishItem, appId: number, updateWish: UpdateWish): Promise<void> {
  const changed = wish.steamAppId != null && wish.steamAppId !== appId;
  let next: WishItem = { ...wish, steamAppId: appId };
  // Al cambiar de juego, los precios de Steam apuntados eran del otro: se borran (si no, mezclarían la gráfica y el
  // mínimo). Y como IsThereAnyDeal se enlaza por el número de Steam, se vuelve a enlazar con el nuevo; si no responde,
  // se queda el de antes.
  if (changed) {
    next = { ...next, prices: wish.prices.filter((p) => p.store !== STEAM) };
    const itad = await itadForSteam(appId);
    if (itad !== undefined && itad !== (wish.itadId ?? null)) {
      next = { ...next, itadId: itad, prices: next.prices.filter((p) => !ITAD_STORES.includes(p.store ?? "")) };
    }
  }
  updateWish(wish.id, { steamAppId: appId, ...(changed ? { prices: next.prices, itadId: next.itadId ?? null } : {}) });
  await refreshPrices([next], new Map([[wish.id, { eshop: next.eshopNsuid ?? null, steam: appId, itad: next.itadId ?? null }]]), updateWish);
}

/** El juego de IsThereAnyDeal de este número de Steam: `null` si no lo tiene, `undefined` si no se ha podido saber. */
async function itadForSteam(appId: number): Promise<string | null | undefined> {
  try {
    const res = await call<{ ok: boolean; steam?: Record<string, string> }>("/api/precios/itad", { steam: [appId], titles: [] });
    return res.ok ? (res.steam?.[String(appId)] ?? null) : undefined;
  } catch {
    return undefined;
  }
}

/** Enlaza un deseo con el producto del eShop elegido y mira su precio enseguida. */
export async function chooseEshop(wish: WishItem, nsuid: string, updateWish: UpdateWish): Promise<void> {
  // Al cambiar de producto, los precios del eShop apuntados eran del otro: se borran.
  const changed = wish.eshopNsuid != null && wish.eshopNsuid !== nsuid;
  const next: WishItem = { ...wish, eshopNsuid: nsuid, prices: changed ? wish.prices.filter((p) => p.store !== ESHOP) : wish.prices };
  updateWish(wish.id, { eshopNsuid: nsuid, ...(changed ? { prices: next.prices } : {}) });
  writeJson(
    PENDING_KEY,
    readJson<string[]>(PENDING_KEY, []).filter((id) => id !== wish.id),
  );
  window.dispatchEvent(new Event(CHANGE_EVENT));
  await refreshPrices([next], new Map([[wish.id, { eshop: nsuid, steam: wish.steamAppId ?? null, itad: wish.itadId ?? null }]]), updateWish);
}

/** Deshace un cambio de tienda: el deseo vuelve a estar enlazado como antes, con sus precios de antes. */
export function restoreLinks(before: WishItem, updateWish: UpdateWish) {
  updateWish(before.id, { steamAppId: before.steamAppId ?? null, eshopNsuid: before.eshopNsuid ?? null, itadId: before.itadId ?? null, prices: before.prices });
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Los deseos que el eShop tiene con varias opciones y hay que elegir (sus ids, en texto estable). */
export function usePendingEshop(): Set<string> {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(PENDING_KEY) ?? "[]";
      } catch {
        return "[]";
      }
    },
    () => "[]",
  );
  return new Set(JSON.parse(raw) as string[]);
}

/** El mínimo histórico de IsThereAnyDeal (Steam, Epic, Ubisoft y EA) de cada juego, por su id allí, según lo último mirado. */
export function useItadLows(): Record<string, StoreLow> {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(LOWS_KEY) ?? "{}";
      } catch {
        return "{}";
      }
    },
    () => "{}",
  );
  return useMemo(() => {
    try {
      return JSON.parse(raw) as Record<string, StoreLow>;
    } catch {
      return {};
    }
  }, [raw]);
}

/** Cuándo se miraron los precios por última vez en este navegador (fecha ISO), o `null` si nunca. */
export function useLastPriceCheck(): string | null {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(LAST_KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
  try {
    return raw ? (JSON.parse(raw) as string) : null;
  } catch {
    return null;
  }
}

/** Al abrir la app (con la biblioteca cargada), mira los precios si hace más de 6 horas de la última vez. */
export function usePriceWatch() {
  const { state, library, actions } = useLibrary();
  useEffect(() => {
    if (state !== "ready") return;
    const last = readJson<string | null>(LAST_KEY, null);
    if (last && Date.now() - new Date(last).getTime() < EVERY_MS) return;
    void syncPrices(library.wishlist, actions.updateWish);
  }, [state, library.wishlist, actions]);
}

export function PriceWatch() {
  usePriceWatch();
  return null;
}
