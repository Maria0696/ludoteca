import { NextResponse } from "next/server";
import { z } from "zod";
import { igdbConfigured, upcomingGames } from "@/lib/igdb";
import { madridToday } from "@/lib/launch";
import { RELEASE_PLATFORM_NAMES, type UpcomingResponse } from "@/lib/releases";
import { authorizeRequest } from "@/lib/supabase/server";

/* Lo que sale en los próximos meses en tus plataformas, para la pantalla de Lanzamientos; con tus deseos, sigan o no. */

const bodySchema = z.object({
  platforms: z.array(z.enum(RELEASE_PLATFORM_NAMES as [string, ...string[]])).min(1).max(RELEASE_PLATFORM_NAMES.length),
  wishIds: z.array(z.number().int().positive().max(2_147_483_647)).max(200).default([]),
});

const reply = (body: UpcomingResponse, status = 200) => NextResponse.json<UpcomingResponse>(body, { status });

export async function POST(request: Request) {
  const auth = await authorizeRequest();
  if (!auth.ok) return reply({ ok: false, reason: "no-autorizado", message: auth.message }, auth.status);
  if (!igdbConfigured) return reply({ ok: false, reason: "no-configurado", message: "El catálogo de IGDB no está configurado." });

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return reply({ ok: false, reason: "error", message: "Petición no válida." }, 400);

  try {
    return reply({ ok: true, games: await upcomingGames(body.data.platforms, body.data.wishIds, madridToday()) });
  } catch {
    return reply({ ok: false, reason: "error", message: "No se pudo consultar el catálogo." }, 502);
  }
}
