import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("../../server/utils/apiBudget", () => ({ consumeBudget: async () => true }));
const { isoMinutes, loginPsn, playstation, renewPsn } =
  await import("../../server/platforms/playstation");
const { PlatformAuthError, PlatformBusyError, ServiceAccountError } =
  await import("../../server/platforms/types");

const routes = new Map<string, () => Response>();
const fetchMock = vi.fn(async (url: string) => {
  const path = new URL(url).pathname;
  for (const [end, reply] of routes) if (path.endsWith(end)) return reply();
  return new Response("{}", { status: 404 });
});
const on = (end: string, data: unknown, status = 200) =>
  routes.set(end, () => Response.json(data, { status }));
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  // Sans attente entre les appels
  vi.stubEnv("PSN_MOCK_URL", "http://psn.test");
});
afterEach(() => {
  routes.clear();
  fetchMock.mockClear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const access = { externalId: "42", authorization: "t" };
const titles = "/gamelist/v2/users/42/titles";
const trophies = "/users/42/trophyTitles";
const played = (titleId: string, name: string, category = "ps5_native_game") => ({
  titleId,
  name,
  category,
  playDuration: "PT1H30M",
  concept: { id: 7 },
});
const trophy = (id: string, name: string, platform = "PS5") => ({
  npServiceName: platform === "PS5" ? "trophy2" : "trophy",
  npCommunicationId: id,
  trophyTitleName: name,
  trophyTitlePlatform: platform,
  lastUpdatedDateTime: "2026-01-01T00:00:00Z",
  progress: 10,
});

it("convertit les durées de Sony en minutes", () => {
  expect(isoMinutes("PT228H56M33S")).toBe(13_737);
  expect(isoMinutes("P1DT2H")).toBe(1560);
  expect(isoMinutes("PT45S")).toBe(1);
  expect(isoMinutes(undefined)).toBe(0);
  expect(isoMinutes("n'importe quoi")).toBe(0);
});

describe("bibliothèque PlayStation", () => {
  it("rattache les trophées par nom et support, puis par identifiant", async () => {
    on(titles, {
      titles: [
        played("A", "Astro Bot™"),
        played("B", "Astro Bot", "ps4_game"),
        played("C", "Nom différent"),
        played("D", "Sans trophée"),
      ],
    });
    on(trophies, {
      trophyTitles: [
        trophy("N1", "Astro Bot"),
        trophy("N2", "Astro Bot Trophées", "PS4"),
        trophy("N3", "Autre nom"),
        trophy("N4", "Vieux jeu", "PS3"),
      ],
    });
    on("/titles/trophyTitles", {
      titles: [{ npTitleId: "C", trophyTitles: [{ npCommunicationId: "N3" }] }],
    });
    const library = (await playstation.fetchLibrary(access))!;
    expect(
      library.map((item) => [
        item.externalId,
        item.playtimeMinutes,
        item.achievementSet?.externalId,
      ]),
    ).toEqual([
      ["A", 90, "trophy2:N1"],
      ["B", 90, "trophy:N2"],
      ["C", 90, "trophy2:N3"],
      ["D", 90, undefined],
      ["N4", 0, "trophy:N4"],
    ]);
    expect(library[3]!.achievements).toBe(false);
  });
  it("lit toutes les pages, sans boucler si la position n'avance pas", async () => {
    let page = 0;
    routes.set(titles, () =>
      Response.json({
        titles: [played(String(page), `Jeu ${page}`)],
        nextOffset: page++ ? 200 : 200,
      }),
    );
    on(trophies, { trophyTitles: [] });
    expect(await playstation.fetchLibrary(access)).toHaveLength(2);
  });
  it("distingue profil privé, bibliothèque vide et compte dédié refusé", async () => {
    on(titles, {}, 403);
    on(trophies, {}, 403);
    expect(await playstation.fetchLibrary(access)).toBeNull();
    on(titles, { titles: [] });
    expect(await playstation.fetchLibrary(access)).toEqual([]);
    on(titles, {}, 401);
    await expect(playstation.fetchLibrary(access)).rejects.toBeInstanceOf(ServiceAccountError);
    on(titles, {}, 429);
    await expect(playstation.fetchLibrary(access)).rejects.toBeInstanceOf(PlatformBusyError);
  });
});

it("lit les trophées avec leur rareté", async () => {
  on("/users/42/npCommunicationIds/N1/trophyGroups/all/trophies", {
    trophies: [
      { trophyId: 0, earned: false, trophyEarnedRate: "0.3" },
      { trophyId: 1, earned: true, earnedDateTime: "2026-01-02T00:00:00Z" },
    ],
  });
  on("/v1/npCommunicationIds/N1/trophyGroups/all/trophies", {
    trophies: [
      { trophyId: 0, trophyType: "platinum", trophyName: "Tout", trophyHidden: true },
      { trophyId: 1, trophyType: "bronze", trophyName: "Début" },
    ],
  });
  const progress = await playstation.fetchAchievements(access, "trophy2:N1", true);
  expect(progress!.unlocked).toEqual([{ key: "1", at: new Date("2026-01-02T00:00:00Z") }]);
  expect(progress!.definitions).toMatchObject([
    { key: "0", rarity: 0.3, points: 300, hidden: true },
    { key: "1", rarity: null, points: 15 },
  ]);
});

describe("compte dédié", () => {
  it("échange le NPSSO sans jamais le mettre dans une adresse", async () => {
    routes.set(
      "/authorize",
      () =>
        new Response(null, {
          status: 302,
          headers: { location: "app://redirect/?code=v3.x&cid=1" },
        }),
    );
    on("/token", { access_token: "a", expires_in: 3600, refresh_token: "r" });
    expect(await loginPsn("secret-npsso")).toMatchObject({ accessToken: "a", refreshToken: "r" });
    for (const [url] of fetchMock.mock.calls) expect(url).not.toContain("secret-npsso");
  });
  it("distingue un jeton refusé d'une panne de Sony", async () => {
    const current = { accessToken: "a", expiresAt: 0, refreshToken: "r", refreshExpiresAt: 0 };
    on("/token", { error: "invalid_grant" }, 400);
    await expect(renewPsn(current)).rejects.toBeInstanceOf(PlatformAuthError);
    on("/token", {}, 502);
    await expect(renewPsn(current)).rejects.toBeInstanceOf(PlatformBusyError);
  });
});
