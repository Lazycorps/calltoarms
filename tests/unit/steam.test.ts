import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const consumeBudget = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../../server/utils/apiBudget", () => ({ consumeBudget }));
const { fetchSteamProfiles, steam, verifySteamLogin } =
  await import("../../server/platforms/steam");
const { PlatformBusyError } = await import("../../server/platforms/types");

const fetchMock = vi.fn();
const reply = (data: unknown, status = 200) =>
  fetchMock.mockResolvedValueOnce(
    new Response(typeof data === "string" ? data : JSON.stringify(data), { status }),
  );
beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  consumeBudget.mockResolvedValue(true);
});

describe("connecteur Steam", () => {
  it("distingue bibliothèque privée et bibliothèque vide", async () => {
    reply({ response: {} });
    expect(await steam.fetchLibrary({ externalId: "1" })).toBeNull();
    reply({ response: { game_count: 0 } });
    expect(await steam.fetchLibrary({ externalId: "1" })).toEqual([]);
  });
  it("ne montre un jeu en cours que si Steam le donne", async () => {
    reply({
      response: {
        players: [{ steamid: "1" }, { steamid: "2", gameid: "730", gameextrainfo: "CS2" }],
      },
    });
    const profiles = await fetchSteamProfiles(["1", "2"]);
    expect(profiles.map((profile) => profile.playing)).toEqual([
      null,
      { externalId: "730", name: "CS2" },
    ]);
  });
  it("signale la saturation et n'appelle plus Steam une fois le quota atteint", async () => {
    reply({}, 429);
    await expect(fetchSteamProfiles(["1"])).rejects.toBeInstanceOf(PlatformBusyError);
    fetchMock.mockClear();
    consumeBudget.mockResolvedValue(false);
    await expect(fetchSteamProfiles(["1"])).rejects.toBeInstanceOf(PlatformBusyError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("connexion Steam", () => {
  const returnTo = "http://localhost:3000/api/platforms/steam/callback?state=s";
  const valid = {
    "openid.mode": "id_res",
    "openid.claimed_id": "https://steamcommunity.com/openid/id/76561190000000001",
    "openid.return_to": returnTo,
    "openid.op_endpoint": "https://steamcommunity.com/openid/login",
    "openid.signed": "signed,op_endpoint,claimed_id,identity,return_to,response_nonce",
    "openid.sig": "x",
  };
  it("accepte une réponse confirmée par Steam", async () => {
    reply("ns:x\nis_valid:true\n");
    expect(await verifySteamLogin(valid, returnTo)).toBe("76561190000000001");
  });
  it("refuse une réponse forgée", async () => {
    reply("ns:x\nis_valid:false\n");
    expect(await verifySteamLogin(valid, returnTo)).toBeNull();
    fetchMock.mockClear();
    for (const change of [
      { "openid.claimed_id": "https://evil.test/openid/id/76561190000000001" },
      { "openid.return_to": "http://evil.test" },
      { "openid.op_endpoint": "http://evil.test" },
      { "openid.signed": "mode" },
    ]) {
      expect(await verifySteamLogin({ ...valid, ...change }, returnTo)).toBeNull();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
