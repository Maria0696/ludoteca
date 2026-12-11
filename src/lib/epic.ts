import { z } from "zod";
import { type Achievement, type Copy, newId, nowIso } from "./model";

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

/** Los meses por sus tres primeras letras: valen «ene», «sept.» o «septiembre». */
const MONTHS: Record<string, number> = { ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5, jul: 6, ago: 7, sep: 8, oct: 9, nov: 10, dic: 11 };

/** «Desbloqueado: 20 ene 2026» (o «20 de enero de 2026») → ese día a mediodía (Epic no da la hora), o `null`. */
export function epicDate(text: string | null): string | null {
  const m = text?.match(/(\d{1,2})\s+(?:de\s+)?([a-zñ]+)\.?\s+(?:de\s+)?(\d{4})/i);
  const month = m ? MONTHS[m[2].toLowerCase().slice(0, 3)] : undefined;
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
    // El marcador solo trae «Desbloqueado: …» en los conseguidos: si la fecha no se entiende, es tuyo, sin fecha.
    const day = epicDate(l.desbloqueado);
    const undated = day == null && !!l.desbloqueado?.trim();
    const icon = l.imagen && /^https:\/\//.test(l.imagen) && l.imagen.length <= 40000 ? l.imagen : null;
    return {
      api: `epic-${key(l.nombre)}`.slice(0, 200),
      name: l.nombre,
      description: cut(l.descripcion, 1000),
      hidden: false,
      percent: epicPercent(l.rareza),
      unlockedAt: undated ? nowIso() : day,
      icon,
      ...(undated ? { undated: true } : {}),
      ...(xp == null ? {} : { xp }),
    };
  });
  return { game: juego.trim(), total, items };
}

/**
 * Los logros de antes con los de Epic encima: el que ya estaba (mismo nombre) se pone al día y conserva su `api` y lo
 * que Epic no trae (tu descripción, tu imagen…); si lo tenías marcado y Epic aún no, sigue marcado. Los nuevos van al
 * final, sin repetir el `api` de ninguno (si renombraste uno, el de Epic entra aparte), y los que Epic no trae se quedan.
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
    return {
      ...a,
      api: old.api,
      description: a.description ?? old.description,
      icon: a.icon ?? old.icon,
      percent: a.percent ?? old.percent,
      ...(a.xp == null && old.xp != null ? { xp: old.xp } : {}),
      ...keep,
    };
  });
  const apis = new Set(existing.map((a) => a.api));
  const added = incoming
    .filter((a) => {
      const k = key(a.name);
      if (used.has(k)) return false;
      used.add(k);
      return true;
    })
    .map((a) => (apis.has(a.api) ? { ...a, api: `${a.api.slice(0, 160)}-${newId()}` } : a));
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

/**
 * Si un juego de PC lo tienes solo en Epic (todas sus copias de PC son de la tienda de Epic): sus logros no los da Steam,
 * así que no se enlaza con Steam y se apuntan a mano o con el marcador.
 */
export function epicOnly(copies: Copy[]): boolean {
  const pc = copies.filter((c) => !c.demo && c.platform === "PC");
  return pc.length > 0 && pc.every((c) => /^epic/i.test(c.store?.trim() ?? ""));
}
