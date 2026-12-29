import type { LiveEvent } from "../../shared/types/api";
import { sqlClient } from "./drizzle";

/**
 * Diffusion en direct : le web et le worker publient par NOTIFY, chaque instance web écoute
 * et relaie à ses joueurs connectés (SSE). Le message dit seulement ce qui a changé ;
 * le client recharge ensuite par l'API, qui vérifie ses droits.
 */
const CHANNEL = "calltoarms_live";
/** NOTIFY est limité à 8000 octets, un UUID en occupe 39 */
const USERS_PER_MESSAGE = 150;

type Listener = (event: LiveEvent) => void;
const listeners = new Map<string, Set<Listener>>();

export async function publish(userIds: string[], event: LiveEvent): Promise<void> {
  const unique = [...new Set(userIds)];
  for (let i = 0; i < unique.length; i += USERS_PER_MESSAGE) {
    await sqlClient.notify(
      CHANNEL,
      JSON.stringify({ to: unique.slice(i, i + USERS_PER_MESSAGE), event }),
    );
  }
}

export async function startRealtime(): Promise<void> {
  await sqlClient.listen(CHANNEL, (payload) => {
    const { to, event } = JSON.parse(payload) as { to: string[]; event: LiveEvent };
    for (const userId of to) {
      for (const listener of listeners.get(userId) ?? []) listener(event);
    }
  });
}

export function subscribe(userId: string, listener: Listener): () => void {
  const set = listeners.get(userId) ?? new Set<Listener>();
  set.add(listener);
  listeners.set(userId, set);
  return () => {
    set.delete(listener);
    if (!set.size) listeners.delete(userId);
  };
}

export const isConnected = (userId: string) => listeners.has(userId);
