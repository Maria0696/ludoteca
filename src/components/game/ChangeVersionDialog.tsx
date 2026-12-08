"use client";

import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { TitleWithCatalog } from "@/components/game/CatalogSearch";
import { Cover } from "@/components/ui/Cover";
import { Dialog } from "@/components/ui/Dialog";
import type { CatalogGame, CatalogResponse, VersionChoicesResponse } from "@/lib/catalog";
import { versionChange } from "@/lib/change-version";
import { gameTypeLabel } from "@/lib/game-type";
import type { Game, GameType } from "@/lib/model";
import { useLibrary } from "@/lib/store";
import styles from "./change-version.module.css";

/** Una versión propuesta: lo que se sabe de ella (de una parada de la saga, por ejemplo) antes de pedir su ficha entera. */
export type VersionHint = { igdbId: number; title: string; coverUrl?: string | null; releaseDate?: string | null; gameType?: GameType | null };
type Choice = VersionHint & { full?: CatalogGame };

const fromCatalog = (g: CatalogGame): Choice => ({ igdbId: g.igdbId, title: g.title, coverUrl: g.coverUrl, releaseDate: g.releaseDate, gameType: g.gameType, full: g });

/**
 * «Cambiar de versión»: qué versión de IGDB es tu juego (la Director's Cut en vez del juego base). Lista las versiones
 * que IGDB relaciona con él y deja buscar otra; dice qué cambia y qué se queda, y si la carátula pasa a ser la nueva.
 * `suggested`, la que se propone ya elegida (desde la saga).
 */
export function ChangeVersionDialog({ game, suggested, onClose }: { game: Game; suggested?: VersionHint | null; onClose: () => void }) {
  const { library, actions } = useLibrary();
  const [choices, setChoices] = useState<Choice[]>(() => (suggested ? [suggested] : []));
  const [status, setStatus] = useState<"loading" | "ready" | "error">(game.igdbId != null ? "loading" : "ready");
  const [picked, setPicked] = useState<number | null>(suggested?.igdbId ?? null);
  const [cover, setCover] = useState<"mine" | "new">(game.coverUrl ? "mine" : "new");
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const name = useId();

  useEffect(() => {
    if (game.igdbId == null) return;
    const ctrl = new AbortController();
    fetch(`/api/catalogo/versiones-del-juego?id=${game.igdbId}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<VersionChoicesResponse>)
      .then((body) => {
        if (!body.ok) return setStatus("error");
        setChoices((now) => {
          const found = body.games.map(fromCatalog);
          return [...found, ...now.filter((c) => !found.some((f) => f.igdbId === c.igdbId))];
        });
        setStatus("ready");
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setStatus("error");
      });
    return () => ctrl.abort();
  }, [game.igdbId]);

  // Las versiones que ya son otro juego de tu biblioteca no se pueden elegir: serían dos veces el mismo.
  const ownedElsewhere = (id: number) => library.games.some((g) => g.id !== game.id && g.igdbId === id);
  const current = choices.find((c) => c.igdbId === game.igdbId);
  const list = current ? choices : game.igdbId != null ? [{ igdbId: game.igdbId, title: game.title, coverUrl: game.coverUrl, releaseDate: game.releaseDate, gameType: game.gameType }, ...choices] : choices;
  const choice = choices.find((c) => c.igdbId === picked) ?? null;
  const newCover = choice?.coverUrl && choice.coverUrl !== game.coverUrl ? choice.coverUrl : null;

  const add = (g: CatalogGame) => {
    setChoices((now) => [...now.filter((c) => c.igdbId !== g.igdbId), fromCatalog(g)]);
    if (g.igdbId !== game.igdbId && !ownedElsewhere(g.igdbId)) setPicked(g.igdbId);
  };

  const confirm = async () => {
    if (!choice) return;
    setSaving(true);
    let full = choice.full;
    if (!full) {
      const body = (await fetch(`/api/catalogo?id=${choice.igdbId}`)
        .then((r) => r.json())
        .catch(() => null)) as CatalogResponse | null;
      full = body?.ok ? body.results[0] : undefined;
    }
    setSaving(false);
    if (!full) return toast.error("No se pudo consultar el catálogo. Prueba otra vez en un momento.");
    const undo = actions.changeVersion(game.id, versionChange(game, full, newCover ? cover : "mine", library.extras));
    toast(`Ahora es «${full.title}». Tus copias, partidas y horas siguen ahí.`, { action: { label: "Deshacer", onClick: undo } });
    onClose();
  };

  const meta = (c: VersionHint) => [c.releaseDate?.slice(0, 4), c.gameType ? gameTypeLabel(c.gameType) : null].filter(Boolean).join(" · ");

  return (
    <Dialog
      open
      onClose={onClose}
      title="Cambiar de versión"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-ink" disabled={!choice || saving} onClick={confirm}>
            {saving ? "Cambiando…" : "Cambiar a esta versión"}
          </button>
        </>
      }
    >
      <div className={styles.body}>
        <p className={styles.lead}>¿Qué versión de «{game.title}» es la tuya? Lo que has apuntado se queda.</p>
        {status === "loading" && (
          <p className={styles.note} role="status">
            Mirando sus versiones en IGDB…
          </p>
        )}
        {status === "error" && <p className={styles.note}>No se pudieron traer sus versiones de IGDB. Puedes buscarla abajo.</p>}
        {list.length > 0 && (
          <fieldset className={styles.choices}>
            <legend className="sr-only">Versiones</legend>
            {list.map((c) => {
              const isCurrent = c.igdbId === game.igdbId;
              const taken = !isCurrent && ownedElsewhere(c.igdbId);
              return (
                <label key={c.igdbId} className={styles.choice} data-disabled={isCurrent || taken || undefined}>
                  <input type="radio" name={name} value={c.igdbId} checked={picked === c.igdbId} disabled={isCurrent || taken} onChange={() => setPicked(c.igdbId)} />
                  <Cover src={c.coverUrl} title={c.title} className={styles.thumb} sizes="44px" />
                  <span className={styles.text}>
                    <span className={styles.title}>{c.title}</span>
                    {meta(c) && <span className={styles.meta}>{meta(c)}</span>}
                  </span>
                  {isCurrent && <span className={styles.now}>la de ahora</span>}
                  {taken && <span className={styles.meta}>ya la tienes</span>}
                </label>
              );
            })}
          </fieldset>
        )}
        <div className="field">
          <label htmlFor="version-search">¿Otra? Búscala en el catálogo</label>
          <TitleWithCatalog id="version-search" value={search} onChange={setSearch} onPick={add} />
        </div>
        {choice && (
          <>
            <div className={styles.summary}>
              <div>
                <h3>Cambia</h3>
                <ul>
                  <li>El título: «{choice.title}»</li>
                  <li>El año y el tipo</li>
                  <li>Su enlace con IGDB (saga y ficha)</li>
                </ul>
              </div>
              <div>
                <h3>Se queda</h3>
                <ul>
                  <li>Tus copias</li>
                  <li>Estado, partidas y horas</li>
                  <li>Diario, nota y favorito</li>
                </ul>
              </div>
            </div>
            {newCover && (
              <fieldset className={styles.covers}>
                <legend>Carátula</legend>
                <label className={styles.coverChoice}>
                  <input type="radio" name={`${name}-cover`} checked={cover === "mine"} onChange={() => setCover("mine")} />
                  La tuya
                </label>
                <label className={styles.coverChoice}>
                  <input type="radio" name={`${name}-cover`} checked={cover === "new"} onChange={() => setCover("new")} />
                  La de la nueva versión
                </label>
              </fieldset>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
