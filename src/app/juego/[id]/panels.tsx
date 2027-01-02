"use client";

import { ArrowLeftRight, ExternalLink, ImageUp, Infinity as InfinityIcon, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { TROPHY_URL } from "@/components/pixel/sprites";
import { daysBetween } from "@/lib/backup-reminder";
import type { CatalogGame, CatalogResponse } from "@/lib/catalog";
import { PLATFORM_SHORT, achievementPlatform } from "@/lib/achievements";
import { formatDate, formatNumber, relativeDay } from "@/lib/format";
import { NO_STORY, storyOf } from "@/lib/sagas";
import { useLibrary } from "@/lib/store";
import {
  type Copy,
  type Game,
  type GameAchievements,
  type GameType,
  GAME_TYPES,
  MODE_LABEL,
  MOOD_LABEL,
  todayIso,
} from "@/lib/model";
import { GAME_TYPE_LABEL } from "@/lib/game-type";
import styles from "./adventure.module.css";
import { Editable } from "./Editable";
import { Row } from "./Inventory";
import { progressPercent } from "./progress";

type Update = (patch: Partial<Game>) => void;

const RECORD_COLORS = ["#ff6b6b", "#ffb13d", "#ffe45c", "#5dff8b", "#57e6ff", "#a79bff", "#ff7ad9", "#f4f4f5"];

function Meter({ percent, cells }: { percent: number; cells: number }) {
  return (
    <span className={styles.meter} role="img" aria-label={`${percent} % de la duración`}>
      {Array.from({ length: cells }, (_, i) => (
        <i key={i} data-on={((i + 0.5) / cells) * 100 <= percent || undefined} />
      ))}
    </span>
  );
}

function Ticks({ value, onChange }: { value: number | null | undefined; onChange: (v: number | null) => void }) {
  return (
    <div className={styles.ticks} role="group" aria-label="Nota del 1 al 10">
      {Array.from({ length: 10 }, (_, i) => (
        <button
          key={i}
          type="button"
          data-on={(value ?? 0) > i || undefined}
          aria-label={`${i + 1} de 10`}
          onClick={() => onChange(value === i + 1 ? null : i + 1)}
        />
      ))}
    </div>
  );
}

function Objective({
  done,
  stage,
  selected,
  title,
  value,
  onToggle,
  children,
}: {
  done: boolean;
  stage: number;
  selected: number | null;
  title: string;
  /** El dato, a la derecha de la línea (casi siempre se cambia al tocarlo). */
  value?: React.ReactNode;
  /** Si se puede marcar a mano, la casilla es un botón: marcar y desmarcar. Su título dice qué marca. */
  onToggle?: () => void;
  /** Lo que va debajo: la duración, la nota en rayas, el diario. */
  children?: React.ReactNode;
}) {
  return (
    <li className={styles.objective} data-done={done || undefined} data-selected={selected === stage || undefined} data-stage={stage}>
      {onToggle ? (
        <button type="button" role="checkbox" className={styles.check} aria-checked={done} aria-label={title} onClick={onToggle} />
      ) : (
        <span className={styles.check} role="img" aria-label={done ? "Conseguido" : "Pendiente"} />
      )}
      <span className={styles.objectiveName}>{title}</span>
      {value != null && <span className={styles.objectiveValue}>{value}</span>}
      {children && <div className={styles.objectiveMore}>{children}</div>}
    </li>
  );
}

/** Tu partida, de principio a fin: cada línea es una parada del mapa, con su dato al lado. */
export function Journey({
  game,
  copies,
  selected,
  update,
  onToggle100,
  onFinish,
  onStart,
  onPlayToday,
}: {
  game: Game;
  copies: Copy[];
  selected: number | null;
  update: Update;
  onToggle100: () => void;
  /** Anotar la fecha de fin también lo pasa a Completado. */
  onFinish: (date: string | null) => void;
  /** Anotar la fecha de inicio también lo pone en Jugando. */
  onStart: (date: string | null) => void;
  /** «He jugado hoy»: la parada final de un juego sin final. */
  onPlayToday: () => void;
}) {
  const percent = progressPercent(game);
  const hours = game.hoursPlayed != null ? `${formatNumber(game.hoursPlayed)} h` : null;
  // El día que lo conseguiste, según lo que has apuntado; no cuándo lo metiste en la app.
  const firstOwned = copies.flatMap((c) => c.acquiredAt ?? []).sort()[0];
  const shared = { selected };
  return (
    <>
      <h2 id="tu-partida" className={styles.panelHead}>
        Tu partida
      </h2>
      <ol className={styles.journey}>
        <Objective {...shared} stage={0} done title="En tu ludoteca" value={firstOwned ? formatDate(firstOwned) : "---"} />
        <Objective
          {...shared}
          stage={2}
          done={Boolean(game.startedAt)}
          title="Empezado"
          onToggle={() => onStart(game.startedAt ? null : todayIso())}
          value={<Editable kind="date" label="Empezado" value={game.startedAt} display={game.startedAt ? formatDate(game.startedAt) : null} empty="Anotar fecha" onSave={onStart} />}
        />
        <Objective
          {...shared}
          stage={3}
          done={(game.hoursPlayed ?? 0) > 0}
          title="Horas jugadas"
          value={<Editable kind="number" label="Horas jugadas" value={game.hoursPlayed} display={hours} empty="Anotar horas" max={100000} step={0.5} onSave={(v) => update({ hoursPlayed: v })} />}
        >
          {/* Sin final no hay meta de horas: solo se suman. */}
          {!game.endless &&
            (game.lengthHours ? (
              <span className={styles.objectiveNote}>
                Dura unas {formatNumber(game.lengthHours)} h{percent != null && <Meter percent={percent} cells={14} />}
              </span>
            ) : (
              <Editable kind="number" label="Duración del juego" value={game.lengthHours} display={null} empty="Anotar duración" max={100000} step={0.5} onSave={(v) => update({ lengthHours: v })} />
            ))}
        </Objective>
        {game.endless ? (
          <Objective
            {...shared}
            stage={5}
            done={Boolean(game.lastPlayedAt)}
            title="Última partida"
            onToggle={onPlayToday}
            value={<Editable kind="date" label="Última partida" value={game.lastPlayedAt} display={game.lastPlayedAt ? formatDate(game.lastPlayedAt) : null} empty="Anotar fecha" onSave={(v) => update({ lastPlayedAt: v })} />}
          />
        ) : (
          <Objective
            {...shared}
            stage={5}
            done={Boolean(game.finishedAt)}
            title="Terminado"
            onToggle={() => onFinish(game.finishedAt ? null : todayIso())}
            value={<Editable kind="date" label="Terminado" value={game.finishedAt} display={game.finishedAt ? formatDate(game.finishedAt) : null} empty="Anotar fecha" onSave={onFinish} />}
          />
        )}
        <Objective
          {...shared}
          stage={4}
          done={game.rating != null}
          title="Tu nota"
          value={<Editable kind="number" label="Tu valoración" value={game.rating} display={game.rating != null ? `${formatNumber(game.rating)} / 10` : null} empty="Añadir" max={10} step={0.5} onSave={(v) => update({ rating: v })} />}
        >
          <Ticks value={game.rating} onChange={(v) => update({ rating: v })} />
        </Objective>
        <Objective {...shared} stage={-1} done={Boolean(game.notes)} title="Tu diario">
          <Editable kind="multiline" label="Notas" value={game.notes} display={game.notes ?? null} empty="Escribir" onSave={(v) => update({ notes: v })} />
        </Objective>
        <Objective
          {...shared}
          stage={6}
          done={game.completed100}
          title="Al 100 %"
          onToggle={onToggle100}
          // eslint-disable-next-line @next/next/no-img-element -- dibujo de píxeles propio
          value={game.completed100 ? <img className={styles.objectiveTrophy} src={TROPHY_URL} alt="Trofeo" /> : null}
        />
      </ol>
      <Laps game={game} />
    </>
  );
}

/** La nota llega sola con las sugerencias; a los juegos anteriores se les puede traer. */
function CriticRating({ game, update }: { game: Game; update: Update }) {
  const [lookup, setLookup] = useState<"idle" | "loading" | "none" | "error">("idle");

  if (game.criticRating != null)
    return (
      <>
        {game.criticRating} <small>/100</small>
      </>
    );
  if (!game.igdbId) return <>---</>;
  if (lookup === "none") return <>Sin nota</>;

  async function fetchRating() {
    setLookup("loading");
    try {
      const res = await fetch(`/api/catalogo?id=${game.igdbId}`);
      const data = (await res.json()) as CatalogResponse;
      if (!data.ok) return setLookup("error");
      const criticRating = data.results[0]?.criticRating ?? null;
      if (criticRating == null) return setLookup("none");
      update({ criticRating });
    } catch {
      setLookup("error");
    }
  }

  return (
    <button type="button" className={styles.add} disabled={lookup === "loading"} onClick={fetchRating} aria-label="Buscar la nota de la crítica en IGDB">
      <Search aria-hidden />
      {lookup === "loading" ? "Buscando…" : lookup === "error" ? "Reintentar" : "Buscar"}
    </button>
  );
}

/**
 * Las cifras del juego, cada una una sola vez, como el marcador de una recreativa. `achievements` son sus logros que se
 * ven, uno por plataforma: con varios, la casilla de Logros los pone en fila («Steam 30/49 · PS 49/49 ★»).
 */
export function Scoreboard({ game, achievements, update }: { game: Game; achievements: GameAchievements[]; update: Update }) {
  const [one] = achievements;
  const percent = progressPercent(game);
  const cells: { name: string; value: React.ReactNode; gold?: boolean }[] = [
    ...(game.completed100
      ? [
          {
            name: "Trofeo",
            gold: true,
            value: (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- dibujo de píxeles propio */}
                <img src={TROPHY_URL} alt="" /> Al 100 %
              </>
            ),
          },
        ]
      : []),
    {
      name: "Última partida",
      value: <Editable kind="date" label="Última partida" value={game.lastPlayedAt} display={game.lastPlayedAt ? relativeDay(game.lastPlayedAt) : null} empty="Añadir" onSave={(v) => update({ lastPlayedAt: v })} />,
    },
    { name: "Tiempo", value: game.hoursPlayed != null ? `${formatNumber(game.hoursPlayed)} h` : "---" },
    {
      name: "Progreso",
      value:
        percent != null ? (
          <>
            {percent} % <Meter percent={percent} cells={8} />
          </>
        ) : (
          "---"
        ),
    },
    {
      name: "Tu nota",
      value:
        game.rating != null ? (
          <>
            {formatNumber(game.rating)} <small>/10</small>
          </>
        ) : (
          "---"
        ),
    },
    {
      name: "Metacritic",
      value: (
        <>
          <Editable
            kind="number"
            label="Nota de Metacritic"
            value={game.metacritic}
            display={game.metacritic != null ? `${game.metacritic}` : null}
            empty="Añadir"
            max={100}
            integer
            onSave={(v) => update({ metacritic: v })}
          />
          {/* Sin nota (los de consola no la reciben sola): a un clic de buscarla. */}
          {game.metacritic == null && (
            <a className={styles.lookup} href={`https://www.metacritic.com/search/${encodeURIComponent(game.title)}/?category=13`} target="_blank" rel="noreferrer">
              Buscar en Metacritic
              <ExternalLink aria-hidden />
            </a>
          )}
        </>
      ),
    },
    // Sin nota ni catálogo de donde traerla, la casilla solo diría «---».
    ...(game.criticRating != null || game.igdbId ? [{ name: "Crítica IGDB", value: <CriticRating game={game} update={update} /> }] : []),
    ...(achievements.length > 1
      ? [
          {
            name: "Logros",
            value: (
              <span className={styles.scorePlatforms}>
                {achievements
                  .map((a) => `${PLATFORM_SHORT[achievementPlatform(a)]} ${a.unlocked}/${a.total}${a.total > 0 && a.unlocked === a.total ? " ★" : ""}`)
                  .join(" · ")}
              </span>
            ),
          },
        ]
      : one && one.total > 0
        ? [
            {
              name: "Logros",
              value: (
                <>
                  {one.unlocked} <small>/{one.total}</small>
                </>
              ),
            },
          ]
      : []),
  ];
  return (
    <section className={`${styles.window} ${styles.score}`} aria-label="Marcador">
      <dl>
        {cells.map((cell, i) => (
          <div key={cell.name} data-gold={cell.gold || undefined} style={{ color: cell.gold ? "#ffd76a" : RECORD_COLORS[i % RECORD_COLORS.length], animationDelay: `${i * 70}ms` }}>
            <dt>{cell.name}</dt>
            <dd>{cell.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Las vueltas de un juego rejugado, de la primera a la en curso; con una sola vuelta, nada. */
function Laps({ game }: { game: Game }) {
  if (game.pastRuns.length === 0) return null;
  const laps = [...game.pastRuns, { start: game.startedAt ?? null, end: game.finishedAt ?? null }];
  const day = (iso: string) => new Date(`${iso}T12:00:00`);
  return (
    <>
      <h3 className={styles.lapsHead}>Vueltas</h3>
      <ol className={styles.laps} aria-label="Vueltas">
        {laps.map((lap, i) => {
          const days = lap.start && lap.end ? daysBetween(day(lap.start), day(lap.end)) : null;
          return (
            <li key={i}>
              {i + 1}. {lap.start ? formatDate(lap.start) : ""} → {lap.end ? formatDate(lap.end) : "en curso"}
              {days != null && ` · ${days} ${days === 1 ? "día" : "días"}`}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function Chips<T extends string>({ label, options, value, onChange, action }: { label: string; options: Record<T, string>; value: T[]; onChange: (v: T[]) => void; action?: React.ReactNode }) {
  return (
    <div className={styles.field}>
      <div className={styles.fieldLine}>
        <span className={styles.label}>{label}</span>
        {action}
      </div>
      <div className={styles.chips} role="group" aria-label={label}>
        {(Object.keys(options) as T[]).map((key) => (
          <button
            key={key}
            type="button"
            className={styles.chip}
            aria-pressed={value.includes(key)}
            onClick={() => onChange(value.includes(key) ? value.filter((x) => x !== key) : [...value, key])}
          >
            {options[key]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Trae de IGDB un dato que sigue vacío. Al llegar, el botón se va con el hueco. */
function FillFromIgdb({
  igdbId,
  what,
  read,
  update,
  needsTime,
}: {
  igdbId: number;
  what: string;
  read: (found: CatalogGame) => Partial<Game> | null;
  update: Update;
  /** Pide que un fallo al consultar la duración se distinga de que IGDB no la tenga. */
  needsTime?: boolean;
}) {
  const [lookup, setLookup] = useState<"idle" | "loading" | "none" | "error">("idle");

  async function bring() {
    setLookup("loading");
    try {
      const res = await fetch(`/api/catalogo?id=${igdbId}${needsTime ? "&duracion=1" : ""}`);
      const data = (await res.json()) as CatalogResponse;
      if (!data.ok) return setLookup("error");
      const patch = data.results[0] ? read(data.results[0]) : null;
      if (patch) update(patch);
      else setLookup("none");
    } catch {
      setLookup("error");
    }
  }

  if (lookup === "none") {
    return (
      <span className={styles.statNote} role="status">
        IGDB no tiene este dato
      </span>
    );
  }
  return (
    <button type="button" className={styles.add} disabled={lookup === "loading"} onClick={bring} aria-label={`Traer de IGDB: ${what}`}>
      <Search aria-hidden />
      {lookup === "loading" ? "Buscando…" : lookup === "error" ? "Reintentar" : "Traer de IGDB"}
    </button>
  );
}

export function PlayOptions({ game, update }: { game: Game; update: Update }) {
  const { igdbId } = game;
  return (
    <>
      <h2 id="para-elegir" className={styles.panelHead}>
        Para elegir a qué jugar
      </h2>
      <div className={styles.pair}>
        <div className={styles.field}>
          <span className={styles.label}>Una sesión dura unos</span>
          <span>
            <Editable kind="number" label="Minutos por sesión" value={game.sessionMinutes} display={game.sessionMinutes != null ? `${game.sessionMinutes} min` : null} empty="Añadir" min={1} max={1440} integer onSave={(v) => update({ sessionMinutes: v })} />
          </span>
        </div>
        <div className={styles.field}>
          <span className={styles.label}>Duración total</span>
          {/* Sin final también es una duración: la de los juegos que no se terminan. Con ella, las horas no cuentan. */}
          <div className={styles.fieldLine}>
            {!game.endless && (
              <>
                <Editable kind="number" label="Duración total" value={game.lengthHours} display={game.lengthHours != null ? `${formatNumber(game.lengthHours)} h` : null} empty="Añadir" max={100000} step={0.5} onSave={(v) => update({ lengthHours: v })} />
                {igdbId != null && game.lengthHours == null && (
                  <FillFromIgdb igdbId={igdbId} what="duración total" needsTime update={update} read={(found) => (found.lengthHours != null ? { lengthHours: found.lengthHours } : null)} />
                )}
              </>
            )}
            <button
              type="button"
              className={styles.chip}
              aria-pressed={game.endless}
              title="Juegos como Mario Kart o Stardew: no se terminan, se juegan"
              onClick={() => update({ endless: !game.endless })}
            >
              <InfinityIcon aria-hidden className={styles.chipIcon} />
              Sin final
            </button>
          </div>
        </div>
      </div>
      <Chips
        label="Cómo se juega"
        options={MODE_LABEL}
        value={game.modes}
        onChange={(v) => update({ modes: v })}
        action={igdbId != null && game.modes.length === 0 && <FillFromIgdb igdbId={igdbId} what="cómo se juega" update={update} read={(found) => (found.modes.length ? { modes: found.modes } : null)} />}
      />
      <Chips
        label="Tipo de experiencia"
        options={MOOD_LABEL}
        value={game.moods}
        onChange={(v) => update({ moods: v })}
        action={igdbId != null && game.moods.length === 0 && <FillFromIgdb igdbId={igdbId} what="tipo de experiencia" update={update} read={(found) => (found.moods.length ? { moods: found.moods } : null)} />}
      />
    </>
  );
}

/** Lo que el catálogo sabe del juego. Cada hueco tiene su botón: lo que hayas corregido se queda. */
export function TechSheet({ game, update }: { game: Game; update: Update }) {
  const { library } = useLibrary();
  // Las sagas que ya existen, para elegir una al escribir.
  const stories = [...new Set(library.games.flatMap((g) => storyOf(g) ?? []))].sort((a, b) => a.localeCompare(b, "es"));
  const bring = (what: string, field: "summary" | "developer" | "franchise" | "saga" | "releaseDate" | "ageRating") =>
    game.igdbId != null &&
    !game[field] && <FillFromIgdb igdbId={game.igdbId} what={what} update={update} read={(found) => (found[field] ? { [field]: found[field] } : null)} />;

  const text = (label: string, field: "developer" | "franchise" | "saga" | "ageRating", suggestions?: string[]) => (
    <Row label={label}>
      <div className={styles.fieldLine}>
        <Editable
          kind="text"
          quiet
          label={label}
          value={game[field]}
          display={game[field] ?? null}
          empty="Añadir"
          maxLength={200}
          suggestions={suggestions}
          // Quitar la saga a mano la deja en «Sin saga»: así traer de IGDB no la vuelve a poner.
          onSave={(v) => update({ [field]: field === "saga" && !v && game.saga ? NO_STORY : v })}
        />
        {bring(label.toLowerCase(), field)}
      </div>
    </Row>
  );

  return (
    <>
      <h2 id="ficha-tecnica" className={styles.panelHead}>
        Ficha técnica
      </h2>
      <div className={`${styles.synopsis} ${game.summary ? "" : styles.fieldLine}`}>
        <Editable kind="multiline" quiet rows={8} label="Sinopsis" value={game.summary} display={game.summary ?? null} empty="Añadir sinopsis" onSave={(summary) => update({ summary })} />
        {bring("sinopsis", "summary")}
      </div>
      <dl className={styles.stats}>
        {text("Desarrolladora", "developer")}
        {/* Dónde salió, según IGDB: en las que lo tienes ya lo dicen tus copias. */}
        <Row label="Salió en">
          <div className={styles.fieldLine}>
            {game.platforms?.length ? (
              <span>{game.platforms.join(" · ")}</span>
            ) : game.igdbId != null ? (
              <FillFromIgdb igdbId={game.igdbId} what="plataformas" update={update} read={(found) => (found.platforms.length ? { platforms: found.platforms } : null)} />
            ) : (
              <span>---</span>
            )}
          </div>
        </Row>
        {text("Franquicia", "franchise")}
        {/* La saga dentro de la franquicia, para la pantalla Sagas (Star Wars Jedi dentro de Star Wars). */}
        {text("Saga", "saga", stories)}
        <Row label="Tipo">
          <div className={styles.fieldLine}>
            <select
              className={styles.statSelect}
              aria-label="Tipo"
              value={game.gameType ?? ""}
              onChange={(e) => update({ gameType: (e.target.value || null) as GameType | null })}
            >
              <option value="">Sin indicar</option>
              {GAME_TYPES.map((type) => (
                <option key={type} value={type}>
                  {GAME_TYPE_LABEL[type]}
                </option>
              ))}
            </select>
            {game.baseGame && <span className={styles.statNote}>de {game.baseGame}</span>}
            {game.igdbId != null && !game.gameType && (
              <FillFromIgdb
                igdbId={game.igdbId}
                what="tipo"
                update={update}
                read={(found) => (found.gameType ? { gameType: found.gameType, baseGame: game.baseGame ?? found.baseGame } : null)}
              />
            )}
          </div>
        </Row>
        <Row label="Lanzamiento">
          <div className={styles.fieldLine}>
            <Editable kind="date" quiet label="Lanzamiento" value={game.releaseDate} display={game.releaseDate ? formatDate(game.releaseDate) : null} empty="Añadir" onSave={(releaseDate) => update({ releaseDate })} />
            {bring("lanzamiento", "releaseDate")}
          </div>
        </Row>
        {text("Edad", "ageRating")}
      </dl>
    </>
  );
}

const splitList = (v: string | null) => [...new Set((v ?? "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, 30);

export function MorePanel({
  game,
  update,
  onChangeCover,
  onChangeVersion,
  onDelete,
}: {
  game: Game;
  update: Update;
  onChangeCover: () => void;
  /** Pasarlo a otra versión de IGDB (la Director's Cut en vez del juego base). */
  onChangeVersion: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <h2 id="mas-datos" className={styles.panelHead}>
        Más datos
      </h2>
      <div className={styles.field}>
        <span className={styles.label}>Título</span>
        <span>
          <Editable kind="text" label="Título" value={game.title} display={game.title} empty="" maxLength={200} onSave={(v) => v && update({ title: v })} />
        </span>
      </div>
      <div className={styles.pair}>
        <div className={styles.field}>
          <span className={styles.label}>Géneros</span>
          <span>
            <Editable kind="text" label="Géneros" value={game.genres.join(", ")} display={game.genres.join(", ") || null} empty="Añadir" onSave={(v) => update({ genres: splitList(v) })} />
          </span>
        </div>
        <div className={styles.field}>
          <span className={styles.label}>Etiquetas</span>
          <span>
            <Editable kind="text" label="Etiquetas personales" value={game.tags.join(", ")} display={game.tags.join(", ") || null} empty="Añadir" onSave={(v) => update({ tags: splitList(v) })} />
          </span>
        </div>
      </div>
      <div className={styles.moreActions}>
        <button type="button" className={styles.action} onClick={onChangeCover}>
          <ImageUp aria-hidden />
          Cambiar carátula
        </button>
        <button type="button" className={styles.action} onClick={onChangeVersion} aria-haspopup="dialog">
          <ArrowLeftRight aria-hidden />
          Cambiar de versión
        </button>
        <button type="button" className={`${styles.action} ${styles.danger}`} onClick={onDelete}>
          <Trash2 aria-hidden />
          Eliminar «{game.title}»
        </button>
      </div>
    </>
  );
}
