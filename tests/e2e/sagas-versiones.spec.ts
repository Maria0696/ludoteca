import { expect, test } from "@playwright/test";
import { originalsFrom } from "../../src/lib/igdb-maps";
import { type Versionable, foldVersions, suggestJoins, titleVersionOf } from "../../src/lib/versions";

/* Sagas con muchas versiones de cada juego (Rayman): cada juego una vez, con sus versiones dentro. */

const v = (igdbId: number, title: string, releaseDate: string | null, versionOf: number | null = null): Versionable => ({ igdbId, title, releaseDate, versionOf });
const rayman = v(1, "Rayman", "1995-09-01");
const rayman2 = v(2, "Rayman 2: The Great Escape", "1999-10-29");
const gold = v(3, "Rayman Gold", "1997-01-01");
const forever = v(4, "Rayman Forever", "1998-01-01");
const hd2 = v(5, "Rayman 2: The Great Escape HD", "2011-01-01");
const origins = v(6, "Rayman Origins", "2011-11-15");
const advance = v(7, "Rayman Advance", "2001-06-21");
const r3d = v(8, "Rayman 3D", "2011-03-25");
const all = [rayman, rayman2, gold, forever, hd2, origins, advance, r3d];

test("la regla del título junta las ediciones y no los juegos distintos", () => {
  expect(titleVersionOf(gold, all)).toBe(1);
  expect(titleVersionOf(forever, all)).toBe(1);
  expect(titleVersionOf(hd2, all)).toBe(2);
  // Por el título corto: «Rayman 2 HD» es Rayman 2, no Rayman (gana el título más largo).
  expect(titleVersionOf(v(9, "Rayman 2 HD", "2012-01-01"), all)).toBe(2);
  // Ni juegos distintos ni plataformas: Origins es otro juego, y Advance y 3D no se adivinan por el título.
  for (const x of [origins, advance, r3d, rayman, rayman2]) expect(titleVersionOf(x, all), x.title).toBeNull();
  // Una edición anterior al original, o sin fechas, no se junta.
  expect(titleVersionOf(v(10, "Rayman Gold", "1990-01-01"), all)).toBeNull();
  expect(titleVersionOf(v(11, "Rayman Gold", null), all)).toBeNull();
  expect(titleVersionOf(gold, [v(1, "Rayman", null)])).toBeNull();
  // Solo palabras de edición, o el mismo título: nada.
  expect(titleVersionOf(v(12, "Gold", "2000-01-01"), [v(13, "Gold", "1999-01-01")])).toBeNull();
  expect(titleVersionOf(v(14, "Rayman", "2000-01-01"), all)).toBeNull();
  // Varias palabras de edición seguidas, y sin distinguir mayúsculas ni signos.
  expect(titleVersionOf(v(15, "RAYMAN: Collector's Edition", "2002-01-01"), all)).toBe(1);
  expect(titleVersionOf(v(16, "Rayman - Game of the Year Edition", "2002-01-01"), all)).toBe(1);
});

test("plegar usa lo que dice IGDB, luego el título, y no se cuelga con ciclos", () => {
  const titles = (groups: { lead: Versionable; versions: Versionable[] }[]) => groups.map((g) => [g.lead.title, g.versions.map((x) => x.title)]);
  // Advance es versión de Rayman porque lo dice IGDB; Gold, por el título; 3D, porque lo puso ella (de Rayman 2).
  expect(titles(foldVersions([rayman, gold, rayman2, { ...advance, versionOf: 1 }, { ...r3d, versionOf: 2 }, origins]))).toEqual([
    ["Rayman", ["Rayman Gold", "Rayman Advance"]],
    ["Rayman 2: The Great Escape", ["Rayman 3D"]],
    ["Rayman Origins", []],
  ]);
  // En las listas de IGDB, 0 solo dice que IGDB no lo relaciona con nada: se mira el título.
  expect(titles(foldVersions([rayman, { ...gold, versionOf: 0 }]))).toEqual([
    ["Rayman", ["Rayman Gold"]],
  ]);
  // Un círculo (datos viejos) no agrupa ni se cuelga: cada uno, una vez.
  const a = v(20, "A", "2000-01-01", 21);
  const b = v(21, "B", "2001-01-01", 20);
  expect(titles(foldVersions([a, b])).flatMap(([lead, versions]) => [lead, ...versions]).sort()).toEqual(["A", "B"]);
});

test("de qué es versión cada juego, según IGDB: port, remaster y edición; sin original, 0", () => {
  const parents = [{ id: 1, ports: [7, 99] }, { id: 2, remasters: [5] }];
  expect(originalsFrom([1, 2, 3, 5, 7], parents, [{ id: 3, version_parent: { id: 1 } }, { id: 1, version_parent: null }])).toEqual({ "1": 0, "2": 0, "3": 1, "5": 2, "7": 1 });
});

test("«Juntar versiones» sugiere las ediciones sueltas, y no las ya juntadas", () => {
  const stops = [rayman, { ...gold, versionOf: 0 }, { ...forever, versionOf: 1 }, rayman2, hd2, origins, r3d];
  expect(suggestJoins(stops).map((s) => [s.item.title, s.leadIgdbId])).toEqual([
    ["Rayman Gold", 1],
    ["Rayman 2: The Great Escape HD", 2],
  ]);
});
