"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/Dialog";
import { formatMoney } from "@/lib/format";
import type { WishItem } from "@/lib/model";
import { chooseEshop, eshopOptions, restoreLinks, steamOptions } from "@/lib/price-sync";
import { eshopKindLabel, rankEshop, rankEshopOptions } from "@/lib/price-watch";
import { useLibrary } from "@/lib/store";
import styles from "./store-chooser.module.css";

/** Una opción para elegir: su nombre y, debajo, lo que la distingue (consola, precio). */
type Option = { key: string; title: string; meta: string; choose: () => Promise<void> };

/** Si ya había uno elegido: cuál es (su clave entre las opciones) y cómo volver a él si se cambia. */
type Current = { key: string; undo: () => void };

const price = (amount: number | null) => (amount != null ? formatMoney(amount) : "sin precio");

/**
 * Elegir con qué producto de una tienda se enlaza algo (un deseo, un juego), cuando no hay uno solo con su título
 * (ediciones, paquetes, bandas sonoras…): cada opción con su precio de ahora, para distinguirlas.
 */
function StoreChooser({
  title,
  store,
  note,
  empty,
  done,
  load,
  current,
  onClose,
}: {
  title: string;
  store: string;
  note: string;
  empty: string;
  /** El aviso al elegir. */
  done: string;
  load: (query: string) => Promise<Option[]>;
  current?: Current | null;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(title);
  const [options, setOptions] = useState<Option[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Se busca al abrir y al pulsar «Buscar», no a cada letra. Si se busca otra vez antes de que llegue la respuesta, la
  // anterior se descarta.
  const [search, setSearch] = useState(0);
  useEffect(() => {
    let alive = true;
    load(query.trim())
      .then((list) => {
        if (!alive) return;
        setError(null);
        setOptions(list);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : `${store} no responde ahora.`));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setOptions(null);
    setSearch((n) => n + 1);
  };

  const choose = (option: Option) => {
    onClose();
    // El de ahora: no cambia nada.
    if (option.key === current?.key) return;
    const undo = current ? { action: { label: "Deshacer", onClick: current.undo } } : undefined;
    void option.choose().then(
      () => toast(done, undo),
      () => toast.error(`Enlazado, pero ${store} no ha respondido: se mirará la próxima vez.`, undo),
    );
  };

  return (
    <Dialog open onClose={onClose} title={`${current ? "Cambiar" : "Elegir"} «${title}» en ${store}`}>
      <p className={styles.chooserNote}>
        {current ? `Elige otro (o busca con otras palabras). Los precios de ${store} que se apuntaron con el de ahora se borran, porque eran de otro producto.` : note}
      </p>
      <form className={styles.chooserSearch} onSubmit={submit} role="search">
        <input
          type="search"
          className="input"
          aria-label={`Buscar en ${store}`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={200}
        />
        <button type="submit" className="btn">
          Buscar
        </button>
      </form>
      {error ? (
        <p role="alert">{error}</p>
      ) : options === null ? (
        <p aria-live="polite">Buscando en {store}…</p>
      ) : options.length === 0 ? (
        <p>{empty}</p>
      ) : (
        <ul className={styles.chooser}>
          {options.map((o) => (
            <li key={o.key}>
              <button type="button" className={styles.option} aria-current={o.key === current?.key || undefined} onClick={() => choose(o)}>
                <span className={styles.optionTitle}>{o.title}</span>
                <span className={`${styles.optionMeta} num`}>
                  {o.meta}
                  {o.key === current?.key && <span className={styles.optionNow}> · el que se vigila ahora</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

/** En el eShop, cuando hay varias opciones con el mismo nombre: cada una con su consola, qué es (juego, mejora, lote) y su precio. */
export function EshopChooser({ wish, onClose }: { wish: WishItem; onClose: () => void }) {
  const { actions } = useLibrary();
  const current = wish.eshopNsuid ? { key: wish.eshopNsuid, undo: () => restoreLinks(wish, actions.updateWish) } : null;
  const load = async (query: string) =>
    rankEshopOptions(query, await eshopOptions({ ...wish, title: query })).map((o) => ({
      key: o.nsuid,
      title: o.title,
      meta: `${o.platform} · ${eshopKindLabel(o)} · ${price(o.amount)}`,
      choose: () => chooseEshop(wish, o.nsuid, actions.updateWish),
    }));
  return (
    <StoreChooser
      title={wish.title}
      store="el eShop"
      done={`«${wish.title}» se vigila en el eShop`}
      note="Hay varias opciones con ese nombre. Elige la que quieres (o busca con otras palabras): se vigilará su precio."
      empty="El eShop no encuentra este juego. Prueba con otras palabras, o comprueba la consola del deseo."
      load={load}
      current={current}
      onClose={onClose}
    />
  );
}

/**
 * En Steam, para un deseo o un juego de PC que no se ha podido enlazar solo: los juegos que encuentra con ese título,
 * con su precio. `choose` enlaza el elegido (y mira su precio o sus logros).
 */
export function SteamChooser({
  title,
  done,
  choose,
  current,
  onClose,
}: {
  title: string;
  done: string;
  choose: (appId: number) => Promise<void>;
  /** El juego de Steam ya elegido, si se está cambiando, y cómo volver a él. */
  current?: { appId: number; undo: () => void } | null;
  onClose: () => void;
}) {
  const load = async (query: string) =>
    rankEshop(query, await steamOptions(query)).map((o) => ({
      key: String(o.appId),
      title: o.title,
      meta: price(o.amount),
      choose: () => choose(o.appId),
    }));
  return (
    <StoreChooser
      title={title}
      store="Steam"
      note="No hay un único juego con ese título en Steam. Elige el que quieres (o busca con otras palabras)."
      empty="Steam no encuentra este título. Prueba con otras palabras."
      done={done}
      load={load}
      current={current ? { key: String(current.appId), undo: current.undo } : null}
      onClose={onClose}
    />
  );
}
