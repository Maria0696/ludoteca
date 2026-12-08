/*
 * La sinopsis en español: la descripción de la página de Steam del juego, si está allí. IGDB la da en inglés, y es la
 * que se guardó al añadirlo desde el catálogo.
 */

/**
 * La sinopsis que toca poner: la de Steam en español si la sinopsis está vacía o sigue siendo la de IGDB tal cual. Si
 * la escribió o la cambió ella, o no hay de Steam, ninguna (null).
 */
export function spanishSynopsis(current: string | null | undefined, igdb: string | null | undefined, steam: string | null | undefined): string | null {
  const now = current?.trim() ?? "";
  const es = steam?.trim();
  if (!es || es === now) return null;
  return !now || now === igdb?.trim() ? es : null;
}

const CHECKED = "ludoteca:sinopsis-de-steam";

/** Los juegos (por su número de IGDB) cuya sinopsis de Steam ya se miró en este navegador: no se vuelve a pedir. */
function checkedIds(): Set<number> {
  try {
    const list = JSON.parse(window.localStorage.getItem(CHECKED) ?? "[]") as unknown;
    return new Set(Array.isArray(list) ? list.filter((x): x is number => typeof x === "number") : []);
  } catch {
    return new Set();
  }
}

export const synopsisChecked = (igdbId: number) => checkedIds().has(igdbId);

export function markSynopsisChecked(igdbId: number) {
  try {
    const ids = checkedIds();
    ids.add(igdbId);
    // Los últimos 2000: de sobra para una biblioteca, sin crecer sin fin.
    window.localStorage.setItem(CHECKED, JSON.stringify([...ids].slice(-2000)));
  } catch {
    // Sin almacenamiento, se vuelve a mirar la próxima vez: no cambia nada que ya esté bien.
  }
}
