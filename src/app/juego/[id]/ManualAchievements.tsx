"use client";

import { ClipboardPaste, ImageUp, Plus, Trophy } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DateInput } from "@/components/ui/DateInput";
import { Dialog } from "@/components/ui/Dialog";
import { manualAchievement, manualRecord, pastedNames } from "@/lib/achievements";
import { type EpicPaste, mergeEpic, parseEpicPaste, xpTotals } from "@/lib/epic";
import { formatDate, formatNumber, isoToDmy, parseDmy } from "@/lib/format";
import { type Achievement, type Game, type GameAchievements, normalizeTitle, nowIso, todayIso } from "@/lib/model";
import { useLibrary } from "@/lib/store";
import adventure from "./adventure.module.css";
import styles from "./achievements.module.css";
import { iconFromFile, isIconSource } from "./iconFile";

/*
 * Logros apuntados a mano, para los juegos que no son de Steam (PlayStation, Switch…): se ven como los de Steam (su
 * imagen, su nombre, su % y su fecha), pero los escribes tú, de uno en uno o pegando una lista.
 */

/** Qué diálogo de los logros a mano está abierto: apuntar uno, pegar una lista o cambiar uno (por su `api`). */
export type ManualDialog = "uno" | "lista" | { edit: string };

/** Un día (AAAA-MM-DD) como momento del logro: a mediodía, para que en ningún huso cambie de día. */
const atNoon = (iso: string) => `${iso}T12:00:00.000Z`;

/** Guarda los logros a mano del juego y devuelve cómo deshacerlo. */
function useSaveManual(game: Game, rec: GameAchievements | undefined) {
  const { actions } = useLibrary();
  return (items: Achievement[]) => {
    const before = rec;
    actions.saveAchievements([manualRecord(game.id, items, rec)]);
    return () => actions.saveAchievements([before ?? manualRecord(game.id, [], undefined)]);
  };
}

/**
 * «Añadir logro» y «Pegar una lista». Solo los botones: los diálogos los abre el panel, para que sigan abiertos aunque
 * los botones cambien de sitio (al entrar el primer logro pasan de la ventana vacía a junto al progreso).
 */
export function ManualTools({ addLabel = "Añadir logro", quiet = false, onOpen }: { addLabel?: string; quiet?: boolean; onOpen: (d: ManualDialog) => void }) {
  // Junto al progreso, discretos, como «Mirados hace…» en los de Steam; en la ventana vacía, a la vista.
  const look = quiet ? `btn btn-sm btn-quiet ${styles.quietTool}` : adventure.add;
  return (
    <div className={styles.tools}>
      <button type="button" className={look} data-manual-tool="uno" onClick={() => onOpen("uno")}>
        <Plus aria-hidden />
        {addLabel}
      </button>
      <button type="button" className={look} data-manual-tool="lista" onClick={() => onOpen("lista")}>
        <ClipboardPaste aria-hidden />
        Pegar una lista
      </button>
    </div>
  );
}

/** La fecha de un logro a mano: el día, o «Sin fecha» si lo apuntaste sin saber cuándo. */
export const manualDate = (item: Achievement) => (item.undated ? "Sin fecha" : formatDate(item.unlockedAt));

/** «3,9» o «3.9» como número del 0 al 100; vacío es «no lo sé». */
function parsePercent(text: string): { ok: true; value: number | null } | { ok: false } {
  const t = text.trim().replace(/\s*%$/, "").replace(",", ".");
  if (!t) return { ok: true, value: null };
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? { ok: true, value: Math.round(n * 10) / 10 } : { ok: false };
}

/**
 * Apuntar un logro nuevo o cambiar uno, con lo mismo que trae Steam: su imagen (un enlace, un archivo o una imagen pegada),
 * su nombre, su descripción, el % de jugadores que lo tienen y si lo tienes (y desde cuándo).
 */
export function AchievementEditor({ game, rec, item, onClose }: { game: Game; rec: GameAchievements | undefined; item?: Achievement; onClose: () => void }) {
  const save = useSaveManual(game, rec);
  const formId = useId();
  const [icon, setIcon] = useState(item?.icon ?? "");
  const [iconBusy, setIconBusy] = useState(false);
  const [iconProblem, setIconProblem] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [percent, setPercent] = useState(item?.percent != null ? String(item.percent).replace(".", ",") : "");
  const [got, setGot] = useState(!!item?.unlockedAt);
  const [date, setDate] = useState(item?.unlockedAt && !item.undated ? isoToDmy(item.unlockedAt.slice(0, 10)) : isoToDmy(todayIso()));
  const [submitted, setSubmitted] = useState(false);
  // Qué botón envió el formulario: un ref, porque el envío llega antes de que cambie el estado.
  const another = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const iconText = icon.trim();
  const parsed = parseDmy(date);
  const pct = parsePercent(percent);
  const nameError = submitted && !name.trim() ? "Escribe su nombre." : null;
  const dateError = submitted && got && !parsed.ok ? parsed.error : null;
  const percentError = submitted && !pct.ok ? "Pon un número del 0 al 100." : null;
  const iconError = iconProblem ?? (submitted && iconText && !isIconSource(iconText) ? "Pega un enlace que empiece por https://" : null);
  const iconIsFile = iconText.startsWith("data:");

  const takeFile = async (file: File) => {
    setIconBusy(true);
    setIconProblem(null);
    try {
      setIcon(await iconFromFile(file));
      setBroken(false);
    } catch (e) {
      setIconProblem(e instanceof Error ? e.message : "No se puede abrir esa imagen.");
    } finally {
      setIconBusy(false);
    }
  };

  // Una imagen copiada (de una web de trofeos, por ejemplo) se pega en cualquier sitio de la ventana.
  const onPaste = (e: React.ClipboardEvent) => {
    const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
    if (!file) return;
    e.preventDefault();
    void takeFile(file);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!name.trim() || (got && !parsed.ok) || !pct.ok || iconBusy || (iconText && !isIconSource(iconText))) return;
    const day = got && parsed.ok ? parsed.iso : null;
    const fields = {
      name: name.trim().slice(0, 300),
      description: description.trim().slice(0, 1000) || null,
      icon: iconText || null,
      percent: pct.value,
      // Conseguido sin fecha: cuenta como tuyo, pero no en ningún año.
      unlockedAt: got ? (day ? atNoon(day) : nowIso()) : null,
      undated: got && !day ? true : undefined,
    };
    const items = rec?.items ?? [];
    if (item) {
      save(items.map((i) => (i.api === item.api ? { ...i, ...fields } : i)));
      return onClose();
    }
    save([...items, { ...manualAchievement(fields.name, fields.description), ...fields }]);
    if (!another.current) return onClose();
    // «Añadir y otro»: el formulario se vacía y vuelve al nombre.
    toast(`«${fields.name}» añadido`);
    setIcon("");
    setName("");
    setDescription("");
    setPercent("");
    setSubmitted(false);
    requestAnimationFrame(() => nameRef.current?.focus());
  };

  const remove = () => {
    if (!item || !rec) return;
    const undo = save(rec.items.filter((i) => i.api !== item.api));
    toast(`«${item.name}» borrado`, { action: { label: "Deshacer", onClick: undo } });
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={item ? "Cambiar logro" : `Añadir un logro a «${game.title}»`}
      initialFocus={`[id="${formId}-nombre"]`}
      footer={
        <>
          {item && (
            <button type="button" className={`btn ${styles.remove}`} onClick={remove}>
              Borrar
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          {!item && (
            <button type="submit" form={formId} className="btn" onClick={() => (another.current = true)}>
              Añadir y otro
            </button>
          )}
          <button type="submit" form={formId} className="btn btn-ink" onClick={() => (another.current = false)}>
            {item ? "Guardar" : "Añadir"}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} onPaste={onPaste} noValidate className={styles.editor}>
        <div className="field">
          <label htmlFor={`${formId}-imagen`}>Imagen (si quieres)</label>
          <div className={styles.iconRow}>
            <span className={styles.iconPreview} aria-hidden>
              {iconText && isIconSource(iconText) && !broken ? (
                // eslint-disable-next-line @next/next/no-img-element -- la imagen que pones: un enlace cualquiera o la subida
                <img src={iconText} alt="" width={48} height={48} onError={() => setBroken(true)} />
              ) : (
                <Trophy />
              )}
            </span>
            <div className={styles.iconFields}>
              <input
                id={`${formId}-imagen`}
                className="input"
                type="url"
                inputMode="url"
                placeholder="Pega el enlace de la imagen"
                value={iconIsFile ? "" : icon}
                readOnly={iconIsFile}
                autoComplete="off"
                aria-invalid={!!iconError || undefined}
                aria-describedby={`${formId}-imagen-nota`}
                onChange={(e) => {
                  setIcon(e.target.value);
                  setBroken(false);
                  setIconProblem(null);
                }}
              />
              <div className={styles.iconButtons}>
                <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()} disabled={iconBusy}>
                  <ImageUp aria-hidden />
                  {iconBusy ? "Preparando…" : "Elegir archivo"}
                </button>
                {iconText && (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setIcon("");
                      setIconProblem(null);
                      setBroken(false);
                    }}
                  >
                    Quitar imagen
                  </button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                aria-label="Archivo de la imagen"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void takeFile(file);
                }}
              />
            </div>
          </div>
          {iconError ? (
            <p className="error">{iconError}</p>
          ) : broken ? (
            <p className="error">Esa imagen no se ve: revisa el enlace.</p>
          ) : null}
          <p className="hint" id={`${formId}-imagen-nota`}>
            {iconIsFile ? "Imagen subida, en 64 píxeles." : "Un enlace, un archivo o una imagen copiada: pégala aquí con Ctrl+V."}
          </p>
        </div>
        <div className="field">
          <label htmlFor={`${formId}-nombre`}>Nombre</label>
          <input
            ref={nameRef}
            id={`${formId}-nombre`}
            className="input"
            value={name}
            autoComplete="off"
            aria-invalid={!!nameError || undefined}
            onChange={(e) => setName(e.target.value)}
          />
          {nameError && <p className="error">{nameError}</p>}
        </div>
        <div className="field">
          <label htmlFor={`${formId}-desc`}>Descripción (si quieres)</label>
          <textarea id={`${formId}-desc`} className="textarea" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${formId}-pct`}>% de jugadores que lo tienen (si lo sabes)</label>
          <input
            id={`${formId}-pct`}
            className={`input ${styles.pct}`}
            inputMode="decimal"
            autoComplete="off"
            value={percent}
            aria-invalid={!!percentError || undefined}
            aria-describedby={`${formId}-pct-nota`}
            onChange={(e) => setPercent(e.target.value)}
          />
          {percentError && <p className="error">{percentError}</p>}
          <p className="hint" id={`${formId}-pct-nota`}>
            Con él sale su pegatina (común, raro o rarísimo) y tu logro más raro.
          </p>
        </div>
        <label className="check">
          <input type="checkbox" checked={got} onChange={(e) => setGot(e.target.checked)} />
          Lo tengo
        </label>
        {got && (
          <div className="field">
            <label htmlFor={`${formId}-fecha`}>Cuándo lo conseguiste</label>
            <DateInput
              id={`${formId}-fecha`}
              className="input"
              value={date}
              max={todayIso()}
              pickClassName="btn btn-icon"
              aria-invalid={!!dateError || undefined}
              aria-describedby={`${formId}-fecha-nota`}
              onChange={setDate}
            />
            {dateError && <p className="error">{dateError}</p>}
            <p className="hint" id={`${formId}-fecha-nota`}>
              Si no lo sabes, déjala vacía: cuenta como tuyo, pero no en el Anuario de ningún año.
            </p>
          </div>
        )}
      </form>
    </Dialog>
  );
}

/**
 * «Pegar una lista»: un logro por línea (copiados de una web de trofeos, por ejemplo); entran todos de una vez. Si lo
 * pegado es lo que copia el marcador de Epic (Ajustes → Traer juegos), entran con su imagen, %, XP y fecha, y los que ya
 * estaban con el mismo nombre se ponen al día.
 */
export function PasteList({ game, rec, onClose }: { game: Game; rec: GameAchievements | undefined; onClose: () => void }) {
  const save = useSaveManual(game, rec);
  const formId = useId();
  const [text, setText] = useState("");
  const [allGot, setAllGot] = useState(false);
  const items = rec?.items ?? [];
  const epic = useMemo(() => parseEpicPaste(text), [text]);
  const names = epic
    ? []
    : pastedNames(
        text,
        items.map((i) => i.name),
      );
  const skipped = text.split(/\r?\n/).filter((l) => l.trim()).length - names.length;
  const count = epic ? epic.items.length : names.length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (epic) {
      const undo = save(mergeEpic(items, epic.items));
      toast(`${epic.items.length} ${epic.items.length === 1 ? "logro" : "logros"} de Epic en ${game.title}`, { action: { label: "Deshacer", onClick: undo } });
      onClose();
      return;
    }
    if (!names.length) return;
    const now = nowIso();
    const added = names.map((n) => ({ ...manualAchievement(n), ...(allGot ? { unlockedAt: now, undated: true } : {}) }));
    const undo = save([...items, ...added]);
    toast(`${names.length} ${names.length === 1 ? "logro añadido" : "logros añadidos"} a ${game.title}`, { action: { label: "Deshacer", onClick: undo } });
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Pegar logros de «${game.title}»`}
      initialFocus={`[id="${formId}-lista"]`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form={formId} className="btn btn-ink" disabled={!count}>
            {count ? `Añadir ${count}` : "Añadir"}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className={styles.editor}>
        <div className="field">
          <label htmlFor={`${formId}-lista`}>Un logro por línea</label>
          <textarea
            id={`${formId}-lista`}
            className="textarea"
            rows={8}
            value={text}
            aria-describedby={`${formId}-nota`}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="hint" id={`${formId}-nota`} aria-live="polite">
            {epic ? (
              <EpicFound paste={epic} title={game.title} />
            ) : names.length ? (
              `Entran ${names.length}${skipped > 0 ? `; ${skipped} ${skipped === 1 ? "repetido se queda" : "repetidos se quedan"} fuera` : ""}.`
            ) : (
              "Pega los nombres: las viñetas y los números de delante se quitan solos. O lo copiado con el marcador de Epic."
            )}
          </div>
        </div>
        {!epic && (
          <label className="check">
            <input type="checkbox" checked={allGot} onChange={(e) => setAllGot(e.target.checked)} />
            Ya los tengo todos (entran como conseguidos, sin fecha)
          </label>
        )}
      </form>
    </Dialog>
  );
}

/** Lo que entra desde Epic: el juego, cuántos, cuántos conseguidos y el XP; y un aviso si es de otro juego. */
function EpicFound({ paste, title }: { paste: EpicPaste; title: string }) {
  const got = paste.items.filter((a) => a.unlockedAt).length;
  const xp = xpTotals(paste.items);
  const other = paste.game !== "" && normalizeTitle(paste.game) !== normalizeTitle(title);
  return (
    <>
      <span className={styles.epicFound}>
        <span className={styles.epicFrom}>Desde Epic{paste.game ? ` · ${paste.game}` : ""}</span>
        <span className={`${styles.epicCount} num`}>
          {[
            `${paste.items.length} ${paste.items.length === 1 ? "logro" : "logros"}`,
            `${got} ${got === 1 ? "conseguido" : "conseguidos"}`,
            ...(xp ? [`${formatNumber(xp.got)} / ${formatNumber(xp.total)} EXP`] : []),
          ].join(" · ")}
        </span>
      </span>
      {other && (
        <span className={styles.epicOther}>
          Lo copiado es de «{paste.game}», no de «{title}».
        </span>
      )}
      <span className={styles.epicNote}>
        Con su imagen, descripción, %, XP y el día en que lo conseguiste. Los que ya tengas se ponen al día (si les cambiaste el
        nombre, se queda el tuyo); los demás se añaden.
      </span>
    </>
  );
}
