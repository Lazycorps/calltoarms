# Calltoarms

Vois qui joue, choisis un jeu, appelle tes amis.

## Développer sans aucune clé

Logto, Steam et IGDB sont simulés. Il faut Node 24+, pnpm et Docker.

```bash
pnpm install
docker compose up -d
docker compose exec db createdb -U calltoarms calltoarms_mock   # une seule fois
pnpm mock       # premier terminal : services simulés
pnpm dev:mock   # second terminal : http://localhost:3000
```

La page de connexion simulée propose alice, bob, carol, dave et admin (modération).
Pour simuler un jeu lancé : `http://localhost:4010/control/playing?user=bob&appid=553850`.

## Avec les vrais services

Copier `.env.example` en `.env` et le remplir, puis `pnpm dev`.

- **Logto** : créer une application « Traditional web ». Redirect URI `<adresse>/api/auth/callback`,
  post sign-out redirect URI `<adresse>/`. Pour Discord, ajouter le connecteur social et l'activer
  dans « Sign-in experience ». Ce réglage est commun à toutes les applications du serveur Logto.
- **Steam** : clé Web API, au nom de domaine de l'application.
- **IGDB** : application Twitch (client ID et secret). Usage non commercial seulement.
- **Push** : `pnpm push:keys`.

## Vérifier

```bash
pnpm check && pnpm typecheck && pnpm test
pnpm test:integration        # base calltoarms_test (createdb, comme ci-dessus)
pnpm build && pnpm test:e2e  # base calltoarms_mock, services simulés
```

## Déployer sur Coolify

1. Une base PostgreSQL. Ne pas passer par un pooler en mode transaction (`LISTEN` en dépend).
2. Deux applications à partir de ce dépôt (build pack Dockerfile), avec les mêmes variables :
   - `APP_ROLE=web`, avec le domaine, port 3000 ; une seule instance ;
   - `APP_ROLE=worker`, sans domaine ; une seule instance.
3. Les migrations s'appliquent au démarrage.

Pour devenir administrateur, mettre son User ID Logto dans `ADMIN_SUBJECTS`, puis se reconnecter.
