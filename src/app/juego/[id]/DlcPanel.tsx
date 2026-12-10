"use client";

import Link from "next/link";
import type { ContentRow } from "@/lib/contents";
import { dlcName } from "@/lib/dlc";
import type { Game } from "@/lib/model";
import styles from "./adventure.module.css";
import { InsideList, type InsideWords } from "./InsideList";
import type { IgdbContents } from "./useIgdbContents";

const KIND: Partial<Record<NonNullable<Game["gameType"]>, string>> = { dlc: "DLC", expansion: "expansión", pack: "pack" };

const WORDS: InsideWords = {
  label: "Contenido descargable",
  count: (n) => `${n} DLC`,
  total: (n) => `${n} DLC`,
  nothing: "IGDB no tiene DLC de este juego.",
};

/**
 * El contenido descargable de un juego: el tuyo, cada uno con su estado y su nombre llevando a su ficha; y el que trae
 * según IGDB y no tienes. `action` va junto al título («¿Qué trae?», «Añadir a mano»).
 */
export function DlcPanel({
  game,
  dlc,
  missing,
  igdb,
  action,
}: {
  game: Game;
  dlc: Game[];
  missing: ContentRow[];
  igdb: IgdbContents | null;
  action?: React.ReactNode;
}) {
  return (
    <>
      <div className={styles.panelTop}>
        <h2 id="contenido-descargable" className={styles.panelHead}>
          Contenido descargable
        </h2>
        {action && <div className={styles.panelActions}>{action}</div>}
      </div>
      <InsideList
        owned={dlc}
        missing={missing}
        igdb={igdb}
        canAdd={!!action}
        words={WORDS}
        name={(d) => (
          <>
            <Link href={`/juego/${d.id}`} aria-label={d.title}>
              {dlcName(d.title, game.title)}
            </Link>
            {d.gameType && KIND[d.gameType] && <small> · {KIND[d.gameType]}</small>}
          </>
        )}
      />
    </>
  );
}
