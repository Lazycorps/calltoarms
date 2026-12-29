import { expect, test } from "@playwright/test";
import { MOCK } from "../../playwright.config";
import { join } from "./helpers";

test("PlayStation : compte dédié, liaison par code, arrêt d'urgence", async ({ browser }) => {
  const [admin, gina] = await Promise.all([
    join(browser, "admin", "/home", "sam"),
    join(browser, "gina"),
  ]);

  await test.step("un joueur ne voit pas le compte dédié", async () => {
    expect((await gina.request.get("/api/admin/psn")).status()).toBe(404);
    await gina.goto("/settings");
    await expect(gina.getByRole("link", { name: "Relier Steam" })).toBeVisible();
    await expect(gina.getByLabel("Pseudo PSN")).toHaveCount(0);
  });

  await test.step("l'administrateur saisit le jeton et essaie un joueur", async () => {
    await admin.goto("/admin");
    const token = admin.getByLabel("Jeton du compte dédié (NPSSO)");
    await token.fill("refuse-refuse-refuse-refuse");
    await admin.getByRole("button", { name: "Enregistrer" }).click();
    await expect(admin.getByText(/Sony refuse ce jeton/).first()).toBeVisible();
    await token.fill('{"npsso":"abcdefghijklmnopqrstuvwxyz"}');
    await admin.getByRole("button", { name: "Enregistrer" }).click();
    await expect(admin.getByText("CalltoarmsBot")).toBeVisible();
    await expect(token).toHaveValue("");
    await admin.getByLabel("Pseudo PSN à essayer").fill("gina");
    await admin.getByRole("button", { name: "Essayer" }).click();
    await expect(
      admin.getByText("2 jeux, dont 2 avec temps de jeu et 1 avec trophées."),
    ).toBeVisible();
  });

  await test.step("Gina prouve que son compte est le sien", async () => {
    await gina.goto("/settings");
    await gina.getByLabel("Pseudo PSN").fill("gina");
    await gina.getByRole("button", { name: "Relier PlayStation" }).click();
    const code = await gina.getByText(/^CTA-\w{4}$/).textContent();
    await gina.getByRole("button", { name: "Vérifier" }).click();
    await expect(gina.getByText(/n'est pas encore visible/).first()).toBeVisible();
    await gina.request.get(`${MOCK}/control/psn-about?user=gina&text=${code}`);
    await gina.getByRole("button", { name: "Vérifier" }).click();
    await expect(gina.getByText(/2 jeux, mis à jour .* 1 succès/)).toBeVisible({
      timeout: 20_000,
    });
  });

  await test.step("arrêt d'urgence", async () => {
    await admin.getByRole("button", { name: "Tout arrêter" }).click();
    await expect(admin.getByText("Arrêté", { exact: true })).toBeVisible();
    await gina.goto("/u/gina/library?tab=games");
    await expect(gina.getByRole("article")).toHaveCount(2);
  });
});
