/** Adresse publique de l'application, sans barre finale */
export function baseUrl(): string {
  return (process.env.NUXT_PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
}

export type AppRole = "web" | "worker" | "all";

/** Rôle du processus : même image Docker pour les deux services */
export function appRole(): AppRole {
  const role = process.env.APP_ROLE;
  return role === "web" || role === "worker" ? role : "all";
}
