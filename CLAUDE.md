# CLAUDE.md

Calltoarms : hub social pour joueurs. Nuxt 4, Nuxt UI 4, Drizzle, PostgreSQL, pg-boss. Voir `README.md`
pour lancer, tester et déployer.

## Règles

- **Données d'un autre joueur** : toujours par `server/utils/services/visibilityService.ts` (amitié,
  blocage, suspension, réglages). Jamais de requête directe dans une route.
- **Appels et sessions** : n'importe quel jeu du catalogue. La possession est une indication, jamais une
  condition.
- **Routes** : `defineApi` (joueur inscrit) ou `definePublicApi`, entrée validée par zod, logique dans un
  service. Un fichier par méthode.
- **Erreurs** : `throw fail(statut, "code")`, avec la clé `errors.code` dans `i18n/locales/fr.json`.
  Aucun texte destiné au joueur côté serveur. Un test vérifie que les clés existent.
- **Imports côté serveur** : explicites dans `server/utils` et `server/platforms`, que Vitest charge sans Nuxt.
- **Temps réel** : `publish()` signale ce qui a changé, le client recharge par l'API. Ne pas mettre de
  données dans le message.
- **Places limitées** : verrouiller la ligne (`for update`) avant de compter.
- **SQL brut dans un `select`** : sans jointure, Drizzle retire le nom des tables, et une sous-requête
  corrélée compare alors une colonne à elle-même. Utiliser une jointure et un `groupBy`.
- **Dates** : UTC en base, fuseau du joueur à l'écran (`useFormat`, `shared/utils/time.ts`).
- **Plateformes** : un connecteur par fichier dans `server/platforms`, selon `types.ts`. Ne jamais
  demander le NPSSO PlayStation d'un joueur : il équivaut à un mot de passe.
- **Schéma** : modifier `server/database/schema.ts`, puis `pnpm db:generate --name <sujet>`.
- **Compte** : Logto est partagé avec d'autres applications. Ne jamais y supprimer un utilisateur.
