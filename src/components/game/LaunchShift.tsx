import { launchShort } from "@/lib/launch";
import styles from "./launch-shift.module.css";

/** La etiqueta «se retrasa» (naranja) o «se adelanta» (verde) de un deseo cuya fecha de salida ha movido IGDB hace poco. */
export function ShiftChip({ kind }: { kind: "late" | "early" }) {
  return (
    <span className={styles.chip} data-kind={kind}>
      {kind === "late" ? "se retrasa" : "se adelanta"}
    </span>
  );
}

/** La fecha de antes, tachada: «antes: 10 dic 2026». */
export function ShiftBefore({ kind, before, today }: { kind: "late" | "early"; before: string; today: string }) {
  return (
    <span className={styles.before} data-kind={kind}>
      antes: <s>{launchShort(before, today)}</s>
    </span>
  );
}
