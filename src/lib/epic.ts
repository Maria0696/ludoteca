import { z } from "zod";
import type { Achievement } from "./model";

/*
 * Logros de Epic: el marcador de Ajustes copia de la web de Epic los textos de cada logro tal cual, y aquí se leen. Así,
 * si Epic cambia una frase, se arregla en la Ludoteca sin volver a instalar el marcador.
 */

const raw = z.string().nullable();

const pasteSchema = z.object({
  ludoteca: z.literal("logros-epic"),
  juego: z.string().max(300).catch(""),
  total: z.number().int().min(0).nullable().catch(null),
  logros: z
    .array(
      z.object({
        nombre: z.string().trim().min(1).max(300),
        descripcion: raw.default(null),
        imagen: raw.default(null),
        exp: raw.default(null),
        rareza: raw.default(null),
        desbloqueado: raw.default(null),
      }),
    )
    .min(1)
    .max(5000),
});

/** Lo pegado desde el marcador: el juego tal como lo llama Epic, cuántos logros dice que tiene y los logros. */
export type EpicPaste = { game: string; total: number | null; items: Achievement[] };

const MONTHS: Record<string, number> = { ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5, jul: 6, ago: 7, sep: 8, sept: 8, oct: 9, nov: 10, dic: 11 };

/** «Desbloqueado: 20 ene 2026» → ese día a mediodía (Epic no da la hora), o `null`. */
export function epicDate(text: string | null): string | null {
  const m = text?.match(/(\d{1,2})\s+([a-zñ]+)\.?\s+(\d{4})/i);
  const month = m ? MONTHS[m[2].toLowerCase()] : undefined;
  if (!m || month == null) return null;
  const day = Number(m[1]);
  if (day < 1 || day > 31) return null;
  return new Date(Date.UTC(Number(m[3]), month, day, 12)).toISOString();
}

/** «Desbloqueado por el 0,4 % de los jugadores» → 0.4, o `null`. */
export function epicPercent(text: string | null): number | null {
  const m = text?.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  return n >= 0 && n <= 100 ? n : null;
}

/** «30 de EXP» → 30, o `null`. */
export function epicXp(text: string | null): number | null {
  const m = text?.match(/(\d+)\s*(?:de\s*)?EXP/i);
  if (!m) return null;
  const n = Number(m[1]);
  return n <= 100000 ? n : null;
}

/** El nombre para cruzarlos: sin mayúsculas ni espacios de más. */
const key = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

/** Lo copiado con el marcador de Epic, ya como logros; `null` si el texto no es del marcador. */
export function parseEpicPaste(text: string): EpicPaste | null {
  let json: unknown;
  try {
    json = JSON.parse(text.trim());
  } catch {
    return null;
  }
  const parsed = pasteSchema.safeParse(json);
  if (!parsed.success) return null;
  const { juego, total, logros } = parsed.data;
  const cut = (s: string | null, max: number) => (s?.trim() ? s.trim().slice(0, max) : null);
  const items = logros.map((l): Achievement => {
    const xp = epicXp(l.exp);
    const icon = l.imagen && /^https:\/\//.test(l.imagen) && l.imagen.length <= 40000 ? l.imagen : null;
    return {
      api: `epic-${key(l.nombre)}`,
      name: l.nombre,
      description: cut(l.descripcion, 1000),
      hidden: false,
      percent: epicPercent(l.rareza),
      unlockedAt: epicDate(l.desbloqueado),
      icon,
      ...(xp == null ? {} : { xp }),
    };
  });
  return { game: juego.trim(), total, items };
}

/**
 * Los logros de antes con los de Epic encima: el que ya estaba (mismo nombre) se pone al día y conserva su `api`, y si
 * lo tenías marcado y Epic aún no, sigue marcado; los nuevos van al final y los que Epic no trae se quedan.
 */
export function mergeEpic(existing: Achievement[], incoming: Achievement[]): Achievement[] {
  const fresh = new Map(incoming.map((a) => [key(a.name), a]));
  const used = new Set<string>();
  const merged = existing.map((old) => {
    const k = key(old.name);
    const a = fresh.get(k);
    if (!a || used.has(k)) return old;
    used.add(k);
    const keep = !a.unlockedAt && old.unlockedAt ? { unlockedAt: old.unlockedAt, ...(old.undated ? { undated: true } : {}) } : {};
    return { ...a, api: old.api, ...keep };
  });
  const added = incoming.filter((a) => {
    const k = key(a.name);
    if (used.has(k)) return false;
    used.add(k);
    return true;
  });
  return [...merged, ...added];
}

/** El XP conseguido y el total, o `null` si ningún logro trae XP. */
export function xpTotals(items: Achievement[]): { got: number; total: number } | null {
  const withXp = items.filter((a) => a.xp != null);
  if (!withXp.length) return null;
  return {
    got: withXp.reduce((s, a) => s + (a.unlockedAt ? a.xp! : 0), 0),
    total: withXp.reduce((s, a) => s + a.xp!, 0),
  };
}
