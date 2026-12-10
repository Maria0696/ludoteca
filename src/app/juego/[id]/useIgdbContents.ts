"use client";

import { useEffect, useState } from "react";
import { type ContentsAnswer, type FoundContents, askContents } from "@/components/game/ContentsPicker";

/*
 * Lo que trae un juego según IGDB (su DLC, los juegos de una colección), para enseñarlo en su ficha sin pedirlo. Se
 * pregunta una vez y se recuerda en este navegador un mes; «¿Qué trae?» vuelve a preguntar y lo pone al día.
 */

const KEY = "ludoteca:contenido:";
const FRESH_MS = 30 * 86_400_000;
const CHANGED = "ludoteca:contenido";
/** Sin prisa: la ficha ya se ve mientras tanto. */
const WAIT_MS = 15_000;

/** Lo que se sabe: «buscando», lo que trae (null si nada) o que IGDB no respondió. */
export type IgdbContents = { state: "buscando" } | { state: "listo"; found: FoundContents | null } | { state: "error" };

type Saved = { at: number; found: FoundContents | null };

function readSaved(igdbId: number): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY + igdbId) ?? "null") as Saved | null;
    return saved && Date.now() - saved.at < FRESH_MS ? saved : null;
  } catch {
    return null;
  }
}

/** Guarda lo que respondió IGDB (si respondió) y avisa a la ficha abierta. */
export function saveContents(igdbId: number, answer: ContentsAnswer) {
  if (answer.kind === "error") return;
  const saved: Saved = { at: Date.now(), found: answer.kind === "found" ? answer.found : null };
  try {
    localStorage.setItem(KEY + igdbId, JSON.stringify(saved));
  } catch {
    // Sin sitio o sin permiso: se volverá a preguntar la próxima vez.
  }
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: igdbId }));
}

/** Lo que trae el juego `igdbId` según IGDB; null si no se pregunta (sin IGDB o un DLC, que no trae nada). */
export function useIgdbContents(igdbId: number | null): IgdbContents | null {
  const [contents, setContents] = useState<{ id: number; value: IgdbContents } | null>(null);

  useEffect(() => {
    if (igdbId == null) return;
    const ctrl = new AbortController();
    const show = (value: IgdbContents) => setContents({ id: igdbId, value });
    const saved = readSaved(igdbId);
    if (saved) show({ state: "listo", found: saved.found });
    else {
      show({ state: "buscando" });
      void askContents(igdbId, { signal: ctrl.signal, waitMs: WAIT_MS }).then((answer) => {
        if (!answer) return;
        if (answer.kind === "error") return show({ state: "error" });
        saveContents(igdbId, answer);
      });
    }
    const onChange = (e: Event) => {
      const now = readSaved(igdbId);
      if ((e as CustomEvent<number>).detail === igdbId && now) show({ state: "listo", found: now.found });
    };
    window.addEventListener(CHANGED, onChange);
    return () => {
      ctrl.abort();
      window.removeEventListener(CHANGED, onChange);
    };
  }, [igdbId]);

  return igdbId != null && contents?.id === igdbId ? contents.value : null;
}
