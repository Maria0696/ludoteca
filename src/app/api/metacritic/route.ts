import { NextResponse } from "next/server";
import { z } from "zod";
import { type MetacriticReply, parseSteamMetacritic } from "@/lib/metacritic";
import { authorizeRequest } from "@/lib/supabase/server";

/*
 * La nota de Metacritic de unos juegos de Steam: `{ appIds }` → `{ scores: { appId: nota | null } }`. Steam la da en
 * la ficha de cada juego, de uno en uno. No necesita clave, pero solo se pregunta donde Steam está configurado: así,
 * sin Steam (y en las pruebas), no se sale a internet.
 */

const STEAM_DETAILS = "https://store.steampowered.com/api/appdetails";
const body = z.object({ appIds: z.array(z.number().int().positive()).min(1).max(20) });

const reply = (data: MetacriticReply, status = 200) => NextResponse.json<MetacriticReply>(data, { status });

export async function POST(request: Request) {
  const auth = await authorizeRequest();
  if (!auth.ok) return reply({ ok: false, reason: "no-autorizado", message: auth.message }, auth.status);
  if (!process.env.STEAM_API_KEY) return reply({ ok: false, reason: "no-configurado", message: "Steam no está configurado en el servidor." });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ ok: false, reason: "mal-pedido", message: "La lista de juegos no es válida." }, 400);

  const scores: Record<string, number | null> = {};
  for (const appId of new Set(parsed.data.appIds)) {
    try {
      const url = `${STEAM_DETAILS}?appids=${appId}&filters=metacritic&cc=es`;
      const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
      // Si Steam no responde bien, el juego no vuelve: ya se mirará otro día.
      if (!res.ok) continue;
      scores[appId] = parseSteamMetacritic(await res.json(), appId);
    } catch {
      // Igual: sin respuesta, no vuelve.
    }
  }
  return reply({ ok: true, scores });
}
