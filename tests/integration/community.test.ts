import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, it, vi } from "vite-plus/test";
import { community, communityMember, notification, user } from "../../server/database/schema";
import { db, sqlClient } from "../../server/utils/drizzle";
import * as communities from "../../server/utils/services/communityService";
import { blockPlayer } from "../../server/utils/services/friendService";
import { mergeGames } from "../../server/utils/services/gameService";
import { setAvailable } from "../../server/utils/services/presenceService";
import { deleteUser, exportUserData } from "../../server/utils/services/userService";
import { findLibraryOwner } from "../../server/utils/services/visibilityService";
import { COMMUNITY_LIMITS } from "../../shared/utils/community";
import { befriend, codeOf, createGame, createUser, prepareDatabase } from "./setup";

let alice: string, bob: string, carol: string, gameId: number;
beforeEach(async () => {
  await prepareDatabase();
  [alice, bob, carol] = [
    await createUser("alice"),
    await createUser("bob"),
    await createUser("carol"),
  ];
  gameId = await createGame("Helldivers 2", 4);
});
afterAll(async () => await sqlClient.end());

const create = (changes: Partial<communities.CommunityInput> = {}, owner = alice) =>
  communities.createCommunity(owner, {
    name: "Les Démocrates",
    description: null,
    visibility: "private",
    gameId: null,
    ...changes,
  });
const tokenOf = async (slug: string) =>
  (await db.select().from(community).where(eq(community.slug, slug)))[0]!.inviteToken;
const enter = async (userId: string, slug: string) =>
  await communities.joinCommunity(userId, { token: await tokenOf(slug) });
const person = async (viewer: string, slug: string, target: string) =>
  (await communities.getCommunity(viewer, slug)).membership?.people.find(
    (item) => item.id === target,
  );

it("privée : introuvable sans le lien, et l'ancien lien ne marche plus", async () => {
  const slug = await create();
  expect(slug).toBe("les-democrates");
  expect(await create()).toMatch(/^les-democrates-[0-9a-f]{6}$/);
  expect(await codeOf(communities.getCommunity(bob, slug))).toBe("community_not_found");
  expect(await codeOf(communities.joinCommunity(bob, { slug }))).toBe("community_not_found");
  expect(await communities.discoverCommunities(bob, {})).toEqual([]);

  const old = await tokenOf(slug);
  expect(await communities.getCommunityPreview(old)).toMatchObject({ members: 1, role: null });
  await communities.renewInvite(alice, slug);
  expect(await codeOf(communities.joinCommunity(bob, { token: old }))).toBe("community_not_found");
  expect(await codeOf(communities.getCommunityPreview(old))).toBe("community_not_found");
  await enter(bob, slug);
  // Rejoindre deux fois ne change rien
  await enter(bob, slug);
  expect(await communities.listMyCommunities(bob)).toMatchObject([{ members: 2, role: "member" }]);
  expect(await codeOf(communities.renewInvite(bob, slug))).toBe("community_forbidden");
});

it("publique : un jeu obligatoire, se trouve, et ne montre pas ses membres aux visiteurs", async () => {
  expect(await codeOf(create({ visibility: "public" }))).toBe("community_game_required");
  const slug = await create({ visibility: "public", gameId });
  await create({ name: "100% fun", visibility: "public", gameId: await createGame("Portal 2") });
  expect(await communities.discoverCommunities(bob, { gameId })).toMatchObject([{ slug }]);
  // « % » est cherché tel quel
  expect(await communities.discoverCommunities(bob, { q: "0%" })).toHaveLength(1);
  expect(await communities.getCommunity(bob, slug)).toMatchObject({ role: null, membership: null });
  await communities.joinCommunity(bob, { slug });
  expect((await communities.getCommunity(bob, slug)).membership?.people).toHaveLength(2);
  await db.update(community).set({ suspendedAt: new Date() });
  expect(await codeOf(communities.getCommunity(alice, slug))).toBe("community_not_found");
  expect(await communities.discoverCommunities(bob, {})).toEqual([]);
});

it("deux joueurs ne prennent pas ensemble la dernière place", async () => {
  const slug = await create();
  const limit = vi.spyOn(COMMUNITY_LIMITS, "members", "get" as never);
  limit.mockReturnValue(2 as never);
  const codes = await Promise.all([codeOf(enter(bob, slug)), codeOf(enter(carol, slug))]);
  limit.mockRestore();
  expect(codes.sort()).toEqual(["community_full", "ok"]);
});

it("exclure laisse revenir, bannir non", async () => {
  const slug = await create({ visibility: "public", gameId });
  await enter(bob, slug);
  await enter(carol, slug);
  expect(await codeOf(communities.removeMember(bob, slug, carol, false))).toBe(
    "community_forbidden",
  );
  await communities.setRole(alice, slug, bob, "moderator");
  expect(await codeOf(communities.removeMember(bob, slug, alice, true))).toBe(
    "community_forbidden",
  );
  await communities.removeMember(bob, slug, carol, false);
  await enter(carol, slug);
  await communities.removeMember(bob, slug, carol, true);
  expect(await codeOf(enter(carol, slug))).toBe("community_not_found");
  expect(await codeOf(communities.getCommunity(carol, slug))).toBe("community_not_found");
  expect(await communities.discoverCommunities(carol, {})).toEqual([]);
  expect(await communities.listBans(alice, slug)).toMatchObject([{ id: carol }]);
  await communities.unban(alice, slug, carol);
  await enter(carol, slug);
});

it("la présence ne se montre qu'avec l'accord du joueur, jamais à un bloqué", async () => {
  const slug = await create();
  await enter(bob, slug);
  await setAvailable(bob, { gameId, note: null, minutes: 60 });
  expect((await person(alice, slug, bob))?.presence).toBeNull();
  await communities.saveMembership(bob, slug, { showPresence: true });
  expect((await person(alice, slug, bob))?.presence?.game?.id).toBe(gameId);
  // La bibliothèque reste réservée aux amis
  expect(await codeOf(findLibraryOwner(alice, { id: bob }))).toBe("library_hidden");
  // Le réglage global l'emporte
  await db.update(user).set({ presenceVisibility: "nobody" }).where(eq(user.id, bob));
  expect((await person(alice, slug, bob))?.presence).toBeNull();
  await db.update(user).set({ presenceVisibility: "friends" }).where(eq(user.id, bob));
  await blockPlayer(bob, alice);
  expect(await person(alice, slug, bob)).toBeUndefined();
  expect(await person(bob, slug, alice)).toBeUndefined();
});

it("inviter des amis : une seule fois, ni les membres ni les inconnus", async () => {
  const slug = await create();
  await befriend(alice, bob);
  const invited = async () =>
    (await db.select().from(notification)).filter((row) => row.type === "community_invite");
  await communities.inviteFriends(alice, slug, [bob, carol]);
  await communities.inviteFriends(alice, slug, [bob]);
  expect(await invited()).toMatchObject([{ userId: bob, data: { title: "Les Démocrates" } }]);
  expect(await codeOf(communities.inviteFriends(alice, slug, [carol]))).toBe("no_recipients");
  await db.delete(notification);
  await enter(bob, slug);
  await communities.inviteFriends(alice, slug, [bob]);
  expect(await invited()).toEqual([]);
});

it("le propriétaire cède sa place avant de partir", async () => {
  const slug = await create();
  await enter(bob, slug);
  expect(await codeOf(communities.leaveCommunity(alice, slug))).toBe("community_owner_leaves");
  await communities.setRole(alice, slug, bob, "owner");
  expect((await communities.getCommunity(alice, slug)).role).toBe("moderator");
  expect(await codeOf(communities.deleteCommunity(alice, slug))).toBe("community_forbidden");
  await communities.leaveCommunity(alice, slug);
  expect((await communities.getCommunity(bob, slug)).role).toBe("owner");
});

it("supprimer son compte transmet la communauté, ou l'efface sans membre", async () => {
  const slug = await create();
  await create({ name: "Solo" });
  await enter(bob, slug);
  await enter(carol, slug);
  await communities.setRole(alice, slug, carol, "moderator");
  const [row] = await db.select().from(user).where(eq(user.id, alice));
  expect((await exportUserData(row!)).communities).toHaveLength(2);
  await deleteUser(alice);
  // Carol est arrivée après Bob, mais elle est modératrice
  expect((await communities.getCommunity(carol, slug)).role).toBe("owner");
  expect(await db.select().from(community)).toHaveLength(1);
  expect(await db.select().from(communityMember)).toHaveLength(2);
});

it("limite de communautés créées, et jeu suivi après une fusion de fiches", async () => {
  for (let index = 0; index < COMMUNITY_LIMITS.owned; index++) await create({ gameId });
  expect(await codeOf(create())).toBe("too_many_communities");
  const target = await createGame("Helldivers II");
  await mergeGames(gameId, target);
  expect((await communities.listMyCommunities(alice)).map((item) => item.game?.id)).toEqual(
    Array(COMMUNITY_LIMITS.owned).fill(target),
  );
});
