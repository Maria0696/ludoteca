import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isSupabaseConfigured, supabaseKey, supabaseUrl } from "@/lib/config";
import { igdbConfigured, launchesByIgdbIds } from "@/lib/igdb";
import { type LaunchInfo, madridToday } from "@/lib/launch";
import { launchNotification, planLaunches } from "@/lib/launch-push";
import { newId, todayIso } from "@/lib/model";
import { notificationFor, planAlerts } from "@/lib/offer-push";
import type { StorePrices } from "@/lib/price-watch";
import { type PushTarget, sendPush, vapidReady } from "@/lib/push";
import { libraryFromRows } from "@/lib/repo/supabase";
import { fetchEshopPrices, fetchItadPrices, fetchSteamPrices, itadKey } from "@/lib/store-prices";

/*
 * Avisos de ofertas: la llama dos veces al día una tarea de GitHub con `Authorization: Bearer <clave>`. Lee de Supabase
 * los deseos con objetivo enlazados a una tienda (la clave la comprueba la función, que guarda solo su huella), mira
 * sus precios, manda una notificación a cada dispositivo si alguno ha bajado a su objetivo y apunta los precios nuevos.
 * Después, lo mismo con los deseos que salen: pone al día su fecha (de IGDB) y avisa el día que sale cada uno.
 * No usa la sesión: en el control de acceso, las rutas de /api se protegen solas.
 */

export const maxDuration = 60;

const BEARER = /^Bearer ([A-Za-z0-9_-]{40,200})$/;

const fail = (status: number, reason: string, message: string) => NextResponse.json({ ok: false, reason, message }, { status });

export async function POST(request: Request) {
  if (!isSupabaseConfigured) return fail(404, "no-configurado", "Sin la nube no hay avisos de ofertas: los datos viven en el navegador.");
  const clave = BEARER.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!clave) return fail(401, "no-autorizado", "Falta la clave de los avisos de ofertas.");
  if (!vapidReady()) return fail(503, "sin-claves", "Faltan las claves de los avisos (VAPID) en el servidor.");

  const db = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const rpc = async (fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { code?: string; message: string } | null }> => {
    try {
      return await db.rpc(fn, args);
    } catch (e) {
      return { data: null, error: { message: e instanceof Error ? e.message : "Supabase no responde." } };
    }
  };

  const watched = await rpc("deseos_vigilados", { clave });
  if (watched.error) {
    // La función responde «clave no válida» con el código 28000.
    if (watched.error.code === "28000") return fail(401, "no-autorizado", "La clave de los avisos de ofertas no es válida.");
    return fail(502, "sin-respuesta", watched.error.message || "Supabase no responde.");
  }
  const data = (watched.data ?? {}) as { wishes?: Record<string, unknown>[]; subscriptions?: PushTarget[] };
  const wishes = libraryFromRows({ wishlist: data.wishes ?? [] }).wishlist;
  const subscriptions = data.subscriptions ?? [];

  // Los precios de ahora. Si una tienda no responde, sus deseos se quedan como estaban hasta la próxima vuelta.
  const eshopIds = [...new Set(wishes.flatMap((w) => w.eshopNsuid ?? []))];
  const steamIds = [...new Set(wishes.flatMap((w) => w.steamAppId ?? []))];
  // Epic Games y Ubisoft, por IsThereAnyDeal: solo con su clave puesta.
  const key = itadKey();
  const itadIds = key ? [...new Set(wishes.flatMap((w) => w.itadId ?? []))] : [];
  const [eshop, steam, itad] = await Promise.allSettled([
    eshopIds.length ? fetchEshopPrices(eshopIds) : Promise.resolve({}),
    steamIds.length ? fetchSteamPrices(steamIds) : Promise.resolve({}),
    itadIds.length ? fetchItadPrices(itadIds, key!) : Promise.resolve({}),
  ]);
  const prices: StorePrices = {};
  const failed: string[] = [];
  if (eshop.status === "fulfilled") prices.eshop = eshop.value;
  else failed.push("eshop");
  if (steam.status === "fulfilled") prices.steam = steam.value;
  else failed.push("steam");
  if (itad.status === "fulfilled") prices.itad = itad.value;
  else failed.push("itad");

  const { changes, notify } = planAlerts(wishes, prices, todayIso(), newId);
  let sent = 0;
  let removed = 0;
  let live = subscriptions;
  const pushAll = async (payload: { title: string; body: string; url: string }) => {
    const results = await Promise.all(live.map(async (s) => ({ s, result: await sendPush(s, payload) })));
    for (const { s, result } of results) {
      if (result === "ok") sent++;
      if (result === "gone" && !(await rpc("quitar_suscripcion", { clave, endpoint: s.endpoint })).error) removed++;
    }
    live = results.filter((r) => r.result !== "gone").map((r) => r.s);
  };
  const payload = notificationFor(notify, new Date());
  if (payload) await pushAll(payload);

  if (changes.length) {
    const saved = await rpc("apuntar_precios", { clave, cambios: changes });
    if (saved.error) return fail(502, "sin-guardar", `Se avisó, pero no se pudieron apuntar los precios: ${saved.error.message}`);
  }

  // Los deseos que salen: sus fechas al día (de IGDB) y, el día que salen, un aviso. Sin la migración 0025, se salta.
  let launchesNotified = 0;
  const upcoming = await rpc("deseos_por_salir", { clave });
  if (upcoming.error) failed.push("lanzamientos");
  else {
    const dated = libraryFromRows({ wishlist: (upcoming.data ?? []) as Record<string, unknown>[] }).wishlist;
    const ids = [...new Set(dated.flatMap((w) => w.igdbId ?? []))];
    let fresh: Record<string, LaunchInfo> = {};
    if (ids.length && igdbConfigured) {
      try {
        fresh = await launchesByIgdbIds(ids.slice(0, 500));
      } catch {
        failed.push("igdb");
      }
    }
    const today = madridToday();
    const plan = planLaunches(dated, fresh, today);
    const launchPayload = launchNotification(plan.notify, today);
    if (launchPayload) await pushAll(launchPayload);
    launchesNotified = plan.notify.length;
    if (plan.changes.length) {
      const saved = await rpc("apuntar_lanzamientos", { clave, cambios: plan.changes });
      if (saved.error) return fail(502, "sin-guardar", `Se avisó, pero no se pudieron apuntar las fechas de salida: ${saved.error.message}`);
    }
  }

  return NextResponse.json(
    { ok: true, watched: wishes.length, newPrices: changes.length, notified: notify.length, launchesNotified, sent, removed, failed },
    { headers: { "Cache-Control": "no-store" } },
  );
}
