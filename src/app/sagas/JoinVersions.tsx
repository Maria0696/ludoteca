"use client";

import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import type { Game, SagaExtra } from "@/lib/model";
import { type Stop, type Story, storyGroups, storyStops } from "@/lib/sagas";
import { suggestJoins } from "@/lib/versions";
import styles from "./sagas.module.css";

/** Un cambio de «Juntar versiones»: esta parada pasa a ser versión del juego con este número de IGDB. */
export type VersionChange = { stop: Stop; versionOf: number };

const infoOf = (s: Stop): Game | SagaExtra => (s.kind === "juego" ? s.game : s.extra);
const yearOf = (s: Stop) => infoOf(s).releaseDate?.slice(0, 4) ?? "Sin fecha";

/**
 * «Juntar versiones», en un cuadro aparte: arriba, las ediciones que la app reconoce por el título (marcadas); abajo, a
 * mano: se marcan las paradas que son el mismo juego y se elige cuál es la principal. El principal tiene que venir de
 * IGDB, porque las versiones apuntan a su número.
 */
export function JoinVersions({ story, onJoin, onClose }: { story: Story; onJoin: (changes: VersionChange[]) => void; onClose: () => void }) {
  const [unticked, setUnticked] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [lead, setLead] = useState<string | null>(null);

  const stops = storyStops(story, "lanzamiento");
  const stopOf = new Map(stops.map((s) => [infoOf(s), s]));
  const byIgdb = new Map(stops.flatMap((s) => (infoOf(s).igdbId != null ? [[infoOf(s).igdbId!, s] as const] : [])));
  const suggestions = suggestJoins(stops.map(infoOf)).flatMap(({ item, leadIgdbId }) => {
    const stop = stopOf.get(item);
    const into = byIgdb.get(leadIgdbId);
    return stop && into ? [{ stop, into }] : [];
  });
  const ticked = suggestions.filter((s) => !unticked.includes(s.stop.id));

  const groups = storyGroups(story, "lanzamiento");
  const chosen = groups.filter((g) => picked.includes(g.lead.id)).map((g) => g.lead);
  const leads = chosen.filter((s) => infoOf(s).igdbId != null);
  const main = leads.find((s) => s.id === lead) ?? leads[0];

  function joinManual() {
    if (!main) return;
    onJoin(chosen.filter((s) => s !== main).map((stop) => ({ stop, versionOf: infoOf(main).igdbId! })));
    setPicked([]);
    setLead(null);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Juntar versiones de «${story.name}»`}
      footer={
        <button type="button" className="btn" onClick={onClose}>
          Listo
        </button>
      }
    >
      <div className={styles.review}>
        {suggestions.length > 0 && (
          <section className={styles.joinSection} aria-labelledby="juntar-sugerencias">
            <h3 id="juntar-sugerencias" className={styles.joinTitle}>
              La app cree que estas son versiones
            </h3>
            <ul className={styles.joinList}>
              {suggestions.map(({ stop, into }) => (
                <li key={stop.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!unticked.includes(stop.id)}
                      onChange={(e) => setUnticked(e.target.checked ? unticked.filter((id) => id !== stop.id) : [...unticked, stop.id])}
                    />
                    <span>
                      {infoOf(stop).title} <span className={styles.joinArrow}>→</span> dentro de {infoOf(into).title}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <div>
              <button
                type="button"
                className="btn btn-ink btn-sm"
                disabled={!ticked.length}
                onClick={() => onJoin(ticked.map(({ stop, into }) => ({ stop, versionOf: infoOf(into).igdbId! })))}
              >
                Juntar las marcadas
              </button>
            </div>
          </section>
        )}

        <section className={styles.joinSection} aria-labelledby="juntar-a-mano">
          <h3 id="juntar-a-mano" className={styles.joinTitle}>
            A mano
          </h3>
          <p className={styles.hint}>Marca las paradas que son el mismo juego y elige cuál es el principal.</p>
          <ul className={styles.joinList} aria-label="Paradas de la saga">
            {groups.map((g) => (
              <li key={g.lead.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={picked.includes(g.lead.id)}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, g.lead.id] : picked.filter((id) => id !== g.lead.id))}
                  />
                  <span>
                    {infoOf(g.lead).title}
                    <span className={styles.joinMeta}>
                      {" · "}
                      {yearOf(g.lead)}
                      {g.versions.length > 0 && ` · ${g.versions.length} dentro`}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {chosen.length >= 2 &&
            (main ? (
              <div className={styles.joinLead}>
                <label className={styles.field}>
                  <span>Principal</span>
                  <select className={styles.versionSelect} aria-label="Juego principal" value={main.id} onChange={(e) => setLead(e.target.value)}>
                    {leads.map((s) => (
                      <option key={s.id} value={s.id}>
                        {infoOf(s).title}
                      </option>
                    ))}
                  </select>
                </label>
                <div>
                  <button type="button" className="btn btn-ink btn-sm" onClick={joinManual}>
                    Juntar {chosen.length}
                  </button>
                </div>
              </div>
            ) : (
              <p className={styles.hint} role="alert">
                Ninguno de los marcados viene de IGDB, así que no puede ser el principal. Marca también el original.
              </p>
            ))}
        </section>
      </div>
    </Dialog>
  );
}
