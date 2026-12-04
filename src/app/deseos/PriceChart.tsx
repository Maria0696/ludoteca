"use client";

import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { formatDate, formatMoney } from "@/lib/format";
import { type PricePoint, type StoreSeries, historySeries, historySummary, historyWindow, priceOn, segments } from "@/lib/price-history";
import { EPIC, ESHOP, STEAM, UBISOFT } from "@/lib/price-watch";
import { type WishItem, todayIso } from "@/lib/model";
import styles from "./wishlist.module.css";

/*
 * La gráfica de «Precios registrados»: una pequeña por tienda, una encima de otra y con el mismo calendario (así ninguna
 * línea tapa a otra). En los deseos de PC enlazados con IsThereAnyDeal, con su historial; si no, con lo apuntado.
 */

/** Un color por tienda, siempre el mismo (comprobados contra el fondo oscuro y para daltonismo); las demás, en gris. */
const STORE_COLOR: Record<string, string> = { [STEAM]: "#338ced", [EPIC]: "#e76624", [UBISOFT]: "#00a888", [ESHOP]: "#e24d8b" };
const OTHER_COLOR = "#9a9cc4";
const SHORT_NAME: Record<string, string> = { [ESHOP]: "eShop", [EPIC]: "Epic" };
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const colorOf = (store: string) => STORE_COLOR[store] ?? OTHER_COLOR;
const dayMs = 86_400_000;
const time = (day: string) => Date.parse(`${day}T00:00:00Z`);
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const shortDate = (day: string) => formatDate(day).replace(/\s\d{4}$/, "");

/** El historial de IsThereAnyDeal de un deseo enlazado allí (si falta la clave o no responde, nada: se ve lo apuntado). */
function useItadHistory(itadId: string | null | undefined) {
  const [history, setHistory] = useState<{ id: string; data: Record<string, PricePoint[]> } | null>(null);
  useEffect(() => {
    if (!itadId) return;
    let live = true;
    fetch("/api/precios/historial", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itadId }) })
      .then((r) => r.json() as Promise<{ ok: boolean; history?: Record<string, PricePoint[]> }>)
      .then((d) => {
        if (live && d.ok && d.history) setHistory({ id: itadId, data: d.history });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [itadId]);
  return itadId && history?.id === itadId ? history.data : null;
}

export function PriceChart({ wish }: { wish: WishItem }) {
  const today = todayIso();
  const itad = useItadHistory(wish.itadId);
  const [range, setRange] = useState<"3m" | "1a">("1a");
  const series = useMemo(() => historySeries(wish, itad, today), [wish, itad, today]);
  const win = historyWindow(series, today, range);
  if (!win) return null;
  const { from, long } = win;
  const shown = series.filter((s) => segments(s.points, from, today).length > 0);
  // Si de ninguna tienda se sabe nada antes de hoy, no hay nada que dibujar: basta la lista.
  if (!shown.some((s) => segments(s.points, from, today).some((g) => g.end > g.start))) return null;
  const { now, low } = historySummary(shown, from, today);
  // La misma escala en todas: del más barato (o el objetivo) al más caro del periodo, con aire abajo.
  const amounts = shown.flatMap((s) => segments(s.points, from, today).map((g) => g.amount));
  const bottom = Math.min(...amounts, wish.targetPrice ?? Number.POSITIVE_INFINITY) * 0.85;
  const top = Math.max(...amounts);
  const scale = { lo: bottom, hi: top > bottom ? top : bottom * 1.2 + 1 };
  const period = long ? (range === "3m" ? "en 3 meses" : "en un año") : "visto";

  return (
    <div className={styles.chart}>
      <div className={styles.chartHead}>
        <p className={styles.chartSummary}>
          {now != null && (
            <>
              Hoy <b className="num">{formatMoney(now)}</b>
            </>
          )}
          {low && (
            <>
              {now != null ? " · " : ""}lo más bajo {period}: <b className="num">{formatMoney(low.amount)}</b> ({SHORT_NAME[low.store] ?? low.store}, {shortDate(low.date)})
            </>
          )}
        </p>
        {long && (
          <div className={styles.chartRanges} role="group" aria-label="Periodo">
            {(["3m", "1a"] as const).map((r) => (
              <button key={r} type="button" className="chip" aria-pressed={range === r} onClick={() => setRange(r)}>
                {r === "3m" ? "3 meses" : "1 año"}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className={styles.panels}>
        {shown.map((s) => (
          <Panel key={s.store} series={s} from={from} today={today} scale={scale} target={wish.targetPrice ?? null} />
        ))}
        <Axis from={from} today={today} />
      </div>
    </div>
  );
}

/** El ancho de un elemento, al día (para dibujar en píxeles de verdad y no estirar el texto). */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

const H = 74;
const TOP = 18;
const BOTTOM = 4;

function Panel({ series, from, today, scale, target }: { series: StoreSeries; from: string; today: string; scale: { lo: number; hi: number }; target: number | null }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<string | null>(null);
  const segs = segments(series.points, from, today);
  const color = colorOf(series.store);
  const x0 = time(from);
  const span = Math.max(time(today) - x0, dayMs);
  const X = (day: string) => ((time(day) - x0) / span) * W;
  const Y = (v: number) => TOP + (1 - (v - scale.lo) / (scale.hi - scale.lo)) * (H - TOP - BOTTOM);
  const nowPrice = priceOn(series.points, today);
  const regular = Math.max(...segs.map((g) => g.amount));
  const days = [...new Set(segs.map((g) => g.start).concat(today))];
  const name = SHORT_NAME[series.store] ?? series.store;

  let line = "";
  segs.forEach((g, i) => {
    line += `${i ? "L" : "M"}${X(g.start)},${Y(g.amount)}H${X(g.end)}`;
  });
  const area = segs.length ? `${line}V${H}H${X(segs[0].start)}Z` : "";
  // El precio en cada bajada, si no pisa a la anterior.
  const labels: { x: number; y: number; text: string }[] = [];
  for (const g of segs) {
    if (g.amount >= regular) continue;
    const x = Math.min(Math.max((X(g.start) + X(g.end)) / 2, 22), W - 22);
    if (labels.length && x - labels.at(-1)!.x < 40) continue;
    const below = Y(g.amount) + 15;
    labels.push({ x, y: below <= H - 2 ? below : Y(g.amount) - 5, text: formatMoney(g.amount).replace(/\s€$/, "") });
  }

  const dayAt = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = Math.min(Math.max(e.clientX - r.left, 0), r.width);
    return isoOf(x0 + Math.round(((px / r.width) * span) / dayMs) * dayMs);
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const i = days.indexOf(hover ?? today);
    const at = i < 0 ? days.length - 1 : i;
    setHover(days[Math.max(0, Math.min(days.length - 1, at + (e.key === "ArrowRight" ? 1 : -1)))]);
  };
  const hoverPrice = hover ? priceOn(series.points, hover) : null;
  const lowest = Math.min(...segs.map((g) => g.amount));

  return (
    <div className={styles.panel}>
      <span className={styles.panelName}>
        <span className={styles.panelDot} style={{ background: color }} aria-hidden />
        <span className={styles.nameLong} title={series.store}>
          {series.store === ESHOP ? name : series.store}
        </span>
        <span className={styles.nameShort}>{name}</span>
      </span>
      <div ref={ref} className={styles.panelPlot}>
        {W > 0 && (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            height={H}
            tabIndex={0}
            role="img"
            aria-label={`${series.store}: hoy ${nowPrice != null ? formatMoney(nowPrice) : "sin precio"}; lo más bajo, ${formatMoney(lowest)}. Con las flechas, el precio de cada cambio.`}
            onPointerMove={(e) => setHover(dayAt(e))}
            onPointerLeave={() => setHover(null)}
            onFocus={() => setHover(today)}
            onBlur={() => setHover(null)}
            onKeyDown={onKey}
          >
            <rect x={0} y={0} width={W} height={H} fill="var(--raised)" />
            {target != null && target >= scale.lo && target <= scale.hi && (
              <line x1={0} x2={W} y1={Y(target)} y2={Y(target)} stroke="var(--gold)" strokeWidth={1.5} strokeDasharray="4 4" />
            )}
            <path d={area} fill={color} opacity={0.12} />
            <path d={line} fill="none" stroke={color} strokeWidth={3} />
            {/* Un precio que aún no dura nada (visto hoy por primera vez): un punto, para que se vea. */}
            {segs
              .filter((g) => X(g.end) - X(g.start) < 3)
              .map((g) => (
                <circle key={g.start} cx={Math.max(X(g.start) - 4, 4)} cy={Y(g.amount)} r={4} fill={color} />
              ))}
            {labels.map((l) => (
              <text key={l.x} x={l.x} y={l.y} textAnchor="middle" className={styles.plotText}>
                {l.text}
              </text>
            ))}
            {nowPrice != null && (
              <text x={W - 3} y={13} textAnchor="end" className={styles.plotText}>
                hoy {formatMoney(nowPrice)}
              </text>
            )}
            {hover && <line x1={X(hover)} x2={X(hover)} y1={0} y2={H} stroke="var(--paper)" strokeWidth={1} />}
            {hover && hoverPrice != null && <circle cx={X(hover)} cy={Y(hoverPrice)} r={4.5} fill={color} stroke="var(--window)" strokeWidth={2} />}
          </svg>
        )}
        {hover && (
          <div className={styles.chartTip} role="status" style={{ left: Math.max(0, Math.min(X(hover) - 60, W - 120)) }}>
            <span className={styles.tipDate}>{formatDate(hover)}</span>
            <span className="num">{hoverPrice != null ? formatMoney(hoverPrice) : "sin precio"}</span>
            <span className={styles.tipStore}>{series.store}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Las fechas de abajo: los meses (uno sí y otro no, en un año) o unos días, si el periodo es corto. */
function Axis({ from, today }: { from: string; today: string }) {
  const x0 = time(from);
  const span = Math.max(time(today) - x0, dayMs);
  const days = span / dayMs;
  const ticks: [string, string][] = [];
  if (days > 60) {
    const d = new Date(x0);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    for (; d.getTime() <= time(today); d.setUTCMonth(d.getUTCMonth() + (days > 200 ? 2 : 1))) ticks.push([isoOf(d.getTime()), MONTHS[d.getUTCMonth()]]);
  } else {
    const step = Math.max(1, Math.ceil(days / 4));
    for (let ms = x0; ms <= time(today); ms += step * dayMs) ticks.push([isoOf(ms), shortDate(isoOf(ms))]);
  }
  return (
    <div className={styles.panel} aria-hidden>
      <span />
      <div className={styles.chartAxis}>
        {ticks.map(([day, label]) => (
          <span key={day} style={{ left: `${((time(day) - x0) / span) * 100}%` }}>
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
