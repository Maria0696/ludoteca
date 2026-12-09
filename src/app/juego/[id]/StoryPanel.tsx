"use client";

import { Heart } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { ARCADE_STATUS } from "@/components/ui/StatusMark";
import { STATUS_LABEL, type Game } from "@/lib/model";
import { type Neighbour, findWish, storyNeighbours } from "@/lib/sagas";
import { useLibrary } from "@/lib/store";
import styles from "./adventure.module.css";

/** El juego de antes y el de después en su saga: si ya lo tienes, cómo va; si no, para apuntarlo en deseos. */
export function StoryPanel({ game }: { game: Game }) {
  const { library, actions } = useLibrary();
  const around = storyNeighbours(game, library.games, library.extras);
  if (!around || (!around.prev && !around.next)) return null;

  const row = (label: string, stop: Neighbour) => {
    if (stop.kind === "juego") {
      const { game: other } = stop;
      return (
        <li className={styles.storyStop}>
          <span className={styles.storyWhen}>{label}</span>
          <Link href={`/juego/${other.id}`} className={styles.storyTitle}>
            {other.title}
          </Link>
          <span className={styles.storyTag}>
            <span className={styles.dot} style={{ background: ARCADE_STATUS[other.status].color }} />
            {STATUS_LABEL[other.status]}
          </span>
        </li>
      );
    }
    const { extra } = stop;
    const wish = findWish(library.wishlist, extra);
    return (
      <li className={styles.storyStop}>
        <span className={styles.storyWhen}>{label}</span>
        <span className={styles.storyTitle}>{extra.title}</span>
        <span className={styles.storyTag}>
          {wish ? "En tus deseos" : "No lo tienes"}
          <button
            type="button"
            className={styles.storyWish}
            aria-pressed={Boolean(wish)}
            aria-label={wish ? `Quitar «${extra.title}» de tu lista de deseos` : `Añadir «${extra.title}» a tu lista de deseos`}
            onClick={() => {
              if (wish) return actions.deleteWish(wish.id);
              actions.addWish({ title: extra.title, coverUrl: extra.coverUrl ?? null, igdbId: extra.igdbId ?? null });
              toast(`«${extra.title}» añadido a tu lista de deseos`);
            }}
          >
            <Heart aria-hidden fill={wish ? "currentColor" : "none"} />
          </button>
        </span>
      </li>
    );
  };

  return (
    <section className={`${styles.window} ${styles.panel}`} aria-labelledby="tu-saga">
      <div className={styles.panelTop}>
        <h2 id="tu-saga" className={styles.panelHead}>
          Tu saga · {around.name}{" "}
          <small className={styles.panelCount}>
            parada {around.position} de {around.total}
          </small>
        </h2>
        <Link href={`/sagas?saga=${encodeURIComponent(around.name)}`} className={styles.storyAll}>
          Ver la saga
        </Link>
      </div>
      <ol className={styles.storyStops}>
        {around.prev && row("Anterior", around.prev)}
        {around.next && row("Siguiente", around.next)}
      </ol>
    </section>
  );
}
