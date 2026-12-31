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
pnpm demo       # facultatif : joueurs, communautés, messages, appel et signalement
```

`pnpm demo` n'écrit que dans la base simulée. `pnpm test:e2e` vide cette base : relancer ensuite.
Pour voir le chat en direct, ouvrir deux navigateurs, l'un connecté en alice, l'autre en bob.

La page de connexion simulée propose alice, bob, carol, dave, erin, frank et admin (modération).
Dans la page Modération, n'importe quel jeton PlayStation de 20 caractères convient.
Pour simuler un jeu lancé : `http://localhost:4010/control/playing?user=bob&appid=553850`,
ou sur Xbox `http://localhost:4010/control/xbox-playing?user=bob&title=1` (Sea of Thieves).

`dev:mock` ignore `.env` : son catalogue est fictif, sans jaquettes.

## Vrais jeux, connexion simulée

Avec les clés Twitch (et Steam) dans `.env`, pour travailler sans configurer Logto :

```bash
pnpm mock        # premier terminal
pnpm dev:login   # second terminal
```

## Avec les vrais services

Copier `.env.example` en `.env` et le remplir, puis `pnpm dev`.

- **Logto** : créer une application « Traditional web ». Redirect URI `<adresse>/api/auth/callback`,
  post sign-out redirect URI `<adresse>/`. Pour Discord, ajouter le connecteur social et l'activer
  dans « Sign-in experience ». Ce réglage est commun à toutes les applications du serveur Logto.
- **Steam** : clé Web API, au nom de domaine de l'application.
- **IGDB** : application Twitch (client ID et secret). Usage non commercial seulement.
- **Xbox** : application Microsoft Entra, redirection de type « Web » (voir `.env.example`), et
  `PLATFORM_TOKEN_KEY` générée par `pnpm platform:key`. L'API n'est pas officielle : elle peut cesser
  de fonctionner, les données déjà lues restent affichées.
- **Battle.net** : client créé sur community.developer.battle.net (voir `.env.example`), pour les
  personnages World of Warcraft et WoW Forever (ce dernier par une API que Blizzard ne documente pas
  encore). Service gratuit seulement. Blizzard impose de revérifier ses données
  sous 30 jours et de les effacer quand un compte est délié ; l'application s'en charge.
- **PlayStation** : un seul compte PSN gratuit, créé pour Calltoarms, lit ce que les joueurs montrent
  à tout le monde. Il faut `PLATFORM_TOKEN_KEY`. Se connecter sur playstation.com avec ce compte,
  puis suivre la section « Compte PlayStation » de la page Modération ; elle permet aussi d'essayer
  la lecture d'un joueur et de tout arrêter. Le jeton dure environ deux mois, les administrateurs
  sont prévenus sept jours avant. L'API n'est pas officielle : Sony peut bloquer ce compte. Ne
  jamais demander le sien à un joueur.
- **Push** : `pnpm push:keys`.

## Vérifier

```bash
pnpm check && pnpm typecheck && pnpm test
pnpm test:integration        # base calltoarms_test (createdb, comme ci-dessus)
pnpm build && pnpm test:e2e  # base calltoarms_mock, services simulés
```

## Communautés

- **Rôles** : le propriétaire gère salons, rôles et réglages ; les modérateurs suppriment des
  messages, excluent et bannissent. Limites dans `shared/utils/community.ts` et `shared/utils/chat.ts`.
- **Vie privée** : la présence n'est montrée aux membres qui ne sont pas amis que si le joueur
  l'accepte, communauté par communauté. La bibliothèque reste réservée aux amis.
- **Signalements** : page Modération, avec une copie du texte signalé. Suspendre une communauté la
  rend introuvable, avec son chat, ses appels et ses sessions ; la rétablir rend tout.
- **Conservation** : un message supprimé est effacé après 30 jours, la copie d'un texte signalé 30
  jours après la décision.

## Données des plateformes

Jeux, temps de jeu et succès sont copiés dans PostgreSQL ; les écrans lisent cette copie. Une
synchronisation ajoute et met à jour, elle n'efface jamais. Un joueur qui délie un compte choisit de
garder ou d'effacer ce qui en vient, sauf Battle.net, toujours effacé.

Les plateformes ne donnent qu'un temps de jeu total : `playtime_day` note ce qui s'ajoute à chaque
synchronisation. L'historique commence donc à la liaison du compte.

## Déployer sur Coolify

1. Une base PostgreSQL, sur un serveur existant ou non, avec son propre utilisateur. Les droits
   d'administration ne sont pas nécessaires :

   ```sql
   create role calltoarms login password '<openssl rand -hex 24>';
   create database calltoarms owner calltoarms;
   ```

   `DATABASE_URL=postgres://calltoarms:<mot de passe>@<hôte interne Coolify>:5432/calltoarms`. Ne pas
   passer par un pooler en mode transaction (`LISTEN` en dépend).

2. Deux applications à partir de ce dépôt (build pack Dockerfile), avec les mêmes variables :
   - `APP_ROLE=web`, avec le domaine, port 3000 ; une seule instance ;
   - `APP_ROLE=worker`, sans domaine ; une seule instance.

   Les variables sont décrites dans `.env.example`. Aucune n'est utile au build : décocher
   « Build Variable » pour les secrets. Ne pas définir `INSECURE_COOKIES`.

3. Les migrations s'appliquent au démarrage.

### Sauvegardes

Dans Coolify, ouvrir la base PostgreSQL, onglet « Backups » : une sauvegarde quotidienne vers un
stockage S3 extérieur au serveur. Sur un serveur partagé, ajouter `calltoarms` à la liste des bases à
sauvegarder. Pour restaurer, dans une base vide, application arrêtée :

```bash
pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" sauvegarde.dmp
```

Essayer une restauration avant d'ouvrir au public. `PLATFORM_TOKEN_KEY` se garde à part des sauvegardes.

Pour devenir administrateur, mettre son User ID Logto dans `ADMIN_SUBJECTS`, puis se reconnecter.
