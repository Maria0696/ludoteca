"use client";

import { Package } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { PlatformField } from "@/components/game/PlatformField";
import { Cover } from "@/components/ui/Cover";
import { Dialog } from "@/components/ui/Dialog";
import type { CatalogGame, CollectionsResponse, GameCollection } from "@/lib/catalog";
import { FORMAT_LABEL, FORMATS, type Format, type NewGameInput } from "@/lib/model";
import { useLibrary } from "@/lib/store";
import styles from "./in-collection.module.css";

/** Un juego del catálogo, como juego nuevo de tu biblioteca (pendiente). */
const newGame = (c: CatalogGame): NewGameInput => ({
  title: c.title,
  status: "pendiente",
  igdbId: c.igdbId,
  coverUrl: c.coverUrl,
  backdropUrl: c.backdropUrl,
  genres: c.genres,
  modes: c.modes,
  moods: c.moods,
  lengthHours: c.lengthHours,
  criticRating: c.criticRating,
  summary: c.summary,
  developer: c.developer,
  franchise: c.franchise,
  saga: c.saga,
  gameType: c.gameType,
  baseGame: c.baseGame,
  platforms: c.platforms,
  releaseDate: c.releaseDate,
  ageRating: c.ageRating,
});

const yearOf = (g: CatalogGame) => g.releaseDate?.slice(0, 4);

/**
 * «Lo tengo en una colección»: un juego de la saga que no tienes viene en un recopilatorio que sí tienes. Eliges en cuál
 * (si viene en varios), la plataforma y el formato, y qué otros juegos suyos marcar también; cada uno entra en tu
 * biblioteca con su copia «En un pack con» la colección, y en la saga pasa a ser tuyo.
 */
export function InCollectionDialog({ igdbId, title, collections, onClose }: { igdbId: number; title: string; collections: GameCollection[]; onClose: () => void }) {
  const { library, actions } = useLibrary();
  const [picked, setPicked] = useState(collections[0]?.collection.igdbId ?? null);
  const [platform, setPlatform] = useState("");
  const [format, setFormat] = useState<Format>("fisico");
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const name = useId();

  const owned = new Set(library.games.flatMap((g) => (g.igdbId != null ? [g.igdbId] : [])));
  const chosen = collections.find((c) => c.collection.igdbId === picked) ?? collections[0];
  const toAdd = chosen ? chosen.games.filter((g) => !owned.has(g.igdbId) && (g.igdbId === igdbId || !skipped.has(g.igdbId))) : [];
  const platformError = submitted && !platform.trim() ? "Elige la plataforma de tu colección." : null;

  const toggle = (id: number) =>
    setSkipped((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const confirm = () => {
    setSubmitted(true);
    if (!chosen || !platform.trim() || !toAdd.length) return;
    const undo = actions.addGames(
      toAdd.map((g) => ({
        game: newGame(g),
        copy: { platform: platform.trim(), format, priceKind: "pack", bundleWith: chosen.collection.title },
      })),
    );
    const n = toAdd.length;
    toast(n === 1 ? `«${toAdd[0].title}» añadido a tu biblioteca` : `${n} juegos añadidos a tu biblioteca`, {
      description: `En un pack con «${chosen.collection.title}».`,
      action: { label: "Deshacer", onClick: undo },
    });
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Lo tengo en una colección"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-ink" disabled={!toAdd.length} onClick={confirm}>
            {toAdd.length === 1 ? "Marcar 1 juego" : `Marcar ${toAdd.length} juegos`}
          </button>
        </>
      }
    >
      <div className={styles.body}>
        <p className={styles.lead}>
          «{title}» viene en {collections.length === 1 ? "esta colección" : "estas colecciones"}.
          {collections.length > 1 ? " ¿En cuál lo tienes?" : ""}
        </p>
        {collections.length > 1 ? (
          <fieldset className={styles.choices}>
            <legend className="sr-only">Colecciones</legend>
            {collections.map(({ collection: c }) => (
              <label key={c.igdbId} className={styles.choice}>
                <input type="radio" name={name} checked={picked === c.igdbId} onChange={() => setPicked(c.igdbId)} />
                <Cover src={c.coverUrl} title={c.title} className={styles.thumb} sizes="44px" />
                <span className={styles.text}>
                  <span className={styles.title}>{c.title}</span>
                  <span className={styles.meta}>{[yearOf(c), c.platforms?.join(", ")].filter(Boolean).join(" · ")}</span>
                </span>
              </label>
            ))}
          </fieldset>
        ) : (
          chosen && (
            <div className={styles.choice}>
              <Cover src={chosen.collection.coverUrl} title={chosen.collection.title} className={styles.thumb} sizes="44px" />
              <span className={styles.text}>
                <span className={styles.title}>{chosen.collection.title}</span>
                <span className={styles.meta}>{[yearOf(chosen.collection), chosen.collection.platforms?.join(", ")].filter(Boolean).join(" · ")}</span>
              </span>
            </div>
          )
        )}

        <div className={styles.copy}>
          <div className="field">
            <label htmlFor="coleccion-plataforma">Plataforma</label>
            <PlatformField
              id="coleccion-plataforma"
              value={platform}
              onChange={setPlatform}
              invalid={!!platformError}
              describedBy={platformError ? "coleccion-plataforma-error" : undefined}
            />
            {platformError && (
              <p id="coleccion-plataforma-error" className="error">
                {platformError}
              </p>
            )}
          </div>
          <div className="field">
            <span id="coleccion-formato" className="label">
              Formato
            </span>
            <div className={styles.formats} role="radiogroup" aria-labelledby="coleccion-formato">
              {FORMATS.map((f) => (
                <button key={f} type="button" className="chip" role="radio" aria-checked={format === f} onClick={() => setFormat(f)}>
                  {FORMAT_LABEL[f]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {chosen && (
          <fieldset className={styles.games}>
            <legend>Juegos que trae</legend>
            {chosen.games.map((g) => {
              const have = owned.has(g.igdbId);
              const self = g.igdbId === igdbId;
              return (
                <label key={g.igdbId} className={styles.game} data-disabled={have || self || undefined}>
                  <input type="checkbox" checked={!have && (self || !skipped.has(g.igdbId))} disabled={have || self} onChange={() => toggle(g.igdbId)} />
                  <span>
                    {g.title}
                    {yearOf(g) && <span className={styles.meta}> ({yearOf(g)})</span>}
                    {have && <span className={styles.meta}> · ya lo tienes</span>}
                  </span>
                </label>
              );
            })}
          </fieldset>
        )}
        <p className={styles.note}>Cada juego entra en tu biblioteca como Pendiente, con su copia «En un pack con» la colección.</p>
      </div>
    </Dialog>
  );
}

/** Las colecciones de cada juego, ya preguntadas (mientras la página está abierta). */
const asked = new Map<number, Promise<GameCollection[]>>();
function collectionsOf(igdbId: number): Promise<GameCollection[]> {
  let found = asked.get(igdbId);
  if (!found) {
    found = fetch(`/api/catalogo/colecciones?id=${igdbId}`)
      .then((r) => r.json() as Promise<CollectionsResponse>)
      .then((body) => (body.ok ? body.collections : []))
      .catch(() => []);
    asked.set(igdbId, found);
    // Si falla, se vuelve a preguntar la próxima vez.
    void found.then((list) => {
      if (!list.length) asked.delete(igdbId);
    });
  }
  return found;
}

/** «Lo tengo en una colección», en el «⋯» de un juego de la saga que no tienes: solo si IGDB sabe que viene en alguna. */
export function InCollectionButton({ igdbId, title, onOpen }: { igdbId: number; title: string; onOpen: (collections: GameCollection[]) => void }) {
  const [collections, setCollections] = useState<GameCollection[]>([]);
  useEffect(() => {
    let live = true;
    void collectionsOf(igdbId).then((list) => {
      if (live) setCollections(list);
    });
    return () => {
      live = false;
    };
  }, [igdbId]);
  if (!collections.length) return null;
  return (
    <button type="button" className="btn btn-sm" aria-haspopup="dialog" aria-label={`«${title}»: lo tengo en una colección`} onClick={() => onOpen(collections)}>
      <Package aria-hidden />
      Lo tengo en una colección
    </button>
  );
}
