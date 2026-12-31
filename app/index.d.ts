declare module "#app" {
  interface PageMeta {
    public?: boolean;
    /** Titre affiché dans la barre du haut (clé de traduction) */
    heading?: string;
    /** `full` : toute la largeur, sans barre du haut ; `wide` : pareil, limité à 90rem ; `flush` : bord à bord, la page gère sa hauteur */
    shell?: "wide" | "full" | "flush";
  }
}
declare module "vue-router" {
  interface RouteMeta {
    public?: boolean;
    /** Titre affiché dans la barre du haut (clé de traduction) */
    heading?: string;
    /** `full` : toute la largeur, sans barre du haut ; `wide` : pareil, limité à 90rem ; `flush` : bord à bord, la page gère sa hauteur */
    shell?: "wide" | "full" | "flush";
  }
}
export {};
