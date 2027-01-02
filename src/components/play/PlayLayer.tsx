"use client";

import { Pause, Play, Square } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/Dialog";
import {
  type PlaySession,
  askEndSession,
  checkpoint,
  clearSession,
  clockLabel,
  closeEndSession,
  elapsedMs,
  isAsking,
  keepPlaying,
  minutesLabel,
  pauseSession,
  readStoredTimer,
  resumeSession,
  sessionStart,
  stoppedEarlier,
  usePlaySession,
  useTick,
} from "@/lib/play-session";
import { useLibrary } from "@/lib/store";
import { browserTimerLocal, currentTimerRemote, stillCurrent, syncTimer } from "@/lib/timer-sync";
import styles from "./play.module.css";

/** Con la barra a la vista, lo de abajo (el final de la página, los avisos) le deja sitio. */
const BAR_ROOM = "88px";

/**
 * La partida cronometrada, en toda la app: la barra de abajo (salvo en la ficha de ese juego, que ya lleva su marcador) y
 * el resumen de «Game over», uno solo para la barra y la ficha.
 */
export function PlayLayer() {
  const session = usePlaySession();
  const pathname = usePathname();
  const showBar = !!session && pathname !== `/juego/${session.gameId}`;

  // Con la app en segundo plano, a la hora de la pregunta llega además un aviso (si las notificaciones están permitidas).
  useEffect(() => {
    if (!session || session.runningSince == null || session.ending) return;
    const wait = checkpoint(session) - elapsedMs(session);
    if (wait <= 0) return;
    const timer = window.setTimeout(() => void notifyStillPlaying(session), wait);
    return () => window.clearTimeout(timer);
  }, [session]);

  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--partida", showBar ? BAR_ROOM : "0px");
    return () => {
      root.removeProperty("--partida");
    };
  }, [showBar]);

  return (
    <>
      {showBar && session && <PlayBar session={session} />}
      {session?.ending && <GameOver key={session.gameId} session={session} />}
    </>
  );
}

/** El aviso de «¿Sigues jugando?», solo si la app no se está viendo y las notificaciones están permitidas. */
async function notifyStillPlaying(session: PlaySession) {
  if (document.visibilityState !== "hidden" || !("Notification" in window) || Notification.permission !== "granted") return;
  const registration = await navigator.serviceWorker?.getRegistration("/");
  await registration?.showNotification(`¿Sigues jugando a «${session.title}»?`, {
    body: `El cronómetro lleva ${minutesLabel(Math.round(checkpoint(session) / 60000))}. Toca para seguir o pararlo.`,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    lang: "es-ES",
    tag: "ludoteca-partida",
    data: { url: `/juego/${session.gameId}` },
  });
}

function PlayBar({ session }: { session: PlaySession }) {
  const paused = session.runningSince == null;
  useTick(!paused);
  const asking = isAsking(session);
  if (asking) {
    return (
      <section className={styles.bar} aria-label="Partida en marcha">
        <span className={styles.what}>
          <span className={styles.ask} role="status">
            ¿Sigues jugando?
          </span>
          {/* El juego en su propia línea: en el móvil no cabe en la pregunta. */}
          <span className={styles.askGame}>
            {session.title} · {clockLabel(elapsedMs(session))}
          </span>
        </span>
        <button
          type="button"
          className={`btn btn-sm ${styles.go}`}
          aria-label={`Sí, sigo jugando a «${session.title}»`}
          onClick={keepPlaying}
        >
          Sí, sigo
        </button>
        <button type="button" className="btn btn-sm" aria-label={`Ya paré de jugar a «${session.title}»`} onClick={stoppedEarlier}>
          Ya paré
        </button>
      </section>
    );
  }
  return (
    <section className={styles.bar} data-paused={paused || undefined} aria-label="Partida en marcha">
      {session.cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- carátula pequeña de IGDB
        <img className={styles.thumb} src={session.cover} alt="" width={36} height={48} />
      ) : (
        <span className={styles.thumb} aria-hidden />
      )}
      <span className={styles.what}>
        <Link href={`/juego/${session.gameId}`} className={styles.title}>
          {session.title}
        </Link>
        <span className={styles.clock} role="timer">
          {paused && <span className="sr-only">En pausa: </span>}
          {clockLabel(elapsedMs(session))}
        </span>
      </span>
      {paused ? (
        <button type="button" className={`btn btn-icon ${styles.go}`} aria-label="Seguir" title="Seguir" onClick={resumeSession}>
          <Play aria-hidden />
        </button>
      ) : (
        <button type="button" className="btn btn-icon" aria-label="Pausa" title="Pausa" onClick={pauseSession}>
          <Pause aria-hidden />
        </button>
      )}
      <button type="button" className={`btn btn-icon ${styles.stop}`} aria-label="Game over: terminar la partida" title="Game over" onClick={askEndSession}>
        <Square aria-hidden />
      </button>
    </section>
  );
}

/** Tras «Game over»: lo jugado, para ajustarlo (si se te olvidó pararlo) y sumarlo a las horas, o descartarlo. */
function GameOver({ session }: { session: PlaySession }) {
  const { library, actions } = useLibrary();
  const id = useId();
  const game = library.games.find((g) => g.id === session.gameId);
  const played = Math.round(session.accMs / 60000);
  const [text, setText] = useState(String(played));
  const minutes = /^\s*\d+\s*$/.test(text) ? Number(text) : NaN;
  const valid = Number.isInteger(minutes) && minutes > 0 && minutes <= 24 * 60;
  const long = session.accMs > 6 * 3600_000;

  // Al acabar, el foco vuelve a la moneda (si estás en su ficha).
  const backToCoin = () => requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-coin]")?.focus());
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!game || !valid || busy) return;
    // Con cuenta, antes de sumar se pone al día: si ya se sumó o se descartó en otro dispositivo, no se suma otra vez.
    const remote = currentTimerRemote();
    if (remote) {
      setBusy(true);
      await syncTimer(browserTimerLocal, remote);
      const current = stillCurrent(session, readStoredTimer().session);
      const added = current && session.id && remote.hasPlay ? await remote.hasPlay(session.id).catch(() => false) : false;
      setBusy(false);
      if (!current || added) {
        if (added) clearSession();
        toast("Esta partida ya se sumó o se descartó en otro dispositivo.");
        backToCoin();
        return;
      }
    }
    actions.addPlayTime(game.id, minutes);
    // Y la partida queda en el historial, con los minutos que se suman (los corregidos, si se cambiaron).
    actions.addPlay(game.id, new Date(sessionStart(session)).toISOString(), minutes, session.id);
    clearSession();
    backToCoin();
  };
  const discard = () => {
    clearSession();
    toast("Partida descartada: no se ha sumado nada.");
    backToCoin();
  };
  const keepPlaying = () => {
    resumeSession();
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-partida-pausa]")?.focus());
  };

  return (
    <Dialog
      open
      onClose={closeEndSession}
      title="Game over"
      initialFocus={game ? `[id="${id}-minutos"]` : undefined}
      footer={
        <>
          <button type="button" className="btn" onClick={discard}>
            Descartar
          </button>
          {game && (
            <button type="button" className="btn" onClick={keepPlaying}>
              Seguir jugando
            </button>
          )}
          {game && (
            <button type="button" className="btn btn-ink" disabled={!valid || busy} onClick={() => void add()}>
              Sumar a mis horas
            </button>
          )}
        </>
      }
    >
      <div className={styles.over}>
        <p className={styles.played}>
          Has jugado a «{session.title}»
          <b className="num">{played > 0 ? minutesLabel(played) : "menos de un minuto"}</b>
        </p>
        {game ? (
          <div className="field">
            <label htmlFor={`${id}-minutos`}>Minutos que se suman</label>
            <input
              id={`${id}-minutos`}
              className={`input ${styles.minutes}`}
              inputMode="numeric"
              autoComplete="off"
              value={text}
              aria-invalid={!valid || undefined}
              aria-describedby={`${id}-nota`}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void add()}
            />
            <p className="hint" id={`${id}-nota`}>
              {!valid
                ? "Pon los minutos jugados, de 1 a 1440."
                : session.capped
                  ? `Contado hasta que te preguntó si seguías (${minutesLabel(played)}). Si paraste antes, corrígelo aquí.`
                  : long
                  ? "Son muchas horas: si se te olvidó pararlo, corrígelo aquí."
                  : "Se suma a tus horas jugadas y la última partida pasa a hoy."}
            </p>
          </div>
        ) : (
          <p className="hint">Ese juego ya no está en tu biblioteca: solo se puede descartar.</p>
        )}
      </div>
    </Dialog>
  );
}
