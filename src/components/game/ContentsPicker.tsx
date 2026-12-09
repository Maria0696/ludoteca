"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import type { CatalogGame, ContentSource, ContentsResponse } from "@/lib/catalog";
import { type ContentGroup, type ContentRow, contentEntries, contentRows, contentsAdded } from "@/lib/contents";
import type { Format, Game } from "@/lib/model";
import { useLibrary } from "@/lib/store";
import styles from "./loot.module.css";

export type FoundContents = Extract<ContentsResponse, { ok: true }>;

/** Lo que trae un juego, de IGDB; null si falla, no trae nada o se ha cancelado (`signal`). Nunca avisa de errores. */
export async function fetchContents(igdbId: number, signal?: AbortSignal): Promise<FoundContents | null> {
  try {
    const res = await fetch(`/api/catalogo/contenido?id=${igdbId}`, { signal });
    const data = (await res.json()) as ContentsResponse;
    return data.ok && data.items.length > 0 && !signal?.aborted ? data : null;
  } catch {
    return null;
  }
}

const GROUP_LABEL: Record<Exclude<ContentGroup, "packs">, string> = { juegos: "Juegos que trae", historias: "Historias y expansiones" };
const KIND: Partial<Record<NonNullable<CatalogGame["gameType"]>, string>> = { dlc: "DLC", expansion: "expansión", pack: "pack" };
const formatName = (format: Format) => (format === "fisico" ? "Físico" : "Digital");

/**
 * «¿Tienes también algo de esto?»: lo que trae el juego que acabas de añadir, para marcar. Lo marcado entra con la misma
 * plataforma y formato, dentro de su tarjeta; lo que está en tus deseos sale de ellos. «Deshacer», en el aviso.
 */
export function ContentsPicker({
  source,
  baseIgdbId,
  items,
  host,
  copy,
  toasterId,
  inSheet = false,
  onDone,
}: {
  source: ContentSource;
  baseIgdbId: number | null;
  items: CatalogGame[];
  host: Game;
  copy: { platform: string; format: Format };
  /** Dónde sale el aviso con «Deshacer», si el diálogo que la contiene sigue abierto (ver `AppToaster`). */
  toasterId?: string;
  /** Dentro de un diálogo normal (Deseos), no en el cofre: sin su panel y con sus colores. */
  inSheet?: boolean;
  /** Tras «Añadir N» o «No tengo ninguno». */
  onDone: () => void;
}) {
  const { library, actions } = useLibrary();
  const headId = useId();
  // Las filas se fijan al abrir: lo que añadas después no cambia la lista mientras la miras.
  const [rows] = useState(() => contentRows(source, items, host, library));
  const [marked, setMarked] = useState(() => new Set(rows.filter((r) => r.checked).map((r) => r.item.igdbId)));
  const [showPacks, setShowPacks] = useState(false);
  const chosen = rows.filter((r) => !r.owned && marked.has(r.item.igdbId));
  const place = `${copy.platform} · ${formatName(copy.format)}`;

  const toggle = (id: number) =>
    setMarked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const add = () => {
    const undo = actions.addGames(contentEntries(source, host, baseIgdbId, chosen, copy), {
      wishIds: chosen.flatMap((r) => (r.wish ? [r.wish.id] : [])),
    });
    toast(contentsAdded(chosen, host.title), { toasterId, action: { label: "Deshacer", onClick: undo } });
    onDone();
  };

  const item = (r: ContentRow) => {
    const kind = r.group !== "juegos" && r.item.gameType ? KIND[r.item.gameType] : undefined;
    return (
      <li key={r.item.igdbId} className={styles.pickRow} data-owned={r.owned || undefined}>
        {r.owned ? (
          <span className={styles.pickName}>{r.name}</span>
        ) : (
          <label className={styles.pickName}>
            <input type="checkbox" checked={marked.has(r.item.igdbId)} onChange={() => toggle(r.item.igdbId)} />
            <span>{r.name}</span>
          </label>
        )}
        {r.owned && <span className={styles.pickHave}>Ya lo tienes</span>}
        {!r.owned && r.wish && <span className={styles.pickWish}>En tus deseos</span>}
        {kind && <small className={styles.pickKind}>{kind}</small>}
      </li>
    );
  };

  const group = (g: ContentGroup, label: string) => {
    const list = rows.filter((r) => r.group === g);
    if (!list.length) return null;
    const id = `${headId}-${g}`;
    return (
      <div role="group" aria-labelledby={id} className={styles.pickGroup}>
        <h3 id={id}>{label}</h3>
        <ul>{list.map(item)}</ul>
      </div>
    );
  };

  const packs = rows.filter((r) => r.group === "packs").length;

  return (
    <section className={`${styles.form} ${styles.picker}${inSheet ? ` ${styles.pickerSheet}` : ""}`} aria-labelledby={headId}>
      <div className={styles.head}>
        <h2 id={headId}>¿Tienes también algo de esto?</h2>
      </div>
      <p className={styles.pickSub}>
        {source === "coleccion"
          ? `Los juegos que trae, según IGDB. Entran en ${place}, dentro de la colección.`
          : `Su contenido descargable, según IGDB. Marca lo que tengas: entra en ${place}, dentro de su juego.`}
      </p>
      {group("juegos", GROUP_LABEL.juegos)}
      {group("historias", GROUP_LABEL.historias)}
      {packs > 0 &&
        (showPacks ? (
          group("packs", packs === 1 ? "Pack (trajes, mapas)" : "Packs (trajes, mapas)")
        ) : (
          <button type="button" className={styles.pickMore} onClick={() => setShowPacks(true)}>
            ▸ {packs} {packs === 1 ? "pack más" : "packs más"} (trajes, mapas)
          </button>
        ))}
      <div className={styles.pickActions}>
        <button type="button" className={styles.go} disabled={chosen.length === 0} onClick={add}>
          Añadir {chosen.length}
        </button>
        <button type="button" className={`${styles.go} ${styles.goAlt}`} onClick={onDone}>
          No tengo ninguno
        </button>
      </div>
    </section>
  );
}
