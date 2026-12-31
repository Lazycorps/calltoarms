import { type Page, expect, test } from "@playwright/test";
import { APP, MOCK } from "../../playwright.config";
import { join } from "./helpers";

async function pickGame(page: Page, text: string, name: string) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Chercher un jeu" }).fill(text);
  await dialog.getByRole("option", { name }).click();
}

test("deux amis jouent ensemble, puis l'un bloque l'autre", async ({ browser }) => {
  await fetch(`${MOCK}/control/playing?user=bob&appid=553850`);
  const alice = await join(browser, "alice");
  const bob = await join(browser, "bob");

  await test.step("devenir amis", async () => {
    await alice.goto("/friends");
    await alice.getByRole("searchbox").fill("bob");
    await alice.getByRole("button", { name: "Ajouter", exact: true }).click();
    // Sans recharger la page de Bob : la demande arrive en direct
    await bob.getByRole("link", { name: "1 demande d'ami" }).click();
    await bob.getByRole("button", { name: "Accepter" }).click();
    await expect(alice.getByRole("button", { name: "Appeler" })).toBeVisible();
  });

  await test.step("Bob relie Steam, Alice voit son jeu en direct", async () => {
    await bob.goto("/settings");
    await bob.getByRole("link", { name: "Relier Steam" }).click();
    await bob.getByRole("link", { name: "bob", exact: true }).click();
    await expect(bob.getByText(/3 jeux, mis à jour/)).toBeVisible({ timeout: 20_000 });
    await expect(alice.getByText("Joue à Helldivers 2")).toBeVisible({ timeout: 20_000 });
  });

  await test.step("appel et réponse en direct", async () => {
    await alice.getByRole("button", { name: "Lancer un appel" }).first().click();
    await pickGame(alice, "hell", "Helldivers 2");
    // Un appel peut devenir une session, et l'inverse, sans rien ressaisir
    await alice.getByRole("tab", { name: "Plus tard" }).click();
    await expect(alice.getByText("Choisis au moins un jour.")).toBeVisible();
    await alice.getByRole("tab", { name: "Maintenant" }).click();
    await alice.getByRole("button", { name: "Lancer l'appel" }).click();
    await expect(alice).toHaveURL(/\/calls\//);
    await bob.goto("/home");
    await bob.getByRole("button", { name: "J'arrive" }).click();
    await expect(alice.getByText("1 vient")).toBeVisible();
  });

  await test.step("l'accueil d'Alice montre ce que fait Bob", async () => {
    await alice.goto("/home");
    await expect(alice.getByRole("article").first()).toContainText("Helldivers 2");
    await expect(alice.getByText(/^Helldivers 2, depuis/)).toBeVisible();
  });

  await test.step("session avec vote", async () => {
    await alice.goto("/sessions");
    await alice.getByRole("button", { name: "Planifier une session" }).click();
    await pickGame(alice, "deep rock", "Deep Rock Galactic");
    const dialog = alice.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: "Créer la session" })).toBeDisabled();
    // Demain et après-demain, à 21 h : le vote s'ouvre
    const days = dialog.getByRole("button", { name: /^\S+ \d+\S* \S+$/ });
    await days.nth(1).click();
    await days.nth(2).click();
    await dialog.getByRole("button", { name: "Bob" }).click();
    await alice.getByRole("button", { name: "Envoyer les invitations" }).click();
    await expect(alice).toHaveURL(/\/sessions\/.+/);
    await bob.goto(new URL(alice.url()).pathname);
    await bob.getByRole("button", { name: "Oui", exact: true }).first().click();
    await expect(alice.getByText("Oui 2, Peut-être 0, Non 0")).toBeVisible();
    await alice.getByRole("button", { name: "Retenir" }).first().click();
    await expect(bob.getByRole("button", { name: "Je viens", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(bob.getByRole("link", { name: "Ajouter à mon calendrier" })).toBeVisible();
  });

  await test.step("blocage", async () => {
    await bob.goto("/u/alice");
    await bob.getByRole("button", { name: "Plus d'actions" }).click();
    await bob.getByRole("menuitem", { name: "Bloquer" }).click();
    await bob.getByRole("button", { name: "Confirmer" }).click();
    await expect(bob).toHaveURL(/\/friends/);
    await alice.goto("/friends");
    await expect(alice.getByText(/Personne pour l'instant/)).toBeVisible();
    await alice.goto("/u/bob");
    await expect(alice.getByText("Cette page n'existe pas")).toBeVisible();
  });
});

test("appel sur un jeu que personne ne possède, ouvert par un lien", async ({ browser }) => {
  const host = await join(browser, "carol");
  await host.getByRole("button", { name: "Lancer un appel" }).first().click();
  await pickGame(host, "splat", "Splatoon 3");
  await host.getByRole("button", { name: "Lancer l'appel" }).click();
  await expect(host).toHaveURL(/\/calls\//);
  const id = new URL(host.url()).pathname.split("/").pop()!;
  const { shareToken } = await (await host.request.get(`/api/calls/${id}`)).json();

  // Aperçu du lien pour Discord : rendu par le serveur, sans compte
  const html = await (await fetch(`${APP}/c/${shareToken}`)).text();
  expect(html).toContain('property="og:title" content="Carol t\'appelle sur Splatoon 3"');

  // Inscription depuis le lien, retour sur l'appel, réponse
  const guest = await join(browser, "dave", `/c/${shareToken}`);
  await guest.getByRole("button", { name: "Dans 15 min" }).click();
  await expect(guest).toHaveURL(new RegExp(`/calls/${id}`));
  await expect(host.getByText("Dave", { exact: true })).toBeVisible();
});
