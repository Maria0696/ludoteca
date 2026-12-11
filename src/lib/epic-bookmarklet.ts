/*
 * El marcador de los logros de Epic: se arrastra desde Ajustes a la barra de marcadores y se pulsa en la página de logros
 * de un juego en la web de Epic. Lee las tarjetas y copia sus textos tal cual (la Ludoteca los interpreta: ver epic.ts),
 * en el formato `{"ludoteca":"logros-epic","v":1,…}`.
 *
 * Va escrito como texto, no como función, para que nada del empaquetado se cuele dentro: tiene que funcionar solo, en
 * la página de otro. No se fía de las clases (`css-pd5zqt`), que Epic cambia sin avisar, sino de sus `data-testid` y
 * de los textos. Cada tarjeta se encuentra desde su rareza, su descripción o el icono de su XP (los ocultos pueden no
 * tener las dos primeras), subiendo mientras haya un solo nombre (`strong`) dentro.
 */
export const EPIC_BOOKMARKLET_SOURCE = `(() => {
  const clean = (s) => (s || "").replace(/\\s+/g, " ").trim();
  const text = (el) => (el ? clean(el.textContent) || null : null);
  const starts = document.querySelectorAll('[data-testid="rarity-message"], [data-testid="achievement-description"], [data-testid="icon"]');
  const cards = [];
  for (const start of starts) {
    let card = start;
    while (card.parentElement && card.parentElement !== document.documentElement && card.parentElement.querySelectorAll("strong").length <= 1) card = card.parentElement;
    if (card.querySelector("strong") && !cards.includes(card)) cards.push(card);
  }
  const last = (card, re) => {
    const found = Array.from(card.querySelectorAll("*")).filter((e) => re.test(clean(e.textContent)));
    return found.length ? text(found[found.length - 1]) : null;
  };
  const logros = cards
    .map((card) => {
      const img = Array.from(card.querySelectorAll("img")).find((i) => /epic-achievements/.test(i.currentSrc || i.src));
      return {
        nombre: text(card.querySelector("strong")),
        descripcion: text(card.querySelector('[data-testid="description"]')),
        imagen: img ? img.currentSrc || img.src : null,
        exp: last(card, /^\\d+\\s*de\\s*EXP$/i),
        rareza: text(card.querySelector('[data-testid="rarity-message"]')),
        desbloqueado: last(card, /^Desbloqueado:\\s*\\S/i),
      };
    })
    .filter((l) => l.nombre && (l.exp || l.rareza || l.descripcion));
  if (!logros.length) {
    alert("Aquí no veo logros. Abre los logros de un juego en Epic.");
    return;
  }
  const juego = text(document.querySelector("h1")) || clean(document.title);
  const m = (document.body.innerText || "").match(/(\\d+)\\s*\\/\\s*(\\d+)\\s+logros/i);
  const total = m ? Number(m[2]) : null;
  const json = JSON.stringify({ ludoteca: "logros-epic", v: 1, juego, total, logros });
  const n = logros.length;
  const done = () =>
    alert(
      total && n < total
        ? "Solo veo " + n + " de " + total + ": baja hasta el final y vuelve a pulsar."
        : "Copiados " + n + (n === 1 ? " logro" : " logros") + " de «" + juego + "». Pégalos en su ficha de la Ludoteca.",
    );
  const fallback = () => {
    const area = document.createElement("textarea");
    area.value = json;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (e) {}
    area.remove();
    if (ok) done();
    else prompt("No he podido copiarlo solo. Cópialo de aquí y pégalo en la Ludoteca:", json);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(json).then(done, fallback);
  else fallback();
})()`;

/** El enlace para arrastrar a la barra de marcadores. */
export const EPIC_BOOKMARKLET_HREF = `javascript:${encodeURIComponent(EPIC_BOOKMARKLET_SOURCE)}`;
