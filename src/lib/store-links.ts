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
  // La web de EA no deja comprobar su búsqueda (corta a los navegadores automáticos): lleva a su catálogo.
  { names: /^ea( app| store)?$/, search: (q) => `https://www.ea.com/es/games/library?q=${q}` },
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

/**
 * Las tiendas de cada plataforma que salen siempre en la tira de un deseo, aunque aún no haya precio (entonces, una
 * casilla para ir a mirarlo). Epic Games, Ubisoft y EA no van aquí: salen solo si venden el juego (IsThereAnyDeal les
 * pone precio). Las plataformas sin lista, ninguna.
 */
export const PLATFORM_STORES: Record<string, string[]> = {
  PC: ["Steam", "Instant Gaming"],
  Switch: ["Nintendo eShop", "Game", "CEX"],
  "Switch 2": ["Nintendo eShop", "Game", "CEX"],
  PS5: ["PlayStation Store", "Game", "CEX"],
  PS4: ["PlayStation Store", "Game", "CEX"],
  "PS VR2": ["PlayStation Store"],
  "Meta Quest": ["Meta Store"],
  "Xbox Series": ["Xbox Store", "Game", "CEX"],
  "Xbox One": ["Xbox Store", "Game", "CEX"],
};

/** Tiendas de juegos habituales en España, para apuntar un precio a mano. */
export const COMMON_STORES = ["Amazon", "El Corte Inglés", "Fnac", "MediaMarkt", "Carrefour", "Xtralife"];

/**
 * Las tiendas para elegir al apuntar un precio a mano: las de la plataforma, las habituales y las que ya se han usado
 * (sin repetir la misma tienda con otro nombre).
 */
export function priceStoreOptions(platform: string | null | undefined, used: (string | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const store of [...(PLATFORM_STORES[platform?.trim() ?? ""] ?? []), ...COMMON_STORES, ...used]) {
    const name = store?.trim();
    if (name && !out.some((s) => sameStore(s, name))) out.push(name);
  }
  return out;
}

/** Si dos nombres son la misma tienda («PS Store» y «PlayStation Store», «eShop» y «Nintendo eShop»). */
export function sameStore(a: string, b: string): boolean {
  const x = plain(a);
  const y = plain(b);
  if (x === y) return true;
  const found = SEARCHES.find((s) => s.names.test(x));
  return found != null && found.names.test(y);
}

/** Las tiendas de la plataforma de un deseo que aún no tienen precio (ni están ocultas): las que se pueden ir a mirar. */
export function storesToLook(wish: Pick<WishItem, "platform" | "hiddenStores">, priced: string[]): string[] {
  const hidden = wish.hiddenStores ?? [];
  return (PLATFORM_STORES[wish.platform?.trim() ?? ""] ?? []).filter((s) => !priced.some((p) => sameStore(p, s)) && !hidden.some((h) => sameStore(h, s)));
}

/** «en el eShop», «en la PlayStation Store», «en Steam». */
export function storeWhere(store: string): string {
  const name = plain(store);
  if (/^(nintendo )?eshop$/.test(name)) return "en el eShop";
  if (/^(playstation|psn?)( store)?$/.test(name)) return "en la PlayStation Store";
  return `en ${store}`;
}
