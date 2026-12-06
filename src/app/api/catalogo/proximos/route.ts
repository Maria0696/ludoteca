import { NextResponse } from "next/server";
import { z } from "zod";
import { igdbConfigured, upcomingGames } from "@/lib/igdb";
import { madridToday } from "@/lib/launch";
import { RELEASE_PLATFORM_NAMES, type UpcomingResponse } from "@/lib/releases";
import { authorizeRequest } from "@/lib/supabase/server";

/*
 * Lo que sale en los próximos meses en tus plataformas, para la pantalla de Lanzamientos: lo que sigue algo de gente y
 * tus deseos; con `all`, además todo lo que tiene día, aunque no lo siga nadie.
 */

const bodySchema = z.object({
  platforms: z.array(z.enum(RELEASE_PLATFORM_NAMES as [string, ...string[]])).min(1).max(RELEASE_PLATFORM_NAMES.length),
  wishIds: z.array(z.number().int().positive().max(2_147_483_647)).max(200).default([]),
  /** También todo lo que sale con día, lo siga quien lo siga (para «Todos»). */
  all: z.boolean().default(false),
});

const reply = (body: UpcomingResponse, status = 200) => NextResponse.json<UpcomingResponse>(body, { status });

export async function POST(request: Request) {
  const auth = await authorizeRequest();
  if (!auth.ok) return reply({ ok: false, reason: "no-autorizado", message: auth.message }, auth.status);
  if (!igdbConfigured) return reply({ ok: false, reason: "no-configurado", message: "El catálogo de IGDB no está configurado." });

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return reply({ ok: false, reason: "error", message: "Petición no válida." }, 400);

  try {
    return reply({ ok: true, games: await upcomingGames(body.data.platforms, body.data.wishIds, madridToday(), body.data.all) });
  } catch {
    return reply({ ok: false, reason: "error", message: "No se pudo consultar el catálogo." }, 502);
  }
}
