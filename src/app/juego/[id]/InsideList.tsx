"use client";

import { useState } from "react";
import type { ContentRow } from "@/lib/contents";
import type { Game } from "@/lib/model";
import styles from "./adventure.module.css";
import { StatusList } from "./StatusList";
import type { IgdbContents } from "./useIgdbContents";

const KIND: Partial<Record<NonNullable<Game["gameType"]>, string>> = { dlc: "DLC", expansion: "expansión", pack: "pack" };

/** Lo que dice cada ventana: su nombre en la lista y sus textos. */
export interface InsideWords {
  label: string;
  /** «1 DLC», «3 juegos». */
  count: (n: number) => string;
  /** «2 DLC», «3 juegos»: tras «No tienes ninguno de los». */
  total: (n: number) => string;
  /** Cuando IGDB no tiene nada. */
  nothing: string;
}

/**
 * Lo que va dentro de un juego (su DLC, los juegos de una colección): lo tuyo, con su estado, y lo que trae según IGDB y
 * no tienes, «No lo tienes» (o «En tus deseos»). Los packs (trajes, extras) que no tienes, plegados.
 */
export function InsideList({
  owned,
  missing,
  igdb,
  canAdd,
  words,
  name,
}: {
  owned: Game[];
  missing: ContentRow[];
  igdb: IgdbContents | null;
  canAdd: boolean;
  words: InsideWords;
  name: (g: Game) => React.ReactNode;
}) {
  const [packsOpen, setPacksOpen] = useState(false);
  const done = owned.filter((g) => g.status === "completado").length;
  const packs = missing.filter((r) => r.group === "packs");
  const rest = missing.filter((r) => r.group !== "packs");
  const superados = `${done} ${done === 1 ? "superado" : "superados"}`;
  const byHand = canAdd ? " Si tienes algo que no sale, añádelo a mano." : "";

  let summary: string;
  if (owned.length > 0) summary = rest.length > 0 ? `Tienes ${words.count(owned.length)} de ${owned.length + rest.length} · ${superados}` : `${words.count(owned.length)} · ${superados}`;
  else if (igdb?.state === "buscando") summary = "Mirando en IGDB qué tiene…";
  else if (rest.length > 0) summary = `No tienes ninguno de los ${words.total(rest.length)}.`;
  else if (packs.length > 0) summary = "IGDB solo tiene packs (trajes, extras).";
  else if (igdb?.state === "listo") summary = words.nothing + byHand;
  else if (igdb?.state === "error") summary = "IGDB no responde ahora; se volverá a mirar la próxima vez." + byHand;
  else summary = "Ninguno apuntado." + (canAdd ? " Añade a mano lo que tengas." : "");

  const missingRow = (r: ContentRow) => (
    <li key={r.item.igdbId} data-missing>
      <span className={styles.dlcName}>
        {r.name}
        {r.group !== "juegos" && r.item.gameType && KIND[r.item.gameType] && <small> · {KIND[r.item.gameType]}</small>}
      </span>
      <span className={styles.missingMark}>{r.wish ? "En tus deseos" : "No lo tienes"}</span>
    </li>
  );

  return (
    <>
      <p className={styles.dlcSummary}>{summary}</p>
      {owned.length > 0 && <StatusList label={words.label} items={owned} name={name} />}
      {rest.length > 0 && (
        <ul className={styles.dlcList} aria-label="No lo tienes">
          {rest.map(missingRow)}
        </ul>
      )}
      {packs.length > 0 && (
        <>
          <button type="button" className={styles.morePacks} aria-expanded={packsOpen} onClick={() => setPacksOpen((o) => !o)}>
            {packsOpen ? "Ocultar los packs" : `Ver ${packs.length === 1 ? "el pack" : `los ${packs.length} packs`} (trajes, extras)`}
          </button>
          {packsOpen && (
            <ul className={styles.dlcList} aria-label="Packs que no tienes">
              {packs.map(missingRow)}
            </ul>
          )}
        </>
      )}
    </>
  );
}
