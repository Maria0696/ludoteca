"use client";

import { RefreshCw, Trophy } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";
import { AchievementCard, achievementGrid } from "@/components/ui/AchievementCard";
import { SteamChooser } from "@/components/ui/StoreChooser";
import { chooseSteamForGame, syncAchievements, usePendingSteamGames, useSteamProfilePrivate } from "@/lib/achievement-sync";
import {
  type AchievementPlatform,
  achievementPlatform,
  completion,
  isManual,
  missingSorted,
  rarityTier,
  unlockedSorted,
  visibleSets,
} from "@/lib/achievements";
import { epicOnly, xpTotals } from "@/lib/epic";
import { formatDate, formatNumber } from "@/lib/format";
import type { Achievement, Copy, Game, GameAchievements } from "@/lib/model";
import { checkedLabel } from "@/lib/price-watch";
import { hasTrophies, trophySummary } from "@/lib/trophies";
import { usePsnError } from "@/lib/trophy-sync";
import { useLibrary } from "@/lib/store";
import adventure from "./adventure.module.css";
import styles from "./achievements.module.css";
import { AchievementEditor, type ManualDialog, ManualTools, PasteList, manualDate } from "./ManualAchievements";
import { PlatformTabs, tabId, tabPanelId } from "./PlatformTabs";
import { PsnBring, PsnHeader } from "./PsnTrophies";

/** Qué logros se ven: todos (los que faltan y luego los conseguidos), solo los que faltan o solo los conseguidos. */
type Show = "todos" | "faltan" | "conseguidos";

/** Cuántos logros se ven hasta pedir el resto: con cientos, la ficha no se hace interminable. */
const FEW = 6;

export const PRIVATE_HINT = "Steam no deja ver tus logros. En tu perfil de Steam → Editar perfil → Privacidad, pon «Detalles de juego» en Público.";

/**
 * Si la ficha de este juego lleva el panel de logros (`sets`: sus conjuntos, uno por plataforma): todos lo llevan (los
 * que no son de Steam, para apuntarlos a mano), salvo un juego de Steam que no tiene logros. Uno de PC que solo tienes en
 * Epic, sí: aunque Steam lo mirara, se apuntan a mano o con el marcador. Y uno con copia de PlayStation también, para
 * traer sus trofeos aunque Steam no tenga logros.
 */
export function hasAchievementsPanel(sets: GameAchievements[], copies: Copy[]): boolean {
  if (!sets.length || epicOnly(copies) || hasTrophies(copies)) return true;
  return sets.some((s) => isManual(s) || s.total > 0 || s.psnId != null);
}

/**
 * Si los logros de este juego llegan de Steam: enlazado con Steam, con logros de Steam guardados o de PC; salvo si solo
 * lo tienes en Epic.
 */
const fromSteam = (game: Game, copies: Copy[], rec: GameAchievements | undefined) =>
  !isManual(rec) && !epicOnly(copies) && (game.steamAppId != null || rec != null || copies.some((c) => c.platform === "PC"));

/**
 * En los trofeos de PlayStation de un juego que también tienes en PC: lo que haga falta para que lleguen sus logros de
 * Steam (elegirlo, el perfil privado o mirarlos), discreto. Cuando lleguen, saldrán las pestañas.
 */
function SteamSide({
  game,
  show,
  linked,
  looked,
  pending,
  privado,
  busy,
  onChoose,
  onLook,
}: {
  game: Game;
  show: boolean;
  linked: boolean;
  looked: boolean;
  pending: boolean;
  privado: boolean;
  busy: boolean;
  onChoose: () => void;
  onLook: () => void;
}) {
  if (!show) return null;
  if (!linked && pending) {
    return (
      <p className={styles.steamSide}>
        En Steam hay varios juegos que se llaman «{game.title}».{" "}
        <button type="button" className="btn btn-sm btn-quiet" onClick={onChoose}>
          Elegir en Steam
        </button>
      </p>
    );
  }
  if (privado) {
    return (
      <p className={styles.alert} role="alert">
        {PRIVATE_HINT}
      </p>
    );
  }
  if (linked && !looked) {
    return (
      <p className={styles.steamSide} aria-live="polite">
        {busy ? "Mirando sus logros en Steam…" : "Sus logros de Steam aún no se han mirado."}{" "}
        <button type="button" className="btn btn-sm btn-quiet" onClick={onLook} disabled={busy}>
          Mirar en Steam
        </button>
      </p>
    );
  }
  return null;
}

/** Cuando aún no hay logros que enseñar: qué pasa y el botón para arreglarlo. */
function Empty({ title, note, children }: { title: string; note: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.empty}>
      <Trophy className={styles.emptyIcon} size={32} aria-hidden />
      <div className={styles.emptyText}>
        <p className={styles.emptyTitle}>{title}</p>
        <p className={styles.note} aria-live="polite">
          {note}
        </p>
      </div>
      <div className={styles.emptyAction}>{children}</div>
    </div>
  );
}

/**
 * Los logros del juego: el progreso, los que te faltan (del más raro al más común) y los conseguidos. Los de Steam
 * llegan solos; los de los demás juegos (PlayStation, Switch…) los apuntas tú, y se ven igual. Los diálogos de apuntarlos
 * van aquí, fuera de lo que cambia: al entrar el primer logro la ventana cambia, y «Añadir y otro» sigue abierto.
 */
export function AchievementsPanel({ game }: { game: Game }) {
  const { library } = useLibrary();
  const params = useSearchParams();
  const sets = library.achievements.filter((a) => a.gameId === game.id);
  const shown = visibleSets(sets);
  const of = (platform: AchievementPlatform) => sets.find((s) => achievementPlatform(s) === platform);
  // Con logros de más de un sitio, pestañas: la de `?logros=` o la primera. Si no, el conjunto que haya, como siempre.
  const tabbed = shown.length >= 2;
  const rec = tabbed ? (shown.find((s) => achievementPlatform(s) === params.get("logros")) ?? shown[0]) : (shown[0] ?? of("mano") ?? of("steam"));
  // Los diálogos de apuntar a mano van sobre los de a mano (o, en un juego solo de Epic, sobre el Steam vacío que pasan a
  // ser).
  const copies = library.copies.filter((c) => c.gameId === game.id);
  const manual = of("mano") ?? (epicOnly(copies) ? of("steam") : undefined);
  const [dialog, setDialog] = useState<ManualDialog | null>(null);
  // El que se cambia, si sigue ahí (si no, no se abre: sería otro «Añadir»).
  const editing = typeof dialog === "object" && dialog ? manual?.items.find((i) => i.api === dialog.edit) : undefined;
  const close = () => {
    const was = dialog;
    setDialog(null);
    // El foco vuelve a lo que lo abrió: el botón o, al cambiar uno, su tarjeta (si sigue ahí).
    const back = typeof was === "object" && was ? `[data-logro="${CSS.escape(was.edit)}"] button` : `[data-manual-tool="${was}"]`;
    requestAnimationFrame(() => document.querySelector<HTMLElement>(back)?.focus());
  };
  // La pestaña va en la dirección sin pedirle nada al servidor: Next.js pone al día `useSearchParams` solo.
  const select = (platform: AchievementPlatform) => {
    const next = new URLSearchParams(window.location.search);
    next.set("logros", platform);
    window.history.replaceState(null, "", `?${next.toString()}`);
  };
  const selected = rec ? achievementPlatform(rec) : null;
  return (
    <>
      <h2 id="logros" className={adventure.panelHead}>
        Logros
      </h2>
      {tabbed && selected ? (
        <>
          <PlatformTabs gameId={game.id} sets={shown} selected={selected} onSelect={select} />
          <div role="tabpanel" id={tabPanelId(game.id, selected)} aria-labelledby={tabId(game.id, selected)}>
            <PanelBody game={game} rec={rec} sets={sets} manual={manual} onManual={setDialog} onSelect={select} />
          </div>
        </>
      ) : (
        <PanelBody game={game} rec={rec} sets={sets} manual={manual} onManual={setDialog} onSelect={select} />
      )}
      {dialog === "uno" && <AchievementEditor game={game} rec={manual} onClose={close} />}
      {editing && manual && <AchievementEditor game={game} rec={manual} item={editing} onClose={close} />}
      {dialog === "lista" && <PasteList game={game} rec={manual} onClose={close} />}
    </>
  );
}

/**
 * Lo que se ve de los logros de una plataforma (`rec`): sus tarjetas o, si aún no hay, qué pasa y cómo arreglarlo.
 * `sets` son todos los conjuntos del juego, y `manual` el de a mano (o el que pasaría a serlo).
 */
function PanelBody({
  game,
  rec,
  sets,
  manual,
  onManual,
  onSelect,
}: {
  game: Game;
  rec: GameAchievements | undefined;
  sets: GameAchievements[];
  manual: GameAchievements | undefined;
  onManual: (d: ManualDialog) => void;
  /** Abre la pestaña de una plataforma. */
  onSelect: (platform: AchievementPlatform) => void;
}) {
  const { library, actions } = useLibrary();
  const copies = library.copies.filter((c) => c.gameId === game.id);
  const steamId = library.settings.steamId;
  const privado = useSteamProfilePrivate();
  const pending = usePendingSteamGames().has(game.id);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const psnError = usePsnError();
  const ps = hasTrophies(copies);
  const psnSet = sets.find((s) => s.psnId != null);
  const steamSet = sets.find((s) => achievementPlatform(s) === "steam");
  // «Traer de PlayStation», junto a los de Steam: con copia de PlayStation y aún sin sus trofeos. Si hay logros a mano,
  // pregunta antes de cambiarlos.
  // Al llegar, se abre su pestaña.
  const bringPsn = (quiet: boolean) => ps && !psnSet && <PsnBring game={game} rec={manual} quiet={quiet} onBrought={() => onSelect("playstation")} />;
  const chooser = choosing && (
    <SteamChooser
      title={game.title}
      done={`«${game.title}» enlazado con Steam`}
      choose={(appId) => chooseSteamForGame(library, game, appId, actions)}
      onClose={() => setChoosing(false)}
    />
  );

  const look = async () => {
    setBusy(true);
    try {
      await syncAchievements(library, actions, { gameId: game.id });
    } finally {
      setBusy(false);
    }
  };

  // Traídos de PlayStation.
  if (rec?.psnId) {
    return (
      <>
        {psnError && (
          <p className={styles.alert} role="alert">
            {psnError}
          </p>
        )}
        <SteamSide
          game={game}
          show={!!steamId && copies.some((c) => c.platform === "PC") && !epicOnly(copies) && !(steamSet && steamSet.total > 0)}
          linked={game.steamAppId != null}
          looked={!!steamSet}
          pending={pending}
          privado={privado}
          busy={busy}
          onChoose={() => setChoosing(true)}
          onLook={look}
        />
        <Showcase rec={rec} top={<PsnHeader game={game} rec={rec} />} card={(a) => ({ meta: <span className="num">{formatDate(a.unlockedAt)}</span> })} />
        {chooser}
      </>
    );
  }

  // Los que no son de Steam: apuntados a mano, como los de Steam, con los botones donde Steam dice cuándo se miraron (o,
  // sin ninguno aún, la invitación a apuntarlos).
  if (!fromSteam(game, copies, rec)) {
    return (
      <>
        {rec && rec.total > 0 ? (
          <Showcase
            rec={rec}
            top={
              ps && !psnSet ? (
                <div className={styles.tools}>
                  <PsnBring game={game} rec={rec} quiet />
                  <ManualTools quiet onOpen={onManual} />
                </div>
              ) : (
                <ManualTools quiet onOpen={onManual} />
              )
            }
            card={(a) => ({
              meta: a.unlockedAt ? <span className="num">{manualDate(a)}</span> : undefined,
              onOpen: () => onManual({ edit: a.api }),
              openLabel: `Cambiar «${a.name}»`,
            })}
          />
        ) : (
          ps && !psnSet ? (
            <>
              <div className={styles.tools}>
                <PsnBring game={game} rec={rec} />
                <ManualTools onOpen={onManual} />
              </div>
              <p className={styles.note}>Trae sus trofeos de PlayStation, o apúntalos tú a mano.</p>
            </>
          ) : (
            <>
              <ManualTools onOpen={onManual} />
              <p className={styles.note}>Apunta sus logros o trofeos a mano: su imagen, su nombre, su % y cuándo lo conseguiste. Uno a uno o pegando la lista entera.</p>
            </>
          )
        )}
      </>
    );
  }

  // Un juego de PC aún sin logros de Steam también puede llevarlos a mano.
  const byHand = (
    <>
      {bringPsn(false)}
      <ManualTools addLabel="Apuntar a mano" onOpen={onManual} />
    </>
  );

  if (!steamId) {
    return (
      <>
        <Empty title="Guarda tu perfil de Steam para ver sus logros." note="Se guarda una vez y sirve para todos tus juegos. O apúntalos tú a mano.">
          <Link className="btn btn-sm" href="/ajustes?apartado=traer">
            Ir a Ajustes
          </Link>
          {byHand}
        </Empty>
      </>
    );
  }

  const alert = privado && (
    <p className={styles.alert} role="alert">
      {PRIVATE_HINT}
    </p>
  );

  // Sin enlazar (y sin logros guardados de antes): se elige en Steam.
  if (game.steamAppId == null && !rec) {
    return (
      <>
        <Empty
          title={pending ? "En Steam hay varios juegos con ese título." : "Este juego aún no está enlazado con Steam."}
          note="Elígelo para ver sus logros, o apúntalos tú a mano."
        >
          <button type="button" className="btn btn-sm" onClick={() => setChoosing(true)}>
            Elegir en Steam
          </button>
          {byHand}
        </Empty>
        {chooser}
      </>
    );
  }

  // Enlazado pero aún sin mirar.
  if (!rec) {
    return (
      <>
        {alert}
        <Empty
          title="Todavía no has mirado sus logros."
          note={busy ? "Mirando sus logros en Steam…" : "La app los mira sola una vez al día; si no quieres esperar, míralos ahora."}
        >
          <button type="button" className="btn btn-sm" onClick={look} disabled={busy}>
            Mirar ahora
          </button>
          {bringPsn(false)}
        </Empty>
      </>
    );
  }

  // Steam no tiene logros tuyos de este juego (no tiene, o no lo tienes allí): se pueden traer los de PlayStation o
  // apuntarlos a mano.
  if (rec.total === 0) {
    return (
      <>
        {alert}
        <Empty title="Steam no tiene logros tuyos de este juego." note={ps ? "Trae sus trofeos de PlayStation, o apúntalos tú a mano." : "Apúntalos tú a mano."}>
          {byHand}
        </Empty>
      </>
    );
  }

  return (
    <>
      {alert}
      <Showcase
        rec={rec}
        top={
          <div className={styles.tools}>
            <p className={styles.checked} aria-live="polite">
              {busy ? "Mirando en Steam…" : `Mirados ${checkedLabel(rec.checkedAt)}`}
              <button type="button" className={`btn btn-sm btn-quiet btn-icon ${styles.lookNow}`} aria-label="Mirar ahora" title="Mirar ahora" onClick={look} disabled={busy}>
                <RefreshCw aria-hidden />
              </button>
            </p>
            {bringPsn(true)}
          </div>
        }
        card={(a) => ({ meta: <span className="num">{formatDate(a.unlockedAt)}</span> })}
      />
    </>
  );
}

/**
 * La vitrina de un juego: el progreso (con `top` a su derecha), el más raro, qué ver, los que faltan y los conseguidos,
 * seis hasta pedir el resto. `card` da lo de debajo de cada logro: la fecha (solo en los conseguidos) y los botones.
 */
function Showcase({ rec, top, card }: { rec: GameAchievements; top: ReactNode; card: (a: Achievement) => { meta?: ReactNode; onOpen?: () => void; openLabel?: string } }) {
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [show, setShow] = useState<Show>("todos");
  const [all, setAll] = useState(false);

  const missing = missingSorted(rec.items);
  const got = unlockedSorted(rec.items);
  // Los que se ven: primero los que faltan y luego los conseguidos, solo los primeros hasta pedir el resto.
  const listed = (show === "conseguidos" ? 0 : missing.length) + (show === "faltan" ? 0 : got.length);
  const missingShown = show === "conseguidos" ? [] : all ? missing : missing.slice(0, FEW);
  const gotShown = show === "faltan" ? [] : all ? got : got.slice(0, Math.max(0, FEW - missingShown.length));
  // El conseguido que menos gente tiene, si es raro de verdad (uno común no es «solo» de unos pocos).
  const rarest = got.filter((a) => a.percent != null && rarityTier(a.percent) !== "comun").sort((a, b) => a.percent! - b.percent!)[0];
  const summary = trophySummary(rec.items);
  const xp = xpTotals(rec.items);
  const options: [Show, string, number][] = [
    ["todos", "Todos", rec.items.length],
    ["faltan", "Te faltan", missing.length],
    ["conseguidos", "Conseguidos", got.length],
  ];

  return (
    <>
      <div className={styles.progress}>
        <div className={styles.progressHead}>
          <p className={`${styles.count} num`}>
            {rec.unlocked} de {rec.total} · {completion(rec)} %
          </p>
          {top}
        </div>
        <div className={styles.bar} role="progressbar" aria-label="Logros conseguidos" aria-valuemin={0} aria-valuemax={rec.total} aria-valuenow={rec.unlocked}>
          <span style={{ width: `${rec.total ? (rec.unlocked / rec.total) * 100 : 0}%` }} />
        </div>
        {summary.length > 0 && (
          <p className={`${styles.summary} num`} data-testid="resumen-trofeos">
            {summary.map((s, i) => (
              <span key={s.type}>
                {i > 0 && " · "}
                <span data-type={s.type}>
                  {s.got}/{s.total} {s.type}
                </span>
              </span>
            ))}
          </p>
        )}
        {xp && (
          <p className={`${styles.summary} num`} data-testid="resumen-exp">
            {formatNumber(xp.got)} / {formatNumber(xp.total)} EXP
          </p>
        )}
      </div>
      {rarest && (
        <p className={styles.rarest}>
          Tu logro más raro: <b>«{rarest.name}»</b>, solo lo tiene el {formatNumber(rarest.percent!)} % de los jugadores
        </p>
      )}
      {missing.length > 0 && got.length > 0 && (
        <div className={`segmented ${styles.show}`} role="radiogroup" aria-label="Qué logros ver">
          {options.map(([value, label, n]) => (
            <button key={value} type="button" role="radio" aria-checked={show === value} onClick={() => setShow(value)}>
              {label} <span className="num">{n}</span>
            </button>
          ))}
        </div>
      )}
      {missingShown.length > 0 && (
        <section className={styles.group} aria-labelledby="logros-faltan">
          <h3 id="logros-faltan" className={styles.groupHead}>
            Te faltan {missing.length}
            {missing.some((a) => a.percent != null) && <small> · del más raro al más común</small>}
          </h3>
          <ul className={achievementGrid} aria-label="Te faltan">
            {missingShown.map((a) => (
              <AchievementCard
                key={a.api}
                item={a}
                locked
                hidden={a.hidden && !revealed.has(a.api)}
                onReveal={() => setRevealed((s) => new Set(s).add(a.api))}
                onOpen={card(a).onOpen}
                openLabel={card(a).openLabel}
              />
            ))}
          </ul>
        </section>
      )}
      {gotShown.length > 0 && (
        <section className={styles.group} aria-labelledby="logros-conseguidos">
          <h3 id="logros-conseguidos" className={styles.groupHead}>
            Conseguidos {got.length}
          </h3>
          <ul className={achievementGrid} aria-label="Conseguidos">
            {gotShown.map((a) => (
              <AchievementCard key={a.api} item={a} {...card(a)} />
            ))}
          </ul>
        </section>
      )}
      {listed > FEW && (
        <button type="button" className={styles.more} aria-expanded={all} onClick={() => setAll((a) => !a)}>
          {all ? "Ver menos" : `Ver los ${listed}`}
        </button>
      )}
    </>
  );
}
