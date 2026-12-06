"use client";

import { FlaskConical, HardDrive, Plus, Search, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useLibrary } from "@/lib/store";
import { useAddGame } from "../game/AddGameProvider";
import { NAV, isActive } from "./nav";
import { QuickSearch } from "./QuickSearch";
import { SavingStatus } from "./SavingStatus";
import styles from "./shell.module.css";

export function TopBar() {
  const pathname = usePathname();
  const { mode, library } = useLibrary();
  const { open } = useAddGame();
  const hasDemo = library.games.some((g) => g.demo) || library.wishlist.some((w) => w.demo);
  // En Inicio la barra flota sobre el cartel y se vuelve sólida al bajar.
  const overlay = pathname === "/";
  // El chip se queda en iconos cuando falta sitio: su nombre dice siempre lo mismo que el texto.
  const modeLabel = [mode === "local" && "Modo local", hasDemo && "Demostración"].filter(Boolean).join(" · ");
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={[styles.top, overlay && styles.overlay, overlay && scrolled && styles.scrolled].filter(Boolean).join(" ")}>
      <Link href="/" className={styles.brand} aria-label="Ludoteca, inicio">
        Ludoteca
      </Link>

      <nav className={styles.nav} aria-label="Principal">
        {NAV.map((item) => (
          <Link key={item.href} href={item.href} aria-current={isActive(pathname, item.href) ? "page" : undefined}>
            {item.short === item.label ? (
              item.label
            ) : (
              <>
                <span className={styles.navLong}>{item.label}</span>
                <span className={styles.navShort}>{item.short}</span>
              </>
            )}
          </Link>
        ))}
      </nav>

      <div className={styles.spacer} />

      <SavingStatus />

      {(mode === "local" || hasDemo) && (
        <Link href="/ajustes" className={styles.modeChip} title="Ver detalles en Ajustes" aria-label={modeLabel}>
          {mode === "local" && (
            <>
              <HardDrive aria-hidden />
              <span className={styles.chipText}>Modo local</span>
            </>
          )}
          {mode === "local" && hasDemo && (
            <span className={styles.chipText} aria-hidden>
              ·
            </span>
          )}
          {hasDemo && (
            <>
              <FlaskConical aria-hidden className={styles.chipCompact} />
              <span className={styles.chipText}>Demostración</span>
            </>
          )}
        </Link>
      )}

      <QuickSearch className={styles.quickSearch} />

      <Link href="/biblioteca?buscar=1" className={`btn btn-quiet btn-icon ${styles.mobileOnly}`} aria-label="Buscar">
        <Search />
      </Link>
      <Link href="/ajustes" className="btn btn-quiet btn-icon" aria-label="Ajustes" aria-current={pathname.startsWith("/ajustes") || pathname.startsWith("/manual") ? "page" : undefined}>
        <Settings />
      </Link>
      <button
        type="button"
        className={`btn btn-sticker ${styles.addBtn}`}
        onClick={() => open()}
        aria-keyshortcuts="A"
        title="Añadir juego (A)"
      >
        <Plus strokeWidth={2.5} />
        <span className={styles.addLabel}>Añadir juego</span>
      </button>
    </header>
  );
}
