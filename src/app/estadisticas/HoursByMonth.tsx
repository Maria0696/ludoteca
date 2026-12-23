"use client";

import { useState } from "react";
import type { Library } from "@/lib/model";
import { minutesLabel } from "@/lib/play-session";
import { hoursByMonth } from "@/lib/plays";
import styles from "./stats.module.css";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** Encima de la barra, corto: «8 h» o «45m». */
const short = (minutes: number) => (minutes >= 60 ? `${Math.round(minutes / 60)} h` : minutes ? `${minutes}m` : "");

/** «Horas por mes»: lo cronometrado en los últimos 12 meses, una barra por mes; al tocarla, sus horas y lo que más jugaste. */
export function HoursByMonth({ library }: { library: Library }) {
  const [picked, setPicked] = useState(11);
  if (library.plays.length === 0) return null;
  const months = hoursByMonth(library, new Date());
  const total = months.reduce((sum, m) => sum + m.minutes, 0);
  const max = Math.max(1, ...months.map((m) => m.minutes));
  const name = (key: string) => {
    const [y, m] = key.split("-").map(Number);
    return `${cap(MONTHS[m - 1])} de ${y}`;
  };
  const sel = months[picked];

  return (
    <section className={`window ${styles.panel}`} aria-labelledby="h-horas-mes">
      <div className={styles.hoursHead}>
        <h2 id="h-horas-mes">Horas por mes</h2>
        <span>Últimos 12 meses · {minutesLabel(total)}</span>
      </div>
      <div className={styles.hoursBars}>
        {months.map((m, i) => (
          <div key={m.month} className={styles.hoursBar} data-elegido={i === picked || undefined}>
            <span className={styles.hoursNum}>{short(m.minutes)}</span>
            <button
              type="button"
              aria-pressed={i === picked}
              aria-label={`${name(m.month)}: ${m.top ? `${minutesLabel(m.minutes)} · ${m.top.title}` : "sin partidas"}`}
              style={{ height: m.minutes ? `${Math.max(4, Math.round((m.minutes / max) * 85))}%` : 0 }}
              onClick={() => setPicked(i)}
            />
          </div>
        ))}
      </div>
      <div className={styles.hoursMonths} aria-hidden>
        {months.map((m, i) => (
          <span key={m.month} data-elegido={i === picked || undefined}>
            {MONTHS[Number(m.month.slice(5)) - 1].slice(0, 3)}
          </span>
        ))}
      </div>
      <div role="status" className={styles.hoursDetail}>
        <b>
          {name(sel.month)} · {sel.minutes ? minutesLabel(sel.minutes) : "sin partidas"}
        </b>
        <span>{sel.top ? `Lo que más jugaste: ${sel.top.title} (${minutesLabel(sel.top.minutes)})` : "Ese mes no cronometraste nada."}</span>
      </div>
      <p className={styles.note}>Solo cuenta lo cronometrado: cada partida, en el mes en que empezó.</p>
    </section>
  );
}
