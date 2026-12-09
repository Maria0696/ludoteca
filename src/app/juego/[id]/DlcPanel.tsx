"use client";

import Link from "next/link";
import type { Game } from "@/lib/model";
import { dlcName } from "@/lib/dlc";
import styles from "./adventure.module.css";
import { StatusList } from "./StatusList";

const KIND: Partial<Record<NonNullable<Game["gameType"]>, string>> = { dlc: "DLC", expansion: "expansión", pack: "pack" };

/** El contenido descargable de un juego: cada uno con su estado; su nombre lleva a su ficha. */
export function DlcPanel({ game, dlc }: { game: Game; dlc: Game[] }) {
  const done = dlc.filter((d) => d.status === "completado").length;
  return (
    <>
      <h2 id="contenido-descargable" className={styles.panelHead}>
        Contenido descargable
      </h2>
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
  );
}
