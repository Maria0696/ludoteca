"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { TitleWithCatalog } from "@/components/game/CatalogSearch";
import { ContentsPicker, type FoundContents, fetchContents } from "@/components/game/ContentsPicker";
import { PlatformField } from "@/components/game/PlatformField";
import { AppToaster } from "@/components/shell/AppToaster";
import { Cover } from "@/components/ui/Cover";
import { Dialog } from "@/components/ui/Dialog";
import type { CatalogGame } from "@/lib/catalog";
import { findSameTitle } from "@/lib/filters";
import { refreshLaunch } from "@/lib/launch-sync";
import { DateInput } from "@/components/ui/DateInput";
import { formatDate, formatMoney, isoToDmy, parseDecimal, parseDmy } from "@/lib/format";
import { type Format, type Game, type Priority, type WishItem, PRIORITIES, PRIORITY_LABEL, newId, normalizeTitle, todayIso } from "@/lib/model";
import { EA, EPIC, ESHOP, STEAM, UBISOFT, storePrices } from "@/lib/price-watch";
import { PLATFORM_STORES, PRICE_STORES, sameStore, storeFormat } from "@/lib/store-links";
import { useLibrary } from "@/lib/store";
import { groupWishes, isWishedPlatform, ownedGame, platformChoices, platformList, platformWish, wishedPlatforms } from "@/lib/wish-groups";
import { PriceChart } from "./PriceChart";
import styles from "./wishlist.module.css";

/** Alta o edición de un deseo. */
export function WishEditor({ wish, onClose }: { wish?: WishItem; onClose: () => void }) {
  const { library, actions } = useLibrary();
  const [title, setTitle] = useState(wish?.title ?? "");
  const [picked, setPicked] = useState<CatalogGame | null>(null);
  // Al añadir uno del catálogo: una casilla por plataforma en la que salió, y un deseo por cada marcada.
  const [choices, setChoices] = useState<{ platform: string; checked: boolean }[]>([]);
  const [other, setOther] = useState("");
  const [otherError, setOtherError] = useState<string | null>(null);
  const [platform, setPlatform] = useState(wish?.platform ?? "");
  const [priority, setPriority] = useState<Priority>(wish?.priority ?? "media");
  const [target, setTarget] = useState(wish?.targetPrice != null ? String(wish.targetPrice).replace(".", ",") : "");
  const [notes, setNotes] = useState(wish?.notes ?? "");
  // Sin IGDB, la fecha de salida se pone a mano (un día); con IGDB, llega sola.
  const [launch, setLaunch] = useState(wish?.launch?.length === 10 ? isoToDmy(wish.launch) : "");
  const [submitted, setSubmitted] = useState(false);
  const linked = picked ? picked.igdbId != null : wish?.igdbId != null;
  const launchParsed = parseDmy(launch);
  const launchError = linked || launchParsed.ok ? null : launchParsed.error;

  const targetValue = parseDecimal(target);
  const titleError = !title.trim() ? "Escribe el título." : null;
  const targetError = Number.isNaN(targetValue) || (targetValue != null && targetValue < 0) ? "Escribe un importe, por ejemplo 19,99." : null;
  const owned = findSameTitle(library, title);
  const alreadyWished = !wish && library.wishlist.find((w) => w.title.trim().toLowerCase() === title.trim().toLowerCase());
  const multi = !wish && choices.length > 0;
  const chosen = choices.filter((c) => c.checked).map((c) => c.platform);
  const platformsError = multi && !chosen.length ? "Marca al menos una plataforma." : null;
  // Las de la misma ficha ya deseadas (por su número de IGDB o por el título) y en las que ya lo tienes.
  const wishedOf = (g: CatalogGame) =>
    library.wishlist.filter((w) => (w.igdbId != null && w.igdbId === g.igdbId) || normalizeTitle(w.title) === normalizeTitle(g.title)).flatMap((w) => (w.platform ? [w.platform] : []));
  const ownedIn = picked && !wish ? (ownedGame(library, [picked.igdbId], picked.title)?.platforms ?? []) : [];
  const isOwnedIn = (p: string) => ownedIn.some((o) => o.toLowerCase() === p.toLowerCase());

  function addOther() {
    const p = other.trim();
    if (!p) return setOtherError("Elige una plataforma.");
    if (choices.some((c) => c.platform.toLowerCase() === p.toLowerCase())) return setOtherError(`${p} ya está en la lista.`);
    if (picked && wishedOf(picked).some((w) => w.toLowerCase() === p.toLowerCase())) return setOtherError(`Ya lo deseas en ${p}.`);
    setChoices((list) => [...list, { platform: p, checked: true }]);
    setOther("");
    setOtherError(null);
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (titleError || targetError || launchError || platformsError) return;
    const data = {
      title: title.trim(),
      platform: platform.trim() || null,
      priority,
      targetPrice: targetValue,
      notes: notes.trim() || null,
      ...(picked ? { coverUrl: picked.coverUrl, igdbId: picked.igdbId, genres: picked.genres } : {}),
      // Enlazado con IGDB, la fecha la pone la app (otro juego elegido: se vuelve a mirar); si no, la escrita.
      // Una fecha puesta a mano (u otro juego del catálogo) quita el «se retrasa» que hubiera.
      ...(linked
        ? picked
          ? { launch: null, launchBefore: null, launchChangedOn: null }
          : {}
        : { launch: launchParsed.ok ? launchParsed.iso : null, launchBefore: null, launchChangedOn: null }),
    };
    if (wish) actions.updateWish(wish.id, data);
    else if (multi) {
      for (const p of chosen) actions.addWish({ ...data, platform: p });
      toast(`«${data.title}» añadido a tu lista de deseos en ${platformList(chosen)}`);
    } else {
      actions.addWish(data);
      toast(`«${data.title}» añadido a tu lista de deseos`);
    }
    onClose();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={wish ? `Editar «${wish.title}»` : "Añadir a la lista de deseos"}
      initialFocus="#wish-title"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="wish-form" className="btn btn-ink">
            {wish ? "Guardar" : "Añadir deseo"}
          </button>
        </>
      }
    >
      <form id="wish-form" onSubmit={save} noValidate className={styles.form}>
        <div className="field">
          <label htmlFor="wish-title">Título</label>
          <TitleWithCatalog
            id="wish-title"
            value={title}
            waitForTyping={!!wish}
            onChange={(v) => {
              setTitle(v);
              setPicked(null);
              setChoices([]);
            }}
            onPick={(g) => {
              setTitle(g.title);
              setPicked(g);
              if (!wish) {
                const owned = ownedGame(library, [g.igdbId], g.title)?.platforms ?? [];
                setChoices(platformChoices(g.platforms, owned, wishedOf(g)));
              }
            }}
            invalid={submitted && !!titleError}
          />
          {submitted && titleError && <p className="error">{titleError}</p>}
          {/* Con las casillas, lo que ya tienes va marcado en ellas, y lo que ya deseas no sale: se dice una vez. */}
          {multi ? (
            picked &&
            wishedOf(picked).length > 0 && <p className="hint">Ya lo deseas en {platformList(wishedOf(picked))}; aquí, las demás.</p>
          ) : (
            <>
              {owned && <p className="hint">Ya tienes «{owned.title}» en tu biblioteca; puedes desearlo igualmente para otra plataforma.</p>}
              {alreadyWished && <p className="hint">Ya está en tu lista de deseos.</p>}
            </>
          )}
        </div>
        {multi && (
          <fieldset className={`field ${styles.platformSet}`} aria-describedby="wish-platforms-hint">
            <legend className="label">Plataformas</legend>
            <p className="hint" id="wish-platforms-hint">
              En las que ha salido. Se añade un deseo por cada una marcada; luego puedes quitar las que sobren.
            </p>
            <div className={styles.platformChecks}>
              {choices.map((c) => (
                <label key={c.platform} className="check">
                  <input
                    type="checkbox"
                    checked={c.checked}
                    onChange={() => setChoices((list) => list.map((x) => (x.platform === c.platform ? { ...x, checked: !x.checked } : x)))}
                  />
                  <span>{c.platform}</span>
                  {isOwnedIn(c.platform) && <small className={styles.storeKind}>ya lo tienes</small>}
                </label>
              ))}
            </div>
            {submitted && platformsError && <p className="error">{platformsError}</p>}
            <div className={styles.otherPlatform}>
              <label htmlFor="wish-platform-other" className="sr-only">
                Otra plataforma
              </label>
              <PlatformField
                id="wish-platform-other"
                value={other}
                onChange={(v) => {
                  setOther(v);
                  setOtherError(null);
                }}
                emptyLabel="Otra plataforma"
                allowEmpty
                disabledOptions={choices.map((c) => c.platform)}
                invalid={!!otherError}
                describedBy={otherError ? "wish-platform-other-error" : undefined}
              />
              <button type="button" className="btn" onClick={addOther}>
                Añadir
              </button>
            </div>
            {otherError && (
              <p className="error" id="wish-platform-other-error">
                {otherError}
              </p>
            )}
          </fieldset>
        )}
        <div className={styles.cols}>
          {!multi && (
            <div className="field">
              <label htmlFor="wish-platform">Plataforma deseada</label>
              <PlatformField id="wish-platform" value={platform} onChange={setPlatform} allowEmpty emptyLabel="Cualquiera" />
            </div>
          )}
          <div className="field">
            <label htmlFor="wish-target">Precio objetivo (€)</label>
            <input
              id="wish-target"
              className="input num"
              inputMode="decimal"
              value={target}
              aria-invalid={submitted && targetError ? true : undefined}
              onChange={(e) => setTarget(e.target.value)}
            />
            {submitted && targetError && <p className="error">{targetError}</p>}
          </div>
        </div>
        {!linked && (
          <div className="field">
            <label htmlFor="wish-launch">Fecha de salida</label>
            <DateInput
              id="wish-launch"
              className="input"
              value={launch}
              aria-invalid={submitted && launchError ? true : undefined}
              aria-describedby="wish-launch-hint"
              pickClassName="btn btn-icon"
              onChange={setLaunch}
            />
            {submitted && launchError && <p className="error">{launchError}</p>}
            <p className="hint" id="wish-launch-hint">
              Si aún no ha salido, va en «Próximamente» hasta ese día. Elegido del catálogo, la fecha llega sola.
            </p>
          </div>
        )}
        <div className="field">
          <span className="label" id="wish-priority">
            Prioridad
          </span>
          <div className="segmented" role="radiogroup" aria-labelledby="wish-priority">
            {PRIORITIES.map((p) => (
              <button key={p} type="button" role="radio" aria-checked={priority === p} onClick={() => setPriority(p)}>
                {PRIORITY_LABEL[p]}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="wish-notes">Notas</label>
          <textarea id="wish-notes" className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Los precios registrados de un deseo (los que mira la app y los apuntados a mano), del más reciente al más antiguo, para
 * quitar los que sobren. Se quitan al guardar; lo que la app mire mientras tanto no se pierde.
 */
export function PriceHistoryDialog({ wish, onClose }: { wish: WishItem; onClose: () => void }) {
  const { library, actions } = useLibrary();
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const current = library.wishlist.find((w) => w.id === wish.id) ?? wish;
  const prices = current.prices.filter((p) => !removed.has(p.id)).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Precios registrados de «${wish.title}»`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-ink"
            onClick={() => {
              if (removed.size) actions.updateWish(wish.id, { prices: current.prices.filter((p) => !removed.has(p.id)) });
              onClose();
            }}
          >
            Guardar
          </button>
        </>
      }
    >
      {/* Arriba, cómo ha ido el precio en cada tienda (con lo que se quite aquí, ya sin ello). */}
      <PriceChart wish={{ ...current, prices: current.prices.filter((p) => !removed.has(p.id)) }} />
      {prices.length ? (
        <>
        <p className={styles.listLabel}>Apuntados por la app y a mano</p>
        <ul className={styles.priceList}>
          {prices.map((p) => (
            <li key={p.id}>
              <span className="num">{formatMoney(p.amount)}</span>
              <span className="muted">
                {p.store ?? "Sin tienda"} · {formatDate(p.date)}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-quiet"
                aria-label={`Quitar el precio de ${formatMoney(p.amount)} del ${formatDate(p.date)}`}
                onClick={() => setRemoved((set) => new Set(set).add(p.id))}
              >
                <Trash2 aria-hidden />
                Quitar
              </button>
            </li>
          ))}
        </ul>
        </>
      ) : (
        <p className="muted">No queda ningún precio registrado.</p>
      )}
    </Dialog>
  );
}

/** Registrar un precio visto a mano, con su fecha. */
const OTHER_STORE = "__otra__";

export function PriceDialog({ wish, onClose }: { wish: WishItem; onClose: () => void }) {
  const { actions } = useLibrary();
  const [amount, setAmount] = useState("");
  // La tienda, de la lista; con «Otra…», la que se escriba.
  const [choice, setChoice] = useState("");
  const [other, setOther] = useState("");
  const store = choice === OTHER_STORE ? other : choice;
  const [date, setDate] = useState(isoToDmy(todayIso()));
  const [submitted, setSubmitted] = useState(false);
  const value = parseDecimal(amount);
  const error = value == null ? "Escribe el precio." : Number.isNaN(value) || value < 0 ? "Escribe un importe, por ejemplo 19,99." : null;
  const parsedDate = parseDmy(date);
  const dateIso = parsedDate.ok ? parsedDate.iso : null;
  const dateError = !parsedDate.ok ? parsedDate.error : !dateIso ? "Indica la fecha." : dateIso > todayIso() ? "La fecha no puede ser futura." : null;

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Precio de «${wish.title}»`}
      initialFocus="#price-amount"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="price-form" className="btn btn-ink">
            Registrar precio
          </button>
        </>
      }
    >
      <form
        id="price-form"
        noValidate
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          setSubmitted(true);
          if (error || dateError || value == null || !dateIso) return;
          actions.updateWish(wish.id, {
            prices: [...wish.prices, { id: newId(), amount: value, store: store.trim() || null, date: dateIso }],
          });
          if (wish.targetPrice != null && value <= wish.targetPrice) toast(`«${wish.title}» está en tu precio objetivo o por debajo`);
          onClose();
        }}
      >
        <div className={styles.cols}>
          <div className="field">
            <label htmlFor="price-amount">Precio (€)</label>
            <input
              id="price-amount"
              className="input num"
              inputMode="decimal"
              value={amount}
              aria-invalid={submitted && error ? true : undefined}
              onChange={(e) => setAmount(e.target.value)}
            />
            {submitted && error && <p className="error">{error}</p>}
          </div>
          <div className="field">
            <label htmlFor="price-date">Fecha</label>
            <DateInput
              id="price-date"
              className="input"
              value={date}
              max={todayIso()}
              aria-invalid={submitted && dateError ? true : undefined}
              pickClassName="btn btn-icon"
              onChange={setDate}
            />
            {submitted && dateError && <p className="error">{dateError}</p>}
          </div>
        </div>
        <div className="field">
          <label htmlFor="price-store">Tienda</label>
          <select id="price-store" className="select" value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">Sin indicar</option>
            {PRICE_STORES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            <option value={OTHER_STORE}>Otra…</option>
          </select>
        </div>
        {choice === OTHER_STORE && (
          <div className="field">
            <label htmlFor="price-store-other">Nombre de la tienda</label>
            <input id="price-store-other" className="input" value={other} maxLength={60} autoFocus onChange={(e) => setOther(e.target.value)} />
          </div>
        )}
        <p className={styles.note}>
          Los precios del eShop, Steam, Epic, Ubisoft y EA se miran solos. Aquí puedes apuntar los de otras tiendas, como PlayStation Store o una tienda física.
        </p>
      </form>
    </Dialog>
  );
}

/**
 * «Ya lo tengo»: pasa el deseo a la biblioteca conservando sus datos. Propone la tienda más barata de su tira de precios
 * (donde se suele comprar), con su precio, y el formato según la tienda (digital en Steam, el eShop…; si no, físico),
 * que sigue a la tienda mientras no se elija a mano.
 */
const SHEET_TOASTS = "pasar-deseo";

export function ConvertDialog({ wish, onClose }: { wish: WishItem; onClose: () => void }) {
  const router = useRouter();
  const { library, actions } = useLibrary();
  const stores = useMemo(() => storePrices(wish, new Date()), [wish]);
  // La más barata de la tira; sin tiendas (precios apuntados sin tienda), el último precio.
  const guess = useMemo(
    () => stores[0] ?? [...wish.prices].sort((a, b) => b.date.localeCompare(a.date)).map((p) => ({ store: p.store ?? "", amount: p.amount }))[0],
    [stores, wish.prices],
  );
  const [platform, setPlatform] = useState(wish.platform ?? "");
  const [price, setPrice] = useState(guess ? String(guess.amount).replace(".", ",") : "");
  const [store, setStore] = useState(guess?.store ?? "");
  const [chosenFormat, setFormat] = useState<Format | null>(null);
  const format = chosenFormat ?? storeFormat(store);
  const [date, setDate] = useState(isoToDmy(todayIso()));
  // Al abrir: tras pasarlo, el juego recién creado no cuenta como «Ya tienes».
  const [existing] = useState(() => findSameTitle(library, wish.title));
  const [asCopy, setAsCopy] = useState(Boolean(existing));
  const [submitted, setSubmitted] = useState(false);
  // Segundo paso: si el juego es nuevo y de IGDB, lo que trae, para marcar, en el mismo diálogo.
  const [asking, setAsking] = useState(false);
  const [contents, setContents] = useState<{ found: FoundContents; host: Game; copy: { platform: string; format: Format } } | null>(null);
  const ask = useRef<AbortController | null>(null);
  useEffect(() => () => ask.current?.abort(), []);
  const priceValue = parseDecimal(price);
  const parsedDate = parseDmy(date);
  const dateError = parsedDate.ok ? null : parsedDate.error;
  const platformError = !platform.trim() ? "Elige la plataforma de tu copia." : null;
  const priceError = Number.isNaN(priceValue) || (priceValue != null && priceValue < 0) ? "Escribe un importe, por ejemplo 19,99." : null;

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Pasar «${wish.title}» a la biblioteca`}
      initialFocus="#conv-platform"
      footer={
        contents ? undefined : (
          <>
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" form="convert-form" className="btn btn-ink" disabled={asking}>
              {asking ? "Pasando…" : "Pasar a la biblioteca"}
            </button>
          </>
        )
      }
    >
      {contents ? (
        <ContentsPicker
          source={contents.found.source}
          baseIgdbId={contents.found.baseIgdbId}
          items={contents.found.items}
          host={contents.host}
          copy={contents.copy}
          inSheet
          autoFocus
          onDone={onClose}
        />
      ) : (
        <form
          id="convert-form"
          noValidate
          className={styles.form}
          inert={asking}
          onSubmit={(e) => {
            e.preventDefault();
            if (asking) return;
            setSubmitted(true);
            if (platformError || priceError || !parsedDate.ok) return;
            const copy = { platform: platform.trim(), format };
            const game = actions.convertWish(
              wish.id,
              { ...copy, pricePaid: priceValue, store: store.trim() || null, acquiredAt: parsedDate.iso },
              asCopy ? existing?.id : undefined,
            );
            // Con la lista abierta, el aviso sale en la hoja (si no, quedaría debajo y «Ver ficha» no se podría pulsar).
            const converted = (toasterId?: string) =>
              toast(`«${game.title}» ya está en tu biblioteca`, {
                toasterId,
                description: "Notas, géneros, carátula y precio se han conservado.",
                action: { label: "Ver ficha", onClick: () => router.push(`/juego/${game.id}`) },
              });
            const isNew = !asCopy || !existing;
            if (!isNew || wish.igdbId == null) {
              converted();
              return onClose();
            }
            setAsking(true);
            const controller = new AbortController();
            ask.current = controller;
            void fetchContents(wish.igdbId, controller.signal).then((found) => {
              // Cerrado mientras buscaba: ya está pasado, se dice igual.
              if (controller.signal.aborted) return void converted();
              if (!found) {
                converted();
                return onClose();
              }
              converted(SHEET_TOASTS);
              setContents({ found, host: game, copy });
            });
          }}
        >
          <div className={styles.convertHead}>
            <Cover src={wish.coverUrl} title={wish.title} className={styles.convertCover} />
            <p className="muted">
              Se conservan la carátula, los géneros y las notas
              {wish.targetPrice != null ? ", y el precio objetivo se guarda en las notas" : ""}. El deseo sale de la lista.
            </p>
          </div>
          {existing && (
            <div className="field">
              <span className="label" id="conv-existing">
                Ya tienes «{existing.title}»
              </span>
              <div className="segmented" role="radiogroup" aria-labelledby="conv-existing">
                <button type="button" role="radio" aria-checked={asCopy} onClick={() => setAsCopy(true)}>
                  Añadir como otra copia
                </button>
                <button type="button" role="radio" aria-checked={!asCopy} onClick={() => setAsCopy(false)}>
                  Crear un juego aparte
                </button>
              </div>
            </div>
          )}
          <div className={styles.cols}>
            <div className="field">
              <label htmlFor="conv-platform">Plataforma</label>
              <PlatformField id="conv-platform" value={platform} onChange={setPlatform} invalid={submitted && !!platformError} />
              {submitted && platformError && <p className="error">{platformError}</p>}
            </div>
            <div className="field">
              <span className="label" id="conv-format">
                Formato
              </span>
              <div className="segmented" role="radiogroup" aria-labelledby="conv-format">
                {(["fisico", "digital"] as const).map((f) => (
                  <button key={f} type="button" role="radio" aria-checked={format === f} onClick={() => setFormat(f)}>
                    {f === "fisico" ? "Físico" : "Digital"}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="conv-price">Precio pagado (€)</label>
              <input
                id="conv-price"
                className="input num"
                inputMode="decimal"
                value={price}
                aria-invalid={submitted && priceError ? true : undefined}
                onChange={(e) => setPrice(e.target.value)}
              />
              {submitted && priceError && <p className="error">{priceError}</p>}
            </div>
            <div className="field">
              <label htmlFor="conv-store">Tienda</label>
              <input
                id="conv-store"
                className="input"
                value={store}
                aria-describedby={stores.length > 1 ? "conv-store-hint" : undefined}
                onChange={(e) => setStore(e.target.value)}
              />
              {stores.length > 1 && (
                <p className="hint" id="conv-store-hint">
                  La más barata de tu lista. Cámbiala si lo compraste en otra.
                </p>
              )}
            </div>
            <div className="field">
              <label htmlFor="conv-date">Fecha de compra</label>
              <DateInput
                id="conv-date"
                className="input"
                value={date}
                aria-invalid={submitted && dateError ? true : undefined}
                pickClassName="btn btn-icon"
                onChange={setDate}
              />
              {submitted && dateError && <p className="error">{dateError}</p>}
            </div>
          </div>
        </form>
      )}
      <AppToaster id={SHEET_TOASTS} />
    </Dialog>
  );
}

/**
 * Desear el mismo juego en otra plataforma: solo la plataforma (y el objetivo, si quieres); lo demás se copia del deseo
 * que ya tienes (ver `platformWish`). `wishId` es uno de los deseos del juego: el grupo se toma de la lista entera, así
 * que un filtro de plataforma no esconde las ya deseadas.
 */
export function AddPlatformDialog({ wishId, onClose }: { wishId: string; onClose: () => void }) {
  const { library, actions } = useLibrary();
  const group = useMemo(() => groupWishes(library.wishlist).find((g) => g.some((w) => w.id === wishId)) ?? [], [library.wishlist, wishId]);
  const [platform, setPlatform] = useState("");
  const [target, setTarget] = useState("");
  const [submitted, setSubmitted] = useState(false);
  if (!group.length) return null;
  const title = platformWish(group, "", null).title;
  const taken = wishedPlatforms(group);
  const targetValue = parseDecimal(target);
  const platformError = !platform.trim()
    ? "Elige una plataforma."
    : isWishedPlatform(group, platform)
      ? `Ya lo deseas en ${taken.find((p) => p.toLowerCase() === platform.trim().toLowerCase()) ?? platform.trim()}.`
      : null;
  const targetError = Number.isNaN(targetValue) || (targetValue != null && targetValue < 0) ? "Escribe un importe, por ejemplo 19,99." : null;

  function save(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (platformError || targetError) return;
    const data = platformWish(group, platform, targetValue);
    void refreshLaunch(actions.addWish(data), actions.updateWish);
    toast(`${data.title}: añadido para ${data.platform}`);
    onClose();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Otra plataforma para «${title}»`}
      initialFocus="#wish-other-platform"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="wish-platform-form" className="btn btn-ink">
            Añadir plataforma
          </button>
        </>
      }
    >
      <form id="wish-platform-form" onSubmit={save} noValidate className={styles.form}>
        <p className="hint">Se copian la carátula, el enlace con el catálogo y la prioridad de «{title}».</p>
        <div className={styles.cols}>
          <div className="field">
            <label htmlFor="wish-other-platform">Plataforma</label>
            <PlatformField
              id="wish-other-platform"
              value={platform}
              onChange={setPlatform}
              disabledOptions={taken}
              invalid={submitted && !!platformError}
              describedBy={submitted && platformError ? "wish-other-platform-error" : undefined}
            />
            {submitted && platformError && (
              <p className="error" id="wish-other-platform-error">
                {platformError}
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="wish-other-target">Precio objetivo (€)</label>
            <input
              id="wish-other-target"
              className="input num"
              inputMode="decimal"
              value={target}
              aria-invalid={submitted && targetError ? true : undefined}
              onChange={(e) => setTarget(e.target.value)}
            />
            {submitted && targetError && <p className="error">{targetError}</p>}
          </div>
        </div>
      </form>
    </Dialog>
  );
}

/** Las tiendas cuyo precio mira la app sola. */
const WATCHED_STORES = [ESHOP, STEAM, EPIC, UBISOFT, EA];

/**
 * «Tiendas»: las de la plataforma del deseo y las que tienen precio, para apagar las que no quieras ver en este juego y
 * plataforma (en PC, solo Steam, por ejemplo). Las apagadas ni salen en la tira ni se apuntan al mirar los precios.
 */
export function StoresDialog({ wishId, onClose }: { wishId: string; onClose: () => void }) {
  const { library, actions } = useLibrary();
  const wish = library.wishlist.find((w) => w.id === wishId);
  const options = useMemo(() => {
    const names: string[] = [];
    if (!wish) return names;
    const all = [...(PLATFORM_STORES[wish.platform?.trim() ?? ""] ?? []), ...wish.prices.flatMap((p) => (p.store ? [p.store] : [])), ...(wish.hiddenStores ?? [])];
    for (const s of all) if (!names.some((n) => sameStore(n, s))) names.push(s);
    return names;
  }, [wish]);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(options.filter((o) => (wish?.hiddenStores ?? []).some((h) => sameStore(h, o)))));
  if (!wish) return null;
  const toggle = (store: string) =>
    setHidden((set) => {
      const next = new Set(set);
      if (next.has(store)) next.delete(store);
      else next.add(store);
      return next;
    });
  const save = () => {
    // Con cada nombre con el que se ha apuntado la tienda («PS Store», «PlayStation Store»): así no se cuela ninguno.
    const names = [...options, ...wish.prices.flatMap((p) => (p.store ? [p.store] : []))].filter((n) => [...hidden].some((h) => sameStore(h, n)));
    actions.updateWish(wish.id, { hiddenStores: [...new Set(names)] });
    onClose();
  };
  const where = wish.platform ? ` en ${wish.platform}` : "";
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Tiendas de «${wish.title}»${where}`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-ink" onClick={save}>
            Guardar
          </button>
        </>
      }
    >
      <p className="hint">Las que apagues no salen en su tira de precios, y la app deja de apuntar sus precios. Solo en este juego{where}.</p>
      <div className={styles.storeChecks}>
        {options.map((store) => (
          <label key={store} className="check">
            <input type="checkbox" checked={!hidden.has(store)} onChange={() => toggle(store)} />
            <span className={hidden.has(store) ? styles.storeOff : undefined}>{store}</span>
            <small className={styles.storeKind}>{WATCHED_STORES.some((w) => sameStore(w, store)) ? "se mira sola" : "para mirar"}</small>
          </label>
        ))}
      </div>
    </Dialog>
  );
}
