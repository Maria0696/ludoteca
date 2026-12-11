"use client";

import { Trophy } from "lucide-react";
import type { ReactNode } from "react";
import { RARITY_LABEL, rarityTier } from "@/lib/achievements";
import { formatNumber } from "@/lib/format";
import type { Achievement } from "@/lib/model";
import { TROPHY_LABEL } from "@/lib/trophies";
import styles from "./achievement-card.module.css";

/** La rejilla de la vitrina: tres por fila en el ordenador, dos en tableta y una en el móvil. */
export const achievementGrid = styles.grid;

/**
 * Un logro en su tarjeta: el icono (en gris si aún no es tuyo), el nombre, la pegatina de rareza (rarísimo, raro o
 * común, con el %; en un trofeo de PlayStation, del color de su tipo y con el tipo delante: «Oro · Común · 75 %»), la
 * descripción y, debajo, lo que haga falta (la fecha, el juego) y, en los de Epic, su XP a la derecha. Oculto, va tapado
 * con «Ver».
 * Con `onOpen` (los apuntados a mano), la tarjeta entera se pulsa para cambiarlo, y por fuera se ve igual que las de Steam.
 */
export function AchievementCard({
  item,
  locked = false,
  hidden = false,
  onReveal,
  meta,
  onOpen,
  openLabel,
}: {
  item: Achievement;
  locked?: boolean;
  hidden?: boolean;
  onReveal?: () => void;
  meta?: ReactNode;
  onOpen?: () => void;
  openLabel?: string;
}) {
  const tier = rarityTier(item.percent);
  const icon = hidden ? null : item.icon;
  const xp = hidden ? null : (item.xp ?? null);
  return (
    <li className={styles.card} data-editable={onOpen ? "" : undefined} data-logro={onOpen ? item.api : undefined}>
      {onOpen && <button type="button" className={styles.open} aria-label={openLabel} title="Cambiar" onClick={onOpen} />}
      {icon ? (
        // eslint-disable-next-line @next/next/no-img-element -- icono de 64 píxeles servido por Steam
        <img className={`${styles.icon} ${locked ? styles.locked : ""}`} src={icon} alt="" width={48} height={48} loading="lazy" />
      ) : (
        // Sin icono (los apuntados a mano): un trofeo, dorado si es tuyo.
        <span className={`${styles.icon} ${styles.blank}`} data-locked={locked || undefined} aria-hidden>
          {!hidden && <Trophy />}
        </span>
      )}
      <div className={styles.body}>
        <strong className={styles.name}>{hidden ? "Logro oculto" : item.name}</strong>
        {item.type ? (
          <span className={`${styles.tier} num`} data-type={item.type}>
            {[TROPHY_LABEL[item.type], ...(tier ? [RARITY_LABEL[tier], `${formatNumber(item.percent!)} %`] : [])].join(" · ")}
          </span>
        ) : (
          tier && (
            <span className={`${styles.tier} num`} data-tier={tier}>
              {RARITY_LABEL[tier]} · {formatNumber(item.percent!)} %
            </span>
          )
        )}
        {hidden ? (
          <button type="button" className={`link-btn ${styles.reveal}`} aria-label="Ver el logro oculto" onClick={onReveal}>
            Ver
          </button>
        ) : (
          item.description && <span className={styles.desc}>{item.description}</span>
        )}
        {(meta || xp != null) && (
          <span className={styles.meta}>
            {meta}
            {xp != null && <span className={`${styles.xp} num`}>{formatNumber(xp)} EXP</span>}
          </span>
        )}
      </div>
    </li>
  );
}
