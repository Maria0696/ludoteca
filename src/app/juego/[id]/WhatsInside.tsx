"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { ContentsPicker, type FoundContents, askContents } from "@/components/game/ContentsPicker";
import { Dialog } from "@/components/ui/Dialog";
import type { Copy, Game } from "@/lib/model";
import styles from "./adventure.module.css";

/** En la ficha lo pides tú: se espera más que al añadir. */
const ASK_WAIT_MS = 15_000;

/**
 * «¿Qué trae?»: busca en IGDB lo que trae un juego que ya tienes y abre la lista del cofre para marcar lo que tengas.
 * Lo marcado entra en la copia `copyId` (la elegida en el inventario), o en la primera.
 */
export function WhatsInside({ game, copies, copyId }: { game: Game; copies: Copy[]; copyId: string | null }) {
  const [asking, setAsking] = useState(false);
  const [found, setFound] = useState<FoundContents | null>(null);
  const copy = copies.find((c) => c.id === copyId) ?? copies[0];

  async function ask() {
    if (asking || game.igdbId == null) return;
    setAsking(true);
    const answer = await askContents(game.igdbId, { waitMs: ASK_WAIT_MS });
    setAsking(false);
    if (answer?.kind === "found") setFound(answer.found);
  }

  return (
    <>
      <button type="button" className={styles.add} disabled={asking} onClick={ask}>
        <Search aria-hidden />
        {asking ? "Buscando…" : "¿Qué trae?"}
      </button>
      {found && copy && (
        <Dialog open onClose={() => setFound(null)} title={`¿Qué trae «${game.title}»?`}>
          <ContentsPicker
            source={found.source}
            baseIgdbId={found.baseIgdbId}
            items={found.items}
            host={game}
            copy={{ platform: copy.platform, format: copy.format }}
            inSheet
            autoFocus
            onDone={() => setFound(null)}
          />
        </Dialog>
      )}
    </>
  );
}
