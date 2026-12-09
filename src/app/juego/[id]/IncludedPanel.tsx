"use client";

import Link from "next/link";
import type { Game } from "@/lib/model";
import styles from "./adventure.module.css";
import { NONE_YET } from "./DlcPanel";
import { StatusList } from "./StatusList";

/**
 * Los juegos que vienen en una colección: cada uno con su estado; su nombre, entero, lleva a su ficha. `action` va junto
 * al título («¿Qué trae?»); sin juegos dentro, la ventana solo invita a preguntarlo.
 */
export function IncludedPanel({ included, action }: { included: Game[]; action?: React.ReactNode }) {
  const done = included.filter((g) => g.status === "completado").length;
  return (
    <>
      <div className={styles.panelTop}>
        <h2 id="incluye" className={styles.panelHead}>
          Incluye
        </h2>
        {action}
      </div>
      {included.length === 0 ? (
        <p className={styles.dlcSummary}>{NONE_YET}</p>
      ) : (
        <>
          <p className={styles.dlcSummary}>
            {included.length} {included.length === 1 ? "juego" : "juegos"} · {done} {done === 1 ? "superado" : "superados"}
          </p>
          <StatusList label="Incluye" items={included} name={(g) => <Link href={`/juego/${g.id}`}>{g.title}</Link>} />
        </>
      )}
    </>
  );
}
