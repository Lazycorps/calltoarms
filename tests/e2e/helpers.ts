import { type Browser, type Page, expect } from "@playwright/test";

/** Nouveau navigateur, connexion Logto simulée et inscription */
export async function join(
  browser: Browser,
  name: string,
  path = "/home",
  username = name,
): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(path);
  if (path.startsWith("/c/"))
    await page.getByRole("link", { name: "Se connecter pour répondre" }).click();
  if (path.startsWith("/i/"))
    await page.getByRole("link", { name: "Se connecter pour rejoindre" }).click();
  await page.getByRole("link", { name, exact: true }).click();
  await page.getByLabel("Pseudo").fill(username);
  await page.getByLabel("J'accepte les conditions").check();
  await page.getByLabel("J'ai 16 ans").check();
  await page.getByRole("button", { name: "Créer mon profil" }).click();
  // Le chemin seul : l'adresse d'inscription contient aussi la destination, en paramètre
  await expect(page).toHaveURL((url) => url.pathname === path);
  return page;
}
