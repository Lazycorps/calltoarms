// Simule Logto, Steam, Xbox, Battle.net, PlayStation et IGDB en local : aucun compte ni clé nécessaires. Jamais en production.
import { createHash, randomUUID } from "node:crypto";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { SignJWT, exportJWK, generateKeyPair } from "jose";

const PORT = Number(process.env.MOCK_PORT) || 4010;
const ORIGIN = `http://localhost:${PORT}`;
const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "mock", alg: "RS256", use: "sig" };

const USERS = [
  "alice",
  "bob",
  "carol",
  "dave",
  "erin",
  "frank",
  "gina",
  "hana",
  "ivan",
  "jade",
  "admin",
];
const STEAM: Record<string, string> = {
  alice: "76561190000000001",
  bob: "76561190000000002",
  carol: "76561190000000003",
  erin: "76561190000000004",
  frank: "76561190000000005",
};
interface MockGame {
  id: number;
  name: string;
  steam?: number;
  year: number;
  max?: number;
  modes: number[];
}
const GAMES: MockGame[] = [
  { id: 1, name: "Helldivers 2", steam: 553850, year: 2024, max: 4, modes: [1, 3] },
  { id: 2, name: "Deep Rock Galactic", steam: 548430, year: 2020, max: 4, modes: [1, 3] },
  { id: 3, name: "Counter-Strike 2", steam: 730, year: 2023, max: 10, modes: [2] },
  { id: 4, name: "Rocket League", year: 2015, max: 8, modes: [1, 2] },
  { id: 5, name: "Baldur's Gate 3", steam: 1086940, year: 2023, max: 4, modes: [1, 3] },
  { id: 6, name: "Hollow Knight", steam: 367520, year: 2017, modes: [1] },
  { id: 7, name: "Sea of Thieves", steam: 1172620, year: 2018, max: 4, modes: [2, 3] },
  { id: 8, name: "Mario Kart World", year: 2025, max: 24, modes: [1, 2] },
  { id: 9, name: "Monster Hunter Wilds", steam: 2246340, year: 2025, max: 4, modes: [1, 3] },
  { id: 10, name: "Splatoon 3", year: 2022, max: 8, modes: [1, 2] },
  { id: 11, name: "World of Warcraft", year: 2004, modes: [2] },
  { id: 12, name: "World of Warcraft: Forever", year: 2026, modes: [2] },
];
const LIBRARIES: Record<string, [appid: number, minutes: number][]> = {
  [STEAM.alice!]: [
    [553850, 5400],
    [548430, 1260],
    [367520, 2100],
  ],
  [STEAM.bob!]: [
    [553850, 3000],
    [730, 48_000],
    [999_999, 60],
  ],
};
/** Succès de chaque jeu Steam simulé, et ceux qu'ont obtenus les joueurs */
const ACHIEVEMENTS = [
  { name: "first", displayName: "Premier pas", description: "Terminer une mission.", rare: 92.5 },
  { name: "team", displayName: "Esprit d'équipe", description: "Gagner à quatre.", rare: 41 },
  { name: "hard", displayName: "Sans trembler", description: "Finir en difficile.", rare: 7.4 },
  { name: "end", displayName: "La dernière porte", hidden: 1, rare: 1.2 },
];
const UNLOCKED: Record<string, string[]> = {
  [STEAM.alice!]: ["first", "team"],
  [STEAM.bob!]: ["first", "team", "hard", "end"],
};
/** Compte Xbox simulé : le même pour tous, seul l'identifiant change */
const XBOX_TITLES = [
  { titleId: "1", name: "Sea of Thieves", devices: ["PC", "XboxSeries"], minutes: 1500 },
  { titleId: "2", name: "Hollow Knight", devices: ["Xbox360"], minutes: null },
  { titleId: "3", name: "Jeu d'un autre magasin", devices: ["Win32"], minutes: null },
];
/** Personnages WoW simulés, les mêmes pour tous, en Europe seulement */
const WOW_CHARACTERS = [
  { id: 101, name: "Thrall", level: 80, class: "Chaman", itemLevel: 489 },
  { id: 102, name: "Élune", level: 72, class: "Druide", itemLevel: 402 },
  { id: 103, name: "Banque", level: 1, class: "Guerrier", itemLevel: 5 },
];
/** « À propos » de chaque profil PSN simulé, modifiable par /control/psn-about */
const psnAbout = new Map<string, string>();
const psnGame = (name: string, titleId: string, concept: number, playDuration: string) => ({
  name,
  titleId,
  concept: { id: concept },
  category: "ps5_native_game",
  playDuration,
  lastPlayedDateTime: "2026-01-10T20:00:00Z",
});
const PSN_TROPHIES = [
  { trophyId: 0, trophyType: "platinum", trophyName: "Tout fini", trophyDetail: "Tout obtenir." },
  { trophyId: 1, trophyType: "bronze", trophyName: "Démarrage", trophyDetail: "Lancer le jeu." },
  {
    trophyId: 2,
    trophyType: "gold",
    trophyName: "Chut",
    trophyDetail: "Secret.",
    trophyHidden: true,
  },
];
const xboxToken = (token: string, xid: string) => ({
  Token: token,
  NotAfter: new Date(Date.now() + 16 * 3_600_000).toISOString(),
  DisplayClaims: { xui: [{ uhs: "hash", xid }] },
});
// Erin et Frank jouent comme Alice et Bob : les parcours de test peuvent tourner ensemble
for (const [name, twin] of [
  ["erin", "alice"],
  ["frank", "bob"],
] as const) {
  LIBRARIES[STEAM[name]!] = LIBRARIES[STEAM[twin]!]!;
  UNLOCKED[STEAM[name]!] = UNLOCKED[STEAM[twin]!]!;
}
const playing = new Map<string, number>();
const xboxPlaying = new Map<string, string>();
const codes = new Map<string, { user: string; nonce: string; challenge: string }>();
const signatures = new Set<string>();

const slug = (name: string) => name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
const nameOf = (appid: number) =>
  GAMES.find((game) => game.steam === appid)?.name ?? "Prototype inconnu";
const toIgdb = (game: MockGame) => ({
  id: game.id,
  name: game.name,
  slug: slug(game.name),
  summary: `${game.name} : fiche de démonstration.`,
  first_release_date: Date.UTC(game.year, 5, 1) / 1000,
  genres: [{ name: "Action" }],
  platforms: [
    { id: 6, name: "PC", abbreviation: "PC" },
    { id: 12, name: "Xbox 360", abbreviation: "X360" },
    { id: 167, name: "PlayStation 5", abbreviation: "PS5" },
    { id: 169, name: "Xbox Series X|S", abbreviation: "Series X|S" },
  ],
  game_modes: game.modes,
  multiplayer_modes: game.max ? [{ onlinemax: game.max }] : [],
  total_rating_count: 100 - game.id,
});

async function readBody(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of request) body += chunk;
  return body;
}
const json = (response: ServerResponse, data: unknown) =>
  response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(data));
const redirect = (response: ServerResponse, url: string) =>
  response.writeHead(302, { Location: url }).end();
const choose = (response: ServerResponse, title: string, names: string[], url: URL) =>
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(
    `<title>${title}</title><h1>${title}</h1>${names
      .map((name) => {
        const link = new URL(url);
        link.searchParams.set("as", name);
        return `<p><a href="${link.pathname}${link.search.replaceAll("&", "&amp;")}">${name}</a></p>`;
      })
      .join("")}`,
  );

createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", ORIGIN);
  const query = url.searchParams;
  const body = request.method === "POST" ? await readBody(request) : "";
  const as = query.get("as");

  switch (url.pathname) {
    case "/health":
      return response.end("ok");
    // ---- Logto
    case "/oidc/auth": {
      if (!as) return choose(response, "Logto simulé", USERS, url);
      const code = randomUUID();
      codes.set(code, {
        user: as,
        nonce: query.get("nonce")!,
        challenge: query.get("code_challenge")!,
      });
      const target = new URL(query.get("redirect_uri")!);
      target.searchParams.set("code", code);
      target.searchParams.set("state", query.get("state")!);
      return redirect(response, target.toString());
    }
    case "/oidc/token": {
      const form = new URLSearchParams(body);
      const code = codes.get(form.get("code") ?? "");
      codes.delete(form.get("code") ?? "");
      const challenge = createHash("sha256")
        .update(form.get("code_verifier") ?? "")
        .digest("base64url");
      if (!code || code.challenge !== challenge) return response.writeHead(400).end();
      const idToken = await new SignJWT({
        name: code.user[0]!.toUpperCase() + code.user.slice(1),
        nonce: code.nonce,
      })
        .setProtectedHeader({ alg: "RS256", kid: "mock" })
        .setSubject(`mock-${code.user}`)
        .setIssuer(`${ORIGIN}/oidc`)
        .setAudience("mock-app")
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(privateKey);
      return json(response, { id_token: idToken, access_token: "mock" });
    }
    case "/oidc/jwks":
      return json(response, { keys: [jwk] });
    case "/oidc/session/end":
      return redirect(response, query.get("post_logout_redirect_uri") ?? "/");
    // ---- Steam
    case "/openid/login": {
      if (request.method === "POST") {
        const valid = signatures.delete(new URLSearchParams(body).get("openid.sig") ?? "");
        return response.end(`ns:http://specs.openid.net/auth/2.0\nis_valid:${valid}\n`);
      }
      if (!as) return choose(response, "Steam simulé", Object.keys(STEAM), url);
      const sig = randomUUID();
      signatures.add(sig);
      const target = new URL(query.get("openid.return_to")!);
      const id = `https://steamcommunity.com/openid/id/${STEAM[as]}`;
      const params: Record<string, string> = {
        ns: "http://specs.openid.net/auth/2.0",
        mode: "id_res",
        op_endpoint: `${ORIGIN}/openid/login`,
        claimed_id: id,
        identity: id,
        return_to: query.get("openid.return_to")!,
        response_nonce: `${new Date().toISOString()}mock`,
        assoc_handle: "1",
        signed: "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
        sig,
      };
      for (const [key, value] of Object.entries(params)) {
        target.searchParams.set(`openid.${key}`, value);
      }
      return redirect(response, target.toString());
    }
    case "/steam/ISteamUser/GetPlayerSummaries/v2/":
      return json(response, {
        response: {
          players: (query.get("steamids") ?? "").split(",").map((steamid) => {
            const appid = playing.get(steamid);
            return {
              steamid,
              personaname: Object.keys(STEAM).find((name) => STEAM[name] === steamid),
              profileurl: `https://steamcommunity.com/profiles/${steamid}`,
              ...(appid ? { gameid: String(appid), gameextrainfo: nameOf(appid) } : {}),
            };
          }),
        },
      });
    case "/steam/IPlayerService/GetOwnedGames/v1/": {
      const library = LIBRARIES[query.get("steamid") ?? ""];
      return json(response, {
        response: library
          ? {
              game_count: library.length,
              games: library.map(([appid, minutes]) => ({
                appid,
                name: nameOf(appid),
                playtime_forever: minutes,
                rtime_last_played: 1_766_000_000,
              })),
            }
          : {},
      });
    }
    case "/steam/ISteamUserStats/GetSchemaForGame/v2/":
      return json(response, {
        game:
          query.get("appid") === "999999"
            ? {}
            : {
                availableGameStats: {
                  achievements: ACHIEVEMENTS.map(({ rare: _rare, ...item }) => item),
                },
              },
      });
    case "/steam/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/":
      return json(response, {
        achievementpercentages: {
          achievements: ACHIEVEMENTS.map(({ name, rare }) => ({ name, percent: String(rare) })),
        },
      });
    case "/steam/ISteamUserStats/GetPlayerAchievements/v1/": {
      const unlocked = UNLOCKED[query.get("steamid") ?? ""] ?? [];
      return json(response, {
        playerstats: {
          achievements: ACHIEVEMENTS.map(({ name }, index) => ({
            apiname: name,
            achieved: unlocked.includes(name) ? 1 : 0,
            unlocktime: unlocked.includes(name) ? 1_766_000_000 + index * 3600 : 0,
          })),
        },
      });
    }
    // ---- Microsoft et Xbox Live
    case "/login.microsoftonline.com/consumers/oauth2/v2.0/authorize": {
      if (!as) return choose(response, "Microsoft simulé", USERS, url);
      const code = randomUUID();
      codes.set(code, { user: as, nonce: "", challenge: query.get("code_challenge")! });
      const target = new URL(query.get("redirect_uri")!);
      target.searchParams.set("code", code);
      target.searchParams.set("state", query.get("state")!);
      return redirect(response, target.toString());
    }
    case "/login.microsoftonline.com/consumers/oauth2/v2.0/token": {
      const form = new URLSearchParams(body);
      const code = codes.get(form.get("code") ?? "");
      codes.delete(form.get("code") ?? "");
      const challenge = createHash("sha256")
        .update(form.get("code_verifier") ?? "")
        .digest("base64url");
      if (!code || code.challenge !== challenge) {
        response.writeHead(400, { "Content-Type": "application/json" });
        return response.end('{"error":"invalid_grant"}');
      }
      return json(response, { access_token: code.user, refresh_token: `refresh-${code.user}` });
    }
    case "/user.auth.xboxlive.com/user/authenticate":
      return json(response, xboxToken(JSON.parse(body).Properties.RpsTicket.slice(2), ""));
    case "/xsts.auth.xboxlive.com/xsts/authorize": {
      const name = JSON.parse(body).Properties.UserTokens[0];
      return json(response, xboxToken(name, `xuid-${name}`));
    }
    case "/profile.xboxlive.com/users/me/profile/settings": {
      const name = request.headers.authorization?.split(";")[1];
      return json(response, {
        profileUsers: [{ settings: [{ id: "Gamertag", value: `${name} X` }] }],
      });
    }
    case "/userstats.xboxlive.com/batch":
      return json(response, {
        statlistscollection: [
          {
            stats: XBOX_TITLES.map(({ titleId, minutes }) => ({
              name: "MinutesPlayed",
              titleid: titleId,
              ...(minutes ? { value: String(minutes) } : {}),
            })),
          },
        ],
      });
    // ---- Battle.net et World of Warcraft
    case "/oauth.battle.net/authorize": {
      if (!as) return choose(response, "Battle.net simulé", USERS, url);
      const code = randomUUID();
      codes.set(code, { user: as, nonce: "", challenge: "" });
      const target = new URL(query.get("redirect_uri")!);
      target.searchParams.set("code", code);
      target.searchParams.set("state", query.get("state")!);
      return redirect(response, target.toString());
    }
    case "/oauth.battle.net/token": {
      const form = new URLSearchParams(body);
      if (form.get("grant_type") === "client_credentials")
        return json(response, { access_token: "app", expires_in: 86_399 });
      const code = codes.get(form.get("code") ?? "");
      codes.delete(form.get("code") ?? "");
      if (!code) return response.writeHead(400).end();
      return json(response, {
        access_token: code.user,
        expires_in: 86_399,
        scope: "openid wow.profile",
      });
    }
    case "/oauth.battle.net/userinfo": {
      const name = request.headers.authorization?.split(" ")[1] ?? "";
      return json(response, { id: 1000 + USERS.indexOf(name), battletag: `${name}#1234` });
    }
    case "/eu.api.blizzard.com/profile/user/wow":
      if (query.get("namespace") === "profile-forever-eu")
        return json(response, {
          wow_accounts: [
            { characters: [{ id: 101, name: "Daxan", surname: "Ventfurie", level: 60 }] },
          ],
        });
      return json(response, {
        wow_accounts: [
          {
            characters: WOW_CHARACTERS.map(({ id, name, level }) => ({
              id,
              name,
              level,
              realm: { name: "Hyjal", slug: "hyjal" },
            })),
          },
        ],
      });
    // ---- PlayStation Network, un seul compte dédié
    case "/ca.account.sony.com/api/authz/v3/oauth/authorize":
      return redirect(
        response,
        `com.scee.psxandroid.scecompcall://redirect/?${
          request.headers.cookie?.includes("refuse") ? "error=login_required" : "code=v3.mock"
        }`,
      );
    case "/ca.account.sony.com/api/authz/v3/oauth/token":
      return json(response, {
        access_token: "mock",
        expires_in: 3600,
        refresh_token: "mock",
        refresh_token_expires_in: 60 * 86_400,
      });
    // Pilotage : /control/psn-about?user=bob&text=CTA-7K2P
    case "/control/psn-about":
      psnAbout.set(query.get("user") ?? "", query.get("text") ?? "");
      return response.end("ok");
    // Pilotage : /control/playing?user=bob&appid=553850 (sans appid : arrête de jouer)
    case "/control/playing": {
      const id = STEAM[query.get("user") ?? ""]!;
      if (query.get("appid")) playing.set(id, Number(query.get("appid")));
      else playing.delete(id);
      return response.end("ok");
    }
    // Pilotage : /control/xbox-playing?user=erin&title=1 (sans title : arrête de jouer)
    case "/control/xbox-playing":
      xboxPlaying.set(`xuid-${query.get("user")}`, query.get("title") ?? "");
      return response.end("ok");
    // ---- IGDB
    case "/twitch/token":
      return json(response, { access_token: "mock", expires_in: 3600 });
    case "/igdb/games": {
      const exact = [...body.matchAll(/name ~ "([^"]*)"/g)].map((match) => match[1]!.toLowerCase());
      if (exact.length) {
        return json(
          response,
          GAMES.filter((game) => exact.includes(game.name.toLowerCase())).map(toIgdb),
        );
      }
      const search = /search "([^"]*)"/.exec(body)?.[1]?.toLowerCase();
      const ids = /where id = \(([^)]*)\)/.exec(body)?.[1]?.split(",").map(Number);
      const found = GAMES.filter((game) =>
        search ? game.name.toLowerCase().includes(search) : ids?.includes(game.id),
      );
      return json(response, found.map(toIgdb));
    }
    case "/igdb/alternative_names":
    case "/igdb/game_localizations":
      return json(response, []);
    case "/igdb/external_games": {
      if (!body.includes("external_game_source = 1 ")) return json(response, []);
      const uids = [...body.matchAll(/"(\d+)"/g)].map((match) => match[1]);
      return json(
        response,
        GAMES.filter((game) => uids.includes(String(game.steam))).map((game) => ({
          uid: String(game.steam),
          game: game.id,
        })),
      );
    }
    case "/igdb/popularity_primitives":
      return json(
        response,
        GAMES.slice(0, 7).map((game) => ({ game_id: game.id, value: 100 - game.id })),
      );
    default: {
      const wow = /^\/eu\.api\.blizzard\.com\/profile\/wow\/character\/hyjal\/([^/]+)(\/.+)?$/.exec(
        url.pathname,
      );
      const forever =
        /^\/eu\.api\.blizzard\.com\/profile\/wow\/character\/daxan-ventfurie(\/.+)?$/.exec(
          url.pathname,
        );
      if (forever && query.get("namespace") === "profile-forever-eu") {
        if (forever[1] === "/status") return json(response, { id: 101, is_valid: true });
        if (forever[1] === "/specializations")
          return json(response, {
            specialization_groups: [
              {
                is_active: true,
                specializations: [
                  { specialization: { name: "Restauration" }, talents: [{ talent_rank: 2 }] },
                  { specialization: { name: "Amélioration" }, talents: [{ talent_rank: 5 }] },
                ],
              },
            ],
          });
        if (forever[1]) return json(response, {});
        return json(response, {
          id: 101,
          name: "Daxan",
          surname: "Ventfurie",
          level: 60,
          ruleset: { name: "Normal" },
          character_class: { name: "Chaman" },
          race: { name: "Tauren" },
          achievement_points: 320,
          last_login_timestamp: Date.now() - 7_200_000,
        });
      }
      if (wow) {
        const name = decodeURIComponent(wow[1]!);
        const character = WOW_CHARACTERS.find((item) => item.name.toLowerCase() === name);
        if (!character) return response.writeHead(404).end();
        if (wow[2] === "/status") return json(response, { id: character.id, is_valid: true });
        if (wow[2] === "/character-media") return json(response, { assets: [] });
        if (wow[2] === "/mythic-keystone-profile")
          return json(response, { current_mythic_rating: { rating: 2451.3 } });
        return json(response, {
          id: character.id,
          name: character.name,
          level: character.level,
          realm: { name: "Hyjal" },
          character_class: { name: character.class },
          race: { name: "Orc" },
          faction: { name: "Horde" },
          guild: { name: "Les Veilleurs" },
          equipped_item_level: character.itemLevel,
          achievement_points: 18_450,
          last_login_timestamp: Date.now() - 86_400_000,
        });
      }
      const profile = /\/userProfile\/v1\/users\/([^/]+)\/profile2$/.exec(url.pathname)?.[1];
      if (profile === "me")
        return json(response, { profile: { accountId: "psn-bot", onlineId: "CalltoarmsBot" } });
      if (profile && USERS.includes(profile))
        return json(response, { profile: { accountId: `psn-${profile}`, onlineId: profile } });
      const player = /\/users\/psn-(\w+)\//.exec(url.pathname)?.[1];
      if (url.pathname.endsWith("/profiles"))
        return json(response, { onlineId: player, aboutMe: psnAbout.get(player ?? "") ?? "" });
      if (url.pathname.includes("/gamelist/v2/"))
        return json(response, {
          titles: [
            psnGame("Helldivers 2", "PPSA1_00", 101, "PT42H30M"),
            psnGame("Rocket League", "PPSA2_00", 102, "PT3H"),
          ],
        });
      if (url.pathname.endsWith("/titles/trophyTitles")) return json(response, { titles: [] });
      if (url.pathname.endsWith("/trophyTitles"))
        return json(response, {
          trophyTitles: [
            {
              npServiceName: "trophy2",
              npCommunicationId: "NPWR1_00",
              trophyTitleName: "Helldivers 2",
              trophyTitlePlatform: "PS5",
              progress: 40,
              lastUpdatedDateTime: "2026-01-10T20:00:00Z",
            },
          ],
        });
      if (url.pathname.endsWith("/trophyGroups/all/trophies"))
        return json(response, {
          trophies: player
            ? PSN_TROPHIES.map(({ trophyId }) => ({
                trophyId,
                earned: trophyId === 1,
                earnedDateTime: trophyId === 1 ? "2026-01-10T19:00:00Z" : undefined,
                trophyEarnedRate: "12.5",
              }))
            : PSN_TROPHIES,
        });
      const xuid = /^\/userpresence\.xboxlive\.com\/users\/xuid\((.+)\)$/.exec(url.pathname)?.[1];
      if (xuid) {
        const id = xboxPlaying.get(xuid);
        return json(
          response,
          id
            ? { devices: [{ titles: [{ id, placement: "Full", state: "Active" }] }] }
            : { state: "Offline" },
        );
      }
      if (url.pathname.startsWith("/titlehub.xboxlive.com/")) {
        return json(response, {
          titles: XBOX_TITLES.map(({ minutes: _minutes, ...title }) => ({
            ...title,
            titleHistory: { lastTimePlayed: "2026-12-01T20:00:00Z" },
          })),
        });
      }
      if (url.pathname.startsWith("/achievements.xboxlive.com/")) {
        return json(response, {
          achievements: ACHIEVEMENTS.map((item, index) => ({
            id: String(index + 1),
            name: item.displayName,
            description: item.description,
            isSecret: item.hidden === 1,
            progressState: index < 1 ? "Achieved" : "NotStarted",
            progression: {
              timeUnlocked: index < 1 ? "2026-12-01T21:00:00Z" : "0001-01-01T00:00:00Z",
            },
            rarity: { currentPercentage: item.rare },
            rewards: [{ type: "Gamerscore", value: "20" }],
          })),
          pagingInfo: { continuationToken: null },
        });
      }
      return response.writeHead(404).end();
    }
  }
}).listen(PORT, () => console.warn(`Services simulés : ${ORIGIN}`));
