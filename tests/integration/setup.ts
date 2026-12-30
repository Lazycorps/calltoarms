import { sql } from "drizzle-orm";
import { game, user } from "../../server/database/schema";
import { runMigrations } from "../../server/utils/databaseMigrations";
import { db, sqlClient } from "../../server/utils/drizzle";
import { acceptFriend, requestFriend } from "../../server/utils/services/friendService";

export async function prepareDatabase() {
  await runMigrations(sqlClient, "server/database/migrations");
  await db.execute(
    sql`truncate "calltoarms"."community", "calltoarms"."user", "calltoarms"."game", "calltoarms"."api_budget",
      "calltoarms"."service_account" cascade`,
  );
}

export async function createUser(name: string): Promise<string> {
  const [row] = await db
    .insert(user)
    .values({ authSubject: name, username: name, displayName: name, friendCode: `code-${name}` })
    .returning({ id: user.id });
  return row!.id;
}

export async function befriend(a: string, b: string) {
  await requestFriend(a, { id: b });
  await acceptFriend(b, a);
}

export async function createGame(name: string, maxPlayers: number | null = null): Promise<number> {
  const [row] = await db
    .insert(game)
    .values({ name, slug: name.toLowerCase().replaceAll(" ", "-"), maxPlayers })
    .returning({ id: game.id });
  return row!.id;
}

/** Code métier d'une erreur attendue */
export const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "ok",
    (error: { data?: { code?: string } }) => error.data?.code ?? String(error),
  );
