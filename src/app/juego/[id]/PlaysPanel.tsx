"use client";

import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { Game, PlayRecord } from "@/lib/model";
import { minutesLabel } from "@/lib/play-session";
import { playsOfGame } from "@/lib/plays";
import { useLibrary } from "@/lib/store";
import styles from "./adventure.module.css";
import cal from "./plays.module.css";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const SHORT_MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const SHORT_DAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const WEEK = ["L", "M", "X", "J", "V", "S", "D"];

/** Un mes como número que se puede sumar: año × 12 + mes (0-11). */
const monthOf = (d: Date) => d.getFullYear() * 12 + d.getMonth();
const dayOf = (d: Date) => d.getDate();
const pad = (n: number) => String(n).padStart(2, "0");
const playLabel = (d: Date) => `${SHORT_DAYS[d.getDay()]} ${d.getDate()} ${SHORT_MONTHS[d.getMonth()]} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const count = (n: number) => `${n} ${n === 1 ? "partida" : "partidas"}`;
/** Más verde cuanto más se jugó ese día: como en la demo. */
const level = (minutes: number) => (minutes < 50 ? 1 : minutes < 95 ? 2 : 3);

/** «Tus partidas»: un calendario del mes con los días jugados; al tocar un día, sus partidas, que se pueden borrar. */
export function PlaysPanel({ game }: { game: Game }) {
  const { library, actions } = useLibrary();
  const plays = playsOfGame(library.plays, game.id);
  const latest = plays[0] ? new Date(plays[0].startedAt) : null;
  const [month, setMonth] = useState<number | null>(null);
  const [day, setDay] = useState<number | null | undefined>(undefined);
  if (!latest) return null;

  const shown = month ?? monthOf(latest);
  const chosen = day === undefined ? (month === null ? dayOf(latest) : null) : day;
  const first = monthOf(new Date(plays[plays.length - 1].startedAt));
  const last = monthOf(latest);
  const year = Math.floor(shown / 12);
  const m = shown % 12;

  const inMonth = plays.filter((p) => monthOf(new Date(p.startedAt)) === shown);
  const byDay = new Map<number, PlayRecord[]>();
  for (const p of inMonth) {
    const d = dayOf(new Date(p.startedAt));
    byDay.set(d, [...(byDay.get(d) ?? []), p]);
  }
  const total = inMonth.reduce((sum, p) => sum + p.minutes, 0);
  const dayPlays = chosen === null ? [] : (byDay.get(chosen) ?? []);
  const daysInMonth = new Date(year, m + 1, 0).getDate();
  const offset = (new Date(year, m, 1).getDay() + 6) % 7;

  const go = (to: number) => {
    setMonth(to);
    // En el mes al que vas, el último día jugado, para no ver la lista vacía.
    const there = plays.find((p) => monthOf(new Date(p.startedAt)) === to);
    setDay(there ? dayOf(new Date(there.startedAt)) : null);
  };
  const remove = (p: PlayRecord) => {
    setMonth(shown);
    setDay(chosen);
    const gone = actions.deletePlay(p.id);
    if (!gone) return;
    toast("Partida borrada. No cambia tus horas.", { action: { label: "Deshacer", onClick: () => actions.restorePlay(gone) } });
  };

  return (
    <section className={`${styles.window} ${styles.panel}`} aria-labelledby="tus-partidas">
      <div className={styles.panelTop}>
        <h2 id="tus-partidas" className={styles.panelHead}>
          Tus partidas
        </h2>
      </div>
      <div className={cal.monthBar}>
        <button type="button" className={cal.arrow} aria-label="Mes anterior" disabled={shown <= first} onClick={() => go(shown - 1)}>
          <ChevronLeft aria-hidden />
        </button>
        <p className={cal.monthName} aria-live="polite">
          <strong>
            {MONTHS[m][0].toUpperCase() + MONTHS[m].slice(1)} de {year}
          </strong>
          <span className={cal.summary}>{inMonth.length ? `${count(inMonth.length)} · ${minutesLabel(total)}` : "Sin partidas"}</span>
        </p>
        <button type="button" className={cal.arrow} aria-label="Mes siguiente" disabled={shown >= last} onClick={() => go(shown + 1)}>
          <ChevronRight aria-hidden />
        </button>
      </div>
      <div className={cal.grid}>
        {WEEK.map((w) => (
          <span key={w} className={cal.weekday} aria-hidden>
            {w}
          </span>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={`hueco-${i}`} aria-hidden />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const d = i + 1;
          const those = byDay.get(d);
          if (!those) {
            return (
              <span key={d} className={cal.day}>
                {d}
              </span>
            );
          }
          const minutes = those.reduce((sum, p) => sum + p.minutes, 0);
          return (
            <button
              key={d}
              type="button"
              className={cal.day}
              data-nivel={level(minutes)}
              aria-pressed={chosen === d}
              aria-label={`${d} de ${MONTHS[m]}: ${minutesLabel(minutes)}`}
              onClick={() => setDay(d)}
            >
              {d}
            </button>
          );
        })}
      </div>
      {dayPlays.length ? (
        <ul className={cal.plays} aria-label="Partidas del día">
          {dayPlays.map((p) => {
            const label = playLabel(new Date(p.startedAt));
            return (
              <li key={p.id} className={cal.play}>
                <span>{label}</span>
                <span className={cal.minutes}>{minutesLabel(p.minutes)}</span>
                <button type="button" className={cal.trash} aria-label={`Borrar la partida del ${label}`} onClick={() => remove(p)}>
                  <Trash2 aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={cal.hint}>Toca un día marcado para ver sus partidas.</p>
      )}
    </section>
  );
}
