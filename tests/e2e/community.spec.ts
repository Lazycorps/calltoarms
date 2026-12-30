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
    await expect(hana.getByRole("link", { name: /@ivan/ })).toBeVisible();

    // Appel de groupe, sans être amis
    await hana.getByRole("button", { name: "Appeler le groupe" }).click();
    await hana.getByRole("button", { name: "Lancer l'appel" }).click();
    await expect(hana.getByText("Ton appel à « Escouade du soir »")).toBeVisible();
    await ivan.getByRole("button", { name: "J'arrive" }).click();
    await expect(hana.getByText("1 vient")).toBeVisible();
    await hana.goBack();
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
