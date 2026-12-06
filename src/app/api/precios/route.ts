import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchEshopPrices, fetchItadLows, fetchItadPrices, fetchSteamPrices, itadKey } from "@/lib/store-prices";
import { authorizeRequest } from "@/lib/supabase/server";

/*
 * Precios de ahora de los deseos enlazados: `{ eshop: códigos, steam: números, itad: ids }` → lo que cuesta cada uno en
 * el eShop de Nintendo España, en Steam y (por IsThereAnyDeal, si está su clave) en Epic Games y Ubisoft. Si una tienda
 * no responde, vuelve sin ella y lo dice en `failed`. Con IsThereAnyDeal, también el mínimo histórico de cada juego en
 * Steam, Epic, Ubisoft y EA (`lows`). Si se piden precios de IsThereAnyDeal y falta su clave, `itadOff`.
 */

const body = z.object({
  eshop: z.array(z.string().regex(/^\d{14}$/)).max(500).default([]),
  steam: z.array(z.number().int().positive()).max(500).default([]),
  itad: z.array(z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)).max(500).default([]),
});

export async function POST(request: Request) {
  const auth = await authorizeRequest();
  if (!auth.ok) return NextResponse.json({ ok: false, reason: "no-autorizado", message: auth.message }, { status: auth.status });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, reason: "mal-pedido", message: "La lista de juegos no es válida." }, { status: 400 });

  const { eshop, steam, itad } = parsed.data;
  const key = itadKey();
  const failed: string[] = [];
  const ask = async <T,>(store: string, ids: unknown[], fetcher: () => Promise<Record<string, T>>) => {
    if (!ids.length) return {};
    try {
      return await fetcher();
    } catch (e) {
      // En los registros de Vercel, para saber por qué: si no, el aviso solo dice cuál.
      console.error(`precios: ${store} no ha respondido.`, (e as Error).message);
      failed.push(store);
      return {};
    }
  };
  const [eshopPrices, steamPrices, itadPrices, lows] = await Promise.all([
    ask("eshop", eshop, () => fetchEshopPrices(eshop)),
    ask("steam", steam, () => fetchSteamPrices(steam)),
    // Sin la clave de IsThereAnyDeal, Epic, Ubisoft y EA no se miran (no es un fallo: no están configuradas).
    ask("itad", key ? itad : [], () => fetchItadPrices(itad, key!)),
    // El mínimo histórico es un extra: si no llega, no es un fallo de la tienda.
    key && itad.length ? fetchItadLows(itad, key).catch(() => ({})) : {},
  ]);
  return NextResponse.json({ ok: true, eshop: eshopPrices, steam: steamPrices, itad: itadPrices, lows, failed, itadOff: !key && itad.length > 0 });
}
