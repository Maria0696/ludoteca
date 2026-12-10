"use client";

import Link from "next/link";
import type { ContentRow } from "@/lib/contents";
import type { Game } from "@/lib/model";
import styles from "./adventure.module.css";
import { InsideList, type InsideWords } from "./InsideList";
import type { IgdbContents } from "./useIgdbContents";

const games = (n: number) => `${n} ${n === 1 ? "juego" : "juegos"}`;
const WORDS: InsideWords = { label: "Incluye", count: games, total: games, nothing: "IGDB no sabe qué juegos trae." };

/**
 * Los juegos que vienen en una colección: los tuyos, cada uno con su estado y su nombre, entero, llevando a su ficha; y los
 * que trae según IGDB y no tienes. `action` va junto al título («¿Qué trae?», «Añadir a mano»).
 */
export function IncludedPanel({ included, missing, igdb, action }: { included: Game[]; missing: ContentRow[]; igdb: IgdbContents | null; action?: React.ReactNode }) {
  return (
    <>
      <div className={styles.panelTop}>
        <h2 id="incluye" className={styles.panelHead}>
          Incluye
        </h2>
        {action && <div className={styles.panelActions}>{action}</div>}
      </div>
      <InsideList owned={included} missing={missing} igdb={igdb} canAdd={!!action} words={WORDS} name={(g) => <Link href={`/juego/${g.id}`}>{g.title}</Link>} />
    </>
  );
}
