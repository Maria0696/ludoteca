"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Cover } from "@/components/ui/Cover";
import { Dialog } from "@/components/ui/Dialog";
import type { VersionsResponse } from "@/lib/catalog";
import { refreshLaunch } from "@/lib/launch-sync";
import type { WishItem } from "@/lib/model";
import { useLibrary } from "@/lib/store";
import { groupWishes, missingPlatforms, ownedGame, platformList, platformWish, wishedPlatforms } from "@/lib/wish-groups";
import styles from "./wishlist.module.css";

/** En qué plataformas salió cada juego deseado, por su número de IGDB, y cuándo se miró (se vuelve a mirar a la semana). */
const PLATFORMS_KEY = "ludoteca:deseos-plataformas-igdb";
/** Las propuestas que no quisiste («1234:PS5»): no vuelven a salir. */
const DISMISSED_KEY = "ludoteca:deseos-plataformas-descartadas";
/** «Ahora no»: hasta que cierres la pestaña. */
const LATER_KEY = "ludoteca:deseos-plataformas-luego";
const WEEK = 7 * 24 * 60 * 60 * 1000;

type Cache = { checked: string; platforms: Record<string, string[]> };

function readJson<T>(storage: Storage, key: string, fallback: T): T {
  try {
    return (JSON.parse(storage.getItem(key) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
}

const dismissKey = (igdbId: number, platform: string) => `${igdbId}:${platform.trim().toLowerCase()}`;
const igdbOf = (group: WishItem[]) => group.find((w) => w.igdbId != null)?.igdbId ?? null;

/**
 * Las plataformas en las que salió cada juego deseado, según IGDB (de 50 en 50). Se guardan una semana; si aparece un
 * deseo nuevo, se pregunta solo por él. Si IGDB no responde, no hay propuestas: no es nada que avisar.
 */
function useIgdbPlatforms(ids: number[]): Record<string, string[]> | null {
  // Lo guardado, si es de esta semana. (La lista de deseos solo se pinta en el navegador: aquí siempre hay `window`.)
  const [cache, setCache] = useState<Cache | null>(() => {
    const saved = typeof window === "undefined" ? null : readJson<Cache | null>(window.localStorage, PLATFORMS_KEY, null);
    return saved && Date.now() - new Date(saved.checked).getTime() < WEEK ? saved : null;
  });
  const todo = ids.filter((id) => !(String(id) in (cache?.platforms ?? {})));
  const key = todo.join(",");
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const asked = key.split(",").map(Number);
    const parts: number[][] = [];
    for (let i = 0; i < asked.length; i += 50) parts.push(asked.slice(i, i + 50));
    void Promise.all(
      parts.map((igdbIds) =>
        fetch("/api/catalogo/versiones", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ igdbIds }) })
          .then((r) => r.json() as Promise<VersionsResponse>)
          .then((r) => (r.ok ? (r.platforms ?? {}) : null)),
      ),
    )
      .then((found) => {
        if (!alive || found.some((f) => f == null)) return;
        setCache((prev) => {
          // Los que IGDB no devuelve, sin plataformas: así no se vuelve a preguntar por ellos hasta la semana que viene.
          const next: Cache = {
            checked: prev?.checked ?? new Date().toISOString(),
            platforms: { ...prev?.platforms, ...Object.fromEntries(asked.map((id) => [String(id), [] as string[]])), ...Object.assign({}, ...found) },
          };
          window.localStorage.setItem(PLATFORMS_KEY, JSON.stringify(next));
          return next;
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);
  return todo.length ? null : (cache?.platforms ?? {});
}

/**
 * «A 12 de tus deseos les faltan plataformas»: las plataformas en las que salió cada juego (según IGDB) que aún no
 * deseas, para añadirlas de una vez. Marcadas todas, salvo Xbox y en las que ya lo tienes; las que dejes sin marcar no
 * vuelven a proponerse. Con «Ahora no», se calla hasta la próxima vez que abras la app.
 */
export function CompletePlatforms() {
  const { library, actions } = useLibrary();
  const groups = useMemo(() => groupWishes(library.wishlist.filter((w) => !w.demo)), [library.wishlist]);
  const ids = useMemo(() => [...new Set(groups.flatMap((g) => igdbOf(g) ?? []))].sort((a, b) => a - b), [groups]);
  const platforms = useIgdbPlatforms(ids);
  const [dismissed, setDismissed] = useState<string[]>(() => (typeof window === "undefined" ? [] : readJson<string[]>(window.localStorage, DISMISSED_KEY, [])));
  const [later, setLater] = useState(() => typeof window === "undefined" || window.sessionStorage.getItem(LATER_KEY) === "1");
  const [open, setOpen] = useState(false);

  const missing = useMemo(() => {
    if (!platforms) return [];
    const gone = new Set(dismissed);
    const owned = (group: WishItem[]) => ownedGame(library, group.map((w) => w.igdbId), platformWish(group, "", null).title)?.platforms ?? [];
    return missingPlatforms(groups, platforms, owned)
      .map((m): Missing => ({ ...m, owned: owned(m.group), choices: m.choices.filter((c) => !gone.has(dismissKey(igdbOf(m.group)!, c.platform))) }))
      .filter((m) => m.choices.length);
  }, [platforms, dismissed, groups, library]);

  if (!missing.length || (later && !open)) return null;
  const n = missing.length;
  return (
    <>
      <div className={`notice ${styles.completeNotice}`} role="region" aria-label="Plataformas que faltan">
        <p>
          A {n} de tus deseos {n === 1 ? "le faltan" : "les faltan"} plataformas en las que han salido.
        </p>
        <div className={styles.completeActions}>
          <button type="button" className="btn btn-sm btn-ink" onClick={() => setOpen(true)}>
            Revisar
          </button>
          <button
            type="button"
            className="btn btn-sm btn-quiet"
            onClick={() => {
              window.sessionStorage.setItem(LATER_KEY, "1");
              setLater(true);
            }}
          >
            Ahora no
          </button>
        </div>
      </div>
      {open && (
        <CompleteDialog
          missing={missing}
          onClose={() => setOpen(false)}
          onSave={(add, drop) => {
            for (const { group, platform } of add) void refreshLaunch(actions.addWish(platformWish(group, platform, null)), actions.updateWish);
            const next = [...new Set([...dismissed, ...drop.map(({ group, platform }) => dismissKey(igdbOf(group)!, platform))])];
            window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
            setDismissed(next);
            if (add.length) toast(`${add.length} ${add.length === 1 ? "plataforma añadida" : "plataformas añadidas"} a tu lista de deseos`);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

type Choice = { group: WishItem[]; platform: string };
type Missing = { group: WishItem[]; owned: string[]; choices: { platform: string; checked: boolean }[] };

/** Cada juego con lo que ya deseas y una casilla por plataforma que le falta. */
function CompleteDialog({
  missing,
  onClose,
  onSave,
}: {
  missing: Missing[];
  onClose: () => void;
  onSave: (add: Choice[], drop: Choice[]) => void;
}) {
  const key = (group: WishItem[], platform: string) => `${group[0].id}:${platform}`;
  const [checked, setChecked] = useState<Set<string>>(() => new Set(missing.flatMap((m) => m.choices.filter((c) => c.checked).map((c) => key(m.group, c.platform)))));
  const all = missing.flatMap((m) => m.choices.map((c) => ({ group: m.group, platform: c.platform })));
  const add = all.filter((p) => checked.has(key(p.group, p.platform)));
  const toggle = (k: string) =>
    setChecked((set) => {
      const next = new Set(set);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Plataformas que faltan en tus deseos"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-ink" onClick={() => onSave(add, all.filter((p) => !checked.has(key(p.group, p.platform))))}>
            {add.length ? `Añadir ${add.length} ${add.length === 1 ? "plataforma" : "plataformas"}` : "Guardar"}
          </button>
        </>
      }
    >
      <p className="hint">
        Según IGDB, han salido también en estas. Xbox y las que ya tienes van sin marcar; las que dejes sin marcar no se te volverán a proponer.
      </p>
      <ul className={styles.completeList}>
        {missing.map(({ group, owned, choices }) => {
          const { title, coverUrl } = platformWish(group, "", null);
          const wished = wishedPlatforms(group);
          return (
            <li key={group[0].id} className={styles.completeItem}>
              <Cover src={coverUrl ?? null} title={title} sizes="56px" className={styles.completeCover} />
              <div>
                <p className={styles.completeTitle}>{title}</p>
                <p className={styles.completeHave}>{wished.length ? `ya: ${platformList(wished)}` : "ya: cualquier plataforma"}</p>
                <div className={styles.platformChecks} role="group" aria-label={`Plataformas para ${title}`}>
                  {choices.map((c) => (
                    <label key={c.platform} className="check">
                      <input type="checkbox" checked={checked.has(key(group, c.platform))} onChange={() => toggle(key(group, c.platform))} />
                      <span>{c.platform}</span>
                      {owned.some((o) => o.toLowerCase() === c.platform.toLowerCase()) && <small className={styles.storeKind}>ya lo tienes</small>}
                    </label>
                  ))}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
