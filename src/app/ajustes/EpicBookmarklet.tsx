"use client";

import { Trophy } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { EPIC_BOOKMARKLET_HREF } from "@/lib/epic-bookmarklet";
import styles from "./settings.module.css";

/**
 * En «Traer juegos»: el marcador de los logros de Epic, para arrastrarlo a la barra de marcadores. Epic no deja que la
 * Ludoteca los pida, pero en su web, con tu sesión, el marcador los copia y se pegan en la ficha del juego.
 */
export function EpicBookmarklet() {
  const headingId = useId();
  const link = useRef<HTMLAnchorElement>(null);
  const [hint, setHint] = useState(false);

  // React no deja poner un `href` con `javascript:`: se pone a mano.
  useEffect(() => {
    link.current?.setAttribute("href", EPIC_BOOKMARKLET_HREF);
  }, []);

  return (
    <section className={styles.steamProfile} aria-labelledby={headingId}>
      <h3 id={headingId}>Logros de Epic</h3>
      <p className={styles.epicText}>Epic no deja que la Ludoteca los pida, pero tú puedes copiarlos desde su web con este botón:</p>
      <ol className={styles.epicSteps}>
        <li>Arrastra el botón amarillo a tu barra de marcadores.</li>
        <li>En Epic, abre tus logros de un juego (tu nombre → Mis logros → el juego) y pulsa el marcador.</li>
        <li>En la ficha de ese juego aquí, «Pegar una lista» y pega.</li>
      </ol>
      <p>
        <a
          ref={link}
          className={`btn btn-ink ${styles.epicButton}`}
          title="Arrástralo a la barra de marcadores"
          onClick={(e) => {
            e.preventDefault();
            setHint(true);
          }}
        >
          <Trophy size={16} aria-hidden />
          Copiar para la Ludoteca
        </a>
      </p>
      <p className="hint" aria-live="polite">
        {hint ? "Arrástralo a la barra de marcadores; se usa en la web de Epic" : ""}
      </p>
    </section>
  );
}
