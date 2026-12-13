"use client";

import { Toaster } from "sonner";
import styles from "./shell.module.css";

/**
 * Los avisos de la app. Uno sin `id` en la raíz; otro con `id` dentro de un diálogo modal que sigue abierto tras la
 * acción (el modal tapa la raíz): solo enseña los avisos dirigidos a él con `toasterId`.
 */
export function AppToaster({ id }: { id?: string }) {
  return (
    <Toaster
      id={id}
      position="bottom-center"
      // Con la barra de la partida a la vista (`--partida`), los avisos salen por encima de ella.
      offset={{ bottom: "calc(24px + var(--partida, 0px))" }}
      mobileOffset={{ bottom: "calc(var(--bottombar) + 12px + var(--partida, 0px))" }}
      toastOptions={{ className: styles.toast }}
    />
  );
}
