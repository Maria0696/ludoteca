"use client";

import { ExternalLink, Play, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import type { GameSheet, GameSheetResponse } from "@/lib/catalog";
import { launchLabel } from "@/lib/launch";
import { MODE_LABEL, sortPlatforms } from "@/lib/model";
import type { Release } from "@/lib/releases";
import styles from "./lanzamientos.module.css";

type Load = { kind: "loading" } | { kind: "ready"; game: GameSheet } | { kind: "error"; message: string };

// Lo ya traído se queda mientras dure la página: volver a abrir un juego no lo pide otra vez.
const cache = new Map<number, GameSheet>();

/** La ficha de IGDB de este juego (null, sin juego): se pide al abrirla. */
function useGameSheet(id: number | null): Load | null {
  const [got, setGot] = useState<{ id: number; load: Load } | null>(null);
  useEffect(() => {
    if (id == null || cache.has(id)) return;
    let live = true;
    fetch(`/api/catalogo/ficha?id=${id}`)
      .then((r) => r.json() as Promise<GameSheetResponse>)
      .catch(() => null)
      .then((res) => {
        if (!live) return;
        if (res?.ok) cache.set(id, res.game);
        setGot({ id, load: res?.ok ? { kind: "ready", game: res.game } : { kind: "error", message: res?.message ?? "No se pudo consultar el catálogo." } });
      });
    return () => {
      live = false;
    };
  }, [id]);
  if (id == null) return null;
  const cached = cache.get(id);
  if (cached) return { kind: "ready", game: cached };
  return got?.id === id ? got.load : { kind: "loading" };
}

/**
 * La ficha de un juego de Lanzamientos: cuándo sale en cada una de tus plataformas (lo que ya se sabe, al momento) y, de
 * IGDB, su estudio, géneros, modos, edad, resumen, capturas, tráiler y página. En el móvil sube como hoja.
 */
export function GameSheetDialog({
  release,
  today,
  onClose,
  onAdd,
}: {
  release: Release | null;
  today: string;
  onClose: () => void;
  onAdd: (r: Release) => void;
}) {
  // Al cerrar, la ficha se queda con el último juego mientras se va.
  const [last, setLast] = useState(release);
  if (release && release !== last) setLast(release);
  const r = release ?? last;
  const load = useGameSheet(release?.game.igdbId ?? null);
  if (!r) return null;

  const game = load?.kind === "ready" ? load.game : null;
  const when = (launch: string) => launchLabel(launch, today).when.replace(/^Sale (el |en )/, "");
  const cover = r.game.coverUrl ?? game?.coverUrl ?? null;
  const facts: [string, string][] = [];
  if (game?.modes.length) facts.push(["Modos", game.modes.map((m) => MODE_LABEL[m]).join(", ")]);
  if (game?.ageRating) facts.push(["Edad", game.ageRating]);
  if (game?.baseGame) facts.push(["De", game.baseGame]);
  if (r.game.hypes > 0) facts.push(["En IGDB", `lo ${r.game.hypes === 1 ? "sigue 1 persona" : `siguen ${r.game.hypes} personas`}`]);

  const footer = (
    <>
      {game?.trailerUrl && (
        <a className="btn" href={game.trailerUrl} target="_blank" rel="noopener noreferrer">
          <Play aria-hidden />
          Tráiler
        </a>
      )}
      {game?.igdbUrl && (
        <a className="btn" href={game.igdbUrl} target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden />
          IGDB
        </a>
      )}
      {r.wish ? (
        <Link href="/deseos" className="btn">
          En deseos
        </Link>
      ) : (
        <button type="button" className="btn btn-ink" onClick={() => onAdd(r)}>
          <Plus aria-hidden />
          Deseo
        </button>
      )}
    </>
  );

  return (
    <Dialog open={release != null} onClose={onClose} title={r.game.title} footer={footer}>
      {game?.backdropUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- arte externo sin pasar por la optimización de imágenes
        <img className={styles.cardBanner} src={game.backdropUrl} alt="" decoding="async" />
      )}
      <div className={styles.cardHead} data-over={game?.backdropUrl ? "" : undefined}>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- carátula externa
          <img className={styles.cardCover} src={cover} alt="" decoding="async" />
        ) : (
          <span className={styles.cardCover} aria-hidden />
        )}
        <div className={styles.cardWho}>
          {game?.developer && <p className={styles.cardStudio}>{game.developer}</p>}
          <ul className={styles.cardDates} aria-label="Cuándo sale">
            {sortPlatforms(Object.keys(r.game.launches)).map((p) => (
              <li key={p}>
                {p} · <b>{when(r.game.launches[p])}</b>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {load?.kind === "loading" && (
        <p className={styles.note} role="status">
          Mirando la ficha en IGDB…
        </p>
      )}
      {load?.kind === "error" && <p className="notice is-error">{load.message}</p>}

      {game && (
        <>
          {game.genres.length > 0 && (
            <ul className={styles.cardTags} aria-label="Géneros">
              {game.genres.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          )}
          {facts.length > 0 && (
            <dl className={styles.cardFacts}>
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {/* En español, de su página de Steam si está allí; si no, el resumen de IGDB, en inglés. */}
          {game.steamSummary ? (
            <div className={styles.cardSummary}>
              <p>{game.steamSummary}</p>
              <p className={styles.cardNote}>Descripción de Steam.</p>
            </div>
          ) : (
            game.summary && (
              <div className={styles.cardSummary}>
                <p lang="en">{game.summary}</p>
                <p className={styles.cardNote}>Resumen de IGDB, en inglés.</p>
              </div>
            )
          )}
          {game.screenshots.length > 0 && (
            <ul className={styles.cardShots} aria-label="Capturas">
              {game.screenshots.map((s, i) => (
                <li key={s.small}>
                  <a href={s.big} target="_blank" rel="noopener noreferrer" aria-label={`Captura ${i + 1} de ${game.screenshots.length}, en grande`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- captura externa */}
                    <img src={s.small} alt="" loading="lazy" decoding="async" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Dialog>
  );
}
