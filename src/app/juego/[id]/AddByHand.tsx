"use client";

import { Plus } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/Dialog";
import { type Copy, type Game, type GameType, copyLabels } from "@/lib/model";
import { useLibrary } from "@/lib/store";
import styles from "./adventure.module.css";

type Kind = "juego" | Extract<GameType, "dlc" | "expansion">;
const KIND_LABEL: Record<Kind, string> = { juego: "Juego", dlc: "DLC", expansion: "Expansión" };

/**
 * «+ Añadir a mano»: un DLC, una expansión o un juego que viene dentro (el de una colección o, como Liberation en Assassin's
 * Creed III Remastered, el que trae otro), escrito por ti. Entra pendiente, con una copia como la elegida en «Entra en», y
 * dentro de este juego: el DLC, por su `versionOf` (si el juego es de IGDB); un juego, lo de una colección o lo de un juego
 * sin IGDB, «En un pack con» él. Su copia, en la tienda de la elegida (lo de la copia de
 * Epic, en Epic).
 */
export function AddByHand({ game, copies, copyId, collection }: { game: Game; copies: Copy[]; copyId: string | null; collection: boolean }) {
  const { actions } = useLibrary();
  const kinds: Kind[] = collection ? ["juego", "dlc", "expansion"] : ["dlc", "expansion", "juego"];
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<Kind>(kinds[0]);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const formId = useId();
  const labels = copyLabels(copies);
  const copy = copies.find((c) => c.id === chosenId) ?? copies.find((c) => c.id === copyId) ?? copies[0];
  if (!copy) return null;

  const start = () => {
    setTitle("");
    setKind(kinds[0]);
    setChosenId(null);
    setSubmitted(false);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const name = title.trim();
    if (!name) return;
    // Un juego no se une por `versionOf`, ni nada sin IGDB: entonces va «En un pack con» él, como lo de una colección.
    const pack = kind === "juego" || collection || game.igdbId == null;
    const undo = actions.addGames([
      {
        game: { title: name, status: "pendiente", gameType: kind === "juego" ? null : kind, versionOf: pack ? null : game.igdbId },
        copy: { platform: copy.platform, format: copy.format, store: copy.store, ...(pack ? { priceKind: "pack" as const, bundleWith: game.title } : {}) },
      },
    ]);
    toast(`«${name}» añadido a ${game.title}`, { action: { label: "Deshacer", onClick: undo } });
    close();
  };

  const error = submitted && !title.trim() ? "Escribe su nombre." : null;
  return (
    <>
      <button ref={trigger} type="button" className={styles.add} onClick={start}>
        <Plus aria-hidden />
        Añadir a mano
      </button>
      {open && (
        <Dialog
          open
          onClose={close}
          title={`Añadir a «${game.title}»`}
          initialFocus={`[id="${formId}-nombre"]`}
          footer={
            <>
              <button type="button" className="btn" onClick={close}>
                Cancelar
              </button>
              <button type="submit" form={formId} className="btn btn-ink">
                Añadir
              </button>
            </>
          }
        >
          <form id={formId} onSubmit={save} noValidate className={styles.byHand}>
            <div className="field">
              <label htmlFor={`${formId}-nombre`}>Nombre</label>
              <input
                id={`${formId}-nombre`}
                className="input"
                value={title}
                autoComplete="off"
                aria-invalid={!!error || undefined}
                aria-describedby={error ? `${formId}-error` : undefined}
                onChange={(e) => setTitle(e.target.value)}
              />
              {error && (
                <p id={`${formId}-error`} className="error">
                  {error}
                </p>
              )}
            </div>
            <div className={styles.into}>
              <span id={`${formId}-tipo`}>Qué es</span>
              <div className="segmented" role="radiogroup" aria-labelledby={`${formId}-tipo`}>
                {kinds.map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={k === kind} onClick={() => setKind(k)}>
                    {KIND_LABEL[k]}
                  </button>
                ))}
              </div>
            </div>
            {copies.length > 1 && (
              <div className={styles.into}>
                <span id={`${formId}-copia`}>Entra en</span>
                <div className="segmented" role="radiogroup" aria-labelledby={`${formId}-copia`}>
                  {copies.map((c) => (
                    <button key={c.id} type="button" role="radio" aria-checked={c.id === copy.id} onClick={() => setChosenId(c.id)}>
                      {labels.get(c.id)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>
        </Dialog>
      )}
    </>
  );
}
