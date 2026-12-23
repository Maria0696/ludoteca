"use client";

import { Ellipsis, History, ListChecks, ListPlus, PackageCheck, Pencil, Plus, RefreshCw, Search, SlidersHorizontal, Store, Tag, Trash2 } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, type MouseEvent, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { GameSheetDialog, type SheetGame } from "@/components/game/GameSheetDialog";
import { ShiftBefore, ShiftChip } from "@/components/game/LaunchShift";
import { Cover } from "@/components/ui/Cover";
import { Dialog } from "@/components/ui/Dialog";
import { formatDate, formatMoney } from "@/lib/format";
import { daysSinceLaunch, isUpcoming, launchLabel, launchSortKey, launchTile, recentShift } from "@/lib/launch";
import { type PriceRecord, type Priority, type WishItem, PRIORITIES, PRIORITY_LABEL, normalizeTitle, todayIso } from "@/lib/model";
import { type SyncResult, chooseSteam, restoreLinks, syncPrices, useItadLows, useLastPriceCheck, usePendingEshop } from "@/lib/price-sync";
import { ESHOP, atHistoryLow, checkedLabel, currentOffer, historyLow, priceGauge, storeIn, storePrices, untilLabel, visiblePrices } from "@/lib/price-watch";
import { useLibrary } from "@/lib/store";
import { PLATFORM_STORES, sameStore, storeLink, storeWhere, storesToLook } from "@/lib/store-links";
import { groupWishes, platformList } from "@/lib/wish-groups";
import { findSameTitle } from "@/lib/filters";
import { EshopChooser, SteamChooser } from "@/components/ui/StoreChooser";
import { OfferAlertsBell, OfferAlertsRow } from "./OfferAlertsBell";
import { AddPlatformDialog, ConvertDialog, PriceDialog, PriceHistoryDialog, StoresDialog, WishEditor } from "./WishDialogs";
import { MissingDialog, missingLabel, useMissingPlatforms } from "./CompletePlatforms";
import styles from "./wishlist.module.css";

type Sort = "prioridad" | "anadido" | "titulo" | "objetivo" | "descuento";
// Por defecto, en orden alfabético: la primera opción.
const SORT_LABEL: Record<Sort, string> = {
  titulo: "Título (A–Z)",
  prioridad: "Prioridad",
  anadido: "Añadidos recientemente",
  objetivo: "Más cerca del objetivo",
  descuento: "Mayor descuento",
};
/** Los atajos de precio sobre la lista de «A la venta»: todos, o solo los que están en oferta, en tu objetivo o en su mínimo. */
type Lens = "todos" | "oferta" | "objetivo" | "minimo";
const LENS_LABEL: Record<Lens, string> = { todos: "Todos", oferta: "En oferta", objetivo: "En tu objetivo", minimo: "En su mínimo" };
const LENS_EMPTY: Record<Exclude<Lens, "todos">, string> = {
  oferta: "Ningún deseo está en oferta ahora mismo.",
  objetivo: "Ningún deseo ha bajado a tu precio objetivo.",
  minimo: "Ningún deseo está en su precio más bajo.",
};
const PRIORITY_RANK: Record<Priority, number> = { alta: 0, media: 1, baja: 2 };
/** Las dos pestañas, si hay deseos que aún no han salido: los que ya se venden y los que no. */
type Tab = "venta" | "proximamente";
const TAB_LABEL: Record<Tab, string> = { venta: "A la venta", proximamente: "Próximamente" };
/** En las casillas para ir a mirar, el nombre corto de las tiendas largas. */
const SHORT_STORE: Record<string, string> = { "PlayStation Store": "PS Store" };

/** «2 ocultas»: las tiendas apagadas de un deseo, cada una una vez aunque se guarde con dos nombres («PS Store» y «PlayStation Store»). */
function hiddenLabel(w: WishItem): string | null {
  const n = (w.hiddenStores ?? []).filter((h, i, all) => all.findIndex((x) => sameStore(x, h)) === i).length;
  return n ? `${n} ${n === 1 ? "oculta" : "ocultas"}` : null;
}

/** Lo que ha hecho «Buscar en las tiendas», en una frase. */
function syncSummary(r: SyncResult): string {
  const parts = [
    r.linkedEshop && `${r.linkedEshop} ${r.linkedEshop === 1 ? "deseo enlazado" : "deseos enlazados"} con el eShop`,
    r.linkedSteam && `${r.linkedSteam} con Steam`,
    r.updated && `${r.updated} ${r.updated === 1 ? "precio nuevo" : "precios nuevos"}`,
  ].filter(Boolean);
  const list = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} y ${items.at(-1)}` : items[0]);
  const done = parts.length ? `${parts.join(" · ")}.` : "Precios al día.";
  // Cuáles quedan por elegir, para encontrarlos: el botón está en el «⋯» de cada uno.
  const pending = r.pendingTitles.length ? ` Por elegir en el eShop (en su «⋯»): ${list(r.pendingTitles.map((t) => `«${t}»`))}.` : "";
  const failed = r.failed.length ? ` ${list(r.failed).replace(/^./, (c) => c.toUpperCase())} no ${r.failed.length > 1 ? "han" : "ha"} respondido: se volverá a intentar.` : "";
  const said = `${done}${pending}${failed}`;
  // Sin la clave de IsThereAnyDeal, Epic, Ubisoft y EA no se miran: que se sepa, en vez de callarlo.
  return r.itadOff ? `${said} Epic, Ubisoft y EA no se han mirado: falta la clave de IsThereAnyDeal (ITAD_API_KEY) en Vercel.` : said;
}

/**
 * El precio que enseñar de un deseo: el de su oferta de ahora, si la hay (para que el precio y el descuento sean de la
 * misma tienda); si no, el más barato de los vistos el último día (Steam, Epic, Ubisoft y EA se miran a la vez).
 */
function shownPrice(w: WishItem, now: Date): PriceRecord | undefined {
  const offer = currentOffer(w, now);
  const latest = (list: PriceRecord[]) =>
    list.reduce<PriceRecord | undefined>((best, p) => (!best || p.date > best.date || (p.date === best.date && p.amount < best.amount) ? p : best), undefined);
  const prices = visiblePrices(w);
  return latest(offer ? prices.filter((p) => p.store === offer.store) : prices);
}

export function WishlistView() {
  const { library, actions } = useLibrary();
  const [q, setQ] = useState("");
  const [priorities, setPriorities] = useState<Priority[]>([]);
  const [platform, setPlatform] = useState("");
  const [sort, setSort] = useState<Sort>("titulo");
  const [lens, setLens] = useState<Lens>("todos");
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState<{ kind: "new" } | { kind: "edit" | "price" | "history" | "convert" | "eshop" | "steam" | "platform" | "stores"; wish: WishItem } | null>(null);
  const [syncing, setSyncing] = useState(false);
  // En el móvil, el menú de «⋯» abierto, por su id: el de una plataforma (Precio, Editar, Quitar) o el del juego.
  const [more, setMore] = useState<string | null>(null);
  // Las plataformas en las que salió cada juego y aún no deseas: una etiqueta junto a su título, que abre su cuadro.
  const missing = useMissingPlatforms();
  const [missingOf, setMissingOf] = useState<number | null>(null);
  // El juego (por su número de IGDB) cuya ficha está abierta.
  const [sheetOf, setSheetOf] = useState<number | null>(null);
  // El menú de «⋯» se cierra con Escape (y vuelve a «⋯») o tocando fuera de él.
  useEffect(() => {
    if (!more) return;
    // El «⋯» de una plataforma está dos veces (uno en el móvil, otro en el ordenador); vale el que se ve.
    const toggles = () => [...document.querySelectorAll<HTMLButtonElement>(`[aria-controls="${more}"]`)];
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      toggles()
        .find((b) => b.checkVisibility())
        ?.focus();
      setMore(null);
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (document.getElementById(more)?.contains(target) || toggles().some((b) => b.contains(target))) return;
      setMore(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [more]);
  const pendingEshop = usePendingEshop();
  const lastCheck = useLastPriceCheck();
  const itadLows = useItadLows();
  const now = new Date();
  const searchStores = () => {
    setSyncing(true);
    void syncPrices(library.wishlist, actions.updateWish, { force: true })
      .then((r) => toast(syncSummary(r)))
      .finally(() => setSyncing(false));
  };

  const platforms = useMemo(() => [...new Set(library.wishlist.map((w) => w.platform).filter(Boolean) as string[])].sort(), [library.wishlist]);

  // Los que aún no han salido van en su pestaña; sin ninguno, no hay pestañas.
  const today = todayIso();
  const counts = useMemo(() => {
    const upcoming = library.wishlist.filter((w) => isUpcoming(w.launch, today));
    return {
      venta: groupWishes(library.wishlist.filter((w) => !isUpcoming(w.launch, today))).length,
      proximamente: groupWishes(upcoming).length,
    };
  }, [library.wishlist, today]);
  const [tabChoice, setTab] = useState<Tab>("venta");
  const tab: Tab = counts.proximamente ? tabChoice : "venta";

  const { visible, lensCounts } = useMemo(() => {
    const n = normalizeTitle(q);
    const list = library.wishlist.filter(
      (w) =>
        isUpcoming(w.launch, today) === (tab === "proximamente") &&
        (!n || normalizeTitle(w.title).includes(n)) &&
        (!priorities.length || priorities.includes(w.priority)) &&
        (!platform || w.platform === platform),
    );
    // Los próximos, siempre del que sale antes al que no tiene fecha (y sin atajos de precio).
    if (tab === "proximamente")
      return { visible: list.sort((a, b) => launchSortKey(a.launch).localeCompare(launchSortKey(b.launch)) || a.title.localeCompare(b.title, "es")), lensCounts: null };
    const at = new Date();
    // Los atajos, sobre lo que dejan la búsqueda y los filtros: cada uno cuenta juegos (no plataformas), como la cabecera.
    const tests: Record<Exclude<Lens, "todos">, (w: WishItem) => boolean> = {
      oferta: (w) => currentOffer(w, at) != null,
      objetivo: (w) => {
        const p = shownPrice(w, at);
        return p != null && w.targetPrice != null && p.amount <= w.targetPrice;
      },
      minimo: (w) => atHistoryLow(w, historyLow(w, w.itadId ? itadLows[w.itadId] : null), at),
    };
    const lensCounts: Record<Lens, number> = {
      todos: groupWishes(list).length,
      oferta: groupWishes(list.filter(tests.oferta)).length,
      objetivo: groupWishes(list.filter(tests.objetivo)).length,
      minimo: groupWishes(list.filter(tests.minimo)).length,
    };
    const shown = lens === "todos" ? list : list.filter(tests[lens]);
    const gap = (w: WishItem) => {
      const p = shownPrice(w, at);
      return p && w.targetPrice != null ? p.amount - w.targetPrice : Number.POSITIVE_INFINITY;
    };
    const discount = (w: WishItem) => currentOffer(w, at)?.percent ?? 0;
    const sorted = shown.sort((a, b) => {
      if (sort === "titulo") return a.title.localeCompare(b.title, "es");
      if (sort === "anadido") return b.createdAt.localeCompare(a.createdAt);
      if (sort === "objetivo") return gap(a) - gap(b) || a.title.localeCompare(b.title, "es");
      if (sort === "descuento") return discount(b) - discount(a) || a.title.localeCompare(b.title, "es");
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.createdAt.localeCompare(a.createdAt);
    });
    return { visible: sorted, lensCounts };
  }, [library.wishlist, q, priorities, platform, sort, tab, today, lens, itadLows]);

  /**
   * El juego de la biblioteca que es este deseo (por IGDB o, si no, por el título) y en qué plataformas lo tienes: para
   * «Lo tienes en Switch», junto al título, cuando lo deseas en otra.
   */
  const ownedOf = (group: WishItem[], title: string) => {
    const ids = new Set(group.flatMap((w) => (w.igdbId != null ? [w.igdbId] : [])));
    const game = library.games.find((g) => g.igdbId != null && ids.has(g.igdbId)) ?? findSameTitle(library, title);
    if (!game) return null;
    const platforms = [...new Set(library.copies.filter((c) => c.gameId === game.id).map((c) => c.platform.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    return { game, platforms };
  };

  // Un juego deseado en varias plataformas, en una sola tarjeta: la cabecera cuenta juegos, no entradas.
  const groups = useMemo(() => groupWishes(visible), [visible]);
  // La ficha abierta: el juego con sus deseos y, de los que aún no han salido, cuándo sale en cada plataforma.
  const sheetGame = useMemo((): SheetGame | null => {
    const wishes = sheetOf == null ? [] : library.wishlist.filter((w) => w.igdbId === sheetOf);
    if (sheetOf == null || !wishes.length) return null;
    return {
      igdbId: sheetOf,
      title: [...wishes].sort((a, b) => a.title.length - b.title.length)[0].title,
      coverUrl: wishes.find((w) => w.coverUrl)?.coverUrl ?? null,
      launches: Object.fromEntries(wishes.flatMap((w) => (w.platform && w.launch && isUpcoming(w.launch, today) ? [[w.platform, w.launch]] : []))),
    };
  }, [sheetOf, library.wishlist, today]);
  const gameCount = useMemo(() => groupWishes(library.wishlist).length, [library.wishlist]);

  const filtered = q || priorities.length || platform;
  const activeFilters = priorities.length + (platform ? 1 : 0);
  const reset = () => {
    setQ("");
    setPriorities([]);
    setPlatform("");
  };

  /**
   * El precio de un deseo, como una tira: una casilla por tienda con su último precio, de la más barata a la más cara (la
   * más barata, en verde, si lo es de verdad), y en la de una oferta, hasta cuándo dura; al lado, el objetivo. Cada
   * casilla lleva a su tienda (ver `storeLink`), si la app la conoce. Detrás, una casilla de puntos por cada tienda de su
   * plataforma que aún no tiene precio (ver `storesToLook`), para ir a mirarlo. Las tiendas ocultas no salen: solo un
   * aviso de cuántas son, que abre «Tiendas». Sin nada de eso, el objetivo (o, en una fila de plataforma, «sin precio visto»).
   */
  const priceLine = (w: WishItem, always: boolean) => {
    const p = shownPrice(w, now);
    const stores = storePrices(w, now);
    const look = storesToLook(w, stores.map((s) => s.store));
    const lookCells = look.map((store) => (
      <a
        key={store}
        href={storeLink(store, w) ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        className={styles.look}
        data-look={store}
        aria-label={`Mirar el precio de ${w.title} ${storeWhere(store)}`}
      >
        <span className={styles.cellStore}>{SHORT_STORE[store] ?? store}</span>
        <span className={styles.lookText}>mirar</span>
      </a>
    ));
    if (p) {
      const diff = w.targetPrice != null ? p.amount - w.targetPrice : null;
      const best = stores.length > 1 && stores[0].amount < stores[1].amount ? stores[0].store : null;
      const low = historyLow(w, w.itadId ? itadLows[w.itadId] : null);
      const atLow = atHistoryLow(w, low, now);
      const gauge = priceGauge(w, low, now);
      return (
        <div className={styles.priceRow}>
          <div className={styles.stripBox}>
          <div className={styles.stripLine}>
          <p className={styles.strip}>
            {stores.map((s) => {
              const inside = (
                <>
                  <span className={styles.cellStore}>
                    {s.store}
                    {s.percent ? <span className={styles.cellOff}>−{s.percent} %</span> : null}
                  </span>{" "}
                  <span className={`${styles.amount} num`}>{formatMoney(s.amount)}</span>
                  {/* Hasta cuándo dura la oferta, en su casilla: así se ve de qué tienda es. */}
                  {s.until && <span className={styles.cellUntil}> {untilLabel(s.until, now)}</span>}
                </>
              );
              const href = storeLink(s.store, w);
              return href ? (
                <a
                  key={s.store}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${styles.cell} ${styles.cellLink}`}
                  data-store={s.store}
                  data-best={s.store === best || undefined}
                  aria-label={`${s.store}, ${formatMoney(s.amount)}${s.until ? `, oferta ${untilLabel(s.until, now)}` : ""}: ver ${w.title} en ${s.store}`}
                >
                  {inside}
                </a>
              ) : (
                <span key={s.store} className={styles.cell} data-store={s.store} data-best={s.store === best || undefined}>
                  {inside}
                </span>
              );
            })}
          </p>
          {lookCells}
          </div>
          {/* La barra del precio: de su mínimo (el histórico de IsThereAnyDeal o, en el eShop, el que ha visto la app) al normal. */}
          {low && gauge && (
            <div className={styles.gauge}>
              <span
                className={styles.gaugeBar}
                role="img"
                aria-label={`Precio de ahora, ${formatMoney(gauge.amount)}: entre el ${low.source === "itad" ? "mínimo histórico" : "mínimo visto"}, ${formatMoney(low.amount)} ${storeIn(low.store)} (${low.source === "itad" ? formatDate(low.date) : `desde ${formatDate(low.since)}`}), y el normal, ${formatMoney(gauge.regular)}`}
                style={{ "--pos": `${gauge.position * 100}%` } as CSSProperties}
              >
                <span className={styles.gaugeMark} />
              </span>
              <span className={styles.gaugeEnds}>
                <span className={atLow ? styles.good : undefined}>
                  {atLow ? (
                    "¡en su mínimo!"
                  ) : (
                    <>
                      {low.source === "itad" ? "mínimo" : "mín. visto"} <span className="num">{formatMoney(low.amount)}</span>
                    </>
                  )}
                </span>
                <span>
                  normal <span className="num">{formatMoney(gauge.regular)}</span>
                </span>
              </span>
            </div>
          )}
          </div>
          <p className={styles.priceMeta}>
            {diff != null && w.targetPrice != null && (
              <span>
                objetivo {formatMoney(w.targetPrice)} ·{" "}
                <span className={diff <= 0 ? styles.good : undefined}>{diff <= 0 ? "en tu objetivo" : `${formatMoney(diff)} por encima`}</span>
              </span>
            )}
            {/* La fecha de cada precio no va en la tarjeta: está en su registro, en «Editar». */}
          </p>
        </div>
      );
    }
    if (w.targetPrice == null && !always && !lookCells.length) return null;
    return (
      <div className={styles.priceRow}>
        {w.targetPrice != null && (
          <p className={`${styles.tag} ${styles.tagTarget}`}>
            <span className={`${styles.verdict} num`}>Objetivo {formatMoney(w.targetPrice)}</span>
          </p>
        )}
        {lookCells.length ? <div className={styles.stripLine}>{lookCells}</div> : <span className={styles.priceMeta}>sin precio visto</span>}
      </div>
    );
  };

  /**
   * Un deseo que aún no ha salido, en vez de su tira de precios: su hoja de calendario y, al lado, cuánto falta (o lo que
   * se sabe) y a cuánto se puede reservar, en una frase.
   */
  const launchBlock = (w: WishItem, launch: string) => {
    const { when, count, exact, soon } = launchLabel(launch, today);
    const tile = launchTile(launch);
    const shift = recentShift(w, today);
    const stores = storePrices(w, now);
    const cheapest = stores[0]?.amount ?? shownPrice(w, now)?.amount ?? null;
    const where = stores.filter((s) => s.amount === cheapest).map((s) => (s.store === ESHOP ? "el eShop" : s.store));
    const places = where.length > 1 ? `${where.slice(0, -1).join(", ")} y ${where.at(-1)}` : where[0];
    return (
      <div className={styles.launchRow}>
        <span className={styles.calendar} data-exact={exact || undefined} role="img" aria-label={when}>
          <span className={styles.calTop}>{tile.top}</span>
          <span className={styles.calMain}>{tile.main}</span>
          <span className={styles.calBottom}>{tile.bottom}</span>
        </span>
        <p className={styles.launchText}>
          <span className={styles.launchCount} data-exact={exact || undefined} data-soon={soon || undefined}>
            {count}
            {shift && (
              <>
                {" "}
                <ShiftChip kind={shift.kind} />
              </>
            )}
          </span>
          {shift && <ShiftBefore kind={shift.kind} before={shift.before} today={today} />}
          <span className={styles.launchBuy}>
            {cheapest != null ? (
              <>
                Reserva: <span className="num">{formatMoney(cheapest)}</span>
                {places ? ` en ${places}` : ""}
              </>
            ) : (
              "Aún no se puede reservar en tus tiendas"
            )}
            {w.targetPrice != null && (
              <>
                {" · objetivo "}
                <span className="num">{formatMoney(w.targetPrice)}</span>
              </>
            )}
          </span>
        </p>
      </div>
    );
  };

  /** En las pestañas, las flechas pasan de una a otra (y llevan el foco). */
  const moveTab = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const next: Tab = e.key === "Home" ? "venta" : e.key === "End" ? "proximamente" : tab === "venta" ? "proximamente" : "venta";
    setTab(next);
    document.getElementById(`pestana-${next}`)?.focus();
  };

  // Al elegir una opción, el menú de «⋯» se pliega.
  const closeOnChoice = (e: MouseEvent) => {
    if ((e.target as Element).closest("button")) setMore(null);
  };

  /** Las acciones calladas de un deseo; `name` lo nombra en las etiquetas (con su plataforma, si comparte tarjeta). */
  const buttons = (w: WishItem, name: string) => (
    <div
      id={`acciones-${w.id}`}
      className={more === `acciones-${w.id}` ? `${styles.secondary} ${styles.secondaryOpen}` : styles.secondary}
      onClick={closeOnChoice}
    >
      {/* «Elegir» si el eShop tiene varias opciones y falta escoger; «Cambiar» si ya está enlazado (y era otra edición…). */}
      {((pendingEshop.has(w.id) && !w.eshopNsuid) || (w.eshopNsuid && !w.demo)) && (
        <button type="button" className="btn btn-sm btn-quiet" onClick={() => setDialog({ kind: "eshop", wish: w })}>
          <ListChecks aria-hidden />
          {w.eshopNsuid ? "Cambiar en el eShop" : "Elegir en el eShop"}
        </button>
      )}
      {/* De PC: «Elegir» si no se ha enlazado solo con Steam (escrito a mano, o con un título que no está una sola vez);
          «Cambiar» si ya lo está, por si el juego enlazado no era el bueno. */}
      {w.platform === "PC" && !w.demo && (
        <button type="button" className="btn btn-sm btn-quiet" onClick={() => setDialog({ kind: "steam", wish: w })}>
          <ListChecks aria-hidden />
          {w.steamAppId == null ? "Elegir en Steam" : "Cambiar en Steam"}
        </button>
      )}
      <button type="button" className="btn btn-sm btn-quiet" onClick={() => setDialog({ kind: "price", wish: w })}>
        <Tag aria-hidden />
        Precio
      </button>
      {/* Los precios que se han ido viendo, con su fecha: aparte, para que «Editar» sea solo el juego. */}
      {w.prices.length > 0 && (
        <button type="button" className="btn btn-sm btn-quiet" aria-label={`Precios registrados de ${name}`} onClick={() => setDialog({ kind: "history", wish: w })}>
          <History aria-hidden />
          Precios registrados
        </button>
      )}
      {/* Las tiendas que salen en su tira: apagar las que no quieras, en este juego y plataforma. */}
      {(w.prices.length > 0 || PLATFORM_STORES[w.platform?.trim() ?? ""]) && (
        <button
          type="button"
          className="btn btn-sm btn-quiet"
          aria-label={`Tiendas de ${name}${hiddenLabel(w) ? ` (${hiddenLabel(w)})` : ""}`}
          onClick={() => setDialog({ kind: "stores", wish: w })}
        >
          <Store aria-hidden />
          Tiendas
          {/* Las ocultas no se ven en la tira: solo aquí se dice cuántas hay. */}
          {hiddenLabel(w) && <span className={styles.hiddenCount}>· {hiddenLabel(w)}</span>}
        </button>
      )}
      <button type="button" className="btn btn-sm btn-quiet" aria-label={`Editar ${name}`} onClick={() => setDialog({ kind: "edit", wish: w })}>
        <Pencil aria-hidden />
        Editar
      </button>
      <button type="button" className="btn btn-sm btn-quiet" aria-label={`Quitar ${name} de la lista`} onClick={() => actions.deleteWish(w.id)}>
        <Trash2 aria-hidden />
        Quitar
      </button>
    </div>
  );

  /** «+ Otra plataforma»: el mismo juego en otra plataforma, sin rellenarlo todo. Uno por tarjeta, al pie de sus plataformas. */
  const platformButton = (w: WishItem, title: string) => (
    <button
      type="button"
      className={`btn btn-sm btn-quiet ${styles.addPlatform}`}
      aria-label={`Añadir otra plataforma a «${title}»`}
      onClick={() => setDialog({ kind: "platform", wish: w })}
    >
      <Plus aria-hidden />
      Otra plataforma
    </button>
  );

  /** La acción principal, enmarcada y sola a la derecha. */
  /** El «⋯» de una plataforma: en el móvil, junto a su nombre; en el ordenador, a la derecha de «Ya lo tengo». */
  const moreButton = (w: WishItem, name: string, className: string) => (
    <button
      type="button"
      // Con tiendas ocultas, los tres puntos en oro: dentro, «Tiendas · 1 oculta».
      className={`btn btn-sm btn-quiet btn-icon ${className}${hiddenLabel(w) ? ` ${styles.moreHidden}` : ""}`}
      aria-label={`Más acciones de ${name}${hiddenLabel(w) ? ` (tiendas: ${hiddenLabel(w)})` : ""}`}
      aria-expanded={more === `acciones-${w.id}`}
      aria-controls={`acciones-${w.id}`}
      onClick={() => setMore((open) => (open === `acciones-${w.id}` ? null : `acciones-${w.id}`))}
    >
      <Ellipsis aria-hidden />
    </button>
  );

  const haveButton = (w: WishItem) => (
    <div className={styles.actions}>
      <button type="button" className="btn btn-sm" onClick={() => setDialog({ kind: "convert", wish: w })}>
        <PackageCheck aria-hidden />
        Ya lo tengo
      </button>
    </div>
  );

  // Prioridad, plataforma y orden: en la barra en el ordenador; en el móvil, en la hoja «Filtrar y ordenar», como en la biblioteca.
  const filterControls = (
    <>
      <div className={styles.chips} role="group" aria-label="Prioridad">
        {PRIORITIES.map((p) => (
          <button
            key={p}
            type="button"
            className="chip"
            aria-pressed={priorities.includes(p)}
            onClick={() => setPriorities((list) => (list.includes(p) ? list.filter((x) => x !== p) : [...list, p]))}
          >
            {PRIORITY_LABEL[p]}
          </button>
        ))}
      </div>
      {platforms.length > 0 && (
        <label className={styles.select}>
          <span className="sr-only">Plataforma</span>
          <select className="select" value={platform} onChange={(e) => setPlatform(e.target.value)}>
            <option value="">Todas las plataformas</option>
            {platforms.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
      )}
      {/* En «Próximamente», el orden es siempre por fecha de salida. */}
      {tab === "venta" && (
        <label className={styles.select}>
          <span className="sr-only">Ordenar</span>
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {(Object.keys(SORT_LABEL) as Sort[]).map((s) => (
              <option key={s} value={s}>
                {SORT_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className="screen-title">Lista de deseos</h1>
        <p className={`${styles.count} num`}>
          {gameCount} {gameCount === 1 ? "juego" : "juegos"}
        </p>
        <div className={styles.headActions}>
          {/* En el móvil, la campana espera en la hoja de Filtros. */}
          {library.wishlist.length > 0 && (
            <span className={styles.bellSlot}>
              <OfferAlertsBell />
            </span>
          )}
          <button type="button" className="btn btn-ink" aria-label="Añadir deseo" onClick={() => setDialog({ kind: "new" })}>
            <Plus aria-hidden />
            <span className={styles.addLong}>Añadir deseo</span>
            <span className={styles.addShort}>Deseo</span>
          </button>
        </div>
        {/* Cuándo se miraron los precios (la app lo hace sola cada 6 h) y, al lado, mirarlos ya. En el móvil, en la hoja. */}
        {library.wishlist.length > 0 && (
          <p className={styles.priceStatus} aria-live="polite">
            {syncing ? (
              "Mirando los precios en el eShop, Steam, Epic, Ubisoft y EA…"
            ) : (
              <>
                Precios del eShop, Steam, Epic, Ubisoft y EA:{" "}
                <span className={styles.nowrap}>
                  {checkedLabel(lastCheck, now)}
                  <button type="button" className={`btn btn-sm btn-quiet btn-icon ${styles.lookNow}`} aria-label="Mirar ahora" title="Mirar ahora" onClick={searchStores}>
                    <RefreshCw aria-hidden />
                  </button>
                </span>
              </>
            )}
          </p>
        )}
      </header>

      {library.wishlist.length === 0 ? (
        <div className="empty">
          <h2>Nada en la lista todavía</h2>
          <p>Apunta los juegos que quieres, aunque no los tengas: plataforma, prioridad y el precio al que lo comprarías.</p>
          <button type="button" className="btn btn-sticker" onClick={() => setDialog({ kind: "new" })}>
            Añadir el primer deseo
          </button>
        </div>
      ) : (
        <>
          <div className={styles.toolbar}>
            <label className={styles.search}>
              <Search aria-hidden />
              <span className="sr-only">Buscar en la lista de deseos</span>
              <input className="input" type="search" placeholder="Buscar por título" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <div className={styles.filtersInline}>{filterControls}</div>
            <button type="button" className={`btn ${styles.filterBtn}`} onClick={() => setSheet(true)}>
              <SlidersHorizontal aria-hidden />
              {activeFilters ? `Filtros · ${activeFilters}` : "Filtros"}
            </button>
            {filtered && (
              <button type="button" className="link-btn" onClick={reset}>
                Restablecer
              </button>
            )}
          </div>

          {counts.proximamente > 0 && (
            <div className={styles.tabs} role="tablist" aria-label="Lista de deseos" onKeyDown={moveTab}>
              {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  id={`pestana-${t}`}
                  aria-selected={tab === t}
                  aria-controls="lista-deseos"
                  tabIndex={tab === t ? 0 : -1}
                  className={styles.tab}
                  onClick={() => setTab(t)}
                >
                  {TAB_LABEL[t]} <span className="num">({counts[t]})</span>
                </button>
              ))}
            </div>
          )}

          {/* Los atajos de precio: uno a la vez, con cuántos juegos hay en cada uno; sin ninguno, apagado (salvo el elegido). */}
          {lensCounts && counts.venta > 0 && (
            <div className={styles.lenses} role="group" aria-label="Ver por precio">
              {(Object.keys(LENS_LABEL) as Lens[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  className="chip"
                  aria-pressed={lens === l}
                  disabled={l !== lens && l !== "todos" && lensCounts[l] === 0}
                  onClick={() => setLens(l)}
                >
                  {LENS_LABEL[l]} <small className="num">{lensCounts[l]}</small>
                </button>
              ))}
            </div>
          )}

          {visible.length === 0 ? (
            lensCounts && lens !== "todos" && !filtered ? (
              <div className="empty">
                <h2>{LENS_EMPTY[lens]}</h2>
                <button type="button" className="btn" onClick={() => setLens("todos")}>
                  Ver todos
                </button>
              </div>
            ) : (
              <div className="empty">
                <h2>Ningún deseo coincide</h2>
                <p>Prueba con otro título o quita algún filtro.</p>
              </div>
            )
          ) : (
            <section id="lista-deseos" className="window" aria-label="Deseos">
            <ul className={styles.list}>
              {groups.map((group) => {
                // Un juego, una tarjeta: el título una vez y, debajo, una fila por plataforma con su precio y sus botones.
                const title = [...group].sort((a, b) => a.title.length - b.title.length)[0].title;
                const rows = [...group].sort((a, b) => (a.platform ?? "").localeCompare(b.platform ?? "", "es"));
                const several = group.length > 1;
                const gameMenu = `juego-${group[0].id}`;
                // La prioridad, una vez junto al título si todas las plataformas la comparten; si no, en cada fila.
                const shared = group.every((w) => w.priority === group[0].priority) ? group[0].priority : null;
                // Recién salido (esta semana): «¡Sale hoy!» o «¡Ya ha salido!», junto al título.
                const since = group.flatMap((w) => daysSinceLaunch(w.launch, today) ?? []);
                const fresh = since.length ? Math.min(...since) : null;
                const owned = ownedOf(group, title);
                const igdbId = group.find((w) => w.igdbId != null)?.igdbId ?? null;
                const proposed = igdbId != null ? missingLabel(missing.byIgdb.get(igdbId)) : null;
                const ownedIn = owned?.platforms.length
                  ? owned.platforms.length > 1
                    ? `${owned.platforms.slice(0, -1).join(", ")} y ${owned.platforms.at(-1)}`
                    : owned.platforms[0]
                  : null;
                const platformRows = rows.map((w) => {
                  const meta = [shared ? null : `prioridad ${PRIORITY_LABEL[w.priority].toLowerCase()}`, w.demo ? "demostración" : null].filter(Boolean);
                  const name = several ? `${title} (${w.platform ?? "cualquier plataforma"})` : title;
                  const upcoming = w.launch && isUpcoming(w.launch, today) ? w.launch : null;
                  const row = (
                    <>
                      <p className={styles.platformCell}>
                        <span className={styles.platformName}>{w.platform ?? "Cualquier plataforma"}</span>
                        {meta.length > 0 && <span className={styles.rowMeta}>{meta.join(" · ")}</span>}
                        {/* Precio, Editar y Quitar, plegados tras «⋯»: este, el del móvil. */}
                        {moreButton(w, name, styles.moreBtn)}
                      </p>
                      <div className={styles.priceCell}>{upcoming ? launchBlock(w, upcoming) : priceLine(w, several)}</div>
                      {w.notes && <p className={styles.notes}>{w.notes}</p>}
                      {buttons(w, name)}
                      {haveButton(w)}
                      {moreButton(w, name, styles.rowMore)}
                    </>
                  );
                  return several ? (
                    <li key={w.id} className={styles.platformRow}>
                      {row}
                    </li>
                  ) : (
                    <div key={w.id} className={styles.platformRow}>
                      {row}
                    </div>
                  );
                });
                return (
                  <li key={group[0].id} className={styles.item}>
                    <div className={styles.coverBox}>
                      {/* La carátula abre la ficha del juego, para el ratón y el dedo; con el teclado, el título. */}
                      {igdbId != null ? (
                        <button type="button" className={styles.coverBtn} tabIndex={-1} aria-hidden onClick={() => setSheetOf(igdbId)}>
                          <Cover src={group.find((w) => w.coverUrl)?.coverUrl ?? null} title={title} className={styles.cover} />
                        </button>
                      ) : (
                        <Cover src={group.find((w) => w.coverUrl)?.coverUrl ?? null} title={title} className={styles.cover} />
                      )}
                      {/* Ya lo tienes en otra plataforma: una franja cian en la carátula, que lleva a su ficha. */}
                      {owned && (
                        <Link
                          href={`/juego/${owned.game.id}`}
                          className={styles.ownedBadge}
                          aria-label={ownedIn ? `Lo tienes en ${ownedIn}` : "Lo tienes en tu biblioteca"}
                          title={ownedIn ? `Lo tienes en ${ownedIn}` : "Lo tienes en tu biblioteca"}
                        >
                          <span className={styles.ownedCheck} aria-hidden>
                            ✓
                          </span>
                          {/* Una plataforma por línea, sin partir: la carátula es estrecha. */}
                          {(owned.platforms.length ? owned.platforms : ["tuyo"]).map((p) => (
                            <span key={p} className={styles.ownedPlatform}>
                              {p}
                            </span>
                          ))}
                        </Link>
                      )}
                    </div>
                    <div className={styles.body}>
                      <div className={styles.titleLine}>
                        <strong className={styles.title}>
                          {igdbId != null ? (
                            <button type="button" className={styles.titleBtn} aria-haspopup="dialog" onClick={() => setSheetOf(igdbId)}>
                              {title}
                            </button>
                          ) : (
                            title
                          )}
                          {fresh != null && <span className={styles.outBadge}>{fresh === 0 ? "¡Sale hoy!" : "¡Ya ha salido!"}</span>}
                        </strong>
                        {shared && (
                          <span className={styles.priority}>
                            prioridad{" "}
                            <span className={styles.priorityPill} data-priority={shared}>
                              {PRIORITY_LABEL[shared].toLowerCase()}
                            </span>
                          </span>
                        )}
                        {/* «Otra plataforma», tras el «⋯» del juego. */}
                        <button
                          type="button"
                          className={`btn btn-sm btn-quiet btn-icon ${styles.moreBtn}`}
                          aria-label={`Opciones de «${title}»${proposed ? ` (${proposed.length} ${proposed.length === 1 ? "plataforma" : "plataformas"} por añadir)` : ""}`}
                          aria-expanded={more === gameMenu}
                          aria-controls={gameMenu}
                          onClick={() => setMore((open) => (open === gameMenu ? null : gameMenu))}
                        >
                          <Ellipsis aria-hidden />
                        </button>
                      </div>
                      {/* El menú del «⋯» del juego: en el ordenador flota bajo «⋯»; en el móvil, bajo el título, empuja lo de debajo. */}
                      <div id={gameMenu} className={more === gameMenu ? `${styles.addRow} ${styles.secondaryOpen}` : styles.addRow} onClick={closeOnChoice}>
                        {proposed && (
                          <button
                            type="button"
                            className={`btn btn-sm btn-quiet ${styles.addPlatform}`}
                            aria-label={`Otras plataformas de «${title}»: ${platformList(proposed)}`}
                            onClick={() => setMissingOf(igdbId!)}
                          >
                            <ListPlus aria-hidden />
                            Otras plataformas
                            <span className={styles.missingCount}>· {proposed.length}</span>
                          </button>
                        )}
                        {platformButton(group[0], title)}
                      </div>
                      {several ? (
                        <ul className={styles.platforms} aria-label={`Plataformas de ${title}`}>
                          {platformRows}
                        </ul>
                      ) : (
                        <div className={styles.platforms}>{platformRows}</div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            </section>
          )}
        </>
      )}

      {dialog?.kind === "new" && <WishEditor onClose={() => setDialog(null)} />}
      {dialog?.kind === "edit" && <WishEditor wish={dialog.wish} onClose={() => setDialog(null)} />}
      {dialog?.kind === "price" && <PriceDialog wish={dialog.wish} onClose={() => setDialog(null)} />}
      {dialog?.kind === "history" && <PriceHistoryDialog wish={dialog.wish} onClose={() => setDialog(null)} />}
      {dialog?.kind === "eshop" && <EshopChooser wish={dialog.wish} onClose={() => setDialog(null)} />}
      {dialog?.kind === "steam" && (
        <SteamChooser
          title={dialog.wish.title}
          done={`«${dialog.wish.title}» se vigila en Steam`}
          choose={(appId) => chooseSteam(dialog.wish, appId, actions.updateWish)}
          current={dialog.wish.steamAppId != null ? { appId: dialog.wish.steamAppId, undo: () => restoreLinks(dialog.wish, actions.updateWish) } : null}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "convert" && <ConvertDialog wish={dialog.wish} onClose={() => setDialog(null)} />}
      {dialog?.kind === "platform" && <AddPlatformDialog wishId={dialog.wish.id} onClose={() => setDialog(null)} />}
      {dialog?.kind === "stores" && <StoresDialog wishId={dialog.wish.id} onClose={() => setDialog(null)} />}
      <GameSheetDialog game={sheetGame} today={today} onClose={() => setSheetOf(null)} />
      {missingOf != null && missing.byIgdb.get(missingOf) && (
        <MissingDialog
          missing={missing.byIgdb.get(missingOf)!}
          onClose={() => setMissingOf(null)}
          onSave={(add) => {
            missing.save(missing.byIgdb.get(missingOf)!, add);
            setMissingOf(null);
          }}
        />
      )}

      <Dialog
        open={sheet}
        onClose={() => setSheet(false)}
        title="Filtrar y ordenar"
        footer={
          <>
            <button type="button" className="btn" onClick={reset}>
              Restablecer
            </button>
            <button type="button" className="btn btn-ink" onClick={() => setSheet(false)}>
              Ver {visible.length} {visible.length === 1 ? "deseo" : "deseos"}
            </button>
          </>
        }
      >
        <div className={styles.sheetFilters}>{filterControls}</div>
        {/* Al final de la hoja, lo que en el ordenador va en la cabecera: los avisos y mirar los precios. */}
        <div className={styles.sheetMore}>
          <OfferAlertsRow className={styles.sheetRow} />
          <div className={styles.sheetRow}>
            <p aria-live="polite">
              {syncing ? (
                "Mirando los precios…"
              ) : (
                <>
                  Precios <span className={styles.sheetNote}>{checkedLabel(lastCheck, now)}</span>
                </>
              )}
            </p>
            <button type="button" className="btn" onClick={searchStores} disabled={syncing}>
              <RefreshCw aria-hidden />
              Mirar precios
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
