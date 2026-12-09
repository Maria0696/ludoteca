import { expect, test } from "@playwright/test";
import type { CatalogGame } from "../../src/lib/catalog";
import { type ContentRow, contentEntries, contentRows, contentsAdded } from "../../src/lib/contents";
import { type GameType, type WishItem, createGame } from "../../src/lib/model";

/* Al añadir un juego, «¿Tienes también algo de esto?»: lo que trae (los juegos de una colección, su DLC), para marcar. */

const cat = (igdbId: number, title: string, gameType: GameType): CatalogGame => ({
  igdbId,
  title,
  year: null,
  coverUrl: null,
  backdropUrl: null,
  genres: [],
  platforms: [],
  modes: [],
  moods: [],
  lengthHours: null,
  criticRating: null,
  summary: null,
  developer: null,
  franchise: null,
  saga: null,
  gameType,
  baseGame: null,
  releaseDate: null,
  ageRating: null,
});
const row = (igdbId: number, gameType: GameType): ContentRow => ({
  item: cat(igdbId, `Juego ${igdbId}`, gameType),
  group: gameType === "pack" ? "packs" : gameType === "dlc" || gameType === "expansion" ? "historias" : "juegos",
  name: `Juego ${igdbId}`,
  owned: false,
  wish: null,
  checked: true,
});
const wish = (igdbId: number, title: string) => ({ id: `w${igdbId}`, title, igdbId }) as WishItem;

test("en una colección, juegos y DLC marcados, packs desmarcados; lo que tienes, «Ya lo tienes»; lo deseado, con su deseo", () => {
  const bio = { title: "BioShock: The Collection" };
  const items = [
    cat(1, "BioShock Remastered", "remaster"),
    cat(2, "BioShock 2 Remastered", "remaster"),
    cat(3, "BioShock Infinite: The Complete Edition", "edition"),
    cat(4, "Minerva's Den", "dlc"),
    cat(5, "Skins", "pack"),
    cat(9, bio.title, "bundle"),
  ];
  const library = {
    games: [
      { ...createGame({ title: "BioShock Infinite: The Complete Edition" }), igdbId: 3 },
      { ...createGame({ title: bio.title }), igdbId: 9 },
    ],
    wishlist: [wish(2, "BioShock 2 Remastered")],
  };
  const rows = contentRows("coleccion", items, bio, library);
  expect(rows.map((r) => [r.group, r.item.igdbId, r.checked, r.owned])).toEqual([
    ["juegos", 1, true, false],
    ["juegos", 2, true, false],
    ["juegos", 3, false, true],
    ["juegos", 9, false, true],
    ["historias", 4, true, false],
    ["packs", 5, false, false],
  ]);
  expect(rows.find((r) => r.item.igdbId === 2)?.wish?.igdbId).toBe(2);
});

test("en un juego normal, su DLC desmarcado y sin lo que repite su nombre", () => {
  const ak = { title: "Batman: Arkham Knight" };
  const rows = contentRows(
    "juego",
    [cat(11, "Batman: Arkham Knight - A Matter of Family", "dlc"), cat(12, "Batman: Arkham Knight - Batgirl Skin", "pack")],
    ak,
    { games: [], wishlist: [] },
  );
  expect(rows.map((r) => [r.group, r.name, r.checked])).toEqual([
    ["historias", "A Matter of Family", false],
    ["packs", "Batgirl Skin", false],
  ]);
});

test("lo que se guarda: copia en pack en colecciones y ediciones, versionOf en el DLC", () => {
  const copy = { platform: "PS4", format: "digital" as const };
  const col = contentEntries("coleccion", { title: "BioShock: The Collection" }, null, [row(1, "remaster"), row(4, "dlc")], copy);
  expect(col.map((e) => [e.game.versionOf ?? null, e.copy.priceKind, e.copy.bundleWith])).toEqual([
    [null, "pack", "BioShock: The Collection"],
    [null, "pack", "BioShock: The Collection"],
  ]);
  const game = contentEntries("juego", { title: "Batman: Arkham Knight" }, 501, [row(11, "dlc")], copy);
  expect(game[0].game.versionOf).toBe(501);
  expect(game[0].copy.priceKind ?? null).toBeNull();
  const ed = contentEntries("edicion", { title: "Batman: Arkham City - Game of the Year Edition" }, 501, [row(21, "dlc")], copy);
  expect([ed[0].game.versionOf, ed[0].copy.priceKind, ed[0].copy.bundleWith]).toEqual([501, "pack", "Batman: Arkham City - Game of the Year Edition"]);
  expect([...col, ...game, ...ed].every((e) => e.game.status === "pendiente" && e.copy.platform === "PS4" && e.copy.format === "digital")).toBe(true);
});

test("el aviso cuenta juegos y DLC (los packs, como DLC)", () => {
  expect(contentsAdded([row(1, "remaster"), row(2, "main"), row(3, "remaster"), row(4, "pack")], "BioShock: The Collection")).toBe(
    "3 juegos y 1 DLC añadidos a BioShock: The Collection",
  );
  expect(contentsAdded([row(11, "dlc")], "Batman: Arkham Knight")).toBe("1 DLC añadido a Batman: Arkham Knight");
  expect(contentsAdded([row(1, "main")], "X")).toBe("1 juego añadido a X");
  expect(contentsAdded([row(11, "dlc"), row(12, "expansion")], "X")).toBe("2 DLC añadidos a X");
});
