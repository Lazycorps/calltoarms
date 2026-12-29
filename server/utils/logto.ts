import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { baseUrl } from "./config";
import { fail } from "./errors";

/**
 * Connexion par redirection OIDC standard (code + PKCE) : le mot de passe LazyCorps est saisi
 * sur Logto et ne passe jamais par Calltoarms. Seule l'identité (id token) est utilisée.
 */
export interface OidcRequest {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
}

export interface LogtoIdentity {
  subject: string;
  name: string | null;
  picture: string | null;
}

function config() {
  const endpoint = process.env.LOGTO_ENDPOINT?.replace(/\/$/, "");
  const appId = process.env.LOGTO_APP_ID;
  const appSecret = process.env.LOGTO_APP_SECRET;
  if (!endpoint || !appId || !appSecret) throw fail(500, "auth_unconfigured");
  return { oidc: `${endpoint}/oidc`, appId, appSecret };
}

const callbackUrl = () => `${baseUrl()}/api/auth/callback`;
const random = () => randomBytes(32).toString("base64url");

/** N'accepte qu'un chemin interne : évite les redirections vers un autre site */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== "string" || !/^\/(?![/\\])/.test(value) || /[\\\s]/.test(value)) {
    return "/home";
  }
  return value.startsWith("/api/") ? "/home" : value;
}

export function createOidcRequest(returnTo: string): OidcRequest {
  return { state: random(), nonce: random(), verifier: random(), returnTo };
}

export function authorizationUrl(request: OidcRequest, provider?: "discord"): string {
  const { oidc, appId } = config();
  const url = new URL(`${oidc}/auth`);
  url.search = new URLSearchParams({
    client_id: appId,
    redirect_uri: callbackUrl(),
    response_type: "code",
    scope: "openid profile",
    state: request.state,
    nonce: request.nonce,
    code_challenge: createHash("sha256").update(request.verifier).digest("base64url"),
    code_challenge_method: "S256",
    // Saute la page Logto et ouvre directement Discord
    ...(provider ? { direct_sign_in: `social:${provider}` } : {}),
  }).toString();
  return url.toString();
}

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

export async function exchangeCode(code: string, request: OidcRequest): Promise<LogtoIdentity> {
  const { oidc, appId, appSecret } = config();
  const response = await fetch(`${oidc}/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${appId}:${appSecret}`).toString("base64")}`,
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: callbackUrl(),
      code_verifier: request.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw fail(401, "auth_failed");
  const { id_token: idToken } = (await response.json()) as { id_token?: string };
  if (!idToken) throw fail(401, "auth_failed");

  jwks ??= createRemoteJWKSet(new URL(`${oidc}/jwks`));
  const { payload } = await jwtVerify(idToken, jwks, { issuer: oidc, audience: appId });
  if (!payload.sub || payload.nonce !== request.nonce) throw fail(401, "auth_failed");
  const text = (value: unknown) => (typeof value === "string" && value ? value : null);
  return {
    subject: payload.sub,
    name: text(payload.name) ?? text(payload.username),
    picture: text(payload.picture),
  };
}

export function endSessionUrl(): string {
  const { oidc, appId } = config();
  const query = new URLSearchParams({
    client_id: appId,
    post_logout_redirect_uri: `${baseUrl()}/`,
  });
  return `${oidc}/session/end?${query}`;
}
