import { afterAll, afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { platformAccount, user, userGame, wowCharacter } from "../../server/database/schema";
import { finishBattlenetLogin } from "../../server/platforms/battlenet";
import { db, sqlClient } from "../../server/utils/drizzle";
import { getLibraryHub } from "../../server/utils/services/libraryService";
import * as platforms from "../../server/utils/services/platformService";
import * as wow from "../../server/utils/services/wowService";
import { befriend, codeOf, createUser, prepareDatabase } from "./setup";

interface Character {
  id: number;
  name: string;
  level: number;
  itemLevel: number;
}
let characters: Character[] = [];
/** Personnages Forever ; mêmes numéros que WoW, à dessein */
let forever: { id: number; name: string; surname: string; level: number }[] = [];
let scope = "openid wow.profile";
/** Région en panne */
let down = "";
let busy = false;
const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  const { hostname, pathname, searchParams } = new URL(input);
  if (pathname === "/token") {
    const app = String(init?.body).includes("client_credentials");
    return Response.json({ access_token: app ? "app" : "joueur", expires_in: 86_399, scope });
  }
  if (pathname === "/userinfo") return Response.json({ id: 42, battletag: "Alice#1234" });
  const region = hostname.split(".")[0]!;
  const namespace = searchParams.get("namespace");
  const isForever = namespace === `profile-forever-${region}`;
  if (!isForever) expect(namespace).toBe(`profile-${region}`);
  if (busy || region === down || (isForever && down === "forever"))
    return new Response(null, { status: 503 });
  const authorization = new Headers(init?.headers).get("authorization");
  if (pathname === "/profile/user/wow") {
    expect(authorization).toBe("Bearer joueur");
    if (region !== "eu") return new Response(null, { status: 404 });
    if (isForever) return Response.json({ wow_accounts: [{ characters: forever }] });
    const realm = { name: "Hyjal", slug: "hyjal" };
    return Response.json({
      wow_accounts: [{ characters: characters.map((item) => ({ ...item, realm })) }],
    });
  }
  // Après la connexion, seule la clé de Calltoarms sert
  expect(authorization).toBe("Bearer app");
  if (isForever) {
    const [, , , , slug, part] = pathname.split("/");
    const found = forever.find(
      (item) => `${item.name}-${item.surname}`.toLowerCase() === decodeURIComponent(slug!),
    );
    if (!found) return new Response(null, { status: 404 });
    if (part === "status") return Response.json({ id: found.id, is_valid: true });
    if (part === "specializations") {
      const tree = (name: string, rank: number) => ({
        specialization: { name },
        talents: [{ talent_rank: rank }, { talent_rank: 1 }],
      });
      const specializations = [tree("Feu", 1), tree("Givre", 5)];
      return Response.json({ specialization_groups: [{ is_active: true, specializations }] });
    }
    if (part) return Response.json({});
    return Response.json({ ...found, ruleset: { name: "Normal" } });
  }
  const [, , , , , name, part] = pathname.split("/");
  const found = characters.find((item) => item.name.toLowerCase() === decodeURIComponent(name!));
  if (!found) return new Response(null, { status: 404 });
  if (part === "status") return Response.json({ id: found.id, is_valid: true });
  if (part === "character-media") {
    return Response.json({ assets: [{ key: "avatar", value: `https://render.test/${name}` }] });
  }
  if (part) return Response.json({ current_mythic_rating: { rating: 2451.3 } });
  return Response.json({
    name: found.name,
    level: found.level,
    realm: { name: "Hyjal" },
    equipped_item_level: found.itemLevel,
    last_login_timestamp: Date.UTC(2026, 11, found.id),
  });
});

let alice: string;
const link = async (userId = alice) => {
  const login = await finishBattlenetLogin("code", "http://localhost/callback");
  await platforms.linkAccount(userId, "battlenet", login.profile, {
    alongside: (tx) => wow.saveCharacters(tx, userId, login),
  });
  await platforms.syncLibrary(userId, "battlenet");
};
const shown = async () => (await wow.listShownCharacters(alice)).map((item) => item.name);
const names = async () => (await wow.listCharacters(alice)).map((item) => item.name);
const status = async () => (await db.select().from(platformAccount))[0]?.syncStatus;

beforeEach(async () => {
  await prepareDatabase();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("BATTLENET_CLIENT_ID", "x");
  vi.stubEnv("BATTLENET_CLIENT_SECRET", "x");
  characters = [
    { id: 1, name: "Banque", level: 1, itemLevel: 5 },
    { id: 2, name: "Élune", level: 80, itemLevel: 480 },
    { id: 3, name: "Thrall", level: 80, itemLevel: 489 },
  ];
  forever = [];
  scope = "openid wow.profile";
  down = "";
  busy = false;
  alice = await createUser("alice");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
afterAll(async () => await sqlClient.end());

it("montre le personnage principal aux amis seulement, sans garder de jeton", async () => {
  await link();
  expect(await names()).toEqual(["Thrall", "Élune"]);
  expect((await db.select().from(platformAccount))[0]).toMatchObject({
    displayName: "Alice#1234",
    credentials: null,
    syncStatus: "ok",
  });
  const bob = await createUser("bob");
  expect(await codeOf(getLibraryHub(bob, "alice"))).toBe("library_hidden");
  await befriend(alice, bob);
  const hub = await getLibraryHub(bob, "alice");
  expect(hub.wow).toMatchObject([
    {
      name: "Thrall",
      armoryUrl:
        "https://worldofwarcraft.blizzard.com/fr-fr/worldsoul/eu/armory/character/hyjal/thrall",
      itemLevel: 489,
      avatarUrl: "https://render.test/thrall",
    },
  ]);
  expect(hub.wow[0]!.mythicRating).toBeCloseTo(2451.3);
  expect(hub.library.map((entry) => [entry.name, entry.lastPlayedAt])).toEqual([
    ["World of Warcraft", "2026-12-03T00:00:00.000Z"],
  ]);
  expect(hub.recentSince).toBeNull();
  await db.update(user).set({ libraryVisibility: "nobody" });
  expect(await codeOf(getLibraryHub(bob, "alice"))).toBe("library_hidden");
});
it("montre les personnages choisis, même après une reconnexion", async () => {
  await link();
  const key = (characterId: number, region: "eu" | "us" = "eu") => ({
    game: "retail" as const,
    region,
    characterId,
  });
  await wow.chooseCharacters(alice, [key(2)]);
  await platforms.syncLibrary(alice, "battlenet");
  await link();
  expect(await shown()).toEqual(["Élune"]);
  expect((await wow.listShownCharacters(alice))[0]!.avatarUrl).toContain("https://");
  expect(await codeOf(wow.chooseCharacters(alice, [key(3), key(2, "us")]))).toBe("not_found");
  // Un choix refusé ne perd pas le précédent
  expect(await shown()).toEqual(["Élune"]);
  await wow.chooseCharacters(alice, [key(2), key(3)]);
  expect(await shown()).toEqual(["Thrall", "Élune"]);
  await wow.chooseCharacters(alice, []);
  expect(await shown()).toEqual(["Thrall"]);
});
it("lit WoW Forever à part, et ne l'efface pas quand il ne répond plus", async () => {
  forever = [{ id: 3, name: "Zoé", surname: "Brisevent", level: 60 }];
  await link();
  expect(await shown()).toEqual(["Thrall", "Zoé Brisevent"]);
  expect((await wow.listShownCharacters(alice))[1]).toMatchObject({
    game: "forever",
    realm: "Normal",
    armoryUrl:
      "https://worldofwarcraft.blizzard.com/fr-fr/forever/eu/armory/character/zo%C3%A9-brisevent",
    spec: "Givre",
    itemLevel: null,
  });
  const games = async () =>
    (await getLibraryHub(alice, "alice")).library.map((entry) => entry.name).sort();
  expect(await games()).toEqual(["World of Warcraft", "World of Warcraft: Forever"]);
  down = "forever";
  await link();
  expect(await names()).toContain("Zoé Brisevent");
  down = "";
  forever = [];
  await link();
  expect(await names()).toEqual(["Thrall", "Élune"]);
});
it("efface un personnage disparu ou dont le nom a été repris, pas en cas de panne", async () => {
  await link();
  busy = true;
  await platforms.syncLibrary(alice, "battlenet");
  expect(await status()).toBe("error");
  expect(await names()).toHaveLength(2);
  busy = false;
  characters[2]!.id = 99;
  await platforms.syncLibrary(alice, "battlenet");
  expect(await names()).toEqual(["Élune"]);
  characters = [];
  await platforms.syncLibrary(alice, "battlenet");
  expect(await status()).toBe("reconnect");
});
it("explique une connexion inutilisable, sans confondre panne et compte vide", async () => {
  down = "kr";
  await link();
  expect(await names()).toHaveLength(2);
  characters = [characters[0]!];
  await expect(link()).rejects.toThrow("503");
  down = "";
  await expect(link()).rejects.toMatchObject({ code: "no_character" });
  scope = "openid";
  await expect(link()).rejects.toMatchObject({ code: "wow_denied" });
});
it("délier efface tout, même en demandant de garder", async () => {
  await link();
  const bob = await createUser("bob");
  expect(await codeOf(link(bob))).toBe("platform_already_linked");
  await platforms.unlinkPlatform(alice, "battlenet", true);
  for (const table of [platformAccount, wowCharacter, userGame]) {
    expect(await db.select().from(table)).toEqual([]);
  }
});
it("efface les fiches non revérifiées depuis 30 jours", async () => {
  await link();
  await wow.purgeCharacters();
  expect(await names()).toHaveLength(2);
  await db.update(wowCharacter).set({ syncedAt: new Date(Date.now() - 31 * 86_400_000) });
  await wow.purgeCharacters();
  expect(await names()).toEqual([]);
});
