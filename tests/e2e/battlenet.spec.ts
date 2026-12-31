import { expect, test } from "@playwright/test";
import { join } from "./helpers";

test("Battle.net : personnages sur le profil, choix, déliaison", async ({ browser }) => {
  const page = await join(browser, "jade");
  await page.goto("/settings");
  await page.getByRole("link", { name: "Relier Battle.net" }).click();
  await page.getByRole("link", { name: "jade", exact: true }).click();
  await expect(page.getByText("3 personnages")).toBeVisible();
  const picker = page.getByRole("button", { name: "Personnages montrés sur mon profil" });
  await expect(picker).toContainText("Thrall");

  await page.goto("/u/jade");
  await expect(page.getByRole("heading", { name: "Thrall" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Niveau 80, Orc, Chaman")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Niveau 60, Tauren, Chaman, Amélioration")).toBeVisible();
  await expect(page.getByText("Forever Normal (EU)")).toBeVisible();
  await expect(page.getByRole("link", { name: "Voir dans l'Armurerie : Thrall" })).toHaveAttribute(
    "href",
    /\/worldsoul\/eu\/armory\/character\/hyjal\/thrall$/,
  );

  await page.goto("/settings");
  await picker.click();
  await page.getByRole("option", { name: /^Élune/ }).click();
  const saved = page.waitForResponse((response) =>
    response.url().endsWith("/battlenet/characters"),
  );
  await page.keyboard.press("Escape");
  expect((await saved).ok()).toBe(true);
  await page.goto("/u/jade");
  for (const name of ["Thrall", "Élune", "Daxan Ventfurie"])
    await expect(page.getByRole("heading", { name })).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("button", { name: "Délier", exact: true }).click();
  await page.getByRole("dialog").getByRole("button").last().click();
  await expect(page.getByRole("link", { name: "Relier Battle.net" })).toBeVisible();
  await page.goto("/u/jade");
  await expect(page.getByRole("heading", { name: "World of Warcraft" })).toHaveCount(0);
});
