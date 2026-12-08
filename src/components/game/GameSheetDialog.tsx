"use client";

import { ExternalLink, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import type { GameSheet, GameSheetResponse } from "@/lib/catalog";
import { formatDate } from "@/lib/format";
import { launchLabel } from "@/lib/launch";
import { MODE_LABEL, sortPlatforms } from "@/lib/model";
import styles from "./game-sheet.module.css";

/** Lo que ya se sabe del juego antes de preguntar a IGDB. */
export type SheetGame = {
  igdbId: number;
  title: string;
  coverUrl: string | null;
  /** Cuándo sale en cada una de tus plataformas en que aún no ha salido (vacío si ya salió). */
  launches: Record<string, string>;
  /** Cuánta gente lo sigue en IGDB, si se sabe. */
  hypes?: number;
};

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
 * La ficha de un juego (en Lanzamientos y en Deseos): cuándo sale en cada una de tus plataformas (lo que ya se sabe, al
 * momento) o, si ya salió, cuándo; y de IGDB, su estudio, géneros, modos, edad, resumen (en español, de Steam, si está
 * allí), capturas, tráiler y página. En el móvil sube como hoja. `actions`, los botones propios de cada sitio, al final.
 */
export function GameSheetDialog({
  game: asked,
  today,
  onClose,
  actions,
}: {
  game: SheetGame | null;
  today: string;
  onClose: () => void;
  actions?: React.ReactNode;
}) {
  // Al cerrar, la ficha se queda con el último juego mientras se va.
  const [last, setLast] = useState(asked);
  if (asked && asked !== last) setLast(asked);
  const g = asked ?? last;
  const load = useGameSheet(asked?.igdbId ?? null);
  if (!g) return null;

  const sheet = load?.kind === "ready" ? load.game : null;
  const when = (launch: string) => launchLabel(launch, today).when.replace(/^Sale (el |en )/, "");
  const cover = g.coverUrl ?? sheet?.coverUrl ?? null;
  const platforms = sortPlatforms(Object.keys(g.launches));
  const facts: [string, string][] = [];
  if (sheet?.modes.length) facts.push(["Modos", sheet.modes.map((m) => MODE_LABEL[m]).join(", ")]);
  if (sheet?.ageRating) facts.push(["Edad", sheet.ageRating]);
  if (sheet?.baseGame) facts.push(["De", sheet.baseGame]);
  if (g.hypes) facts.push(["En IGDB", `lo ${g.hypes === 1 ? "sigue 1 persona" : `siguen ${g.hypes} personas`}`]);

  const footer = (
    <>
      {sheet?.trailerUrl && (
        <a className="btn" href={sheet.trailerUrl} target="_blank" rel="noopener noreferrer">
          <Play aria-hidden />
          Tráiler
        </a>
      )}
      {sheet?.igdbUrl && (
        <a className="btn" href={sheet.igdbUrl} target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden />
          IGDB
        </a>
      )}
      {actions}
    </>
  );

  return (
    <Dialog open={asked != null} onClose={onClose} title={g.title} footer={footer}>
      {sheet?.backdropUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- arte externo sin pasar por la optimización de imágenes
        <img className={styles.banner} src={sheet.backdropUrl} alt="" decoding="async" />
      )}
      <div className={styles.head}>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- carátula externa
          <img className={styles.cover} src={cover} alt="" decoding="async" />
        ) : (
          <span className={styles.cover} aria-hidden />
        )}
        <div className={styles.who}>
          {sheet?.developer && <p className={styles.studio}>{sheet.developer}</p>}
          {platforms.length > 0 ? (
            <ul className={styles.dates} aria-label="Cuándo sale">
              {platforms.map((p) => (
                <li key={p}>
                  {p} · <b>{when(g.launches[p])}</b>
                </li>
              ))}
            </ul>
          ) : (
            sheet?.releaseDate && <p className={styles.released}>Salió el {formatDate(sheet.releaseDate)}</p>
          )}
        </div>
      </div>

      {load?.kind === "loading" && (
        <p className={styles.loading} role="status">
          Mirando la ficha en IGDB…
        </p>
      )}
      {load?.kind === "error" && <p className="notice is-error">{load.message}</p>}

      {sheet && (
        <>
          {sheet.genres.length > 0 && (
            <ul className={styles.tags} aria-label="Géneros">
              {sheet.genres.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          {facts.length > 0 && (
            <dl className={styles.facts}>
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {/* En español, de su página de Steam si está allí; si no, el resumen de IGDB, en inglés. */}
          {sheet.steamSummary ? <p>{sheet.steamSummary}</p> : sheet.summary && <p lang="en">{sheet.summary}</p>}
          {sheet.screenshots.length > 0 && (
            <ul className={styles.shots} aria-label="Capturas">
              {sheet.screenshots.map((s, i) => (
                <li key={s.small}>
                  <a href={s.big} target="_blank" rel="noopener noreferrer" aria-label={`Captura ${i + 1} de ${sheet.screenshots.length}, en grande`}>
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
