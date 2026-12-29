import { defineEventHandler } from "h3";
import { fail } from "~~/server/utils/errors";

/** Adresse d'API inconnue : sans cette route, l'application répondrait une page HTML, statut 200 */
export default defineEventHandler(() => {
  throw fail(404, "not_found");
});
