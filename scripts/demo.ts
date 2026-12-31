// Remplit la base simulée d'une petite vie de communauté : pnpm demo. Jamais une autre base.
import { randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";
import { runMigrations } from "../server/utils/databaseMigrations.ts";

const url = process.env.DATABASE_URL ?? "";
if (!url.endsWith("/calltoarms_mock")) throw new Error("Réservé à la base calltoarms_mock");
const sql = postgres(url, { max: 1, onnotice: () => {} });
const token = () => randomBytes(12).toString("base64url");
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
const ahead = (minutes: number) => ago(-minutes);

const PLAYERS = {
  alice: "Alice",
  bob: "Bob",
  carol: "Carol",
  dave: "Dave",
  erin: "Erin",
  frank: "Frank",
};
type Name = keyof typeof PLAYERS;
const GAMES = [
  { igdbId: 1, slug: "helldivers-2", name: "Helldivers 2", maxPlayers: 4 },
  { igdbId: 2, slug: "deep-rock-galactic", name: "Deep Rock Galactic", maxPlayers: 4 },
  { igdbId: 4, slug: "rocket-league", name: "Rocket League", maxPlayers: 8 },
];
interface Line {
  from: Name;
  text: string;
  /** Rang du message auquel celui-ci répond */
  reply?: number;
  cites?: Name[];
  reactions?: [emoji: string, ...from: Name[]][];
}
const TALK: Line[] = [
  { from: "bob", text: "Bienvenue ! Les soirées se décident ici, le détail dans « stratégie »." },
  { from: "carol", text: "Salut tout le monde 👋", reactions: [["👋", "bob"]] },
  { from: "alice", text: "On vise la difficulté 9 mardi ?", reactions: [["🔥", "bob", "carol"]] },
  { from: "dave", text: "Partant, mais je débute avec le canon.", reply: 2 },
  { from: "dave", text: "Quelqu'un a un guide ?" },
  { from: "bob", text: "Celui-ci est clair : https://example.com/guide-canon", reply: 4 },
  { from: "carol", text: "@alice je peux amener un ami ?", cites: ["alice"] },
  {
    from: "bob",
    text: "Appel lancé pour ce soir, il reste deux places.\nRejoignez depuis « En ce moment ».",
  },
];

async function seed(tx: postgres.TransactionSql) {
  const ids = {} as Record<Name, string>;
  for (const [username, displayName] of Object.entries(PLAYERS)) {
    const authSubject = `mock-${username}`;
    await tx`insert into calltoarms."user" ${tx({
      authSubject,
      username,
      displayName,
      friendCode: token(),
      termsAcceptedAt: new Date(),
      ageConfirmedAt: new Date(),
      lastSeenAt: new Date(),
    })} on conflict ("authSubject") do nothing`;
    const [row] = await tx`select id from calltoarms."user" where "authSubject" = ${authSubject}`;
    ids[username as Name] = row!.id;
  }
  const games: Record<string, number> = {};
  for (const game of GAMES) {
    await tx`insert into calltoarms.game ${tx({ ...game, multiplayer: true })} on conflict do nothing`;
    const [row] = await tx`select id from calltoarms.game where slug = ${game.slug}`;
    games[game.slug] = row!.id;
  }
  // Un parcours de test a pu laisser un blocage, qui cacherait la moitié de la démonstration
  await tx`delete from calltoarms.block where "blockerId" = any(${Object.values(ids)})`;
  for (const friend of ["bob", "carol"] as const) {
    const [userAId, userBId] = [ids.alice, ids[friend]].toSorted();
    await tx`insert into calltoarms.friendship ${tx({
      userAId: userAId!,
      userBId: userBId!,
      requesterId: ids.alice,
      status: "accepted",
      acceptedAt: new Date(),
    })} on conflict do nothing`;
  }

  /** Le premier est propriétaire, le deuxième modérateur */
  async function group(
    values: { slug: string; name: string; description: string; visibility: string; game?: string },
    members: Name[],
    channels: string[],
  ) {
    const { game, ...rest } = values;
    const id = randomUUID();
    await tx`insert into calltoarms.community ${tx({
      ...rest,
      id,
      gameId: game ? games[game]! : null,
      inviteToken: token(),
    })}`;
    await tx`insert into calltoarms.community_member ${tx(
      members.map((name, index) => ({
        communityId: id,
        userId: ids[name],
        role: ["owner", "moderator"][index] ?? "member",
        showPresence: index % 2 === 1,
        joinedAt: ago(5 * 1440),
      })),
    )}`;
    const rows = channels.map((name, index) => ({
      id: randomUUID(),
      communityId: id,
      name,
      createdAt: ago(5 * 1440 - index),
    }));
    await tx`insert into calltoarms.channel ${tx(rows)}`;
    return { id, channels: rows.map((row) => row.id) };
  }

  const main = await group(
    {
      slug: "les-diplomates",
      name: "Les Diplomates",
      description: "Helldivers 2 le mardi et le vendredi, dès 21 h. Débutants bienvenus.",
      visibility: "public",
      game: "helldivers-2",
    },
    ["alice", "bob", "carol", "dave"],
    ["général", "stratégie", "recrutement"],
  );
  await group(
    {
      slug: "mineurs-de-fond",
      name: "Mineurs de fond",
      description: "Deep Rock Galactic, sans pression.",
      visibility: "public",
      game: "deep-rock-galactic",
    },
    ["erin", "frank"],
    ["général"],
  );
  const couch = await group(
    {
      slug: "soiree-canape",
      name: "Soirée canapé",
      description: "Entre nous.",
      visibility: "private",
    },
    ["bob", "alice"],
    ["général"],
  );

  const sent: { id: number; author: string }[] = [];
  for (const [index, line] of TALK.entries()) {
    const reply = line.reply === undefined ? undefined : sent[line.reply]!;
    const mentions = new Set((line.cites ?? []).map((name) => ids[name]));
    if (reply && reply.author !== ids[line.from]) mentions.add(reply.author);
    const [row] = await tx`insert into calltoarms.message ${tx({
      channelId: main.channels[0]!,
      authorId: ids[line.from],
      clientId: randomUUID(),
      content: line.text,
      replyToId: reply?.id ?? null,
      mentions: [...mentions],
      // Les quatre premiers datent d'hier
      createdAt: ago(index < 4 ? 1440 + 40 - index * 9 : 90 - index * 10),
    })} returning id`;
    sent.push({ id: row!.id, author: ids[line.from] });
    for (const [emoji, ...from] of line.reactions ?? [])
      await tx`insert into calltoarms.message_reaction ${tx(
        from.map((name) => ({ messageId: row!.id, userId: ids[name], emoji })),
      )}`;
  }
  await tx`insert into calltoarms.channel_read ${tx({
    userId: ids.alice,
    channelId: main.channels[0]!,
    messageId: sent[4]!.id,
  })}`;
  const [rude] = await tx`insert into calltoarms.message ${tx({
    channelId: main.channels[1]!,
    authorId: ids.dave,
    clientId: randomUUID(),
    content: "Vous êtes tous nuls.",
    createdAt: ago(30),
  })} returning id, content`;
  await tx`insert into calltoarms.message ${tx({
    channelId: couch.channels[0]!,
    authorId: ids.bob,
    clientId: randomUUID(),
    content: "Samedi chez moi ?",
    createdAt: ago(200),
  })}`;
  await tx`insert into calltoarms.report ${tx({
    kind: "message",
    reporterId: ids.carol,
    targetUserId: ids.dave,
    messageId: rude!.id,
    communityId: main.id,
    excerpt: rude!.content,
    reason: "harassment",
    details: "Ce n'est pas la première fois.",
  })}`;

  const call = { id: randomUUID(), gameId: games["helldivers-2"]!, communityId: main.id };
  await tx`insert into calltoarms.call ${tx({
    ...call,
    hostId: ids.bob,
    message: "Difficulté 7, on termine les objectifs",
    slots: 3,
    shareToken: token(),
    expiresAt: ahead(180),
  })}`;
  await tx`insert into calltoarms.call_recipient ${tx([
    { callId: call.id, userId: ids.alice, response: "pending" },
    { callId: call.id, userId: ids.carol, response: "joining" },
    { callId: call.id, userId: ids.dave, response: "pending" },
  ])}`;
  const session = { id: randomUUID(), startsAt: ahead(2 * 1440) };
  await tx`insert into calltoarms.session ${tx({
    ...session,
    hostId: ids.alice,
    gameId: call.gameId,
    communityId: main.id,
    title: "Opération du soir",
    maxPlayers: 4,
    status: "confirmed",
  })}`;
  await tx`insert into calltoarms.session_slot ${tx({
    sessionId: session.id,
    startsAt: session.startsAt,
  })}`;
  await tx`insert into calltoarms.session_participant ${tx([
    { sessionId: session.id, userId: ids.alice, status: "going" },
    { sessionId: session.id, userId: ids.bob, status: "going" },
    { sessionId: session.id, userId: ids.carol, status: "invited" },
    { sessionId: session.id, userId: ids.dave, status: "invited" },
  ])}`;
  // Une semaine de jeu, pour l'accueil et les fiches de jeu
  const WEEK: [Name, string, number, number][] = [
    ["bob", "helldivers-2", 0, 95],
    ["bob", "helldivers-2", 1, 180],
    ["bob", "deep-rock-galactic", 4, 120],
    ["bob", "helldivers-2", 4, 60],
    ["bob", "helldivers-2", 6, 150],
    ["carol", "rocket-league", 0, 45],
    ["carol", "rocket-league", 2, 130],
    ["carol", "helldivers-2", 5, 200],
    ["alice", "helldivers-2", 3, 75],
  ];
  for (const [name, slug, days, minutes] of WEEK) {
    const played = { userId: ids[name], gameId: games[slug]!, platform: "steam" };
    const at = ago(days * 1440 + 10);
    await tx`insert into calltoarms.playtime_day ${tx({ ...played, day: at.toISOString().slice(0, 10), minutes })} on conflict do nothing`;
    await tx`insert into calltoarms.user_game ${tx({ ...played, playtimeMinutes: minutes * 8, lastPlayedAt: at })} on conflict do nothing`;
  }
  await tx`insert into calltoarms.finished_game ${tx({
    userId: ids.carol,
    gameId: games["helldivers-2"]!,
    finishedAt: ago(5 * 1440),
  })} on conflict do nothing`;

  await tx`insert into calltoarms.presence ${tx({
    userId: ids.bob,
    source: "manual",
    state: "available",
    note: "Dispo jusqu'à minuit",
    expiresAt: ahead(180),
  })} on conflict do nothing`;
}

try {
  await runMigrations(sql, "server/database/migrations");
  const [known] = await sql`select 1 from calltoarms.community where slug = 'les-diplomates'`;
  if (known) console.warn("La démonstration est déjà en place.");
  else {
    await sql.begin(seed);
    console.warn("Démonstration prête : connecte-toi en alice, ou en admin pour la modération.");
  }
} finally {
  await sql.end();
}
