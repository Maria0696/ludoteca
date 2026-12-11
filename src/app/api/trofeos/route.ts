import { NextResponse } from "next/server";
import { z } from "zod";
import { gameAchievementsSchema } from "@/lib/model";
import { PSN_MESSAGE, fetchPsnTrophies, psnFailure } from "@/lib/psn";
import { authorizeRequest } from "@/lib/supabase/server";

/* Los trofeos de un juego de PlayStation (`{ link: "NPWR…:trophy2" }`) → `{ ok, total, unlocked, items }`, en español. */

export const maxDuration = 60;

const body = z.object({ link: gameAchievementsSchema.shape.psnId.unwrap().unwrap() });

export async function POST(request: Request) {
  const auth = await authorizeRequest();
  if (!auth.ok) return NextResponse.json({ ok: false, reason: "no-autorizado", message: auth.message }, { status: auth.status });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, reason: "mal-pedido", message: "Hace falta el juego de PlayStation (NPWR…)." }, { status: 400 });
  const npsso = process.env.PSN_NPSSO;
  if (!npsso) return NextResponse.json({ ok: false, reason: "no-configurado", message: PSN_MESSAGE["no-configurado"] });
  try {
    return NextResponse.json({ ok: true, ...(await fetchPsnTrophies(npsso, parsed.data.link)) });
  } catch (e) {
    const { body, status } = psnFailure(e);
    return NextResponse.json(body, { status });
  }
}
