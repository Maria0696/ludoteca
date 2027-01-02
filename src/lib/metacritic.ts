/*
 * La nota de Metacritic de un juego, según su ficha de Steam (Metacritic no tiene una forma oficial de pedirla). Solo
 * sirve para los juegos de PC: es la nota de la versión de PC.
 */

/** Lo que responde la ruta `/api/metacritic`: `null`, Steam respondió sin nota; sin el juego, Steam no respondió. */
export type MetacriticReply =
  | { ok: true; scores: Record<string, number | null> }
  | { ok: false; reason: "no-configurado" | "no-autorizado" | "mal-pedido"; message: string };

type SteamEntry = { success?: boolean; data?: { metacritic?: { score?: unknown } } | unknown[] };

/** La nota de Metacritic en la respuesta de `appdetails?filters=metacritic`, o `null` si no la tiene. */
export function parseSteamMetacritic(json: unknown, appId: number): number | null {
  const entry = (json as Record<string, SteamEntry> | null)?.[String(appId)];
  if (!entry?.success || !entry.data || Array.isArray(entry.data)) return null;
  const score = entry.data.metacritic?.score;
  return typeof score === "number" && Number.isInteger(score) && score >= 0 && score <= 100 ? score : null;
}
