import { type Page, expect, test } from "@playwright/test";
import type { CatalogGame, GameCollection } from "../../src/lib/catalog";
import { nesting } from "../../src/lib/collections";
import { type Game, type SagaExtra, createCopy, createGame } from "../../src/lib/model";
import { openApp, seedDemo, seedLibrary } from "./helpers";

/* «Lo tengo en una colección»: los juegos de un recopilatorio que tienes pasan a ser tuyos en la saga. */

test.describe("colecciones en la Biblioteca", () => {
  /* Un juego con todas sus copias en el pack de otro juego tuyo va dentro de él: la colección lo lleva dentro. */
  const game = (title: string, patch: Partial<Game> = {}): Game => ({ ...createGame({ title }), ...patch });
  const pack = (id: string, name: string) => createCopy(id, { platform: "PC", format: "digital", priceKind: "pack", bundleWith: name });
  const own = (id: string, platform = "PS4") => createCopy(id, { platform, format: "digital" });

  const remix = game("Kingdom Hearts HD 1.5 + 2.5 Remix", { gameType: "bundle" });
  const finalMix = game("Kingdom Hearts Final Mix", { releaseDate: "2013-03-14" });
  const chain = game("Kingdom Hearts Re:Chain of Memories", { releaseDate: "2013-03-14" });
  const kh2 = game("Kingdom Hearts II Final Mix", { releaseDate: "2014-10-02" });
  const kh3Bundle = game("Kingdom Hearts III + Re Mind", { gameType: "bundle" });
  const kh3 = game("Kingdom Hearts III", { igdbId: 1, gameType: "main" });
  const reMind = game("Kingdom Hearts III: Re Mind", { gameType: "expansion", versionOf: 1 });
  const origins = game("Batman: Arkham Origins", { gameType: "main" });
  const heart = game("Batman: Arkham Origins - Cold, Cold Heart", { gameType: "dlc" });
  const ethan = game("The Vanishing of Ethan Carter", { gameType: "main" });
  const redux = game("The Vanishing of Ethan Carter Redux");
  const village = game("Resident Evil Village");
  const wars = game("Star Wars: Republic Commando");
  const lonely = game("Hades");
  const GAMES = [remix, finalMix, chain, kh2, kh3Bundle, kh3, reMind, origins, heart, ethan, redux, village, wars, lonely];
  const IN_REMIX = "Kingdom Hearts HD 1.5 + 2.5 ReMIX";
  const COPIES = [
    own(remix.id),
    pack(finalMix.id, IN_REMIX),
    pack(chain.id, IN_REMIX),
    pack(kh2.id, IN_REMIX),
    pack(kh3Bundle.id, "Kingdom Hearts"),
    pack(kh3.id, kh3Bundle.title),
    pack(reMind.id, kh3Bundle.title),
    own(origins.id),
    pack(heart.id, origins.title),
    own(ethan.id),
    pack(redux.id, ethan.title),
    own(redux.id),
    pack(village.id, "Resident Evil Village: Gold Edition"),
    pack(village.id, ethan.title),
    pack(wars.id, "Star Wars Collection"),
  ];

  test("un juego con todas sus copias en el pack de otro juego tuyo va dentro de él", () => {
    const n = nesting(GAMES, COPIES);
    expect(n.parent.get(finalMix.id)?.id).toBe(remix.id);
    expect(n.included.get(remix.id)?.map((g) => g.title)).toEqual([finalMix.title, chain.title, kh2.title]);
    expect(n.parent.get(kh3.id)?.id).toBe(kh3Bundle.id);
    // Su pack no es un juego tuyo, o tiene una copia aparte, o dos packs: sueltos.
    for (const g of [kh3Bundle, wars, redux, village, lonely, remix]) expect(n.parent.has(g.id)).toBe(false);
  });

  test("el DLC sigue su versionOf; sin él, va al DLC del pack tuyo en el que viene", () => {
    const n = nesting(GAMES, COPIES);
    expect(n.parent.get(reMind.id)?.id).toBe(kh3.id);
    expect(n.dlc.get(kh3.id)?.map((g) => g.id)).toEqual([reMind.id]);
    expect(n.parent.get(heart.id)?.id).toBe(origins.id);
    expect(n.dlc.get(origins.id)?.map((g) => g.id)).toEqual([heart.id]);
    expect(n.included.has(origins.id)).toBe(false);
  });

  test("sin cadenas: lo que va dentro de otro no recibe juegos", () => {
    const lote = game("Lote All-In-One de KINGDOM HEARTS", { gameType: "bundle" });
    const copies = [...COPIES.filter((c) => c.gameId !== remix.id), pack(remix.id, lote.title)];
    const n = nesting([...GAMES, lote], copies);
    expect(n.parent.get(remix.id)?.id).toBe(lote.id);
    expect(n.parent.has(finalMix.id)).toBe(false);
    expect(n.included.has(remix.id)).toBe(false);
  });

  // Una biblioteca para verlo en pantalla: Re Mind sin versionOf, para que vaya al DLC de su pack.
  const today = new Date().toISOString();
  const libRemix = { ...remix, genres: ["Rol", "Acción"] };
  const libKh2 = { ...kh2, status: "completado" as const };
  const libKh3 = { ...kh3, status: "jugando" as const, lastPlayedAt: today };
  const libReMind = { ...reMind, versionOf: null };
  const LIB = [libRemix, finalMix, chain, libKh2, kh3Bundle, libKh3, libReMind, wars, lonely];
  const LIB_COPIES = [
    own(remix.id),
    own(remix.id, "PC"),
    pack(finalMix.id, IN_REMIX),
    pack(chain.id, IN_REMIX),
    pack(kh2.id, IN_REMIX),
    pack(kh3Bundle.id, "Kingdom Hearts"),
    pack(kh3.id, kh3Bundle.title),
    pack(reMind.id, kh3Bundle.title),
    pack(wars.id, "Star Wars Collection"),
    own(lonely.id),
  ];

  test("la colección lleva sus juegos dentro: «+N juegos», no cuentan, y buscar uno encuentra su colección", async ({ page }) => {
    await seedLibrary(page, { games: LIB, copies: LIB_COPIES });
    await page.goto("/biblioteca?agrupar=ninguno");
    // Remix (2 copias), KH III + Re Mind, Star Wars y Hades.
    await expect(page.getByText("4 títulos · 5 copias")).toBeVisible();
    const grid = page.getByRole("list", { name: "Juegos" });
    await expect(grid.getByRole("link", { name: /Re:Chain/ })).toHaveCount(0);
    await expect(grid.getByRole("link", { name: /^Kingdom Hearts III(?! \+)/ })).toHaveCount(0);
    await expect(grid.getByRole("link", { name: /^Kingdom Hearts HD 1\.5/ })).toContainText("+3 juegos");
    const bundle = grid.getByRole("link", { name: /^Kingdom Hearts III \+ Re Mind/ });
    await expect(bundle).toContainText("+1 juego");
    await expect(bundle).toContainText("+1 DLC");
    await expect(grid.getByRole("link", { name: /^Star Wars/ })).not.toContainText("juego");

    await page.getByRole("searchbox", { name: /Buscar/ }).first().fill("re:chain");
    await expect(grid.getByRole("link")).toHaveCount(1);
    await expect(grid.getByRole("link", { name: /^Kingdom Hearts HD 1\.5/ })).toBeVisible();

    await page.goto("/biblioteca?vista=lista&agrupar=ninguno");
    await expect(page.getByRole("row", { name: /Kingdom Hearts HD 1\.5/ })).toContainText("Rol, Acción · +3 juegos");

    // Inicio los sigue viendo como juegos.
    await page.goto("/");
    await expect(page.getByLabel("Partidas guardadas").getByText("Kingdom Hearts III", { exact: true })).toBeVisible();
  });

  test("en la ficha de la colección, «Incluye» con el estado de cada juego; desde uno se vuelve a la colección", async ({ page }) => {
    await seedLibrary(page, { games: LIB, copies: LIB_COPIES });
    await page.goto(`/juego/${remix.id}`);
    const panel = page.getByRole("region", { name: "Incluye" });
    await expect(panel.getByText("3 juegos · 1 superado")).toBeVisible();
    const list = panel.getByRole("list", { name: "Incluye" });
    await expect(list.getByRole("link")).toHaveText([finalMix.title, chain.title, kh2.title]);
    await panel.getByRole("combobox", { name: `Estado de ${chain.title}` }).selectOption("completado");
    await expect(panel.getByText("3 juegos · 2 superados")).toBeVisible();
    await list.getByRole("link", { name: chain.title }).click();
    await expect(page.getByRole("heading", { level: 1, name: chain.title })).toBeVisible();
    await page.getByRole("link", { name: `En «${remix.title}»` }).click();
    await expect(page.getByRole("heading", { level: 1, name: remix.title })).toBeVisible();

    // Con juegos y DLC, «Incluye» va antes; el DLC de pack vuelve a su pack.
    await page.goto(`/juego/${kh3Bundle.id}`);
    const inc = await page.getByRole("region", { name: "Incluye" }).boundingBox();
    const dlc = await page.getByRole("region", { name: "Contenido descargable" }).boundingBox();
    expect(inc!.y).toBeLessThan(dlc!.y);
    await page.goto(`/juego/${reMind.id}`);
    await expect(page.getByRole("link", { name: `DLC de «${kh3Bundle.title}»` })).toBeVisible();
    // Sin juegos dentro, no hay panel.
    await page.goto(`/juego/${wars.id}`);
    await expect(page.getByRole("heading", { level: 1, name: wars.title })).toBeVisible();
    await expect(page.getByRole("region", { name: "Incluye" })).toHaveCount(0);
  });
});

const stamp = "2026-12-08T10:00:00.000Z";
const cat = (igdbId: number, title: string, releaseDate: string): CatalogGame => ({
  igdbId,
  title,
  year: Number(releaseDate.slice(0, 4)),
  coverUrl: null,
  backdropUrl: null,
  genres: [],
  platforms: ["PS4", "PS5", "PC"],
  modes: [],
  moods: [],
  lengthHours: null,
  criticRating: null,
  summary: null,
  developer: null,
  franchise: null,
  saga: "Kingdom Hearts",
  gameType: null,
  baseGame: null,
  releaseDate,
  ageRating: null,
});
const extra = (igdbId: number, title: string, releaseDate: string, versionOf: number | null = null): SagaExtra => ({
  id: crypto.randomUUID(),
  saga: "Kingdom Hearts",
  title,
  igdbId,
  coverUrl: null,
  releaseDate,
  sagaOrder: null,
  versionOf,
  gameType: versionOf ? "expanded" : "main",
  createdAt: stamp,
  updatedAt: stamp,
});

const khfm = cat(212758, "Kingdom Hearts Final Mix", "2013-03-14");
const com = cat(214986, "Kingdom Hearts Re:Chain of Memories", "2013-03-14");
const kh2fm = cat(221998, "Kingdom Hearts II Final Mix", "2014-10-02");
const remix = cat(27979, "Kingdom Hearts HD 1.5 + 2.5 ReMIX", "2017-03-09");
const hd15 = cat(7356, "Kingdom Hearts HD 1.5 Remix", "2013-03-14");
const COLLECTIONS: Record<string, GameCollection[]> = {
  "212758": [
    { collection: remix, games: [khfm, com, kh2fm] },
    { collection: hd15, games: [khfm, com] },
  ],
};

/** Dream Drop Distance (Hades de la demostración) en la saga de Kingdom Hearts; Re:Chain of Memories (Celeste), fuera de ella. */
async function withKingdomHearts(page: Page) {
  await page.route("**/api/catalogo/colecciones**", (route) => {
    const id = new URL(route.request().url()).searchParams.get("id")!;
    return route.fulfill({ json: { ok: true, collections: COLLECTIONS[id] ?? [] } });
  });
  await page.route(/\/api\/catalogo\?id=/, (route) => {
    const id = Number(new URL(route.request().url()).searchParams.get("id"));
    return route.fulfill({ json: { ok: true, results: [kh2fm, khfm, com].filter((g) => g.igdbId === id).map((g) => ({ ...g, summary: "Sora vuelve." })) } });
  });
  await page.route("**/api/catalogo/versiones", (route) => route.fulfill({ json: { ok: true, originals: {} } }));
  await page.route("**/api/catalogo/series", (route) => route.fulfill({ json: { ok: true, sagas: {} } }));
  await seedDemo(page);
  const patches = {
    Hades: { title: "Kingdom Hearts 3D: Dream Drop Distance", igdbId: 1226, releaseDate: "2012-03-29", gameType: "main", versionOf: 0, saga: "Kingdom Hearts", sagaOrder: null },
    Celeste: { title: com.title, igdbId: com.igdbId, releaseDate: com.releaseDate, saga: null },
  };
  const extras = [
    extra(20283, "Kingdom Hearts", "2002-03-28"),
    extra(212758, "Kingdom Hearts Final Mix", "2013-03-14", 20283),
    extra(20284, "Kingdom Hearts II", "2005-12-22"),
    extra(221998, "Kingdom Hearts II Final Mix", "2014-10-02", 20284),
  ];
  await page.evaluate(
    ({ patches, extras }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("ludoteca", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("library", "readwrite");
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          const cursor = tx.objectStore("library").openCursor();
          cursor.onsuccess = () => {
            const c = cursor.result;
            if (!c) return;
            const value = c.value as { games?: Record<string, unknown>[]; extras?: unknown[] };
            for (const g of value.games ?? []) Object.assign(g, (patches as Record<string, object>)[g.title as string] ?? {});
            value.extras = [...(value.extras ?? []), ...extras];
            c.update(value);
            c.continue();
          };
        };
      }),
    { patches, extras },
  );
  await openApp(page, "/sagas?saga=Kingdom Hearts");
}

const versionsOf = (page: Page, title: string) => page.getByRole("group", { name: `Versiones de «${title}»` });

test("desde el ⋯ de un juego que no tienes, «Lo tengo en una colección» marca los juegos que trae", async ({ page }) => {
  await withKingdomHearts(page);
  await expect(versionsOf(page, "Kingdom Hearts")).toContainText("Kingdom Hearts Final Mix. No lo tienes");

  await page.getByRole("button", { name: "Opciones de «Kingdom Hearts Final Mix»" }).click();
  await page.getByRole("button", { name: "«Kingdom Hearts Final Mix»: lo tengo en una colección" }).click();
  const dialog = page.getByRole("dialog", { name: "Lo tengo en una colección" });
  await expect(dialog).toContainText("«Kingdom Hearts Final Mix» viene en estas colecciones. ¿En cuál lo tienes?");
  // La más reciente, ya elegida.
  await expect(dialog.getByRole("radio", { name: /HD 1\.5 \+ 2\.5 ReMIX/ })).toBeChecked();

  const games = dialog.getByRole("group", { name: "Juegos que trae" });
  await expect(games.getByRole("checkbox", { name: /^Kingdom Hearts Final Mix/ })).toBeChecked();
  await expect(games.getByRole("checkbox", { name: /^Kingdom Hearts Final Mix/ })).toBeDisabled();
  await expect(games.getByRole("checkbox", { name: /Re:Chain of Memories.*ya lo tienes/ })).toBeDisabled();
  await expect(games.getByRole("checkbox", { name: /^Kingdom Hearts II Final Mix/ })).toBeChecked();

  // Sin plataforma no se marca.
  await dialog.getByRole("button", { name: "Marcar 2 juegos" }).click();
  await expect(dialog.getByText("Elige la plataforma de tu colección.")).toBeVisible();
  await dialog.getByLabel("Plataforma").selectOption("PS4");
  await dialog.getByRole("radio", { name: "Digital" }).click();
  await dialog.getByRole("button", { name: "Marcar 2 juegos" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("2 juegos añadidos a tu biblioteca")).toBeVisible();

  // En la saga ya son tuyos, cada uno en su parada.
  await expect(versionsOf(page, "Kingdom Hearts")).toContainText("Pendiente");
  await expect(versionsOf(page, "Kingdom Hearts")).not.toContainText("Kingdom Hearts Final Mix. No lo tienes");
  await expect(versionsOf(page, "Kingdom Hearts II")).toContainText("Pendiente");

  // Y en la biblioteca, con su copia en la colección.
  await openApp(page, "/biblioteca?agrupar=ninguno");
  await page.getByRole("link", { name: /^Kingdom Hearts II Final Mix/ }).first().click();
  const inventory = page.getByRole("region", { name: "Tus copias" });
  await expect(inventory).toContainText("PS4");
  await expect(inventory).toContainText("Digital");
  await inventory.getByRole("button", { name: /^PS4 Digital/ }).click();
  await expect(inventory.getByRole("combobox", { name: "Cómo lo conseguiste" })).toHaveValue("pack");
  await expect(inventory).toContainText("Kingdom Hearts HD 1.5 + 2.5 ReMIX");
});

test("se puede elegir otra colección y quitar juegos; «Deshacer» lo deja como estaba", async ({ page }) => {
  await withKingdomHearts(page);
  await page.getByRole("button", { name: "Opciones de «Kingdom Hearts Final Mix»" }).click();
  await page.getByRole("button", { name: "«Kingdom Hearts Final Mix»: lo tengo en una colección" }).click();
  const dialog = page.getByRole("dialog", { name: "Lo tengo en una colección" });
  await dialog.getByRole("radio", { name: /HD 1\.5 Remix/ }).check();
  const games = dialog.getByRole("group", { name: "Juegos que trae" });
  await expect(games.getByRole("checkbox")).toHaveCount(2);
  await dialog.getByLabel("Plataforma").selectOption("PS4");
  await dialog.getByRole("button", { name: "Marcar 1 juego" }).click();
  await expect(page.getByText("«Kingdom Hearts Final Mix» añadido a tu biblioteca")).toBeVisible();
  await expect(versionsOf(page, "Kingdom Hearts")).not.toContainText("Kingdom Hearts Final Mix. No lo tienes");

  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(versionsOf(page, "Kingdom Hearts")).toContainText("Kingdom Hearts Final Mix. No lo tienes");
  await openApp(page, "/biblioteca?agrupar=ninguno");
  await expect(page.getByRole("link", { name: /^Kingdom Hearts Final Mix/ })).toHaveCount(0);
});

test("si IGDB no sabe en qué colección viene, se elige a mano con qué juego tuyo viene", async ({ page }) => {
  await withKingdomHearts(page);
  await page.getByRole("button", { name: "Opciones de «Kingdom Hearts II Final Mix»" }).click();
  await page.getByRole("button", { name: "«Kingdom Hearts II Final Mix»: lo tengo en una colección" }).click();
  const dialog = page.getByRole("dialog", { name: "Lo tengo en una colección" });
  await expect(dialog).toContainText("IGDB no sabe en qué colección viene «Kingdom Hearts II Final Mix». ¿Con qué juego tuyo lo tienes?");
  await expect(dialog.getByRole("group", { name: "Juegos que trae" })).toHaveCount(0);

  await dialog.getByRole("button", { name: "Marcar 1 juego" }).click();
  await expect(dialog.getByText("Elige con qué juego tuyo viene.")).toBeVisible();
  // Primero los de la saga; al elegirlo, su plataforma y su formato son los de tu copia.
  const host = dialog.getByLabel("Viene con");
  await expect(host.locator("optgroup").first()).toHaveAttribute("label", "De Kingdom Hearts");
  await host.selectOption({ label: "Kingdom Hearts 3D: Dream Drop Distance" });
  await expect(dialog.getByLabel("Plataforma")).not.toHaveValue("");
  await dialog.getByRole("button", { name: "Marcar 1 juego" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("«Kingdom Hearts II Final Mix» añadido a tu biblioteca")).toBeVisible();
  await expect(versionsOf(page, "Kingdom Hearts II")).toContainText("Pendiente");

  // En la biblioteca va dentro del juego que elegiste: su tarjeta lo cuenta.
  await openApp(page, "/biblioteca?agrupar=ninguno");
  await expect(page.getByRole("link", { name: /^Kingdom Hearts II Final Mix/ })).toHaveCount(0);
  await page.getByRole("link", { name: /^Kingdom Hearts 3D: Dream Drop Distance/ }).filter({ hasText: "+1 juego" }).click();
  await page.getByRole("list", { name: "Incluye" }).getByRole("link", { name: "Kingdom Hearts II Final Mix" }).click();
  // Con su ficha de IGDB, y su copia en un pack con el juego que elegiste.
  await expect(page.getByText("Sora vuelve.")).toBeVisible();
  const copies = page.getByRole("region", { name: "Tus copias" });
  await copies.getByRole("button", { name: / (Físico|Digital)/ }).first().click();
  await expect(copies).toContainText("Kingdom Hearts 3D: Dream Drop Distance");
});

test("aunque IGDB conozca colecciones, se puede elegir otro juego tuyo", async ({ page }) => {
  await withKingdomHearts(page);
  await page.getByRole("button", { name: "Opciones de «Kingdom Hearts Final Mix»" }).click();
  await page.getByRole("button", { name: "«Kingdom Hearts Final Mix»: lo tengo en una colección" }).click();
  const dialog = page.getByRole("dialog", { name: "Lo tengo en una colección" });
  await dialog.getByRole("radio", { name: /Con otro juego que tengo/ }).check();
  await expect(dialog.getByRole("group", { name: "Juegos que trae" })).toHaveCount(0);
  await dialog.getByLabel("Viene con").selectOption({ label: "Kingdom Hearts 3D: Dream Drop Distance" });
  await dialog.getByRole("button", { name: "Marcar 1 juego" }).click();
  await expect(page.getByText("«Kingdom Hearts Final Mix» añadido a tu biblioteca")).toBeVisible();
  await expect(versionsOf(page, "Kingdom Hearts")).not.toContainText("Kingdom Hearts Final Mix. No lo tienes");
});

test("en «Lo tengo en una colección», los packs (trajes, mapas) salen desmarcados; los juegos y los DLC, marcados", async ({ page }) => {
  await withKingdomHearts(page);
  const skins = { ...cat(900001, "Kingdom Hearts II Final Mix - Skins Pack", "2014-10-02"), gameType: "pack" as const };
  const story = { ...cat(900002, "Kingdom Hearts II Final Mix - Secret Episode", "2014-10-02"), gameType: "dlc" as const };
  await page.route("**/api/catalogo/colecciones**", (route) =>
    route.fulfill({ json: { ok: true, collections: [{ collection: remix, games: [khfm, com, kh2fm, story, skins] }] } }),
  );
  await page.getByRole("button", { name: "Opciones de «Kingdom Hearts Final Mix»" }).click();
  await page.getByRole("button", { name: "«Kingdom Hearts Final Mix»: lo tengo en una colección" }).click();
  const games = page.getByRole("dialog", { name: "Lo tengo en una colección" }).getByRole("group", { name: "Juegos que trae" });
  await expect(games.getByRole("checkbox", { name: /Secret Episode/ })).toBeChecked();
  await expect(games.getByRole("checkbox", { name: /Skins Pack/ })).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Marcar 3 juegos" })).toBeVisible();
  // Si lo quieres, se marca a mano.
  await games.getByRole("checkbox", { name: /Skins Pack/ }).check();
  await expect(page.getByRole("button", { name: "Marcar 4 juegos" })).toBeVisible();
});
