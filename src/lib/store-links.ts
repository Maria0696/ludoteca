import type { WishItem } from "./model";
import { eshopKind } from "./price-watch";

/*
 * Adónde lleva la casilla de cada tienda en la tira de precios de un deseo: a su ficha, si la app la sabe (Steam por su
 * número, el eShop por su código), o a la búsqueda del título en esa tienda (en España). Las tiendas que no conoce, a
 * ningún sitio. Comprobadas a mano en diciembre de 2026.
 */

type Search = (q: string) => string;

/** Cada tienda, por cómo se suele escribir su nombre (sin mayúsculas ni tildes), con su búsqueda. */
const SEARCHES: { names: RegExp; search: Search }[] = [
  { names: /^steam$/, search: (q) => `https://store.steampowered.com/search/?term=${q}` },
  { names: /^(nintendo )?eshop$/, search: (q) => `https://www.nintendo.com/es-es/Buscar/Buscar-299117.html?q=${q}` },
  { names: /^(playstation|psn?)( store)?$/, search: (q) => `https://store.playstation.com/es-es/search/${q}` },
  { names: /^epic( games)?( store)?$/, search: (q) => `https://store.epicgames.com/es-ES/browse?q=${q}&sortBy=relevancy&sortDir=DESC` },
  { names: /^ubisoft( store| connect)?$/, search: (q) => `https://store.ubisoft.com/es/search?q=${q}` },
  { names: /^game$/, search: (q) => `https://www.game.es/buscar/${q}` },
  { names: /^instant ?gaming$/, search: (q) => `https://www.instant-gaming.com/es/busquedas/?query=${q}` },
  { names: /^cex$/, search: (q) => `https://es.webuy.com/search?stext=${q}` },
  { names: /^amazon( es)?$/, search: (q) => `https://www.amazon.es/s?k=${q}` },
  { names: /^gog( com)?$/, search: (q) => `https://www.gog.com/es/games?query=${q}` },
  { names: /^(xbox|microsoft)( store)?$/, search: (q) => `https://www.xbox.com/es-ES/search/results/games?q=${q}` },
  { names: /^eneba$/, search: (q) => `https://www.eneba.com/es/store?text=${q}` },
  { names: /^wallapop$/, search: (q) => `https://es.wallapop.com/app/search?keywords=${q}` },
  { names: /^meta( quest| horizon)?( store)?$/, search: (q) => `https://www.meta.com/es-es/experiences/search/?q=${q}` },
];

const plain = (store: string) =>
  store
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Tiendas que solo venden juegos digitales (claves o descargas). Game, CEX, Amazon o Wallapop venden en caja. */
const DIGITAL =
  /^((nintendo )?eshop|steam|(playstation|psn?)( store)?|epic( games)?( store)?|ubisoft( store| connect)?|instant ?gaming|gog( com)?|(xbox|microsoft)( store)?|eneba|meta( quest| horizon)?( store| link)?|ea( app)?)$/;

/** El formato de lo comprado en una tienda: digital si solo vende digital; si no (o no se conoce), físico. */
export function storeFormat(store: string | null | undefined): "digital" | "fisico" {
  return store && DIGITAL.test(plain(store)) ? "digital" : "fisico";
}

/** El enlace de una tienda para un deseo, o `null` si la app no conoce esa tienda. */
export function storeLink(store: string | null | undefined, wish: Pick<WishItem, "title" | "steamAppId" | "eshopNsuid">): string | null {
  if (!store) return null;
  const name = plain(store);
  if (name === "steam" && wish.steamAppId != null) return `https://store.steampowered.com/app/${wish.steamAppId}/`;
  if (/^(nintendo )?eshop$/.test(name) && wish.eshopNsuid) {
    // La tienda lleva a la ficha del juego en nintendo.es: de un juego, por «titles»; de un lote, por «bundles».
    const kind = eshopKind(wish.eshopNsuid);
    if (kind !== "extra") return `https://ec.nintendo.com/ES/es/${kind === "lote" ? "bundles" : "titles"}/${wish.eshopNsuid}`;
  }
  const found = SEARCHES.find((s) => s.names.test(name));
  return found ? found.search(encodeURIComponent(wish.title.trim())) : null;
}
