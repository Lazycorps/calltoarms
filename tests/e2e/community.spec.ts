import { expect, test } from "@playwright/test";
import { join } from "./helpers";

test("communauté privée : créer, rejoindre par le lien, exclure en direct", async ({ browser }) => {
  const hana = await join(browser, "hana");
  let invite = "";

  await test.step("Hana crée une communauté privée", async () => {
    await hana.getByRole("link", { name: "Communautés" }).first().click();
    await hana.getByRole("button", { name: "Créer une communauté" }).click();
    const dialog = hana.getByRole("dialog");
    await dialog.getByLabel("Nom").fill("Escouade du soir");
    await dialog.getByLabel("Présentation").fill("On joue après 21 h.");
    await dialog.getByRole("combobox", { name: "Chercher un jeu" }).fill("deep rock");
    await dialog.getByRole("option", { name: "Deep Rock Galactic" }).click();
    await dialog.getByRole("button", { name: "Créer", exact: true }).click();
    await expect(hana).toHaveURL(/\/communities\/escouade-du-soir$/);
    const data = await (await hana.request.get("/api/communities/escouade-du-soir")).json();
    invite = `/i/${data.membership.inviteToken}`;
  });

  await test.step("Ivan s'inscrit depuis le lien et entre ; Hana le voit arriver", async () => {
    const ivan = await join(browser, "ivan", invite);
    await ivan.getByRole("button", { name: "Rejoindre" }).click();
    await expect(ivan).toHaveURL(/\/communities\/escouade-du-soir$/);
    await hana.getByRole("tab", { name: "Membres" }).click();
    await expect(hana.getByRole("link", { name: /@ivan/ })).toBeVisible();

    // Discussion en direct : mention, réponse, réaction, modification, suppression
    const box = { name: "Écrire dans « général »" };
    await hana.getByRole("tab", { name: "Discussion" }).click();
    await hana.getByRole("textbox", box).pressSequentially("Salut @iv");
    await hana.getByRole("option", { name: /@ivan/ }).click();
    await hana.getByRole("textbox", box).pressSequentially("prêt ? https://exemple.fr");
    await hana.keyboard.press("Enter");
    const first = ivan.getByRole("article").filter({ hasText: "Salut @ivan prêt ?" });
    await expect(first).toBeVisible();
    await expect(first.getByRole("link", { name: "https://exemple.fr" })).toBeVisible();
    await first.hover();
    await first.getByRole("button", { name: "Réagir" }).click();
    await ivan.getByRole("button", { name: "Réagir avec 🔥" }).click();
    await expect(hana.getByRole("button", { name: "🔥 1" })).toBeVisible();
    await first.getByRole("button", { name: "Actions sur le message" }).click();
    await ivan.getByRole("menuitem", { name: "Répondre" }).click();
    await ivan.getByRole("textbox", box).fill("Dans cinq minutes");
    await ivan.keyboard.press("Enter");
    const answer = hana.getByRole("article").filter({ hasText: "Dans cinq minutes" });
    await expect(answer.getByText("Salut @ivan", { exact: false })).toBeVisible();
    await ivan.getByRole("textbox", box).fill("Je lance le jeu.\nQuelqu'un prend le soin ?");
    await ivan.keyboard.press("Enter");
    if (process.env.SHOTS) {
      await expect(hana.getByText("Quelqu'un prend le soin ?")).toBeVisible();
      await hana.screenshot({ path: `${process.env.SHOTS}/chat-desk.png` });
      await ivan.setViewportSize({ width: 390, height: 844 });
      await expect(ivan.getByRole("textbox", box)).toBeInViewport({ ratio: 1 });
      await ivan.screenshot({ path: `${process.env.SHOTS}/chat-mobile.png` });
      await ivan.setViewportSize({ width: 1280, height: 720 });
    }

    // Modifier son message, vu en direct
    await answer.scrollIntoViewIfNeeded();
    const reply = ivan.getByRole("article").filter({ hasText: "Dans cinq minutes" });
    await reply.hover();
    await reply.getByRole("button", { name: "Actions sur le message" }).click();
    await ivan.getByRole("menuitem", { name: "Modifier" }).click();
    await expect(ivan.getByRole("textbox", box)).toHaveValue("Dans cinq minutes");
    await ivan.getByRole("textbox", box).fill("Dans dix minutes");
    await ivan.keyboard.press("Enter");
    await expect(hana.getByText("Dans dix minutes")).toBeVisible();

    // Ailleurs dans l'application, une mention se voit dans la navigation
    await ivan.getByRole("link", { name: "Accueil" }).first().click();
    await expect(ivan.getByRole("heading", { name: "Salut Ivan" })).toBeVisible();
    await hana.getByRole("textbox", box).fill("@ivan tu dors ?");
    await hana.keyboard.press("Enter");
    await expect(ivan.getByRole("link", { name: "Communautés 1" })).toBeVisible();
    await ivan.getByRole("link", { name: "Communautés 1" }).click();
    await ivan.getByRole("link", { name: /Escouade du soir/ }).click();
    const second = ivan.getByRole("article").filter({ hasText: "tu dors ?" });
    await expect(second).toBeVisible();
    await expect(ivan.getByRole("link", { name: "Communautés", exact: true })).toBeVisible();
    const own = hana.getByRole("article").filter({ hasText: "tu dors ?" });
    await own.hover();
    await own.getByRole("button", { name: "Actions sur le message" }).click();
    await hana.getByRole("menuitem", { name: "Supprimer" }).click();
    await hana.getByRole("button", { name: "Confirmer" }).click();
    await expect(second).toBeHidden();
    await hana.getByRole("tab", { name: "Jouer" }).click();
    await ivan.getByRole("tab", { name: "Jouer" }).click();

    // Appel de groupe, sans être amis
    await hana.getByRole("button", { name: "Appeler le groupe" }).click();
    await hana.getByRole("button", { name: "Lancer l'appel" }).click();
    await expect(hana.getByText("Ton appel à « Escouade du soir »")).toBeVisible();
    await ivan.getByRole("button", { name: "J'arrive" }).click();
    await expect(hana.getByText("1 vient")).toBeVisible();
    await hana.goBack();
    await hana.getByRole("tab", { name: "Membres" }).click();
    if (process.env.SHOTS) {
      await hana.screenshot({ path: `${process.env.SHOTS}/desk.png`, fullPage: true });
      await ivan.setViewportSize({ width: 390, height: 844 });
      await ivan.screenshot({ path: `${process.env.SHOTS}/mobile.png`, fullPage: true });
    }

    await hana.getByRole("button", { name: "Actions sur ivan" }).click();
    await hana.getByRole("menuitem", { name: "Bannir" }).click();
    await hana.getByRole("button", { name: "Confirmer" }).click();
    // Sans recharger : l'accès se coupe aussitôt
    await expect(ivan).toHaveURL(/\/communities$/);
    await expect(ivan.getByText("Tu n'es dans aucune communauté", { exact: false })).toBeVisible();
    await ivan.goto(invite);
    await expect(ivan.getByText("Cette page n'existe pas")).toBeVisible();
    await expect(hana.getByRole("heading", { name: "Bannis" })).toBeVisible();
  });
});
