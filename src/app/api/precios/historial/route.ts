import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchItadHistory, itadKey } from "@/lib/store-prices";
import { authorizeRequest } from "@/lib/supabase/server";

/**
 * El historial de precios de un deseo de PC en Steam, Epic Games y Ubisoft, de IsThereAnyDeal: `{ itadId }` →
 * `{ history: { tienda: [{ date, amount }] } }`. Se piden dos años (se enseña uno): así se sabe el precio con el que
 * empieza el año aunque no cambiara en él.
 */
const body = z.object({ itadId: z.string().uuid() });
const SINCE_DAYS = 730;

export async function POST(request: Request) {
  const auth = await authorizeRequest();
  if (!auth.ok) return NextResponse.json({ ok: false, reason: "no-autorizado", message: auth.message }, { status: auth.status });
  const key = itadKey();
  if (!key) return NextResponse.json({ ok: false, reason: "no-configurado", message: "Falta la clave de IsThereAnyDeal (ITAD_API_KEY) en el servidor." });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, reason: "mal-pedido", message: "El juego no es válido." }, { status: 400 });
  try {
    const since = new Date(Date.now() - SINCE_DAYS * 86_400_000);
    return NextResponse.json({ ok: true, history: await fetchItadHistory(parsed.data.itadId, since, key) });
  } catch (e) {
    // En los registros de Vercel, por qué (sin la clave): así se puede ver qué ha contestado IsThereAnyDeal.
    console.error("historial de IsThereAnyDeal:", (e as Error).message);
    return NextResponse.json({ ok: false, reason: "sin-respuesta", message: `IsThereAnyDeal no responde ahora (${(e as Error).message}).` }, { status: 502 });
  }
}
