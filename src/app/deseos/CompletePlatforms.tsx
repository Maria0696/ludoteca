"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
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

export type Missing = { group: WishItem[]; owned: string[]; choices: { platform: string; checked: boolean }[] };

/**
 * Las plataformas en las que salió cada juego deseado (según IGDB) que aún no deseas, por su número de IGDB: Xbox y en
 * las que ya lo tienes, sin marcar; las que se dejaron sin marcar al revisarlas, ya no. `save` añade las marcadas y
 * aparta las demás para que no vuelvan a proponerse.
 */
export function useMissingPlatforms(): { byIgdb: Map<number, Missing>; save: (missing: Missing, add: string[]) => void } {
  const { library, actions } = useLibrary();
  const groups = useMemo(() => groupWishes(library.wishlist.filter((w) => !w.demo)), [library.wishlist]);
  const ids = useMemo(() => [...new Set(groups.flatMap((g) => igdbOf(g) ?? []))].sort((a, b) => a - b), [groups]);
  const platforms = useIgdbPlatforms(ids);
  const [dismissed, setDismissed] = useState<string[]>(() => (typeof window === "undefined" ? [] : readJson<string[]>(window.localStorage, DISMISSED_KEY, [])));

  const byIgdb = useMemo(() => {
    const out = new Map<number, Missing>();
    if (!platforms) return out;
    const gone = new Set(dismissed);
    const owned = (group: WishItem[]) => ownedGame(library, group.map((w) => w.igdbId), platformWish(group, "", null).title)?.platforms ?? [];
    for (const m of missingPlatforms(groups, platforms, owned)) {
      const id = igdbOf(m.group)!;
      const choices = m.choices.filter((c) => !gone.has(dismissKey(id, c.platform)));
      if (choices.length) out.set(id, { ...m, owned: owned(m.group), choices });
    }
    return out;
  }, [platforms, dismissed, groups, library]);

  const save = (missing: Missing, add: string[]) => {
    const id = igdbOf(missing.group)!;
    for (const platform of add) void refreshLaunch(actions.addWish(platformWish(missing.group, platform, null)), actions.updateWish);
    const drop = missing.choices.filter((c) => !add.includes(c.platform)).map((c) => dismissKey(id, c.platform));
    const next = [...new Set([...dismissed, ...drop])];
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    setDismissed(next);
    if (add.length) toast(`${platformWish(missing.group, "", null).title}: añadido para ${platformList(add)}`);
  };
  return { byIgdb, save };
}

/** «+ PS5, PS4»: las que se proponen marcadas, para la etiqueta junto al título. Sin ninguna, nada. */
export const missingLabel = (missing: Missing | undefined) => {
  const on = missing?.choices.filter((c) => c.checked).map((c) => c.platform) ?? [];
  return on.length ? on : null;
};

/** Las plataformas que le faltan a un juego deseado, con lo que ya deseas, en casillas. */
export function MissingDialog({ missing, onClose, onSave }: { missing: Missing; onClose: () => void; onSave: (add: string[]) => void }) {
  const [checked, setChecked] = useState<Set<string>>(() => new Set(missing.choices.filter((c) => c.checked).map((c) => c.platform)));
  const { title } = platformWish(missing.group, "", null);
  const wished = wishedPlatforms(missing.group);
  const add = missing.choices.map((c) => c.platform).filter((p) => checked.has(p));
  const toggle = (p: string) =>
    setChecked((set) => {
      const next = new Set(set);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Otras plataformas de «${title}»`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-ink" onClick={() => onSave(add)}>
            {add.length ? `Añadir ${add.length} ${add.length === 1 ? "plataforma" : "plataformas"}` : "Guardar"}
          </button>
        </>
      }
    >
      <p className="hint">
        Según IGDB, también ha salido en estas{wished.length ? ` (ya lo deseas en ${platformList(wished)})` : ""}. Xbox y en las que ya lo tienes van sin
        marcar; las que dejes sin marcar no se te volverán a proponer.
      </p>
      <div className={styles.platformChecks} role="group" aria-label={`Plataformas para ${title}`}>
        {missing.choices.map((c) => (
          <label key={c.platform} className="check">
            <input type="checkbox" checked={checked.has(c.platform)} onChange={() => toggle(c.platform)} />
            <span>{c.platform}</span>
            {missing.owned.some((o) => o.toLowerCase() === c.platform.toLowerCase()) && <small className={styles.storeKind}>ya lo tienes</small>}
          </label>
        ))}
      </div>
    </Dialog>
  );
}
