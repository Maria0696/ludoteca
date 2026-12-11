"use client";

import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Cover } from "@/components/ui/Cover";
import { syncAchievements, useLastAchievementCheck, useSteamProfilePrivate } from "@/lib/achievement-sync";
import { achievementPlatform, achievementTotals, completion, isManual, nearlyDone, PLATFORM_LABEL } from "@/lib/achievements";
import { checkedLabel } from "@/lib/price-watch";
import { useLibrary } from "@/lib/store";
import { PRIVATE_HINT } from "../juego/[id]/AchievementsPanel";
import styles from "./logros.module.css";

/** «te falta 1», «te faltan 3». */
const left = (n: number) => (n === 1 ? "te falta 1" : `te faltan ${n}`);

/**
 * Todos tus juegos con logros (los de Steam y los apuntados a mano), para elegir cuál completar: primero los que están
 * más cerca del 100 %, luego los que aún no has empezado y los completos al final. Cada uno lleva a su ficha.
 */
export function AchievementsView() {
  const { library, actions } = useLibrary();
  const steamId = library.settings.steamId;
  const lastCheck = useLastAchievementCheck();
  const privado = useSteamProfilePrivate();
  const [busy, setBusy] = useState(false);
  const games = useMemo(() => new Map(library.games.map((g) => [g.id, g])), [library.games]);
  const list = useMemo(() => nearlyDone(library.achievements).filter((a) => games.has(a.gameId)), [library.achievements, games]);
  // Cuántas filas tiene cada juego: con logros en varias plataformas sale una por plataforma, y cada una dice cuál es.
  const rows = useMemo(() => {
    const count = new Map<string, number>();
    for (const a of list) count.set(a.gameId, (count.get(a.gameId) ?? 0) + 1);
    return count;
  }, [list]);
  const totals = useMemo(() => achievementTotals(library.achievements.filter((a) => games.has(a.gameId))), [library.achievements, games]);

  const look = async () => {
    setBusy(true);
    try {
      await syncAchievements(library, actions, { force: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className="screen-title">Logros</h1>
        {list.length > 0 && (
          <p className={`${styles.count} num`}>
            {totals.unlocked} {totals.unlocked === 1 ? "logro" : "logros"} · {totals.complete} al 100 %
          </p>
        )}
        {steamId && (
          <p className={styles.status} aria-live="polite">
            {busy ? (
              "Mirando tus logros en Steam…"
            ) : (
              <>
                Logros de Steam:{" "}
                <span className={styles.nowrap}>
                  {checkedLabel(lastCheck)}
                  <button type="button" className={`btn btn-sm btn-quiet btn-icon ${styles.lookNow}`} aria-label="Mirar ahora" title="Mirar ahora" onClick={look}>
                    <RefreshCw aria-hidden />
                  </button>
                </span>
              </>
            )}
          </p>
        )}
      </header>

      {privado && (
        <p className={styles.alert} role="alert">
          {PRIVATE_HINT}
        </p>
      )}

      {list.length === 0 && !steamId ? (
        <div className="empty">
          <h2>Aún no hay logros</h2>
          <p>
            Apunta los de tus juegos a mano desde su ficha, en «Logros». Los de Steam llegan solos si guardas tu perfil en
            Ajustes.
          </p>
          <Link className="btn btn-sticker" href="/ajustes?apartado=traer">
            Ir a Ajustes
          </Link>
        </div>
      ) : list.length === 0 ? (
        <div className="empty">
          <h2>Aún no hay logros</h2>
          <p>
            Los de tus juegos de Steam salen aquí en cuanto se miren: pulsa el botón de recargar para mirarlos ya. Los de los
            demás juegos se apuntan a mano desde su ficha.
          </p>
        </div>
      ) : (
        <section className="window">
          <ul className={styles.list} aria-label="Tus juegos con logros">
            {list.map((a) => {
              const game = games.get(a.gameId)!;
              const pct = completion(a);
              const missing = a.total - a.unlocked;
              const platform = (rows.get(a.gameId) ?? 0) > 1 ? achievementPlatform(a) : null;
              return (
                <li key={a.id}>
                  <Link
                    href={platform ? `/juego/${game.id}?logros=${platform}` : `/juego/${game.id}`}
                    className={styles.row}
                    data-completo={missing === 0 || undefined}
                  >
                    <Cover src={game.coverUrl} title={game.title} className={styles.cover} />
                    <span className={styles.title}>
                      {game.title}
                      {platform && <em className={styles.platform}> · {PLATFORM_LABEL[platform]}</em>}
                    </span>
                    <span className={styles.bar} aria-hidden>
                      <span style={{ width: `${(a.unlocked / a.total) * 100}%` }} />
                    </span>
                    <span className={`${styles.meta} num`}>
                      {pct} %{missing > 0 ? ` · ${left(missing)}` : ""}
                      {isManual(a) && !platform ? " · a mano" : ""}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
