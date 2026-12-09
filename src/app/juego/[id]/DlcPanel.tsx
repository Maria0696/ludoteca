"use client";

import Link from "next/link";
import { ARCADE_STATUS } from "@/components/ui/StatusMark";
import { type Game, type GameStatus, GAME_STATUSES, STATUS_LABEL } from "@/lib/model";
import { dlcName } from "@/lib/dlc";
import { useLibrary } from "@/lib/store";
import styles from "./adventure.module.css";

const KIND: Partial<Record<NonNullable<Game["gameType"]>, string>> = { dlc: "DLC", expansion: "expansión", pack: "pack" };

/** El contenido descargable de un juego: cada uno con su estado; su nombre lleva a su ficha. */
export function DlcPanel({ game, dlc }: { game: Game; dlc: Game[] }) {
  const { actions } = useLibrary();
  const done = dlc.filter((d) => d.status === "completado").length;
  return (
    <>
      <h2 id="contenido-descargable" className={styles.panelHead}>
        Contenido descargable
      </h2>
      <p className={styles.dlcSummary}>
        {dlc.length} DLC · {done} {done === 1 ? "superado" : "superados"}
      </p>
      <ul className={styles.dlcList} aria-label="Contenido descargable">
        {dlc.map((d) => (
          <li key={d.id} style={{ "--sc": ARCADE_STATUS[d.status].color } as React.CSSProperties}>
            <span className={styles.dlcName}>
              <Link href={`/juego/${d.id}`} aria-label={d.title}>
                {dlcName(d.title, game.title)}
              </Link>
              {d.gameType && KIND[d.gameType] && <small> · {KIND[d.gameType]}</small>}
            </span>
            <select
              className={`select ${styles.dlcStatus}`}
              aria-label={`Estado de ${d.title}`}
              value={d.status}
              onChange={(e) => actions.setStatus(d.id, e.target.value as GameStatus)}
            >
              {GAME_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </>
  );
}
