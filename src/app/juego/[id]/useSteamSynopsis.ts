"use client";

import { useEffect, useRef } from "react";
import type { GameSheetResponse } from "@/lib/catalog";
import type { Game } from "@/lib/model";
import { markSynopsisChecked, spanishSynopsis, synopsisChecked } from "@/lib/synopsis";

/**
 * Al abrir un juego enlazado con IGDB, una vez por juego: si está en Steam y su sinopsis está vacía o sigue siendo la de
 * IGDB (en inglés), pasa a ser la de Steam, en español. La que escribió o cambió ella no se toca. Si no responde, se
 * vuelve a mirar otro día, sin avisar.
 */
export function useSteamSynopsis(game: Game | undefined, update: (patch: Partial<Game>) => void) {
  const latest = useRef({ game, update });
  useEffect(() => {
    latest.current = { game, update };
  });

  const igdbId = game?.igdbId;
  const demo = game?.demo;
  useEffect(() => {
    if (igdbId == null || demo || synopsisChecked(igdbId)) return;
    const ctrl = new AbortController();
    fetch(`/api/catalogo/ficha?id=${igdbId}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<GameSheetResponse>)
      .then((body) => {
        if (!body.ok) {
          // IGDB no tiene ese juego: no hay nada que mirar otra vez.
          if (body.reason === "no-encontrado") markSynopsisChecked(igdbId);
          return;
        }
        markSynopsisChecked(igdbId);
        const { game: now, update: save } = latest.current;
        if (!now || now.igdbId !== igdbId) return;
        const summary = spanishSynopsis(now.summary, body.game.summary, body.game.steamSummary);
        if (summary) save({ summary });
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [igdbId, demo]);
}
