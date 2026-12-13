"use client";

import { useRef } from "react";
import { type AchievementPlatform, PLATFORM_LABEL, achievementPlatform } from "@/lib/achievements";
import type { GameAchievements } from "@/lib/model";
import styles from "./achievements.module.css";

/** El id del panel de una plataforma, para unir cada pestaña con lo que enseña. */
export const tabPanelId = (gameId: string, platform: AchievementPlatform) => `logros-${platform}-${gameId}`;
export const tabId = (gameId: string, platform: AchievementPlatform) => `pestana-${platform}-${gameId}`;

/**
 * Las pestañas de los logros de un juego con varias plataformas: cada una dice cuánto llevas ahí («Steam 30 / 49», con
 * ★ si está completo), así se ven las dos sin cambiar. Con las flechas se pasa de una a otra.
 */
export function PlatformTabs({
  gameId,
  sets,
  selected,
  onSelect,
}: {
  gameId: string;
  sets: GameAchievements[];
  selected: AchievementPlatform;
  onSelect: (platform: AchievementPlatform) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const platforms = sets.map(achievementPlatform);

  const move = (step: number) => {
    const next = platforms[(platforms.indexOf(selected) + step + platforms.length) % platforms.length];
    onSelect(next);
    list.current?.querySelector<HTMLElement>(`[id="${tabId(gameId, next)}"]`)?.focus();
  };

  return (
    <div
      ref={list}
      className={styles.platformTabs}
      role="tablist"
      aria-label="Plataformas"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          move(e.key === "ArrowRight" ? 1 : -1);
        }
      }}
    >
      {sets.map((s) => {
        const platform = achievementPlatform(s);
        const on = platform === selected;
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            id={tabId(gameId, platform)}
            aria-selected={on}
            // Solo el panel que se ve está en la página.
            aria-controls={on ? tabPanelId(gameId, platform) : undefined}
            tabIndex={on ? 0 : -1}
            className={styles.platformTab}
            onClick={() => onSelect(platform)}
          >
            {PLATFORM_LABEL[platform]}{" "}
            <small className="num">
              {s.unlocked} / {s.total}
              {s.total > 0 && s.unlocked === s.total ? " ★" : ""}
            </small>
          </button>
        );
      })}
    </div>
  );
}
