"use client";

import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ContentsPicker, type FoundContents, askContents } from "@/components/game/ContentsPicker";
import { Dialog } from "@/components/ui/Dialog";
import { contentRows } from "@/lib/contents";
import { type Copy, type Game, copyLabels } from "@/lib/model";
import { useLibrary } from "@/lib/store";
import styles from "./adventure.module.css";
import { saveContents } from "./useIgdbContents";

/** En la ficha lo pides tú: se espera más que al añadir. */
const ASK_WAIT_MS = 15_000;

const MESSAGE = {
  nada: "IGDB no tiene nada más de este juego.",
  todo: "Ya tienes todo lo que trae según IGDB.",
  error: "IGDB no responde ahora; prueba en un rato.",
} as const;

type Sheet = { kind: "lista"; found: FoundContents } | { kind: keyof typeof MESSAGE };

/**
 * «¿Qué trae?»: busca en IGDB lo que trae un juego que ya tienes y abre la lista del cofre para marcar lo que tengas.
 * Lo marcado entra en la copia elegida en «Entra en» (de entrada, la del inventario, `copyId`). Aquí lo pides tú, así
 * que si no hay nada que añadir, lo dice.
 */
export function WhatsInside({ game, copies, copyId }: { game: Game; copies: Copy[]; copyId: string | null }) {
  const { library } = useLibrary();
  const [asking, setAsking] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const ask = useRef<AbortController | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // Salir de la ficha mientras busca: la respuesta que llegue tarde ya no abre nada.
  useEffect(() => () => ask.current?.abort(), []);
  const labels = copyLabels(copies);
  const copy = copies.find((c) => c.id === chosenId) ?? copies.find((c) => c.id === copyId) ?? copies[0];

  async function lookUp() {
    if (asking || game.igdbId == null) return;
    setAsking(true);
    const controller = new AbortController();
    ask.current = controller;
    const answer = await askContents(game.igdbId, { signal: controller.signal, waitMs: ASK_WAIT_MS });
    if (!answer) return;
    // Lo que responde pone al día la lista de la ventana.
    saveContents(game.igdbId, answer);
    setAsking(false);
    setChosenId(null);
    if (answer.kind !== "found") return setSheet({ kind: answer.kind });
    const { found } = answer;
    const allOwned = contentRows(found.source, found.items, game, library).every((r) => r.owned);
    setSheet(allOwned ? { kind: "todo" } : { kind: "lista", found });
  }

  // Al cerrar, el foco vuelve al botón (la hoja se desmonta y el navegador no lo devuelve solo).
  const close = () => {
    setSheet(null);
    requestAnimationFrame(() => trigger.current?.focus());
  };

  return (
    <>
      <button ref={trigger} type="button" className={styles.add} disabled={asking} onClick={lookUp}>
        <Search aria-hidden />
        {asking ? "Buscando…" : "¿Qué trae?"}
      </button>
      {sheet && copy && (
        <Dialog
          open
          onClose={close}
          title={`¿Qué trae «${game.title}»?`}
          // `:scope`: el diálogo vive dentro de una ventana (`section`) de la ficha; sin él, «section h2» daría su título.
          initialFocus={sheet.kind === "lista" ? ":scope section h2" : "#que-trae-cerrar"}
        >
          {sheet.kind === "lista" ? (
            <>
              {copies.length > 1 && (
                <div className={styles.into}>
                  <span id="que-trae-copia">Entra en</span>
                  <div className="segmented" role="radiogroup" aria-labelledby="que-trae-copia">
                    {copies.map((c) => (
                      <button key={c.id} type="button" role="radio" aria-checked={c.id === copy.id} onClick={() => setChosenId(c.id)}>
                        {labels.get(c.id)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <ContentsPicker
                source={sheet.found.source}
                baseIgdbId={sheet.found.baseIgdbId}
                items={sheet.found.items}
                host={game}
                copy={{ platform: copy.platform, format: copy.format, store: copy.store }}
                inSheet
                autoFocus
                onDone={close}
              />
            </>
          ) : (
            <div className={styles.intoMessage}>
              <p>{MESSAGE[sheet.kind]}</p>
              <button id="que-trae-cerrar" type="button" className="btn" onClick={close}>
                Cerrar
              </button>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}
