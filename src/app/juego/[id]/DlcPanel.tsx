"use client";

import Link from "next/link";
import type { Game } from "@/lib/model";
import { dlcName } from "@/lib/dlc";
import styles from "./adventure.module.css";
import { StatusList } from "./StatusList";

/** La ventana sin nada dentro, cuando se puede preguntar qué trae. */
export const NONE_YET = "Ninguno apuntado. Mira en IGDB qué tiene y marca lo que tengas.";

const KIND: Partial<Record<NonNullable<Game["gameType"]>, string>> = { dlc: "DLC", expansion: "expansión", pack: "pack" };

/**
 * El contenido descargable de un juego: cada uno con su estado; su nombre lleva a su ficha. `action` va junto al título
 * («¿Qué trae?»); sin DLC apuntado, la ventana solo invita a preguntarlo.
 */
export function DlcPanel({ game, dlc, action }: { game: Game; dlc: Game[]; action?: React.ReactNode }) {
  const done = dlc.filter((d) => d.status === "completado").length;
  return (
    <>
      <div className={styles.panelTop}>
        <h2 id="contenido-descargable" className={styles.panelHead}>
          Contenido descargable
        </h2>
        {action}
      </div>
      {dlc.length === 0 ? (
        <p className={styles.dlcSummary}>{NONE_YET}</p>
      ) : (
        <>
          <p className={styles.dlcSummary}>
            {dlc.length} DLC · {done} {done === 1 ? "superado" : "superados"}
          </p>
          <StatusList
            label="Contenido descargable"
            items={dlc}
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
      )}
    </>
  );
}
