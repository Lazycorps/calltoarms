import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { matchNames } from "../../server/platforms/igdb";

/** Extraits du vrai catalogue : [id, nom, appareils, année] */
const game = (id: number, name: string, devices: number[], year: number) => ({
  id,
  name,
  slug: String(id),
  platforms: devices.map((device) => ({ id: device, name: String(device) })),
  first_release_date: Date.UTC(year, 5, 1) / 1000,
});
const GAMES = [
  game(1530, "Jak 3", [48, 8], 2004),
  game(302985, "Jak 3", [9, 46], 2012),
  game(79687, "Warhawk", [9, 38], 1995),
  game(7479, "Warhawk", [9], 2007),
  game(119295, "Microsoft Flight Simulator", [169, 6], 2020),
  game(298738, "Microsoft Flight Simulator", [6], 1986),
  game(473, "Battlefield: Bad Company", [9, 12], 2008),
  game(621, "Call of Duty", [6, 14], 2003),
  game(325588, "Rematch", [169, 6], 2025),
  game(60008, "Rematch", [6], 2000),
];
const ALIASES = [
  { name: "GTA V", game: game(1020, "Grand Theft Auto V", [12, 49, 169, 6], 2013) },
  { name: "GTA V", game: game(334647, "Grand Theft Auto V Enhanced", [6], 2025) },
  {
    name: "Uncharted 3 : L'Illusion de Drake",
    game: game(512, "Uncharted 3: Drake's Deception", [9], 2011),
  },
];
beforeEach(() => {
  // Sans attente entre les appels
  vi.stubGlobal("setTimeout", (done: () => void) => done());
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    if (url.includes("oauth2")) return Response.json({ access_token: "t", expires_in: 3600 });
    const asked = [...String(init.body).matchAll(/name ~ "([^"]*)"/g)].map((match) =>
      match[1]!.toLowerCase(),
    );
    const rows = url.endsWith("/games") ? GAMES : url.endsWith("/alternative_names") ? ALIASES : [];
    return Response.json(rows.filter((row) => asked.includes(row.name.toLowerCase())));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});
const match = async (platform: "xbox" | "playstation", name: string, ...devices: string[]) =>
  (await matchNames(platform, [{ externalId: "x", name, devices }])).get("x")?.id;

it("départage les homonymes par la console", async () => {
  expect(await match("playstation", "Jak 3", "PS3")).toBe(302985);
  expect(await match("playstation", "Jak 3", "PS4")).toBe(1530);
  // Le PC, commun à trop d'homonymes, ne compte pas si une console est connue
  expect(await match("xbox", "REMATCH", "PC", "XboxSeries")).toBe(325588);
});
it("ne choisit pas s'il reste un doute, ou si le jeu n'existe pas sur cette console", async () => {
  expect(await match("playstation", "Warhawk", "PS3")).toBeUndefined();
  expect(await match("playstation", "Jak 3")).toBeUndefined();
  expect(await match("xbox", "Call of Duty", "PC", "XboxOne")).toBeUndefined();
});
it("reconnaît abréviations, titres français et année entre parenthèses", async () => {
  expect(await match("xbox", "GTA V", "Xbox360")).toBe(1020);
  expect(await match("playstation", "Uncharted 3: L'illusion de Drake", "PS3")).toBe(512);
  expect(await match("playstation", "Battlefield : Bad Company", "PS3")).toBe(473);
  expect(await match("xbox", "Microsoft Flight Simulator (2020)", "PC")).toBe(119295);
});
