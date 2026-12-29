import { createError } from "h3";

/**
 * Erreur métier : un code stable, traduit par le client (clés `errors.*` de i18n/locales).
 * Aucun texte destiné au joueur n'est écrit côté serveur.
 */
export function fail(statusCode: number, code: string) {
  return createError({ statusCode, statusMessage: code, data: { code } });
}
