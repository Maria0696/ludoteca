"use client";

import { Gamepad2, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/Dialog";
import chooser from "@/components/ui/store-chooser.module.css";
import { isManual } from "@/lib/achievements";
import { type Game, type GameAchievements, normalizeTitle } from "@/lib/model";
import { checkedLabel } from "@/lib/price-watch";
import { useLibrary } from "@/lib/store";
import { type PsnTitle, pickPsn, psnPlatformLabel, rankPsn } from "@/lib/trophies";
import { bringTrophies, listPsnTitles } from "@/lib/trophy-sync";
import styles from "./achievements.module.css";

/*
 * Los trofeos de PlayStation en la ficha: el botón para traerlos (enlazando el juego solo si está claro cuál es, o
 * eligiéndolo en una hoja), la confirmación si sustituyen logros apuntados a mano, y la cabecera de los ya traídos.
 */

/** Al traer los trofeos desde «Traer de PlayStation», la cabecera que sale se lleva el foco (el botón desaparece). */
let focusLookOnMount = false;

const message = (e: unknown) => (e instanceof Error ? e.message : "PlayStation no responde ahora; prueba en un rato.");

/** La hoja para elegir el juego de PlayStation: primero los parecidos, con una caja para filtrar. */
export function PsnChooser({ game, titles, onChoose, onClose }: { game: Game; titles: PsnTitle[]; onChoose: (t: PsnTitle) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const ranked = useMemo(() => rankPsn(game.title, titles), [game.title, titles]);
  const want = normalizeTitle(query);
  const shown = want ? ranked.filter((t) => normalizeTitle(t.name).includes(want)) : ranked;
  return (
    <Dialog
      open
      onClose={onClose}
      title={`¿Cuál es «${game.title}»?`}
      footer={<p className={styles.note}>Solo salen los juegos que ya has empezado: PlayStation no enseña los trofeos de uno que nunca has abierto.</p>}
    >
      <input type="search" className="input" aria-label="Filtrar" placeholder="Filtrar" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={200} />
      {shown.length === 0 ? (
        <p className={styles.note}>{titles.length ? "Ninguno con esas letras." : "Aún no tienes juegos con trofeos en PlayStation."}</p>
      ) : (
        <ul className={chooser.chooser}>
          {shown.map((t) => (
            <li key={t.link}>
              <button type="button" className={`${chooser.option} ${styles.psnOption}`} onClick={() => onChoose(t)}>
                {t.icon ? (
                  // eslint-disable-next-line @next/next/no-img-element -- imagen pequeña servida por PlayStation
                  <img className={styles.psnIcon} src={t.icon} alt="" width={40} height={40} loading="lazy" />
                ) : (
                  <span className={styles.psnIcon} aria-hidden />
                )}
                <span>
                  <span className={chooser.optionTitle}>{t.name}</span>{" "}
                  <span className={`${chooser.optionMeta} num`}>
                    {psnPlatformLabel(t.platform)} · {t.earned} de {t.total}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

/**
 * «Traer de PlayStation»: pide tu lista de juegos con trofeos, enlaza el de este título (o deja elegirlo) y trae sus
 * trofeos. Si el juego tiene logros apuntados a mano, antes pregunta, porque los sustituyen.
 */
export function PsnBring({
  game,
  rec,
  quiet = false,
  onBrought,
}: {
  game: Game;
  rec: GameAchievements | undefined;
  quiet?: boolean;
  /** Cuando los trofeos ya están guardados. */
  onBrought?: () => void;
}) {
  const { library, actions } = useLibrary();
  const button = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [titles, setTitles] = useState<PsnTitle[] | null>(null);
  const [confirm, setConfirm] = useState<PsnTitle | null>(null);
  const byHand = rec && isManual(rec) ? rec.items.length : 0;

  const back = () => requestAnimationFrame(() => button.current?.focus());
  const bring = async (t: PsnTitle) => {
    setBusy(true);
    setError(null);
    // Si llegan, este botón se va: el foco pasa a «Mirar ahora» de los trofeos traídos, en cuanto salga.
    focusLookOnMount = true;
    // Los apuntados a mano se cambian por los trofeos: «Deshacer» los devuelve tal cual.
    const before = byHand ? rec : undefined;
    try {
      await bringTrophies(game, t.link, rec, actions);
      onBrought?.();
      if (before) toast(`Trofeos de PlayStation en ${game.title}`, { action: { label: "Deshacer", onClick: () => actions.saveAchievements([before]) } });
    } catch (e) {
      focusLookOnMount = false;
      setError(message(e));
      setBusy(false);
      back();
    }
  };
  const choose = (t: PsnTitle) => {
    setTitles(null);
    if (byHand) setConfirm(t);
    else void bring(t);
  };
  const start = async () => {
    setBusy(true);
    setError(null);
    let list: PsnTitle[];
    try {
      list = await listPsnTitles();
    } catch (e) {
      setError(message(e));
      setBusy(false);
      return;
    }
    setBusy(false);
    const platforms = library.copies.filter((c) => c.gameId === game.id).map((c) => c.platform);
    const pick = pickPsn(game.title, list, platforms);
    if (pick) choose(pick);
    else setTitles(list);
  };

  return (
    <>
      <button ref={button} type="button" className={quiet ? `btn btn-sm btn-quiet ${styles.quietTool}` : "btn btn-sm"} onClick={start} disabled={busy}>
        <Gamepad2 aria-hidden />
        {busy ? "Buscando en PlayStation…" : "Traer de PlayStation"}
      </button>
      {error && (
        <p className={styles.alert} role="alert">
          {error}
        </p>
      )}
      {titles && (
        <PsnChooser
          game={game}
          titles={titles}
          onChoose={choose}
          onClose={() => {
            setTitles(null);
            back();
          }}
        />
      )}
      {confirm && (
        <Dialog
          open
          onClose={() => {
            setConfirm(null);
            back();
          }}
          title="¿Cambiar por los de PlayStation?"
          footer={
            <>
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  setConfirm(null);
                  back();
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const t = confirm;
                  setConfirm(null);
                  void bring(t);
                }}
              >
                Traer de PlayStation
              </button>
            </>
          }
        >
          <p>
            Tienes {byHand} {byHand === 1 ? "logro apuntado" : "logros apuntados"} a mano. Los de PlayStation los sustituyen.
          </p>
        </Dialog>
      )}
    </>
  );
}

/** La cabecera de los trofeos ya traídos: cuándo se miraron, «Mirar ahora» y «Elegir otro» (por si se enlazó mal). */
export function PsnHeader({ game, rec }: { game: Game; rec: GameAchievements }) {
  const { actions } = useLibrary();
  const other = useRef<HTMLButtonElement>(null);
  const lookButton = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [titles, setTitles] = useState<PsnTitle[] | null>(null);

  // Mientras trabaja los botones se apagan y pierden el foco: al acabar (ya encendidos), vuelve a `focus`.
  const focusAfter = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!focusLookOnMount) return;
    focusLookOnMount = false;
    lookButton.current?.focus();
  }, []);
  useEffect(() => {
    if (busy || !focusAfter.current) return;
    focusAfter.current.focus();
    focusAfter.current = null;
  }, [busy]);
  const run = async (work: () => Promise<void>, focus?: HTMLButtonElement | null) => {
    setBusy(true);
    try {
      await work();
    } catch {
      // El aviso lo enseña el panel (lo recuerda trophy-sync).
    } finally {
      focusAfter.current = focus ?? null;
      setBusy(false);
    }
  };
  const look = () => run(() => bringTrophies(game, rec.psnId!, rec, actions), lookButton.current);
  // Si la lista no llega, el foco vuelve a «Elegir otro»; si llega, lo lleva la hoja.
  const chooseOther = () =>
    run(async () => {
      try {
        setTitles(await listPsnTitles());
      } catch (e) {
        requestAnimationFrame(() => other.current?.focus());
        throw e;
      }
    });

  return (
    <>
      <p className={styles.checked} aria-live="polite">
        {busy ? "Mirando en PlayStation…" : `De PlayStation · mirados ${checkedLabel(rec.checkedAt)}`}
        <button
          ref={lookButton}
          type="button"
          className={`btn btn-sm btn-quiet btn-icon ${styles.lookNow}`}
          aria-label="Mirar ahora"
          title="Mirar ahora"
          onClick={look}
          disabled={busy}
        >
          <RefreshCw aria-hidden />
        </button>
        <button ref={other} type="button" className={`link-btn ${styles.psnOther}`} onClick={chooseOther} disabled={busy}>
          Elegir otro
        </button>
      </p>
      {titles && (
        <PsnChooser
          game={game}
          titles={titles}
          onChoose={(t) => {
            setTitles(null);
            void run(() => bringTrophies(game, t.link, rec, actions), other.current);
          }}
          onClose={() => {
            setTitles(null);
            requestAnimationFrame(() => other.current?.focus());
          }}
        />
      )}
    </>
  );
}
