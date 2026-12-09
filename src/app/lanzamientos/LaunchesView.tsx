"use client";

import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Heart, Plus } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { GameSheetDialog } from "@/components/game/GameSheetDialog";
import { ShiftBefore, ShiftChip } from "@/components/game/LaunchShift";
import { Dialog } from "@/components/ui/Dialog";
import { isUpcoming, launchLabel, launchSortKey, recentShift } from "@/lib/launch";
import { todayIso } from "@/lib/model";
import {
  type Release,
  type UpcomingGame,
  type UpcomingResponse,
  HYPED,
  RELEASE_PLATFORM_NAMES,
  VERY_HYPED,
  VR_PLATFORMS,
  byDay,
  isDay,
  monthCells,
  monthsOf,
  releasesOf,
  yourPlatforms,
} from "@/lib/releases";
import { useLibrary } from "@/lib/store";
import { ownedGame, platformChoices, platformList } from "@/lib/wish-groups";
import styles from "./lanzamientos.module.css";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const WEEKDAYS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

const weekday = (day: string) => WEEKDAYS[(new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7];
const monthName = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
const dayName = (day: string) => `${Number(day.slice(8, 10))} de ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const keyOf = (r: Release) => `${r.game.igdbId}-${r.launch}`;
const games = (n: number) => `${n} ${n === 1 ? "juego" : "juegos"}`;
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** El lunes de la semana de ese día. */
const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
/** «Del 7 al 13 de diciembre»; si cambia de mes, «Del 28 de diciembre al 3 de enero». */
function weekRange(monday: string) {
  const sunday = addDays(monday, 6);
  const same = monday.slice(5, 7) === sunday.slice(5, 7);
  return `Del ${same ? Number(monday.slice(8, 10)) : dayName(monday)} al ${dayName(sunday)}`;
}
/** «jue 10 dic». */
const shortDay = (day: string) => `${weekday(day)} ${Number(day.slice(8, 10))} ${MONTHS_SHORT[Number(day.slice(5, 7)) - 1]}`;

/** En el móvil (la barra de abajo): la semana en vez del mes, las plataformas en una hoja y la agenda de todos los meses seguida. */
const NARROW = "(max-width: 899px)";
function useNarrow() {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(NARROW);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

/** El grupo de una salida sin día: «Cuarto trimestre de 2026», «Marzo de 2027», «2027». */
function roughName(launch: string, today: string) {
  const text = launchLabel(launch, today).when.replace(/^Sale en (el )?/, "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

type Level = "all" | "top" | "wish";
const LEVELS: [Level, string, string | undefined][] = [
  ["all", "Todos", undefined],
  ["top", "Los más esperados", `Los que sigue mucha gente en IGDB (${HYPED} o más) y tus deseos`],
  ["wish", "Mis deseos", undefined],
];

type Load = { kind: "loading" } | { kind: "ready"; games: UpcomingGame[] } | { kind: "error"; message: string };

/**
 * Lo que sale, pedido a /api/catalogo/proximos con este cuerpo, mientras `enabled`. Lo ya traído se queda aunque deje
 * de estarlo; sin haberlo pedido nunca, null.
 */
function useUpcoming(body: string, enabled: boolean): Load | null {
  const [got, setGot] = useState<{ body: string; load: Load } | null>(null);
  // Lo pedido (o pidiéndose) con éxito no se vuelve a pedir; si falla o se deja a medias, sí.
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled || asked.current === body) return;
    asked.current = body;
    let live = true;
    let done = false;
    fetch("/api/catalogo/proximos", { method: "POST", headers: { "Content-Type": "application/json" }, body })
      .then((r) => r.json() as Promise<UpcomingResponse>)
      .catch(() => null)
      .then((res) => {
        if (!live) return;
        done = true;
        if (!res?.ok) asked.current = null;
        const load: Load = res?.ok ? { kind: "ready", games: res.games } : { kind: "error", message: res?.message ?? "No se pudo consultar el catálogo." };
        setGot({ body, load });
      });
    return () => {
      live = false;
      if (!done) asked.current = null;
    };
  }, [body, enabled]);
  if (got?.body === body) return got.load;
  return enabled ? { kind: "loading" } : null;
}

/**
 * Lo que sale en los próximos seis meses en tus plataformas, según IGDB, con tus deseos en oro: el mes en pequeño hace
 * de mapa (un cuadrado por juego) y al lado (debajo, en el móvil) la agenda de ese mes; tocar un día lleva a él. Lo que
 * aún no tiene día va aparte, al final. Desde cada juego se puede añadir a la lista de deseos.
 */
export function LaunchesView() {
  const { library, actions } = useLibrary();
  const today = todayIso();
  const yours = useMemo(() => {
    const own = yourPlatforms(library.copies);
    const wished = yourPlatforms(library.wishlist.flatMap((w) => (w.platform ? [{ platform: w.platform }] : [])));
    const all = [...new Set([...own, ...wished])];
    return all.length ? all : RELEASE_PLATFORM_NAMES.filter((p) => !VR_PLATFORMS.includes(p));
  }, [library.copies, library.wishlist]);
  const [shown, setShown] = useState<string[] | null>(null);
  const platforms = shown ?? yours;
  // Qué juegos: todos los que salen, los más esperados (y tus deseos) o solo tus deseos.
  const [level, setLevel] = useState<Level>("top");
  const all = level === "all";
  const onlyWishes = level === "wish";
  const [monthIndex, setMonthIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  // Al lado del mes: su agenda, o lo que aún no tiene día.
  const [tab, setTab] = useState<"dia" | "sin">("dia");
  const listRef = useRef<HTMLDivElement>(null);
  // El juego cuya ficha está abierta.
  const [sheetKey, setSheetKey] = useState<string | null>(null);
  // En el móvil: la semana que se ve (su lunes; sin elegir, la de hoy), si el mes está desplegado y si la hoja de plataformas está abierta.
  const narrow = useNarrow();
  const [weekStart, setWeekStart] = useState<string | null>(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const [platformsOpen, setPlatformsOpen] = useState(false);

  // Tus deseos enlazados con IGDB que aún no han salido (o sin fecha): salen aunque los siga poca gente.
  const wishIds = useMemo(
    () => [...new Set(library.wishlist.flatMap((w) => (w.igdbId != null && (w.launch == null || isUpcoming(w.launch, today)) ? [w.igdbId] : [])))].slice(0, 200),
    [library.wishlist, today],
  );
  // Lo que sigue algo de gente (y tus deseos), siempre; todo lo demás con día, solo al pedir «Todos» (son cientos).
  const base = useUpcoming(JSON.stringify({ platforms: yours, wishIds }), true) ?? { kind: "loading" };
  const everything = useUpcoming(JSON.stringify({ platforms: yours, wishIds, all: true }), all);
  const load = all && everything?.kind === "ready" ? everything : base;
  const loadingAll = all && everything?.kind === "loading";
  const allError = all && everything?.kind === "error" ? everything.message : null;

  const releases = useMemo(
    () => (load.kind === "ready" ? releasesOf(load.games, { platforms, all, onlyWishes, wishlist: library.wishlist, today }) : []),
    [load, platforms, all, onlyWishes, library.wishlist, today],
  );
  const sheetRelease = sheetKey ? (releases.find((r) => keyOf(r) === sheetKey) ?? null) : null;
  const exact = releases.filter((r) => isDay(r.launch));
  const rough = releases.filter((r) => !isDay(r.launch));
  const months = monthsOf(releases, today);
  const index = Math.min(monthIndex, months.length - 1);
  const month = months[index];
  const days = byDay(exact.filter((r) => r.launch.startsWith(month)));
  const dayMap = new Map(days);
  // En el móvil, la agenda va seguida, de todos los meses.
  const allDays = byDay(exact).sort(([a], [b]) => a.localeCompare(b));
  const allDayMap = new Map(allDays);
  const week = weekStart ?? mondayOf(today);
  const lastDay = allDays.at(-1)?.[0] ?? today;

  const togglePlatform = (p: string) => setShown(platforms.includes(p) ? platforms.filter((x) => x !== p) : [...platforms, p]);
  const goToMonth = (i: number) => {
    setMonthIndex(i);
    setPicked(null);
  };
  const goToDay = (day: string) => {
    // Desde «Sin día», vuelve a la agenda antes de buscar el día en ella. La semana del móvil pasa a ser la de ese día.
    flushSync(() => {
      setPicked(day);
      setTab("dia");
      setWeekStart(mondayOf(day));
    });
    const row = listRef.current?.querySelector<HTMLElement>(`[data-day="${day}"]`);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    row?.focus({ preventScroll: true });
  };

  // Al desplegar el mes, el de la semana que se veía.
  const toggleMonth = () => {
    if (!monthOpen) {
      // Si la semana empieza antes de hoy, su domingo ya está en el mes de la ventana.
      const at = [week, addDays(week, 6)].map((d) => months.indexOf(d.slice(0, 7))).find((i) => i >= 0);
      setMonthIndex(at ?? 0);
    }
    setMonthOpen(!monthOpen);
  };

  const moveTab = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const next = e.key === "Home" ? "dia" : e.key === "End" ? "sin" : tab === "dia" ? "sin" : "dia";
    setTab(next);
    document.getElementById(`pestana-${next}`)?.focus();
  };
  const tabs = [
    ["dia", "Con día", exact.length],
    ["sin", "Sin día", rough.length],
  ] as const;

  /**
   * Lo añade a la lista de deseos en cada una de tus plataformas en las que sale, cada una con su fecha (como al añadirlo
   * del catálogo: sin Xbox ni en las que ya lo tienes, salvo que sean las únicas). Las que sobren se quitan en Deseos.
   */
  const addWish = (r: Release) => {
    const owned = ownedGame(library, [r.game.igdbId], r.game.title)?.platforms ?? [];
    const chosen = platformChoices(Object.keys(r.game.launches), owned, []).filter((c) => c.checked).map((c) => c.platform);
    const add = chosen.length ? chosen : r.platforms;
    for (const platform of add)
      actions.addWish({
        title: r.game.title,
        coverUrl: r.game.coverUrl?.replace("/t_cover_big/", "/t_cover_big_2x/") ?? null,
        igdbId: r.game.igdbId,
        platform,
        launch: r.game.launches[platform] ?? r.launch,
      });
    toast(`«${r.game.title}» añadido a tu lista de deseos en ${platformList(add)}`);
  };

  /** Si un deseo de este juego, en una de estas plataformas, ha cambiado de fecha hace poco: hacia dónde y cuál era. */
  const shiftOf = (r: Release) => {
    if (!r.wish) return null;
    for (const w of library.wishlist) {
      if (w.igdbId !== r.game.igdbId || !w.platform || !r.platforms.includes(w.platform)) continue;
      const shift = recentShift(w, today);
      if (shift) return shift;
    }
    return null;
  };

  const row = (r: Release) => {
    const shift = shiftOf(r);
    return (
      <div key={keyOf(r)} className={styles.game} data-wish={r.wish ? "" : undefined}>
        {/* La carátula abre también la ficha, para el ratón y el dedo; con el teclado, el nombre. */}
        <button type="button" className={styles.thumbBtn} tabIndex={-1} aria-hidden onClick={() => setSheetKey(keyOf(r))}>
          {r.game.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- carátulas externas sin pasar por la optimización de imágenes
            <img className={styles.thumb} src={r.game.coverUrl} alt="" loading="lazy" decoding="async" />
          ) : (
            <span className={styles.thumb} />
          )}
        </button>
        <div className={styles.gameText}>
          <button type="button" className={styles.title} aria-haspopup="dialog" onClick={() => setSheetKey(keyOf(r))}>
            {r.game.title}
          </button>
          <span className={styles.meta}>
            <span className={styles.platforms}>
              {r.platforms.map((p) => (
                <span key={p} className={styles.platform}>
                  {p}
                </span>
              ))}
            </span>
            {shift && (
              <>
                <ShiftChip kind={shift.kind} />
                <ShiftBefore kind={shift.kind} before={shift.before} today={today} />
              </>
            )}
            {r.wish ? (
              <Link href="/deseos" className={styles.wishTag}>
                En deseos
              </Link>
            ) : (
              r.game.hypes >= VERY_HYPED && <span className={styles.hot}>muy esperado</span>
            )}
            {r.game.expansion && <span className={styles.platform}>expansión</span>}
          </span>
        </div>
        {r.wish ? (
          // En el móvil, el corazón lleno a la derecha (ya lo dice «En deseos»).
          <Heart aria-hidden className={styles.wished} fill="currentColor" />
        ) : (
          <button type="button" className={`btn btn-sm ${styles.add}`} onClick={() => addWish(r)} aria-label={`Añadir ${r.game.title} a deseos`}>
            {narrow ? (
              <Heart aria-hidden />
            ) : (
              <>
                <Plus aria-hidden />
                Deseo
              </>
            )}
          </button>
        )}
      </div>
    );
  };

  /** Un día con salidas: botón que lleva a él en la agenda; sin ninguna, solo el número. */
  const dayCell = (day: string, list: Release[], label?: React.ReactNode) => {
    const flags = { "data-past": day < today || undefined, "data-today": day === today || undefined, "data-wish": list.some((r) => r.wish) || undefined };
    const n = <span className={styles.dayNumber}>{Number(day.slice(8, 10))}</span>;
    if (!list.length)
      return (
        <span key={day} className={styles.cell} {...flags} aria-hidden>
          {label}
          {n}
        </span>
      );
    return (
      <button key={day} type="button" className={styles.cell} {...flags} aria-pressed={picked === day} aria-label={`${dayName(day)}: ${games(list.length)}`} onClick={() => goToDay(day)}>
        {label}
        {n}
        <span className={styles.dots} aria-hidden>
          {list.slice(0, 6).map((r) => (
            <i key={`${r.game.igdbId}`} data-wish={r.wish ? "" : undefined} />
          ))}
          {list.length > 6 && <em>+{list.length - 6}</em>}
        </span>
      </button>
    );
  };

  const calendar = month && (
    <div className={styles.side}>
      <div className={styles.monthHead}>
        <button type="button" className="btn btn-icon btn-quiet" aria-label="Mes anterior" disabled={index === 0} onClick={() => goToMonth(index - 1)}>
          <ChevronLeft aria-hidden />
        </button>
        <h2 className={styles.monthName}>{monthName(month)}</h2>
        <button
          type="button"
          className="btn btn-icon btn-quiet"
          aria-label="Mes siguiente"
          disabled={index >= months.length - 1}
          onClick={() => goToMonth(index + 1)}
        >
          <ChevronRight aria-hidden />
        </button>
      </div>
      <div className={styles.grid}>
        {WEEKDAYS.map((w) => (
          <span key={w} className={styles.weekday} aria-hidden>
            {w}
          </span>
        ))}
        {monthCells(month).map((day, i) => (day ? dayCell(day, (narrow ? allDayMap : dayMap).get(day) ?? []) : <span key={`hueco-${i}`} aria-hidden />))}
      </div>
      <p className={styles.legend} aria-hidden>
        <span>
          <i /> un juego
        </span>
        <span>
          <i data-wish="" /> un deseo tuyo
        </span>
      </p>
    </div>
  );

  const weekStrip = (
    <div className={styles.week} role="group" aria-label="Semana">
      <div className={styles.weekRow}>
        <button type="button" className="btn btn-icon btn-quiet" aria-label="Semana anterior" disabled={week <= mondayOf(today)} onClick={() => setWeekStart(addDays(week, -7))}>
          <ChevronLeft aria-hidden />
        </button>
        <div className={styles.weekDays}>
          {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((day) =>
            dayCell(
              day,
              allDayMap.get(day) ?? [],
              <span className={styles.weekdayName} aria-hidden>
                {weekday(day)}
              </span>,
            ),
          )}
        </div>
        <button type="button" className="btn btn-icon btn-quiet" aria-label="Semana siguiente" disabled={addDays(week, 7) > lastDay} onClick={() => setWeekStart(addDays(week, 7))}>
          <ChevronRight aria-hidden />
        </button>
      </div>
      <p className={styles.weekCaption}>{weekRange(week)}</p>
    </div>
  );

  const checks = (
    <div className={styles.checks} role="group" aria-label="Plataformas">
      {yours.map((p) => (
        <button key={p} type="button" className={styles.check} aria-pressed={platforms.includes(p)} onClick={() => togglePlatform(p)}>
          <span className={styles.box} aria-hidden>
            {platforms.includes(p) && <Check />}
          </span>
          {p}
        </button>
      ))}
    </div>
  );
  const shownCount = yours.filter((p) => platforms.includes(p)).length;

  /** Un día de la agenda: en el ordenador, con su hoja de calendario al lado; en el móvil, con una barra encima. */
  const dayBlock = (day: string, list: Release[]) => (
    <div key={day} className={styles.day} data-day={day} data-picked={picked === day || undefined} tabIndex={-1} role="group" aria-label={dayName(day)}>
      {narrow ? (
        <span className={styles.dayBar} aria-hidden>
          <span>{shortDay(day)}</span>
          <span>{games(list.length)}</span>
        </span>
      ) : (
        <span className={styles.sheet} aria-hidden>
          <span className={styles.sheetTop}>{MONTHS_SHORT[Number(day.slice(5, 7)) - 1]}</span>
          <span className={styles.sheetMain}>{Number(day.slice(8, 10))}</span>
          <span className={styles.sheetBottom}>{weekday(day)}</span>
        </span>
      )}
      <div className={styles.games}>{list.map(row)}</div>
    </div>
  );

  const roughGroups = new Map<string, Release[]>();
  for (const r of [...rough].sort((a, b) => launchSortKey(a.launch).localeCompare(launchSortKey(b.launch)))) {
    const name = roughName(r.launch, today);
    roughGroups.set(name, [...(roughGroups.get(name) ?? []), r]);
  }

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className="screen-title">Lanzamientos</h1>
        <p className={styles.lead}>Lo que sale en los próximos seis meses en tus plataformas, según IGDB. Tus deseos, en oro.</p>
      </header>

      <div className={styles.filters}>
        <div className={styles.levels} role="group" aria-label="Qué juegos">
          {LEVELS.map(([l, label, hint]) => (
            <button key={l} type="button" aria-pressed={level === l} onClick={() => setLevel(l)} title={hint}>
              {label}
            </button>
          ))}
        </div>
        {narrow ? (
          <div className={styles.tools}>
            <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setPlatformsOpen(true)}>
              Plataformas <span className={styles.toolCount}>{shownCount === yours.length ? "todas" : `${shownCount} de ${yours.length}`}</span>
            </button>
            <button type="button" className="btn" aria-expanded={monthOpen} onClick={toggleMonth}>
              Mes entero
              {monthOpen ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
            </button>
          </div>
        ) : (
          checks
        )}
        <span className={styles.status} role="status">
          {loadingAll ? "Mirando en IGDB todos los demás…" : ""}
        </span>
      </div>

      {load.kind === "loading" && (
        <section className="window">
          <p className={styles.note}>Mirando en IGDB qué sale…</p>
        </section>
      )}
      {load.kind === "error" && <p className="notice is-error">{load.message}</p>}
      {allError && <p className="notice is-error">No se pudieron traer todos: {allError}</p>}

      {load.kind === "ready" && (
        <>
          <section className={`window ${styles.mix}`} aria-label="Calendario">
            {narrow && !monthOpen ? weekStrip : calendar}
            <div className={styles.list} ref={listRef}>
              <div className={styles.tabs} role="tablist" aria-label="Qué ver" onKeyDown={moveTab}>
                {tabs.map(([t, label, n]) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    id={`pestana-${t}`}
                    aria-selected={tab === t}
                    aria-controls="lanzamientos-lista"
                    tabIndex={tab === t ? 0 : -1}
                    className={styles.tab}
                    onClick={() => setTab(t)}
                  >
                    {label} <span className="num">({n})</span>
                  </button>
                ))}
              </div>
              <div id="lanzamientos-lista" role="tabpanel" aria-labelledby={`pestana-${tab}`}>
                {tab === "sin" ? (
                  <>
                    {roughGroups.size ? (
                      [...roughGroups].map(([name, list]) => (
                        <details key={name} className={styles.rough} open>
                          <summary>
                            <span>
                              {name} · <span className="num">{list.length}</span>
                            </span>
                          </summary>
                          <div className={styles.roughList}>{list.map(row)}</div>
                        </details>
                      ))
                    ) : (
                      <p className={styles.note}>Nada sin día con estos filtros.</p>
                    )}
                  </>
                ) : (
                  <>
                    {narrow ? (
                      allDays.length ? (
                        allDays.map(([day, list], i) => (
                          <Fragment key={day}>
                            {(i === 0 || allDays[i - 1][0].slice(0, 7) !== day.slice(0, 7)) && <h3 className={styles.listMonth}>{monthName(day.slice(0, 7))}</h3>}
                            {dayBlock(day, list)}
                          </Fragment>
                        ))
                      ) : (
                        <p className={styles.note}>Nada con estos filtros.</p>
                      )
                    ) : days.length ? (
                      days.map(([day, list]) => dayBlock(day, list))
                    ) : (
                      <p className={styles.note}>Nada este mes con estos filtros.</p>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>

        </>
      )}

      {narrow && (
        <Dialog
          open={platformsOpen}
          onClose={() => setPlatformsOpen(false)}
          title="Plataformas"
          footer={
            <button type="button" className="btn btn-ink" onClick={() => setPlatformsOpen(false)}>
              Ver juegos
            </button>
          }
        >
          {checks}
        </Dialog>
      )}

      <GameSheetDialog
        game={
          sheetRelease && {
            igdbId: sheetRelease.game.igdbId,
            title: sheetRelease.game.title,
            coverUrl: sheetRelease.game.coverUrl,
            launches: sheetRelease.game.launches,
            hypes: sheetRelease.game.hypes,
          }
        }
        today={today}
        onClose={() => setSheetKey(null)}
        actions={
          sheetRelease &&
          (sheetRelease.wish ? (
            <Link href="/deseos" className="btn">
              En deseos
            </Link>
          ) : (
            <button type="button" className="btn btn-ink" onClick={() => addWish(sheetRelease)}>
              <Plus aria-hidden />
              Deseo
            </button>
          ))
        }
      />
    </div>
  );
}
