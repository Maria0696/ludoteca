"use client";

import { useId, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { type PlaySession, elapsedMs, minutesLabel, startedAt } from "@/lib/play-session";
import styles from "./adventure.module.css";

/*
 * Corregir el tiempo del marcador: tocando el reloj se escriben horas y minutos; con el enlace pequeño, a qué hora
 * empezaste (y, en pausa, a qué hora paraste).
 */

const MAX_MIN = 24 * 60;

/** Horas y minutos jugados, en el sitio del reloj. */
export function ClockEditor({
  session,
  onSave,
  onCancel,
  onByTime,
}: {
  session: PlaySession;
  onSave: (ms: number) => void;
  onCancel: () => void;
  onByTime: () => void;
}) {
  const id = useId();
  const [start] = useState(() => Math.floor(elapsedMs(session) / 60000));
  const [hours, setHours] = useState(String(Math.floor(start / 60)));
  const [minutes, setMinutes] = useState(String(start % 60));
  const h = /^\d{1,2}$/.test(hours.trim()) ? Number(hours) : NaN;
  const m = /^\d{1,2}$/.test(minutes.trim()) ? Number(minutes) : NaN;
  const hoursOk = h >= 0 && h <= 24;
  const minutesOk = m >= 0 && m <= 59;
  const valid = hoursOk && minutesOk && h * 60 + m <= MAX_MIN;
  const paused = session.runningSince == null;

  return (
    <form
      className={styles.hudEdit}
      aria-label="Ajustar el tiempo jugado"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave((h * 60 + m) * 60000);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onCancel();
      }}
    >
      <div className={styles.hudFields}>
        <div className="field">
          <label htmlFor={`${id}-h`}>Horas</label>
          <input
            id={`${id}-h`}
            className={`input ${styles.hudNum}`}
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            value={hours}
            aria-invalid={!hoursOk || undefined}
            aria-describedby={`${id}-nota`}
            onChange={(e) => setHours(e.target.value)}
            onFocus={(e) => e.target.select()}
          />
        </div>
        <span className={styles.hudSep} aria-hidden>
          :
        </span>
        <div className="field">
          <label htmlFor={`${id}-m`}>Minutos</label>
          <input
            id={`${id}-m`}
            className={`input ${styles.hudNum}`}
            inputMode="numeric"
            autoComplete="off"
            value={minutes}
            aria-invalid={!minutesOk || undefined}
            aria-describedby={`${id}-nota`}
            onChange={(e) => setMinutes(e.target.value)}
            onFocus={(e) => e.target.select()}
          />
        </div>
      </div>
      <p className={styles.hudNote} id={`${id}-nota`} data-error={!valid || undefined}>
        {valid
          ? paused
            ? "Sigue en pausa con el tiempo que pongas."
            : "Sigue contando desde el tiempo que pongas."
          : "Pon horas de 0 a 24 y minutos de 0 a 59."}
      </p>
      <span className={styles.hudButtons}>
        <button type="submit" className="btn btn-sm btn-ink" disabled={!valid}>
          Guardar
        </button>
        <button type="button" className="btn btn-sm" onClick={onCancel}>
          Cancelar
        </button>
      </span>
      <button type="button" className={styles.hudLink} onClick={onByTime}>
        o dime a qué hora empezaste
      </button>
    </form>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const timeOf = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** «19:05» → la última vez que fueron las 19:05 (hoy, o ayer si aún no han llegado). */
function lastTime(value: string, now: number) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const d = new Date(now);
  d.setHours(Number(match[1]), Number(match[2]), 0, 0);
  if (d.getTime() > now) d.setDate(d.getDate() - 1);
  return d.getTime();
}

/** «Empecé a jugar a las…» (y, en pausa, «Paré a las…»): el tiempo sale de las horas. */
export function ByTimeDialog({ session, onSave, onClose }: { session: PlaySession; onSave: (ms: number, start: number) => void; onClose: () => void }) {
  const id = useId();
  const paused = session.runningSince == null;
  const [now] = useState(() => Date.now());
  const [from, setFrom] = useState(() => timeOf(startedAt(session, now)));
  const [to, setTo] = useState(() => timeOf(session.pausedAt ?? now));
  const start = lastTime(from, now);
  const end = paused ? lastTime(to, now) : now;
  const played = start != null && end != null && end > start ? end - start : null;

  const save = () => {
    if (played == null || start == null) return;
    // Corriendo, cuenta hasta el momento de guardar.
    onSave(paused ? played : Date.now() - start, start);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Ajustar con la hora"
      initialFocus="[data-hora-desde]"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-ink" disabled={played == null} onClick={save}>
            Guardar
          </button>
        </>
      }
    >
      <form
        className={styles.byTime}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className={styles.byTimeFields}>
          <div className="field">
            <label htmlFor={`${id}-desde`}>Empecé a jugar a las</label>
            <input
              id={`${id}-desde`}
              data-hora-desde
              className="input"
              type="time"
              value={from}
              aria-describedby={`${id}-total`}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          {paused && (
            <div className="field">
              <label htmlFor={`${id}-hasta`}>Paré a las</label>
              <input
                id={`${id}-hasta`}
                className="input"
                type="time"
                value={to}
                aria-invalid={played == null || undefined}
                aria-describedby={`${id}-total`}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>
          )}
        </div>
        <p className={styles.hudNote} id={`${id}-total`} aria-live="polite" data-error={played == null || undefined}>
          {played == null ? (
            "La hora de parar tiene que ser después de la de empezar."
          ) : (
            <>
              Serían <b>{minutesLabel(Math.floor(played / 60000))}</b>
              {paused ? "" : ", y sigue contando"}. Cuenta todo el rato, sin pausas.
            </>
          )}
        </p>
      </form>
    </Dialog>
  );
}
