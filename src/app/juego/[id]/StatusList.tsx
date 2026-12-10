"use client";

import { Trash2 } from "lucide-react";
import { ARCADE_STATUS } from "@/components/ui/StatusMark";
import { type Game, type GameStatus, GAME_STATUSES, STATUS_LABEL } from "@/lib/model";
import { useLibrary } from "@/lib/store";
import styles from "./adventure.module.css";

/**
 * Lo que va dentro de un juego (su DLC, los juegos de una colección): cada uno con su nombre y su estado, que se cambia aquí,
 * y su papelera, que lo borra de la biblioteca con sus copias (con «Deshacer», como desde su ficha).
 */
export function StatusList({ label, items, name }: { label: string; items: Game[]; name: (g: Game) => React.ReactNode }) {
  const { actions } = useLibrary();
  return (
    <ul className={styles.dlcList} aria-label={label}>
      {items.map((g) => (
        <li key={g.id} style={{ "--sc": ARCADE_STATUS[g.status].color } as React.CSSProperties}>
          <span className={styles.dlcName}>{name(g)}</span>
          <select
            className={`select ${styles.dlcStatus}`}
            aria-label={`Estado de ${g.title}`}
            value={g.status}
            onChange={(e) => actions.setStatus(g.id, e.target.value as GameStatus)}
          >
            {GAME_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <button type="button" className={styles.dlcDelete} aria-label={`Borrar «${g.title}»`} title="Borrar" onClick={() => actions.deleteGame(g.id)}>
            <Trash2 aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
