import { type H3Event, clearSession, useSession } from "h3";
import type { XboxRequest } from "../platforms/xbox";
import type { OidcRequest } from "./logto";
import { fail } from "./errors";

const DAY = 60 * 60 * 24;

interface SessionData {
  userId?: string;
  epoch?: number;
}

/** Aller-retour en cours vers Logto, Steam, Microsoft ou Blizzard */
export interface FlowData {
  oidc?: OidcRequest;
  steam?: { state: string; userId: string };
  battlenet?: { state: string; userId: string };
  xbox?: XboxRequest & { userId: string };
}

/** Cookie scellé (chiffré et signé), illisible par le navigateur */
function sealed(name: string, maxAge: number) {
  const password = process.env.NUXT_SESSION_PASSWORD;
  if (!password || password.length < 32) throw fail(500, "auth_unconfigured");
  return {
    name,
    password,
    maxAge,
    // Pas d'en-tête x-<nom>-session en remplacement du cookie
    sessionHeader: false as const,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES,
      sameSite: "lax" as const,
      path: "/",
    },
  };
}

const sessionConfig = () => sealed("cta-session", 30 * DAY);
const flowConfig = () => sealed("cta-flow", 10 * 60);

export async function readUserSession(event: H3Event): Promise<SessionData> {
  return (await useSession<SessionData>(event, sessionConfig())).data;
}

export async function openUserSession(event: H3Event, userId: string, epoch: number) {
  await clearSession(event, sessionConfig());
  await (await useSession<SessionData>(event, sessionConfig())).update({ userId, epoch });
}

export async function closeUserSession(event: H3Event) {
  await clearSession(event, sessionConfig());
}

export async function saveFlow(event: H3Event, data: FlowData) {
  await (await useSession<FlowData>(event, flowConfig())).update(data);
}

/** Lit puis efface : un aller-retour ne sert qu'une fois */
export async function takeFlow(event: H3Event): Promise<FlowData> {
  const flow = await useSession<FlowData>(event, flowConfig());
  const data = { ...flow.data };
  await clearSession(event, flowConfig());
  return data;
}
