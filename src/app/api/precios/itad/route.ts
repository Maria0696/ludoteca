import { NextResponse } from "next/server";
import { z } from "zod";
import { itadKey, lookupItad } from "@/lib/store-prices";
import { authorizeRequest } from "@/lib/supabase/server";

/**
 * Con qué juego de IsThereAnyDeal enlazar los deseos de PC, para mirar su precio en Epic Games y Ubisoft:
 * `{ steam: números de Steam, titles: títulos }` → `{ steam: { número: id }, titles: { título: id } }`.
 */
const body = z.object({
  steam: z.array(z.number().int().positive()).max(500).default([]),
  titles: z.array(z.string().trim().min(1).max(200)).max(500).default([]),
});

export async function POST(request: Request) {
  const auth = await authorizeRequest();
  if (!auth.ok) return NextResponse.json({ ok: false, reason: "no-autorizado", message: auth.message }, { status: auth.status });
  const key = itadKey();
  if (!key) return NextResponse.json({ ok: false, reason: "no-configurado", message: "Falta la clave de IsThereAnyDeal (ITAD_API_KEY) en el servidor." });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, reason: "mal-pedido", message: "La lista de juegos no es válida." }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, ...(await lookupItad(parsed.data.steam, parsed.data.titles, key)) });
  } catch {
    return NextResponse.json({ ok: false, reason: "sin-respuesta", message: "IsThereAnyDeal no responde ahora." }, { status: 502 });
  }
}
