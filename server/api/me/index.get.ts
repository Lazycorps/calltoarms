import { definePublicApi } from "~~/server/utils/api";
import { toMe } from "~~/server/utils/services/userService";

/** Joueur connecté, ou null : la page d'accueil publique s'en sert aussi */
export default definePublicApi(async ({ viewer }) => ({ me: viewer ? await toMe(viewer) : null }));
