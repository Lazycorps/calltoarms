import { fail } from "../utils/errors";
import { consumeRateLimit } from "../utils/rateLimit";

const MINUTE = 60_000;

/** Première règle correspondante ; compteur par joueur, ou par IP sans compte */
const RULES: { name: string; method: string; path: RegExp; limit: number; windowMs: number }[] = [
  { name: "auth", method: "GET", path: /^\/api\/auth\//, limit: 30, windowMs: MINUTE },
  { name: "search", method: "GET", path: /\/search$/, limit: 60, windowMs: MINUTE },
  { name: "public", method: "GET", path: /^\/api\/public\//, limit: 120, windowMs: MINUTE },
  { name: "export", method: "GET", path: /^\/api\/me\/export$/, limit: 5, windowMs: 60 * MINUTE },
  { name: "call", method: "POST", path: /^\/api\/calls$/, limit: 10, windowMs: 10 * MINUTE },
  { name: "session", method: "POST", path: /^\/api\/sessions$/, limit: 10, windowMs: 10 * MINUTE },
  { name: "friend", method: "POST", path: /^\/api\/friends$/, limit: 30, windowMs: 10 * MINUTE },
  {
    name: "community",
    method: "POST",
    path: /^\/api\/communities$/,
    limit: 10,
    windowMs: 60 * MINUTE,
  },
  {
    name: "community-invite",
    method: "POST",
    path: /^\/api\/communities\/[^/]+\/invitations$/,
    limit: 20,
    windowMs: 10 * MINUTE,
  },
  {
    name: "message",
    method: "POST",
    path: /^\/api\/channels\/[^/]+\/messages$/,
    limit: 40,
    windowMs: MINUTE,
  },
  { name: "report", method: "POST", path: /^\/api\/reports$/, limit: 10, windowMs: 60 * MINUTE },
  {
    name: "psn",
    method: "POST",
    path: /^\/api\/platforms\/playstation\//,
    limit: 10,
    windowMs: 10 * MINUTE,
  },
  { name: "sync", method: "POST", path: /^\/api\/platforms\//, limit: 5, windowMs: 10 * MINUTE },
];
const WRITES = { name: "write", limit: 120, windowMs: MINUTE };

export default defineEventHandler((event) => {
  if (!event.path.startsWith("/api/")) return;
  const path = event.path.split("?")[0]!;
  const rule =
    RULES.find((item) => item.method === event.method && item.path.test(path)) ??
    (event.method === "GET" ? null : WRITES);
  if (!rule) return;
  const who =
    event.context.user?.id ?? `ip:${getRequestIP(event, { xForwardedFor: true }) ?? "unknown"}`;
  const result = consumeRateLimit(`${rule.name}:${who}`, rule.limit, rule.windowMs);
  if (!result.allowed) {
    setHeader(event, "Retry-After", result.retryAfterSeconds);
    throw fail(429, "rate_limited");
  }
});
