import { formatMoney } from "./format";
import { type LaunchInfo, daysBetween, launchFor, launchShift } from "./launch";
import type { WishItem } from "./model";
import type { PushPayload } from "./offer-push";
import { storeIn } from "./price-watch";
import { groupWishes } from "./wish-groups";

/*
 * El aviso de que sale un deseo: la parte sin red. La usa /api/avisos-ofertas (dos veces al día) con los deseos con
 * fecha de los que aún no se ha avisado y sus fechas de IGDB de ahora.
 */

/** Lo que se apunta de un deseo; si su fecha se ha movido, también la de antes y el día del cambio. */
export type LaunchChange = { id: string; launch: string | null; noticed: boolean; before?: string | null; changedOn?: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Hasta cuántos días después de salir se avisa todavía (por si la tarea falló esos días); después, se apunta sin avisar. */
const LATE_DAYS = 2;

/**
 * Las fechas que apuntar y los deseos de los que avisar. La fecha, la de IGDB si la hay (si no, la puesta a mano). Si su
 * día ha llegado, se apunta como avisado y, si fue hace poco, se avisa; así se avisa una vez, aunque la tarea pase dos
 * veces al día.
 */
export function planLaunches(wishes: WishItem[], fresh: Record<string, LaunchInfo>, today: string): { changes: LaunchChange[]; notify: WishItem[] } {
  const changes: LaunchChange[] = [];
  const notify: WishItem[] = [];
  for (const w of wishes) {
    const info = w.igdbId != null ? fresh[String(w.igdbId)] : undefined;
    const launch = info ? launchFor(w, info) : (w.launch ?? null);
    const out = launch != null && DAY.test(launch) && launch <= today;
    if (out && daysBetween(launch, today) <= LATE_DAYS) notify.push({ ...w, launch });
    if (out || launch !== (w.launch ?? null)) {
      const moved = launchShift(w.launch, launch);
      changes.push({ id: w.id, launch, noticed: out, ...(moved ? { before: w.launch, changedOn: today } : {}) });
    }
  }
  return { changes, notify };
}

const listOf = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} y ${items.at(-1)}` : (items[0] ?? ""));

/** La notificación: de un juego, con sus plataformas y su precio si ya se ha visto; de varios, sus nombres. */
export function launchNotification(items: WishItem[], today: string): PushPayload | null {
  if (!items.length) return null;
  const games = groupWishes(items);
  if (games.length > 1) {
    const titles = games.map((g) => [...g].sort((a, b) => a.title.length - b.title.length)[0].title);
    return { title: `Han salido ${games.length} juegos de tus deseos`, body: listOf(titles), url: "/deseos" };
  }
  const group = games[0];
  const title = [...group].sort((a, b) => a.title.length - b.title.length)[0].title;
  const isToday = group.some((w) => w.launch === today);
  const platforms = [...new Set(group.flatMap((w) => (w.platform?.trim() ? [w.platform.trim()] : [])))];
  const price = group
    .flatMap((w) => w.prices)
    .reduce<WishItem["prices"][number] | undefined>((best, p) => (!best || p.date > best.date || (p.date === best.date && p.amount < best.amount) ? p : best), undefined);
  const where = platforms.length ? `En ${listOf(platforms)}. ` : "";
  const body = price ? `${where}Ya a la venta: ${formatMoney(price.amount)}${price.store ? ` ${storeIn(price.store)}` : ""}` : `${where}Míralo en tu lista de deseos.`;
  return { title: isToday ? `¡Hoy sale ${title}!` : `Ya ha salido ${title}`, body, url: "/deseos" };
}
