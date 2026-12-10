"use client";

import { ChevronDown, RotateCcw, Star, Trophy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { arcade, terminal } from "@/app/entrar/fonts";
import { useAddGame } from "@/components/game/AddGameProvider";
import { ChangeVersionDialog } from "@/components/game/ChangeVersionDialog";
import { TROPHY_URL } from "@/components/pixel/sprites";
import { Cover } from "@/components/ui/Cover";
import { Dialog } from "@/components/ui/Dialog";
import { ARCADE_STATUS } from "@/components/ui/StatusMark";
import { nesting } from "@/lib/collections";
import { canAskContents, contentRows, mayContain } from "@/lib/contents";
import { isDlc } from "@/lib/dlc";
import { type Game, type GameStatus, GAME_STATUSES, STATUS_LABEL } from "@/lib/model";
import { PISTAS, PISTA_PAGINA, type PistaId, marcarPista, pistasVistas } from "@/lib/pistas";
import { runNumber } from "@/lib/runs";
import { storyPosition } from "@/lib/sagas";
import { useLibrary } from "@/lib/store";
import { AchievementsPanel, hasAchievementsPanel } from "./AchievementsPanel";
import { AddByHand } from "./AddByHand";
import styles from "./adventure.module.css";
import { AdventureMap } from "./AdventureMap";
import { Celebration } from "./Celebration";
import { CoverDialog } from "./CoverDialog";
import { DlcPanel } from "./DlcPanel";
import { IncludedPanel } from "./IncludedPanel";
import { Copies } from "./Inventory";
import { Journey, MorePanel, PlayOptions, Scoreboard, TechSheet } from "./panels";
import { TROPHY_STAGE, keeperLine, reachedStages, stagesFor } from "./progress";
import { StoryPanel } from "./StoryPanel";
import { useIgdbContents } from "./useIgdbContents";
import { WhatsInside } from "./WhatsInside";
import { useSteamSynopsis } from "./useSteamSynopsis";

/** El nombre va en una sola línea: si no cabe, la letra se reduce hasta que quepa. */
function GameTitle({ title }: { title: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = "";
      el.style.whiteSpace = "";
      const size = parseFloat(getComputedStyle(el).fontSize);
      const room = el.clientWidth;
      const need = el.scrollWidth;
      if (need <= room) return;
      const fitted = Math.floor((size * room) / need);
      el.style.fontSize = `${Math.max(fitted, 12)}px`;
      if (fitted < 12) el.style.whiteSpace = "normal";
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    void document.fonts?.ready.then(fit);
    return () => observer.disconnect();
  }, [title]);
  return (
    <h1 ref={ref} className={styles.title}>
      {title}
    </h1>
  );
}

export function GameDetail({ id }: { id: string }) {
  const router = useRouter();
  const { library, actions } = useLibrary();
  const { open: openAdd, details } = useAddGame();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [coverDialog, setCoverDialog] = useState(false);
  const [versionDialog, setVersionDialog] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  // La copia abierta en «Tus copias»: ahí entra lo que se marque en «¿Qué trae?».
  const [copyId, setCopyId] = useState<string | null>(null);
  const [hopSignal, setHopSignal] = useState(0);
  const [celebrating, setCelebrating] = useState(false);
  // La pista de esta visita: el mapa la primera vez, los datos la siguiente; luego, ninguna.
  const [pista, setPista] = useState<PistaId | null>(() => {
    if (typeof window === "undefined") return null;
    const vistas = pistasVistas();
    return !vistas.has("mapa") ? "mapa" : !vistas.has("datos") ? "datos" : null;
  });
  // Solo se gasta si la ficha existe: un enlace roto no se come la pista.
  const hasGame = library.games.some((g) => g.id === id);
  useEffect(() => {
    if (pista && hasGame) marcarPista(pista);
  }, [pista, hasGame]);
  const columnsRef = useRef<HTMLDivElement>(null);

  const game = library.games.find((g) => g.id === id);
  const copies = library.copies.filter((c) => c.gameId === id);
  const reachedKey = game ? reachedStages(game, copies).join() : "";

  // Cada objetivo cumplido es un nivel superado en el mapa.
  const seen = useRef<{ id: string; key: string } | null>(null);
  useEffect(() => {
    if (!reachedKey) return;
    const before = seen.current;
    seen.current = { id, key: reachedKey };
    if (before?.id !== id) return;
    const was = before.key.split(",");
    const won = reachedKey.split(",").findIndex((done, i) => done === "true" && was[i] !== "true");
    if (won >= 0 && won !== TROPHY_STAGE && game) toast(`¡Nivel superado: ${stagesFor(game)[won]}!`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo avisa cuando cambian los niveles conseguidos
  }, [id, reachedKey]);

  // La sinopsis en español, de Steam, si la de ahora es la de IGDB en inglés.
  useSteamSynopsis(game, (patch) => actions.updateGame(id, patch));
  // Lo que trae según IGDB, para su DLC o sus juegos: se pregunta solo y se recuerda (ver useIgdbContents).
  const igdb = useIgdbContents(game && mayContain(game) ? (game.igdbId ?? null) : null);

  if (!game) {
    return (
      <div style={{ padding: "32px var(--gutter)" }}>
        <div className="empty">
          <h1>Este juego no está en tu biblioteca</h1>
          <p>Puede que lo hayas eliminado o que el enlace sea de otra biblioteca.</p>
          <Link href="/biblioteca" className="btn btn-ink">
            Volver a la biblioteca
          </Link>
        </div>
      </div>
    );
  }

  const reached = reachedStages(game, copies);
  // Su puesto en su saga, si la saga tiene dos o más juegos.
  const story = storyPosition(game, library.games, library.extras);
  // Lo que va dentro de él (su DLC, los juegos de la colección) y dentro de qué va (su juego si es DLC, o su colección).
  const inside = nesting(library.games, library.copies);
  const dlc = inside.dlc.get(game.id) ?? [];
  const included = inside.included.get(game.id) ?? [];
  const parent = inside.parent.get(game.id);
  const achievements = library.achievements.find((a) => a.gameId === game.id);
  // Un juego sin final no se completa; si ya estaba completado, se ve para poder cambiarlo.
  const statuses = GAME_STATUSES.filter((s) => !game.endless || s !== "completado" || game.status === "completado");
  // Lo que trae según IGDB y no tienes: los juegos, en «Incluye»; el DLC y los packs, en «Contenido descargable».
  const found = igdb?.state === "listo" ? igdb.found : null;
  const missing = found ? contentRows(found.source, found.items, game, library).filter((r) => !r.owned) : [];
  const missingGames = missing.filter((r) => r.group === "juegos");
  const missingDlc = missing.filter((r) => r.group !== "juegos");
  // «¿Qué trae?» y «Añadir a mano» van en «Incluye» si es una colección y en «Contenido descargable» si no. Esa ventana
  // sale siempre (salvo en un DLC, que no trae nada); la otra, si tiene algo.
  const isCollection = game.gameType === "bundle" || found?.source === "coleccion" || included.length > 0;
  const canAdd = mayContain(game) && copies.length > 0;
  const tools =
    canAskContents(game, copies) || canAdd ? (
      <>
        {canAskContents(game, copies) && <WhatsInside game={game} copies={copies} copyId={copyId} />}
        {canAdd && <AddByHand key={game.id} game={game} copies={copies} copyId={copyId} collection={isCollection} />}
      </>
    ) : null;
  const showIncluded = included.length > 0 || missingGames.length > 0 || (isCollection && mayContain(game));
  const showDlc = dlc.length > 0 || missingDlc.length > 0 || (!isCollection && mayContain(game));
  const update = (patch: Parameters<typeof actions.updateGame>[1]) => actions.updateGame(game.id, patch);

  const toggle100 = () => {
    if (!game.completed100) setCelebrating(true);
    actions.setCompleted100(game.id, !game.completed100);
  };

  const selectStage = (stage: number) => {
    setSelected(stage);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    columnsRef.current?.querySelector(`[data-stage="${stage}"]`)?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  };

  return (
    <div className={`${styles.page} ${arcade.variable} ${terminal.variable}`} data-trofeo={game.completed100 || undefined}>
      <AdventureMap
        stages={stagesFor(game)}
        reached={reached}
        selected={selected}
        onSelect={selectStage}
        line={keeperLine(game)}
        hint={pista ? { text: PISTAS[pista], page: PISTA_PAGINA[pista] ?? 1 } : null}
        onCloseHint={() => setPista(null)}
        hopSignal={hopSignal}
      />

      <div className={styles.body}>
        <header className={styles.head}>
          <div className={styles.coverWrap}>
            <Cover src={game.coverUrl} title={game.title} caption={copies[0]?.platform} priority className={styles.cover} />
            {game.completed100 && (
              // eslint-disable-next-line @next/next/no-img-element -- dibujo de píxeles propio
              <img className={styles.badge} src={TROPHY_URL} alt="Trofeo del 100 %" />
            )}
          </div>
          <div className={styles.identity}>
            <GameTitle title={game.title} />
            {/* Su saga como un mini mapa: una casilla por juego y la suya encendida (con muchas, «2/30»). */}
            {story && (
              <Link href={`/sagas?saga=${encodeURIComponent(story.name)}`} className={styles.storyLink} aria-label={`Saga ${story.name}: juego ${story.position} de ${story.total}`}>
                <span aria-hidden>
                  Saga <span className={styles.storyName}>{story.name}</span> · {story.position} de {story.total}
                </span>
                {story.total <= 10 && (
                  <span className={styles.storyPins} aria-hidden>
                    {Array.from({ length: story.total }, (_, i) => (
                      <span key={i} data-pin={i + 1 === story.position ? "aqui" : ""} />
                    ))}
                  </span>
                )}
              </Link>
            )}
            <div className={styles.statusRow} role="radiogroup" aria-label="Estado">
              {statuses.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={game.status === s}
                  className={styles.status}
                  onClick={() => actions.setStatus(game.id, s)}
                >
                  <span className={styles.dot} style={{ background: ARCADE_STATUS[s].color }} />
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            <StatusMenu game={game} statuses={statuses} onChoose={(s) => actions.setStatus(game.id, s)} />
            <div className={styles.extras}>
              {/* Solo mientras se rejuega: terminada, la vuelta queda en «Tu partida». */}
              {runNumber(game) >= 2 && !game.finishedAt && <span className={styles.lap}>Vuelta {runNumber(game)}</span>}
              <button type="button" className={styles.action} aria-pressed={game.favorite} onClick={() => update({ favorite: !game.favorite })}>
                <Star aria-hidden fill={game.favorite ? "currentColor" : "none"} />
                {/* En el móvil no cabe «En favoritos» en un tercio de fila: la estrella rellena ya lo dice. */}
                {game.favorite ? <span className={styles.wideOnly}>En favoritos</span> : null}
                <span className={game.favorite ? styles.narrowOnly : undefined}>Favorito</span>
              </button>
              <button type="button" className={styles.action} aria-pressed={game.completed100} onClick={toggle100}>
                <Trophy aria-hidden fill={game.completed100 ? "currentColor" : "none"} />
                {game.completed100 ? "Al 100 %" : "100 %"}
              </button>
              {/* Rejugar es otra vuelta de un juego ya superado; uno sin final no se supera. */}
              {game.finishedAt && !game.endless && (
                <button type="button" className={styles.action} onClick={() => actions.replay(game.id)}>
                  <RotateCcw aria-hidden />
                  Rejugar
                </button>
              )}
              {parent && (
                <Link href={`/juego/${parent.id}`} className={`${styles.action} ${styles.parentLink}`}>
                  {isDlc(game) ? "DLC de" : "En"} «{parent.title}»
                </Link>
              )}
              {game.demo && <span className={styles.demoTag}>Juego de demostración</span>}
            </div>
            <button
              type="button"
              className={styles.coin}
              onClick={(e) => {
                actions.markPlayedToday(game.id);
                if (!pistasVistas().has("moneda")) setPista("moneda");
                setHopSignal((n) => n + 1);
                const coin = e.currentTarget;
                coin.classList.remove(styles.coinHit);
                void coin.offsetWidth;
                coin.classList.add(styles.coinHit);
              }}
            >
              Inserta moneda
              <small>He jugado hoy</small>
            </button>
          </div>
        </header>

        <Scoreboard game={game} achievements={achievements} update={update} />

        <div ref={columnsRef} className={styles.columns}>
          <section className={`${styles.window} ${styles.panel}`} aria-labelledby="tu-partida">
            <Journey game={game} copies={copies} selected={selected} update={update} onToggle100={toggle100} onFinish={(date) => actions.setFinishedAt(game.id, date)} onStart={(date) => actions.setStartedAt(game.id, date)} onPlayToday={() => actions.markPlayedToday(game.id)} />
          </section>
          {/* El cofre puede mandar aquí: `round` lo vuelve a montar con esa copia abierta. */}
          <Copies key={details.round} gameId={game.id} copies={copies} hours={game.hoursPlayed} onAdd={() => openAdd({ gameId: game.id })} onCurrentCopy={setCopyId} />
        </div>

        {showIncluded && (
          <Foldable label="Incluye" labelledBy="incluye">
            <IncludedPanel included={included} missing={missingGames} igdb={igdb} action={isCollection ? tools : null} />
          </Foldable>
        )}

        {showDlc && (
          <Foldable label="Contenido descargable" labelledBy="contenido-descargable">
            <DlcPanel game={game} dlc={dlc} missing={missingDlc} igdb={igdb} action={isCollection ? null : tools} />
          </Foldable>
        )}

        {story && <StoryPanel game={game} />}

        {hasAchievementsPanel(game, copies, achievements?.total) && (
          <Foldable label="Logros" labelledBy="logros">
            <AchievementsPanel game={game} />
          </Foldable>
        )}

        <section className={`${styles.window} ${styles.panel}`} aria-labelledby="para-elegir">
          <PlayOptions game={game} update={update} />
        </section>

        <div className={styles.lower}>
          <Foldable label="Ficha técnica" labelledBy="ficha-tecnica">
            <TechSheet game={game} update={update} />
          </Foldable>
          <Foldable label="Más datos" labelledBy="mas-datos">
            <MorePanel
              game={game}
              update={update}
              onChangeCover={() => setCoverDialog(true)}
              onChangeVersion={() => setVersionDialog(true)}
              onDelete={() => setConfirmDelete(true)}
            />
          </Foldable>
        </div>
      </div>

      {celebrating && <Celebration title={game.title} onClose={() => setCelebrating(false)} />}

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`¿Eliminar «${game.title}»?`}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setConfirmDelete(false);
                actions.deleteGame(game.id);
                router.push("/biblioteca");
              }}
            >
              Eliminar juego
            </button>
          </>
        }
      >
        <p>Se eliminarán también sus copias ({copies.length}). Tendrás unos segundos para deshacerlo.</p>
      </Dialog>

      {versionDialog && <ChangeVersionDialog game={game} onClose={() => setVersionDialog(false)} />}

      {coverDialog && (
        <CoverDialog
          title={game.title}
          current={game.coverUrl}
          onClose={() => setCoverDialog(false)}
          onSave={(coverUrl) => {
            update({ coverUrl });
            setCoverDialog(false);
          }}
        />
      )}
    </div>
  );
}

/** En el móvil, el estado es un botón con el elegido: al tocarlo, la lista de estados se abre debajo. */
function StatusMenu({ game, statuses, onChoose }: { game: Game; statuses: GameStatus[]; onChoose: (s: GameStatus) => void }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Abierta, la lista se ve entera: si cae bajo la barra de abajo, la página sube lo justo.
  useEffect(() => {
    if (!open) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = requestAnimationFrame(() => listRef.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" }));
    return () => cancelAnimationFrame(frame);
  }, [open]);
  return (
    <div
      className={styles.statusMenu}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        setOpen(false);
        buttonRef.current?.focus();
      }}
    >
      <button ref={buttonRef} type="button" className={styles.statusButton} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="sr-only">Estado: </span>
        <span className={styles.dot} style={{ background: ARCADE_STATUS[game.status].color }} />
        {STATUS_LABEL[game.status]}
        <ChevronDown aria-hidden className={styles.statusChevron} />
      </button>
      {open && (
        <div ref={listRef} className={styles.statusList} role="radiogroup" aria-label="Estado">
          {statuses.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={game.status === s}
              className={styles.status}
              onClick={() => {
                onChoose(s);
                setOpen(false);
                buttonRef.current?.focus();
              }}
            >
              <span className={styles.dot} style={{ background: ARCADE_STATUS[s].color }} />
              {STATUS_LABEL[s]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Una ventana que se puede plegar: llega abierta, y «Ocultar» la deja solo con su título. */
function Foldable({ label, labelledBy, children }: { label: string; labelledBy: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={`${styles.window} ${styles.panel} ${styles.foldable}`} aria-labelledby={labelledBy} data-plegado={open ? undefined : ""}>
      <button type="button" className={styles.foldToggle} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="sr-only">{open ? "Ocultar" : "Mostrar"} {label}</span>
        <span aria-hidden>{open ? "Ocultar" : "Mostrar"}</span>
      </button>
      {children}
    </section>
  );
}
