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
      offset={24}
      mobileOffset={{ bottom: "calc(var(--bottombar) + 12px)" }}
      toastOptions={{ className: styles.toast }}
    />
  );
}
