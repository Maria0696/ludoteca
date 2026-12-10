"use client";

import { ClipboardPaste, Plus } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { DateInput } from "@/components/ui/DateInput";
import { Dialog } from "@/components/ui/Dialog";
import { manualAchievement, manualRecord, pastedNames } from "@/lib/achievements";
import { formatDate, isoToDmy, parseDmy } from "@/lib/format";
import { type Achievement, type Game, type GameAchievements, nowIso, todayIso } from "@/lib/model";
import { useLibrary } from "@/lib/store";
import adventure from "./adventure.module.css";
import styles from "./achievements.module.css";

/*
 * Logros apuntados a mano, para los juegos que no son de Steam (PlayStation, Switch…): se ven como los de Steam, pero
 * los escribes tú, de uno en uno o pegando una lista, y los marcas al conseguirlos.
 */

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

/** «Añadir logro» y «Pegar una lista»: lo que va junto al progreso (o en la ventana vacía). */
export function ManualTools({ game, rec, addLabel = "Añadir logro" }: { game: Game; rec: GameAchievements | undefined; addLabel?: string }) {
  const [open, setOpen] = useState<"uno" | "lista" | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const pasteRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    const back = open === "lista" ? pasteRef : addRef;
    setOpen(null);
    requestAnimationFrame(() => back.current?.focus());
  };
  return (
    <div className={styles.tools}>
      <button ref={addRef} type="button" className={adventure.add} onClick={() => setOpen("uno")}>
        <Plus aria-hidden />
        {addLabel}
      </button>
      <button ref={pasteRef} type="button" className={adventure.add} onClick={() => setOpen("lista")}>
        <ClipboardPaste aria-hidden />
        Pegar una lista
      </button>
      {open === "uno" && <AchievementEditor game={game} rec={rec} onClose={close} />}
      {open === "lista" && <PasteList game={game} rec={rec} onClose={close} />}
    </div>
  );
}

/** Al pie de cada logro a mano: «Conseguido» (con la fecha de hoy) y «Cambiar», que abre el editor. */
export function ManualCardActions({ game, rec, item }: { game: Game; rec: GameAchievements; item: Achievement }) {
  const save = useSaveManual(game, rec);
  const [editing, setEditing] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  const toggle = (on: boolean) =>
    save(rec.items.map((i) => (i.api === item.api ? { ...i, unlockedAt: on ? atNoon(todayIso()) : null, undated: undefined } : i)));
  return (
    <>
      <label className="check">
        <input type="checkbox" checked={!!item.unlockedAt} aria-label={`Conseguido: ${item.name}`} onChange={(e) => toggle(e.target.checked)} />
        Conseguido
      </label>
      <button ref={editRef} type="button" className="link-btn" aria-label={`Cambiar «${item.name}»`} onClick={() => setEditing(true)}>
        Cambiar
      </button>
      {editing && (
        <AchievementEditor
          game={game}
          rec={rec}
          item={item}
          onClose={() => {
            setEditing(false);
            requestAnimationFrame(() => editRef.current?.focus());
          }}
        />
      )}
    </>
  );
}

/** La fecha de un logro a mano: el día, o «Sin fecha» si lo apuntaste sin saber cuándo. */
export const manualDate = (item: Achievement) => (item.undated ? "Sin fecha" : formatDate(item.unlockedAt));

/** Apuntar un logro nuevo o cambiar uno: su nombre, su descripción y si lo tienes (y desde cuándo). */
function AchievementEditor({ game, rec, item, onClose }: { game: Game; rec: GameAchievements | undefined; item?: Achievement; onClose: () => void }) {
  const save = useSaveManual(game, rec);
  const formId = useId();
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [got, setGot] = useState(!!item?.unlockedAt);
  const [date, setDate] = useState(item?.unlockedAt && !item.undated ? isoToDmy(item.unlockedAt.slice(0, 10)) : isoToDmy(todayIso()));
  const [submitted, setSubmitted] = useState(false);
  // Qué botón envió el formulario: un ref, porque el envío llega antes de que cambie el estado.
  const another = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);

  const parsed = parseDmy(date);
  const nameError = submitted && !name.trim() ? "Escribe su nombre." : null;
  const dateError = submitted && got && !parsed.ok ? parsed.error : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!name.trim() || (got && !parsed.ok)) return;
    const day = got && parsed.ok ? parsed.iso : null;
    const fields = {
      name: name.trim().slice(0, 300),
      description: description.trim().slice(0, 1000) || null,
      // Conseguido sin fecha: cuenta como tuyo, pero no en ningún año.
      unlockedAt: got ? (day ? atNoon(day) : nowIso()) : null,
      undated: got && !day ? true : undefined,
    };
    const items = rec?.items ?? [];
    if (item) {
      save(items.map((i) => (i.api === item.api ? { ...i, ...fields } : i)));
      return onClose();
    }
    save([...items, { ...manualAchievement(fields.name, fields.description), unlockedAt: fields.unlockedAt, undated: fields.undated }]);
    if (!another.current) return onClose();
    // «Añadir y otro»: el formulario se vacía y vuelve al nombre.
    toast(`«${fields.name}» añadido`);
    setName("");
    setDescription("");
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
      <form id={formId} onSubmit={submit} noValidate className={styles.editor}>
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

/** «Pegar una lista»: un logro por línea (copiados de una web de trofeos, por ejemplo); entran todos de una vez. */
function PasteList({ game, rec, onClose }: { game: Game; rec: GameAchievements | undefined; onClose: () => void }) {
  const save = useSaveManual(game, rec);
  const formId = useId();
  const [text, setText] = useState("");
  const [allGot, setAllGot] = useState(false);
  const items = rec?.items ?? [];
  const names = pastedNames(
    text,
    items.map((i) => i.name),
  );
  const skipped = text.split(/\r?\n/).filter((l) => l.trim()).length - names.length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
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
          <button type="submit" form={formId} className="btn btn-ink" disabled={!names.length}>
            {names.length ? `Añadir ${names.length}` : "Añadir"}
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
          <p className="hint" id={`${formId}-nota`} aria-live="polite">
            {names.length
              ? `Entran ${names.length}${skipped > 0 ? `; ${skipped} ${skipped === 1 ? "repetido se queda" : "repetidos se quedan"} fuera` : ""}.`
              : "Pega los nombres: las viñetas y los números de delante se quitan solos."}
          </p>
        </div>
        <label className="check">
          <input type="checkbox" checked={allGot} onChange={(e) => setAllGot(e.target.checked)} />
          Ya los tengo todos (entran como conseguidos, sin fecha)
        </label>
      </form>
    </Dialog>
  );
}
