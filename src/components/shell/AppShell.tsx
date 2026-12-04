"use client";

import { usePathname } from "next/navigation";
import { Toaster } from "sonner";
import { AchievementWatch } from "@/lib/achievement-sync";
import { LaunchWatch } from "@/lib/launch-sync";
import { PriceWatch } from "@/lib/price-sync";
import { LibraryProvider } from "@/lib/store";
import { AddGameProvider } from "../game/AddGameProvider";
import { BottomNav } from "./BottomNav";
import { ServiceWorker } from "./ServiceWorker";
import { StateGate } from "./StateGate";
import { TopBar } from "./TopBar";
import { useShortcuts } from "./useShortcuts";
import styles from "./shell.module.css";

function AppToaster() {
  return (
    <Toaster
      position="bottom-center"
      offset={24}
      mobileOffset={{ bottom: "calc(var(--bottombar) + 12px)" }}
      toastOptions={{ className: styles.toast }}
    />
  );
}

/** Los atajos necesitan el alta: viven dentro de su proveedor. */
function Shortcuts() {
  useShortcuts();
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/entrar")) {
    return (
      <>
        {children}
        <AppToaster />
        <ServiceWorker />
      </>
    );
  }
  return (
    <LibraryProvider>
      <AddGameProvider>
        <Shortcuts />
        <PriceWatch />
        <LaunchWatch />
        <AchievementWatch />
        <a href="#contenido" className={styles.skip}>
          Saltar al contenido
        </a>
        <TopBar />
        <main id="contenido" className={styles.main} tabIndex={-1}>
          <StateGate>{children}</StateGate>
        </main>
        <BottomNav />
        <AppToaster />
        <ServiceWorker />
      </AddGameProvider>
    </LibraryProvider>
  );
}
