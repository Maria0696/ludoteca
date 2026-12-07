import { NextResponse } from "next/server";
import type { GameSheetResponse } from "@/lib/catalog";
import { gameSheet, igdbConfigured } from "@/lib/igdb";
import { authorizeRequest } from "@/lib/supabase/server";

/* La ficha de un juego de IGDB, por su número, para Lanzamientos: ?id=123. */

const reply = (body: GameSheetResponse, status = 200) => NextResponse.json<GameSheetResponse>(body, { status });

export async function GET(request: Request) {
  const auth = await authorizeRequest();
  if (!auth.ok) return reply({ ok: false, reason: "no-autorizado", message: auth.message }, auth.status);
  if (!igdbConfigured) return reply({ ok: false, reason: "no-configurado", message: "El catálogo de IGDB no está configurado." });

  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^\d{1,9}$/.test(id)) return reply({ ok: false, reason: "error", message: "Petición no válida." }, 400);

  try {
    const game = await gameSheet(Number(id));
    if (!game) return reply({ ok: false, reason: "no-encontrado", message: "IGDB no tiene ese juego." }, 404);
    return reply({ ok: true, game });
  } catch {
    return reply({ ok: false, reason: "error", message: "No se pudo consultar el catálogo." }, 502);
  }
}
