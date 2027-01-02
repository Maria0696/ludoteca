"use client";

import { usePathname } from "next/navigation";
import { AchievementWatch } from "@/lib/achievement-sync";
import { MetacriticWatch } from "@/lib/metacritic-sync";
import { TrophyWatch } from "@/lib/trophy-sync";
import { LaunchWatch } from "@/lib/launch-sync";
import { PriceWatch } from "@/lib/price-sync";
import { LibraryProvider } from "@/lib/store";
import { PlayLayer } from "../play/PlayLayer";
import { AddGameProvider } from "../game/AddGameProvider";
import { AppToaster } from "./AppToaster";
import { BottomNav } from "./BottomNav";
import { ServiceWorker } from "./ServiceWorker";
import { StateGate } from "./StateGate";
import { TopBar } from "./TopBar";
import { useShortcuts } from "./useShortcuts";
import styles from "./shell.module.css";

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
        <MetacriticWatch />
        <TrophyWatch />
        <a href="#contenido" className={styles.skip}>
          Saltar al contenido
        </a>
        <TopBar />
        <main id="contenido" className={styles.main} tabIndex={-1}>
          <StateGate>{children}</StateGate>
        </main>
        <PlayLayer />
        <BottomNav />
        <AppToaster />
        <ServiceWorker />
      </AddGameProvider>
    </LibraryProvider>
  );
}
