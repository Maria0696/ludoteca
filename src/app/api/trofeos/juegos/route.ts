import { NextResponse } from "next/server";
import { PSN_MESSAGE, fetchPsnTitles, psnFailure } from "@/lib/psn";
import { authorizeRequest } from "@/lib/supabase/server";

/* Tus juegos con trofeos de PlayStation → `{ ok, titles }`, para enlazar un juego de la biblioteca o ver si ha cambiado. */

export const maxDuration = 60;

export async function GET() {
  const auth = await authorizeRequest();
  if (!auth.ok) return NextResponse.json({ ok: false, reason: "no-autorizado", message: auth.message }, { status: auth.status });
  const npsso = process.env.PSN_NPSSO;
  if (!npsso) return NextResponse.json({ ok: false, reason: "no-configurado", message: PSN_MESSAGE["no-configurado"] });
  try {
    return NextResponse.json({ ok: true, titles: await fetchPsnTitles(npsso) });
  } catch (e) {
    const { body, status } = psnFailure(e);
    return NextResponse.json(body, { status });
  }
}
