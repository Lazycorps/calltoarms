import { baseUrl } from "../utils/config";
import { fail } from "../utils/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** En-têtes de sécurité, et refus des écritures lancées depuis un autre site (CSRF) */
export default defineEventHandler((event) => {
  setHeaders(event, {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  if (!event.path.startsWith("/api/") || SAFE_METHODS.has(event.method)) return;
  const origin = getHeader(event, "origin");
  if (origin && origin !== new URL(baseUrl()).origin) throw fail(403, "bad_origin");
});
