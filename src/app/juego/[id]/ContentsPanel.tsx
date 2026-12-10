"use client";

import Link from "next/link";
import type { ContentRow } from "@/lib/contents";
import { dlcName } from "@/lib/dlc";
import type { Game } from "@/lib/model";
import styles from "./adventure.module.css";
import { InsideList, type InsideWords } from "./InsideList";
import type { IgdbContents } from "./useIgdbContents";

const KIND: Partial<Record<NonNullable<Game["gameType"]>, string>> = { dlc: "DLC", expansion: "expansión", pack: "pack" };
const games = (n: number) => `${n} ${n === 1 ? "juego" : "juegos"}`;
const GAMES: InsideWords = { label: "Juegos", count: games, total: games, nothing: "IGDB no sabe qué juegos trae." };
const DLC: InsideWords = { label: "DLC", count: (n) => `${n} DLC`, total: (n) => `${n} DLC`, nothing: "IGDB no tiene DLC de este juego." };

/**
 * «Contenido»: lo que va dentro de un juego, en una sola ventana con dos apartados, «Juegos» (los de una colección, o el
 * que trae otro) y «DLC». En cada uno, lo tuyo con su estado, su ficha y su papelera, y lo que trae según IGDB y no
 * tienes. Un apartado sin nada no sale (salvo el que toca, para decir que no hay nada). `tools` va junto al título
 * («¿Qué trae?», «Añadir a mano»).
 */
export function ContentsPanel({
  game,
  included,
  dlc,
  missingGames,
  missingDlc,
  igdb,
  showGames,
  showDlc,
  tools,
}: {
  game: Game;
  included: Game[];
  dlc: Game[];
  missingGames: ContentRow[];
  missingDlc: ContentRow[];
  igdb: IgdbContents | null;
  showGames: boolean;
  showDlc: boolean;
  tools: React.ReactNode;
}) {
  return (
    <>
      <div className={styles.panelTop}>
        <h2 id="contenido-del-juego" className={styles.panelHead}>
          Contenido
        </h2>
        {tools && <div className={styles.panelActions}>{tools}</div>}
      </div>
      {showGames && (
        <section className={styles.contentPart} aria-labelledby="contenido-juegos">
          <h3 id="contenido-juegos" className={styles.partHead}>
            Juegos
          </h3>
          <InsideList owned={included} missing={missingGames} igdb={igdb} canAdd={!!tools} words={GAMES} name={(g) => <Link href={`/juego/${g.id}`}>{g.title}</Link>} />
        </section>
      )}
      {showDlc && (
        <section className={styles.contentPart} aria-labelledby="contenido-dlc">
          <h3 id="contenido-dlc" className={styles.partHead}>
            DLC
          </h3>
          <InsideList
            owned={dlc}
            missing={missingDlc}
            igdb={igdb}
            canAdd={!!tools}
            words={DLC}
            name={(d) => (
              <>
                <Link href={`/juego/${d.id}`} aria-label={d.title}>
                  {dlcName(d.title, game.title)}
                </Link>
                {d.gameType && KIND[d.gameType] && <small> · {KIND[d.gameType]}</small>}
              </>
            )}
          />
        </section>
      )}
    </>
  );
}
