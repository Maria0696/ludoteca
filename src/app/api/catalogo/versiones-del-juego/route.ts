import { NextResponse } from "next/server";
import type { VersionChoicesResponse } from "@/lib/catalog";
import { gameVersions, igdbConfigured } from "@/lib/igdb";
import { authorizeRequest } from "@/lib/supabase/server";

/* Las versiones de un juego (edición, remake, remaster, port…), él incluido: para «Cambiar de versión». */

const reply = (body: VersionChoicesResponse, status = 200) => NextResponse.json<VersionChoicesResponse>(body, { status });

export async function GET(request: Request) {
  const auth = await authorizeRequest();
  if (!auth.ok) return reply({ ok: false, reason: "no-autorizado", message: auth.message }, auth.status);
  if (!igdbConfigured) return reply({ ok: false, reason: "no-configurado", message: "El catálogo de IGDB no está configurado." });

  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^\d{1,9}$/.test(id)) return reply({ ok: false, reason: "error", message: "Petición no válida." }, 400);

  try {
    return reply({ ok: true, games: await gameVersions(Number(id)) });
  } catch {
    return reply({ ok: false, reason: "error", message: "No se pudo consultar el catálogo." }, 502);
  }
}
