import { NextResponse } from "next/server";
import { z } from "zod";
import type { LaunchesResponse } from "@/lib/catalog";
import { igdbConfigured, launchesByIgdbIds } from "@/lib/igdb";
import { authorizeRequest } from "@/lib/supabase/server";

/* Cuándo sale cada juego, para los deseos que aún no han salido: la fecha, en general y en cada plataforma. */

const bodySchema = z.object({ igdbIds: z.array(z.number().int().positive().max(2_147_483_647)).min(1).max(50) });

const reply = (body: LaunchesResponse, status = 200) => NextResponse.json<LaunchesResponse>(body, { status });

export async function POST(request: Request) {
  const auth = await authorizeRequest();
  if (!auth.ok) return reply({ ok: false, reason: "no-autorizado", message: auth.message }, auth.status);
  if (!igdbConfigured) return reply({ ok: false, reason: "no-configurado", message: "El catálogo de IGDB no está configurado." });

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return reply({ ok: false, reason: "error", message: "Petición no válida." }, 400);

  try {
    return reply({ ok: true, launches: await launchesByIgdbIds([...new Set(body.data.igdbIds)]) });
  } catch {
    return reply({ ok: false, reason: "error", message: "No se pudo consultar el catálogo." }, 502);
  }
}
