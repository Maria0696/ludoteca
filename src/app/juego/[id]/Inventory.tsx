"use client";

import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAddGame } from "@/components/game/AddGameProvider";
import { usePlatformOptions } from "@/components/game/PlatformField";
import { CARTRIDGE_URL, DIGITAL_URL } from "@/components/pixel/sprites";
import { formatDate, formatMoney, priceText } from "@/lib/format";
import { type Copy, type PriceKind, AVAILABILITIES, AVAILABILITY_LABEL, FORMAT_LABEL, PRICE_KIND_LABEL, PRICE_KINDS } from "@/lib/model";
import { useLibrary } from "@/lib/store";
import styles from "./adventure.module.css";
import { Editable } from "./Editable";

const OTHER = "__otra__";
/** Al llegar del cofre sin copia concreta: la primera. */
const FIRST = "__primera__";

type TextField = "edition" | "subscriptionService" | "store" | "shelfLocation" | "bundleWith";

const iconFor = (copy: Copy) => (copy.format === "fisico" ? CARTRIDGE_URL : DIGITAL_URL);

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={styles.statRow}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function PlatformPick({ value, onChange }: { value: string; onChange: (platform: string) => void }) {
  const options = usePlatformOptions([value]);
  const [custom, setCustom] = useState(false);
  const cancelled = useRef(false);

  if (custom) {
    return (
      <span className={styles.editWrap}>
        <input
          className={styles.edit}
          aria-label="Nombre de la plataforma"
          placeholder="Nombre de la plataforma"
          maxLength={40}
          autoFocus
          onBlur={(e) => {
            if (cancelled.current) return;
            const name = e.target.value.trim();
            if (name) onChange(name);
            setCustom(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              cancelled.current = true;
              setCustom(false);
            }
          }}
        />
      </span>
    );
  }

  return (
    <select
      className={styles.statSelect}
      aria-label="Plataforma"
      value={value}
      onChange={(e) => {
        if (e.target.value === OTHER) {
          cancelled.current = false;
          setCustom(true);
        } else onChange(e.target.value);
      }}
    >
      {options.map((platform) => (
        <option key={platform} value={platform}>
          {platform}
        </option>
      ))}
      <option value={OTHER}>Otra…</option>
    </select>
  );
}

/** Todos los datos de una copia a la vista; cada uno se cambia al tocarlo y se guarda solo. */
function ItemSheet({ copy, onDelete }: { copy: Copy; onDelete: () => void }) {
  const { actions } = useLibrary();
  const save = (patch: Partial<Copy>) => actions.updateCopy(copy.id, patch);

  const text = (label: string, field: TextField) => (
    <Editable
      kind="text"
      quiet
      label={label}
      value={copy[field]}
      display={copy[field] ?? null}
      empty="Añadir"
      maxLength={200}
      onSave={(v) => save({ [field]: v } as Partial<Copy>)}
    />
  );

  const check = (field: "hasCase" | "hasFullArtwork", label: string) => (
    <label className={styles.toggle}>
      <input type="checkbox" checked={Boolean(copy[field])} onChange={(e) => save({ [field]: e.target.checked } as Partial<Copy>)} />
      {label}
    </label>
  );

  const digital = copy.format === "digital";

  return (
    <div>
      <div className={styles.itemHead}>
        <div className={styles.picks} role="radiogroup" aria-label="Formato">
          {(["fisico", "digital"] as const).map((format) => (
            <button key={format} type="button" className={styles.pick} role="radio" aria-checked={copy.format === format} onClick={() => save({ format })}>
              {FORMAT_LABEL[format]}
            </button>
          ))}
        </div>
        <button type="button" className={`${styles.action} ${styles.danger} ${styles.itemDelete}`} onClick={onDelete} aria-label={`Eliminar la copia de ${copy.platform}`}>
          <Trash2 aria-hidden />
        </button>
      </div>

      <div className={styles.sheet}>
        <div className={styles.statColumn}>
          <div>
            <h4 className={styles.statName}>Copia</h4>
            <dl className={styles.stats}>
              <Row label="Plataforma">
                <PlatformPick value={copy.platform} onChange={(platform) => save({ platform })} />
              </Row>
              <Row label="Edición">{text("Edición", "edition")}</Row>
              <Row label="Disponibilidad">
                <select
                  className={styles.statSelect}
                  aria-label="Disponibilidad"
                  value={copy.availability}
                  onChange={(e) => {
                    const availability = e.target.value as Copy["availability"];
                    save({ availability, subscriptionService: availability === "suscripcion" ? copy.subscriptionService : null });
                  }}
                >
                  {AVAILABILITIES.map((a) => (
                    <option key={a} value={a}>
                      {AVAILABILITY_LABEL[a]}
                    </option>
                  ))}
                </select>
              </Row>
              {copy.availability === "suscripcion" && <Row label="Servicio">{text("Servicio", "subscriptionService")}</Row>}
            </dl>
          </div>
          <div>
            <h4 className={styles.statName}>Compra</h4>
            <dl className={styles.stats}>
              {/* Si no sabes el precio, tampoco sabes cuándo lo conseguiste: la fecha no se pregunta (y lo anotado se conserva). */}
              {copy.priceKind !== "desconocido" && (
                <Row label="Fecha">
                  <Editable kind="date" quiet label="Fecha de adquisición" value={copy.acquiredAt} display={copy.acquiredAt ? formatDate(copy.acquiredAt) : null} empty="Añadir" onSave={(acquiredAt) => save({ acquiredAt })} />
                </Row>
              )}
              {/* El precio es un importe o el motivo de no tenerlo: un regalo, gratis, en un pack o «no lo sé».
                  Con importe ya se sabe que se pagó: el motivo solo se pregunta si no lo hay. */}
              <Row label="Precio">
                <span className={styles.priceLine}>
                  {!copy.priceKind && (
                    <Editable kind="number" quiet label="Precio" value={copy.pricePaid} display={copy.pricePaid != null ? formatMoney(copy.pricePaid) : null} empty="Añadir" max={100000} onSave={(pricePaid) => save({ pricePaid })} />
                  )}
                  {copy.pricePaid == null && (
                    <select
                      className={styles.statSelect}
                      aria-label="Cómo lo conseguiste"
                      value={copy.priceKind ?? "pagado"}
                      onChange={(e) => {
                        const kind = e.target.value === "pagado" ? null : (e.target.value as PriceKind);
                        save({ priceKind: kind, pricePaid: null, bundleWith: kind === "pack" ? copy.bundleWith : null });
                      }}
                    >
                      <option value="pagado">Pagado</option>
                      {PRICE_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {PRICE_KIND_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  )}
                </span>
              </Row>
              {copy.priceKind === "pack" && <Row label="En un pack con">{text("En un pack con", "bundleWith")}</Row>}
              {/* Un regalo no se compró en ninguna tienda: no se pregunta (y lo anotado se conserva). */}
              {copy.priceKind !== "regalo" && <Row label="Tienda">{text("Tienda", "store")}</Row>}
            </dl>
          </div>
        </div>

        <div className={styles.statColumn}>
          <div>
            <h4 className={styles.statName}>Estantería</h4>
            <dl className={styles.stats}>
              <Row label="Ubicación">{text("Ubicación", "shelfLocation")}</Row>
              <Row label="Prestada a">
                <Editable kind="text" quiet label="Prestada a" value={copy.lentTo} display={copy.lentTo ?? null} empty="Nadie" maxLength={200} onSave={(lentTo) => save({ lentTo, lentAt: lentTo ? copy.lentAt : null })} />
              </Row>
              {copy.lentTo && (
                <Row label="Desde">
                  <Editable kind="date" quiet label="Prestada desde" value={copy.lentAt} display={copy.lentAt ? formatDate(copy.lentAt) : null} empty="Añadir" onSave={(lentAt) => save({ lentAt })} />
                </Row>
              )}
            </dl>
            {/* Una copia física ya trae su caja y su carátula: solo se pregunta por la caja decorativa de una digital. */}
            {digital && (
              <div className={styles.toggles}>
                {check("hasCase", "Tengo caja (decorativa)")}
                {check("hasFullArtwork", "Tiene la carátula completa")}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Tus copias, una por línea: plataforma, formato y compra a la vista; al tocarla, todos sus datos para cambiarlos. */
export function Copies({
  gameId,
  copies,
  hours,
  onAdd,
  onCurrentCopy,
}: {
  gameId: string;
  copies: Copy[];
  hours: number | null | undefined;
  onAdd: () => void;
  /** La copia abierta, cada vez que cambia: ahí entra lo que se marque en «¿Qué trae?». */
  onCurrentCopy?: (copyId: string) => void;
}) {
  const { actions } = useLibrary();
  const { details, detailsShown } = useAddGame();
  const arrived = details.gameId === gameId;
  // Hasta que toques una: la que llega del cofre (o la primera), una sola copia abierta; con varias, cada una en su línea.
  // Lo del cofre se recuerda al llegar, porque después el aviso se borra.
  const [chosen, setChosen] = useState<string | null | undefined>(() => (arrived ? (details.copyId ?? FIRST) : undefined));
  const openId = chosen === FIRST ? (copies[0]?.id ?? null) : chosen !== undefined ? chosen : copies.length === 1 ? copies[0].id : null;
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (openId) onCurrentCopy?.(openId);
  }, [openId, onCurrentCopy]);

  // Al llegar desde el cofre, la copia nueva se abre sola y queda lista para rellenar.
  useEffect(() => {
    if (!arrived) return;
    const section = sectionRef.current;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = requestAnimationFrame(() => {
      section?.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
      section?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus({ preventScroll: true });
      section?.classList.add(styles.arrived);
      detailsShown();
    });
    return () => cancelAnimationFrame(frame);
  }, [arrived, detailsShown]);

  // Lo pagado de verdad: un regalo, gratis o en un pack no suman.
  const paid = copies.flatMap((c) => (!c.priceKind && c.pricePaid != null ? [c.pricePaid] : []));
  const total = paid.reduce((sum, p) => sum + p, 0);

  return (
    <section ref={sectionRef} className={`${styles.window} ${styles.panel} ${styles.copies}`} aria-labelledby="tus-copias" data-stage={1}>
      <h2 id="tus-copias" className={styles.panelHead}>
        Tus copias {copies.length > 0 && <small className={styles.panelCount}>{copies.length}</small>}
      </h2>
      {copies.length === 0 && <p className={styles.statNote}>Aún no tienes ninguna copia. Añade una para indicar plataforma y formato.</p>}
      <ul className={styles.copyList}>
        {copies.map((copy) => {
          const open = copy.id === openId;
          const meta = [copy.store, priceText(copy), copy.acquiredAt ? formatDate(copy.acquiredAt) : null].filter(Boolean).join(" · ");
          return (
            <li key={copy.id} className={styles.copy} data-open={open || undefined}>
              <button type="button" className={styles.copyRow} aria-expanded={open} aria-controls={`copia-${copy.id}`} onClick={() => setChosen(open ? null : copy.id)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- dibujo de píxeles propio */}
                <img src={iconFor(copy)} alt="" />
                <span className={styles.copyText}>
                  <b>{copy.platform}</b>
                  <span>{[FORMAT_LABEL[copy.format], copy.edition].filter(Boolean).join(" · ")}</span>
                  {meta && <span className={styles.copyMeta}>{meta}</span>}
                </span>
                <ChevronDown aria-hidden className={styles.copyChevron} />
              </button>
              {open && (
                <div id={`copia-${copy.id}`} className={styles.copyBody}>
                  <ItemSheet copy={copy} onDelete={() => actions.deleteCopy(copy.id)} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" className={styles.addCopy} onClick={onAdd}>
        <Plus aria-hidden />
        Añadir copia
      </button>
      {total > 0 && (
        <p className={styles.paid}>
          Pagaste <b>{formatMoney(total)}</b>
          {paid.length > 1 && " en total"}
          {hours != null && hours > 0 && (
            <>
              {" · "}
              <b>{formatMoney(total / hours)}</b> por hora jugada
            </>
          )}
        </p>
      )}
    </section>
  );
}
