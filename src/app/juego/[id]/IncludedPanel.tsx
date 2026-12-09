"use client";

import Link from "next/link";
import type { Game } from "@/lib/model";
import styles from "./adventure.module.css";
import { StatusList } from "./StatusList";

/** Los juegos que vienen en una colección: cada uno con su estado; su nombre, entero, lleva a su ficha. */
export function IncludedPanel({ included }: { included: Game[] }) {
  const done = included.filter((g) => g.status === "completado").length;
  return (
    <>
      <h2 id="incluye" className={styles.panelHead}>
        Incluye
      </h2>
      <p className={styles.dlcSummary}>
        {included.length} {included.length === 1 ? "juego" : "juegos"} · {done} {done === 1 ? "superado" : "superados"}
      </p>
      <StatusList label="Incluye" items={included} name={(g) => <Link href={`/juego/${g.id}`}>{g.title}</Link>} />
    </>
  );
}
