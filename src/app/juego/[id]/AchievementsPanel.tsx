"use client";

import { RefreshCw, Trophy } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { AchievementCard, achievementGrid } from "@/components/ui/AchievementCard";
import { SteamChooser } from "@/components/ui/StoreChooser";
import { chooseSteamForGame, syncAchievements, usePendingSteamGames, useSteamProfilePrivate } from "@/lib/achievement-sync";
import { completion, isManual, missingSorted, rarityTier, unlockedSorted } from "@/lib/achievements";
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
import { PsnBring, PsnHeader } from "./PsnTrophies";

/** Qué logros se ven: todos (los que faltan y luego los conseguidos), solo los que faltan o solo los conseguidos. */
type Show = "todos" | "faltan" | "conseguidos";

/** Cuántos logros se ven hasta pedir el resto: con cientos, la ficha no se hace interminable. */
const FEW = 6;

export const PRIVATE_HINT = "Steam no deja ver tus logros. En tu perfil de Steam → Editar perfil → Privacidad, pon «Detalles de juego» en Público.";

/**
 * Si la ficha de este juego lleva el panel de logros: todos lo llevan (los que no son de Steam, para apuntarlos a mano),
 * salvo un juego de Steam que no tiene logros. Uno de PC que solo tienes en Epic, sí: aunque Steam lo mirara, se apuntan
 * a mano o con el marcador.
 */
export function hasAchievementsPanel(rec: GameAchievements | undefined, copies: Copy[]): boolean {
  return !rec || isManual(rec) || rec.total > 0 || epicOnly(copies);
}

/**
 * Si los logros de este juego llegan de Steam: enlazado con Steam, con logros de Steam guardados o de PC; salvo si solo
 * lo tienes en Epic.
 */
const fromSteam = (game: Game, copies: Copy[], rec: GameAchievements | undefined) =>
  !isManual(rec) && !epicOnly(copies) && (game.steamAppId != null || rec != null || copies.some((c) => c.platform === "PC"));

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
  const rec = library.achievements.find((a) => a.gameId === game.id);
  const [dialog, setDialog] = useState<ManualDialog | null>(null);
  // El que se cambia, si sigue ahí (si no, no se abre: sería otro «Añadir»).
  const editing = typeof dialog === "object" && dialog ? rec?.items.find((i) => i.api === dialog.edit) : undefined;
  const close = () => {
    const was = dialog;
    setDialog(null);
    // El foco vuelve a lo que lo abrió: el botón o, al cambiar uno, su tarjeta (si sigue ahí).
    const back = typeof was === "object" && was ? `[data-logro="${CSS.escape(was.edit)}"] button` : `[data-manual-tool="${was}"]`;
    requestAnimationFrame(() => document.querySelector<HTMLElement>(back)?.focus());
  };
  return (
    <>
      <PanelBody game={game} rec={rec} onManual={setDialog} />
      {dialog === "uno" && <AchievementEditor game={game} rec={rec} onClose={close} />}
      {editing && rec && <AchievementEditor game={game} rec={rec} item={editing} onClose={close} />}
      {dialog === "lista" && <PasteList game={game} rec={rec} onClose={close} />}
    </>
  );
}

function PanelBody({ game, rec, onManual }: { game: Game; rec: GameAchievements | undefined; onManual: (d: ManualDialog) => void }) {
  const { library, actions } = useLibrary();
  const copies = library.copies.filter((c) => c.gameId === game.id);
  const steamId = library.settings.steamId;
  const privado = useSteamProfilePrivate();
  const pending = usePendingSteamGames().has(game.id);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const psnError = usePsnError();
  const ps = hasTrophies(copies);

  const look = async () => {
    setBusy(true);
    try {
      await syncAchievements(library, actions, { gameId: game.id });
    } finally {
      setBusy(false);
    }
  };

  const head = (
    <h2 id="logros" className={adventure.panelHead}>
      Logros
    </h2>
  );

  // Traídos de PlayStation.
  if (rec?.psnId) {
    return (
      <>
        {head}
        {psnError && (
          <p className={styles.alert} role="alert">
            {psnError}
          </p>
        )}
        <Showcase rec={rec} top={<PsnHeader game={game} rec={rec} />} card={(a) => ({ meta: <span className="num">{formatDate(a.unlockedAt)}</span> })} />
      </>
    );
  }

  // Los que no son de Steam: apuntados a mano, como los de Steam, con los botones donde Steam dice cuándo se miraron (o,
  // sin ninguno aún, la invitación a apuntarlos).
  if (!fromSteam(game, copies, rec)) {
    return (
      <>
        {head}
        {rec && rec.total > 0 ? (
          <Showcase
            rec={rec}
            top={
              ps ? (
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
          ps ? (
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
      {/* Solo si aún no hay nada de Steam: los logros de Steam no se cambian por los de PlayStation. */}
      {ps && !rec && game.steamAppId == null && <PsnBring game={game} rec={rec} />}
      <ManualTools addLabel="Apuntar a mano" onOpen={onManual} />
    </>
  );

  if (!steamId) {
    return (
      <>
        {head}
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
        {head}
        <Empty
          title={pending ? "En Steam hay varios juegos con ese título." : "Este juego aún no está enlazado con Steam."}
          note="Elígelo para ver sus logros, o apúntalos tú a mano."
        >
          <button type="button" className="btn btn-sm" onClick={() => setChoosing(true)}>
            Elegir en Steam
          </button>
          {byHand}
        </Empty>
        {choosing && (
          <SteamChooser
            title={game.title}
            done={`«${game.title}» enlazado con Steam`}
            choose={(appId) => chooseSteamForGame(library, game, appId, actions)}
            onClose={() => setChoosing(false)}
          />
        )}
      </>
    );
  }

  // Enlazado pero aún sin mirar.
  if (!rec) {
    return (
      <>
        {head}
        {alert}
        <Empty
          title="Todavía no has mirado sus logros."
          note={busy ? "Mirando sus logros en Steam…" : "La app los mira sola una vez al día; si no quieres esperar, míralos ahora."}
        >
          <button type="button" className="btn btn-sm" onClick={look} disabled={busy}>
            Mirar ahora
          </button>
        </Empty>
      </>
    );
  }

  return (
    <>
      {head}
      {alert}
      <Showcase
        rec={rec}
        top={
          <p className={styles.checked} aria-live="polite">
            {busy ? "Mirando en Steam…" : `Mirados ${checkedLabel(rec.checkedAt)}`}
            <button type="button" className={`btn btn-sm btn-quiet btn-icon ${styles.lookNow}`} aria-label="Mirar ahora" title="Mirar ahora" onClick={look} disabled={busy}>
              <RefreshCw aria-hidden />
            </button>
          </p>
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
