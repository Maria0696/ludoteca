"use client";

import { Package } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { PlatformField } from "@/components/game/PlatformField";
import { Cover } from "@/components/ui/Cover";
import { Dialog } from "@/components/ui/Dialog";
import type { CatalogGame, CatalogResponse, CollectionsResponse, GameCollection } from "@/lib/catalog";
import { FORMAT_LABEL, FORMATS, type Format, type NewGameInput, type SagaExtra } from "@/lib/model";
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

const yearOf = (g: { releaseDate?: string | null }) => g.releaseDate?.slice(0, 4);

/** Un juego de la saga que no tienes, como juego nuevo de tu biblioteca, si no se pudo traer su ficha de IGDB. */
const fromExtra = (x: SagaExtra): NewGameInput => ({
  title: x.title,
  status: "pendiente",
  igdbId: x.igdbId ?? null,
  coverUrl: x.coverUrl ?? null,
  releaseDate: x.releaseDate ?? null,
  gameType: x.gameType ?? null,
  platforms: x.platforms ?? null,
  saga: x.saga,
});

/** De dónde viene: una de las colecciones de IGDB o, a mano, otro juego tuyo. */
type Source = number | "juego";

/**
 * «Lo tengo en una colección»: un juego de la saga que no tienes viene en un recopilatorio que sí tienes. Eliges en cuál
 * (si IGDB conoce alguna), la plataforma y el formato, y qué otros juegos suyos marcar también; cada uno entra en tu
 * biblioteca con su copia «En un pack con» la colección, y en la saga pasa a ser tuyo. Si IGDB no lo sabe (Left Behind
 * dentro de The Last of Us Remastered), se elige a mano con qué juego tuyo viene.
 */
export function InCollectionDialog({ extra, collections, onClose }: { extra: SagaExtra; collections: GameCollection[]; onClose: () => void }) {
  const { library, actions } = useLibrary();
  const [source, setSource] = useState<Source>(collections[0]?.collection.igdbId ?? "juego");
  const [hostId, setHostId] = useState("");
  const [platform, setPlatform] = useState("");
  const [format, setFormat] = useState<Format>("fisico");
  // Los packs (trajes, mapas de desafío…) salen desmarcados: los juegos y los DLC con historia, marcados.
  const [skipped, setSkipped] = useState<Set<number>>(
    () => new Set(collections.flatMap((c) => c.games.filter((g) => g.gameType === "pack" && g.igdbId !== extra.igdbId).map((g) => g.igdbId))),
  );
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const name = useId();
  const igdbId = extra.igdbId ?? null;

  const owned = new Set(library.games.flatMap((g) => (g.igdbId != null ? [g.igdbId] : [])));
  const chosen = source === "juego" ? null : (collections.find((c) => c.collection.igdbId === source) ?? null);
  const host = source === "juego" ? library.games.find((g) => g.id === hostId) : undefined;
  // Tus juegos para elegir: primero los de esta saga.
  const sameSaga = library.games.filter((g) => g.saga?.trim() === extra.saga).sort((a, b) => a.title.localeCompare(b.title, "es"));
  const others = library.games.filter((g) => g.saga?.trim() !== extra.saga).sort((a, b) => a.title.localeCompare(b.title, "es"));

  const toAdd: CatalogGame[] = chosen ? chosen.games.filter((g) => !owned.has(g.igdbId) && (g.igdbId === igdbId || !skipped.has(g.igdbId))) : [];
  const count = source === "juego" ? 1 : toAdd.length;
  const packName = chosen?.collection.title ?? host?.title ?? "";
  const hostError = submitted && source === "juego" && !host ? "Elige con qué juego tuyo viene." : null;
  const platformError = submitted && !platform.trim() ? "Elige la plataforma de tu colección." : null;

  const toggle = (id: number) =>
    setSkipped((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Al elegir con qué juego viene, su plataforma y su formato son los de tu copia.
  const pickHost = (id: string) => {
    setHostId(id);
    const copy = library.copies.find((c) => c.gameId === id);
    if (copy) {
      setPlatform(copy.platform);
      setFormat(copy.format);
    }
  };

  const confirm = async () => {
    setSubmitted(true);
    if (!platform.trim() || !count || (source === "juego" && !host)) return;
    const copy = { platform: platform.trim(), format, priceKind: "pack" as const, bundleWith: packName };
    let games: NewGameInput[] = toAdd.map(newGame);
    if (source === "juego") {
      // Su ficha de IGDB, para que llegue con todo; si no se puede, con lo que ya se sabe de la saga.
      setSaving(true);
      const body = igdbId == null ? null : ((await fetch(`/api/catalogo?id=${igdbId}`).then((r) => r.json()).catch(() => null)) as CatalogResponse | null);
      setSaving(false);
      const full = body?.ok ? body.results.find((g) => g.igdbId === igdbId) : undefined;
      games = [full ? newGame(full) : fromExtra(extra)];
    }
    const undo = actions.addGames(games.map((game) => ({ game, copy })));
    toast(games.length === 1 ? `«${games[0].title}» añadido a tu biblioteca` : `${games.length} juegos añadidos a tu biblioteca`, {
      description: `En un pack con «${packName}».`,
      action: { label: "Deshacer", onClick: undo },
    });
    onClose();
  };

  const collectionText = (c: CatalogGame) => (
    <span className={styles.text}>
      <span className={styles.title}>{c.title}</span>
      <span className={styles.meta}>{[yearOf(c), c.platforms?.join(", ")].filter(Boolean).join(" · ")}</span>
    </span>
  );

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
          <button type="button" className="btn btn-ink" disabled={!count || saving} onClick={confirm}>
            {saving ? "Añadiendo…" : count === 1 ? "Marcar 1 juego" : `Marcar ${count} juegos`}
          </button>
        </>
      }
    >
      <div className={styles.body}>
        <p className={styles.lead}>
          {collections.length
            ? `«${extra.title}» viene en ${collections.length === 1 ? "esta colección" : "estas colecciones"}. ¿En cuál lo tienes?`
            : `IGDB no sabe en qué colección viene «${extra.title}». ¿Con qué juego tuyo lo tienes?`}
        </p>
        {collections.length > 0 && (
          <fieldset className={styles.choices}>
            <legend className="sr-only">Colecciones</legend>
            {collections.map(({ collection: c }) => (
              <label key={c.igdbId} className={styles.choice}>
                <input type="radio" name={name} checked={source === c.igdbId} onChange={() => setSource(c.igdbId)} />
                <Cover src={c.coverUrl} title={c.title} className={styles.thumb} sizes="44px" />
                {collectionText(c)}
              </label>
            ))}
            <label className={`${styles.choice} ${styles.other}`}>
              <input type="radio" name={name} checked={source === "juego"} onChange={() => setSource("juego")} />
              <span className={styles.text}>
                <span className={styles.title}>Con otro juego que tengo</span>
                <span className={styles.meta}>Si viene dentro de un juego tuyo y IGDB no lo sabe</span>
              </span>
            </label>
          </fieldset>
        )}

        {source === "juego" && (
          <div className="field">
            <label htmlFor="coleccion-juego">Viene con</label>
            <select
              id="coleccion-juego"
              className="select"
              value={hostId}
              aria-invalid={!!hostError || undefined}
              aria-describedby={hostError ? "coleccion-juego-error" : undefined}
              onChange={(e) => pickHost(e.target.value)}
            >
              <option value="">Elige un juego tuyo</option>
              {sameSaga.length > 0 && (
                <optgroup label={`De ${extra.saga}`}>
                  {sameSaga.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </optgroup>
              )}
              {others.length > 0 && (
                <optgroup label={sameSaga.length ? "Otros juegos" : "Tus juegos"}>
                  {others.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {hostError && (
              <p id="coleccion-juego-error" className="error">
                {hostError}
              </p>
            )}
          </div>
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
        <p className={styles.note}>
          {source === "juego"
            ? `«${extra.title}» entra en tu biblioteca como Pendiente, con su copia «En un pack con» el juego que elijas.`
            : "Cada juego entra en tu biblioteca como Pendiente, con su copia «En un pack con» la colección."}
        </p>
      </div>
    </Dialog>
  );
}

/** Las colecciones de cada juego, ya preguntadas (mientras la página está abierta). */
const asked = new Map<number, Promise<GameCollection[]>>();
function collectionsOf(igdbId: number): Promise<GameCollection[]> {
  let found = asked.get(igdbId);
  if (!found) {
    // Si falla, se vuelve a preguntar la próxima vez; «ninguna» sí se recuerda.
    const forget = () => {
      asked.delete(igdbId);
      return [];
    };
    found = fetch(`/api/catalogo/colecciones?id=${igdbId}`)
      .then((r) => r.json() as Promise<CollectionsResponse>)
      .then((body) => (body.ok ? body.collections : forget()))
      .catch(forget);
    asked.set(igdbId, found);
  }
  return found;
}

/**
 * «Lo tengo en una colección», en el «⋯» de un juego de la saga que no tienes. Pregunta a IGDB en qué colecciones viene
 * al abrirse el «⋯», para tenerlo listo al pulsar; si no conoce ninguna, se elige a mano con qué juego tuyo viene.
 */
export function InCollectionButton({ igdbId, title, onOpen }: { igdbId: number; title: string; onOpen: (collections: GameCollection[]) => void }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void collectionsOf(igdbId);
  }, [igdbId]);
  return (
    <button
      type="button"
      className="btn btn-sm"
      aria-haspopup="dialog"
      aria-label={`«${title}»: lo tengo en una colección`}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const list = await collectionsOf(igdbId);
        setBusy(false);
        onOpen(list);
      }}
    >
      <Package aria-hidden />
      Lo tengo en una colección
    </button>
  );
}
