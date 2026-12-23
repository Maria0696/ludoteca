"use client";

import { CalendarCheck, Pause, Pencil, Play, Square, Timer } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/Dialog";
import type { Game } from "@/lib/model";
import {
  askEndSession,
  clockLabel,
  elapsedMs,
  isAsking,
  keepPlaying,
  pauseSession,
  restoreSession,
  resumeSession,
  setPlayed,
  startSession,
  stoppedEarlier,
  usePlaySession,
  useTick,
} from "@/lib/play-session";
import styles from "./adventure.module.css";
import { ByTimeDialog, ClockEditor } from "./HudAdjust";

/**
 * «Inserta moneda»: pregunta si cronometrar la partida o solo apuntar «He jugado hoy». Cronometrando, la moneda se
 * vuelve un marcador verde que corre, con «Pausa» y «Game over» (que abre el resumen para sumar el tiempo a las horas).
 */
export function CoinSlot({ game, onPlayedToday, onStart }: { game: Game; onPlayedToday: () => void; onStart: () => void }) {
  const session = usePlaySession();
  const mine = session?.gameId === game.id ? session : null;
  const other = session && !mine ? session : null;
  const [choosing, setChoosing] = useState(false);
  const coinRef = useRef<HTMLButtonElement>(null);
  // Corregir el tiempo: tocando el reloj («reloj») o con la hora de empezar («hora»).
  const [adjusting, setAdjusting] = useState<"reloj" | "hora" | null>(null);
  const adjustRef = useRef<HTMLButtonElement>(null);
  useTick(mine?.runningSince != null);

  const stopAdjusting = () => {
    setAdjusting(null);
    requestAnimationFrame(() => adjustRef.current?.focus());
  };
  /** `start`: con «dime a qué hora empezaste», esa hora (la partida se guardará como empezada entonces). */
  const adjust = (ms: number, start?: number) => {
    const before = setPlayed(ms, start);
    stopAdjusting();
    if (before) {
      toast(`Tiempo ajustado: ${clockLabel(ms).slice(0, 5)}`, { action: { label: "Deshacer", onClick: () => restoreSession(before) } });
    }
  };

  const close = () => {
    setChoosing(false);
    requestAnimationFrame(() => coinRef.current?.focus());
  };
  const timeIt = () => {
    setChoosing(false);
    startSession(game);
    onStart();
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-partida-pausa]")?.focus());
  };
  const playedToday = () => {
    setChoosing(false);
    onPlayedToday();
    requestAnimationFrame(() => {
      const coin = coinRef.current;
      if (!coin) return;
      coin.focus();
      coin.classList.remove(styles.coinHit);
      void coin.offsetWidth;
      coin.classList.add(styles.coinHit);
    });
  };

  if (mine) {
    const paused = mine.runningSince == null;
    // A las 3 h jugadas (y cada 3 h más), por si se olvidó pararlo.
    const asking = isAsking(mine);
    return (
      <div className={styles.hud} data-paused={paused || undefined} role="group" aria-label="Partida en marcha">
        <span className={styles.hudTop}>
          <span>{paused ? "En pausa" : "Jugando"}</span>
          <span aria-hidden>1UP</span>
        </span>
        {adjusting === "reloj" ? (
          <ClockEditor session={mine} onSave={adjust} onCancel={stopAdjusting} onByTime={() => setAdjusting("hora")} />
        ) : (
          <span className={styles.hudClockWrap}>
            <span className={styles.hudClock} role="timer">
              {clockLabel(elapsedMs(mine))}
            </span>
            {!asking && (
              // Todo el reloj se puede tocar (el botón lo cubre), para corregir el tiempo.
              <button ref={adjustRef} type="button" className={styles.hudAdjust} onClick={() => setAdjusting("reloj")}>
                <Pencil aria-hidden />
                Toca para ajustar
              </button>
            )}
          </span>
        )}
        {adjusting === "hora" && <ByTimeDialog session={mine} onSave={adjust} onClose={stopAdjusting} />}
        {adjusting === "reloj" ? null : asking ? (
          <>
            <span className={styles.hudAsk} role="status">
              ¿Sigues jugando?
            </span>
            <span className={styles.hudButtons}>
              <button type="button" className={`btn btn-sm ${styles.hudGo}`} data-partida-pausa onClick={keepPlaying}>
                <Play aria-hidden />
                Sí, sigo
              </button>
              <button type="button" className="btn btn-sm" onClick={stoppedEarlier}>
                <Square aria-hidden />
                No, ya paré
              </button>
            </span>
          </>
        ) : (
        <span className={styles.hudButtons}>
          {paused ? (
            <button type="button" className={`btn btn-sm ${styles.hudGo}`} data-partida-pausa onClick={resumeSession}>
              <Play aria-hidden />
              Seguir
            </button>
          ) : (
            <button type="button" className="btn btn-sm" data-partida-pausa onClick={pauseSession}>
              <Pause aria-hidden />
              Pausa
            </button>
          )}
          <button type="button" className={`btn btn-sm ${styles.hudStop}`} onClick={askEndSession}>
            <Square aria-hidden />
            Game over
          </button>
        </span>
        )}
      </div>
    );
  }

  return (
    <>
      <button ref={coinRef} type="button" className={styles.coin} data-coin onClick={() => setChoosing(true)}>
        Inserta moneda
        <small>Empieza a jugar</small>
      </button>
      {choosing && (
        <Dialog
          open
          onClose={close}
          title="Inserta moneda"
          initialFocus={other ? "[data-moneda-hoy]" : "[data-moneda-crono]"}
          footer={
            <button type="button" className="btn" onClick={close}>
              Cancelar
            </button>
          }
        >
          <div className={styles.coinChoice}>
            <button type="button" className={styles.coinOption} data-moneda-crono disabled={!!other} onClick={timeIt}>
              <Timer aria-hidden />
              <span>
                <b>Cronometrar la partida</b>
                <small>Cuenta el tiempo hasta «Game over» y lo suma a tus horas.</small>
              </span>
            </button>
            {other && (
              <p className={styles.coinBusy}>
                Ya estás cronometrando «{other.title}»: termina esa partida primero.{" "}
                <Link href={`/juego/${other.gameId}`} onClick={() => setChoosing(false)}>
                  Ir a «{other.title}»
                </Link>
              </p>
            )}
            <button type="button" className={styles.coinOption} data-moneda-hoy onClick={playedToday}>
              <CalendarCheck aria-hidden />
              <span>
                <b>He jugado hoy</b>
                <small>Solo lo apunto, sin contar el tiempo.</small>
              </span>
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
