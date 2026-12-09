import { NextResponse } from "next/server";
import type { ContentsResponse } from "@/lib/catalog";
import { contentsOf, igdbConfigured } from "@/lib/igdb";
import { authorizeRequest } from "@/lib/supabase/server";

/* Lo que trae un juego (los juegos de una colección, el DLC de un juego): para «¿Tienes también algo de esto?» al añadirlo. */

const reply = (body: ContentsResponse, status = 200) => NextResponse.json<ContentsResponse>(body, { status });

export async function GET(request: Request) {
  const auth = await authorizeRequest();
  if (!auth.ok) return reply({ ok: false, reason: "no-autorizado", message: auth.message }, auth.status);
  if (!igdbConfigured) return reply({ ok: false, reason: "no-configurado", message: "El catálogo de IGDB no está configurado." });

  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^\d{1,9}$/.test(id)) return reply({ ok: false, reason: "error", message: "Petición no válida." }, 400);

  try {
    return reply({ ok: true, ...(await contentsOf(Number(id))) });
  } catch {
    return reply({ ok: false, reason: "error", message: "No se pudo consultar el catálogo." }, 502);
  }
}
