import { expect, test } from "@playwright/test";
import { APP, MOCK } from "../../playwright.config";
import { join } from "./helpers";

test("bibliothèque : Steam, Xbox, ajout manuel, comparaison, déliaison", async ({ browser }) => {
  const [erin, frank] = await Promise.all([join(browser, "erin"), join(browser, "frank")]);
  const me = async (page: typeof frank) =>
    (await (await page.request.get("/api/me")).json()).me.id as string;
  const headers = { origin: APP };
  await erin.request.post("/api/friends", { headers, data: { id: await me(frank) } });
  await frank.request.post(`/api/friends/${await me(erin)}/accept`, { headers });

  await test.step("chacun relie Steam, les succès arrivent", async () => {
    for (const [page, name] of [
      [erin, "erin"],
      [frank, "frank"],
    ] as const) {
      await page.goto("/settings");
      await page.getByRole("link", { name: "Relier Steam" }).click();
      await page.getByRole("link", { name, exact: true }).click();
    }
    await expect(erin.getByText(/3 jeux, mis à jour .* 6 succès/)).toBeVisible({
      timeout: 20_000,
    });
    await expect(frank.getByText(/3 jeux, mis à jour .* 8 succès/)).toBeVisible({
      timeout: 20_000,
    });
  });

  await test.step("Erin relie Xbox", async () => {
    await erin.getByRole("link", { name: "Relier Xbox" }).click();
    await erin.getByRole("link", { name: "erin", exact: true }).click();
    await expect(erin.getByText(/2 jeux, mis à jour .* 1 succès/)).toBeVisible({
      timeout: 20_000,
    });
  });

  await test.step("Frank voit Erin jouer sur Xbox", async () => {
    await erin.request.get(`${MOCK}/control/xbox-playing?user=erin&title=1`);
    await erin.request.post("/api/platforms/accounts/xbox/sync", { headers });
    await frank.goto("/home");
    await expect(frank.getByText("Sea of Thieves").first()).toBeVisible({ timeout: 20_000 });
    await erin.request.get(`${MOCK}/control/xbox-playing?user=erin`);
  });

  await test.step("ajout manuel d'un jeu Nintendo", async () => {
    await erin.goto("/u/erin");
    // Hollow Knight, sur Steam et Xbox, n'apparaît qu'une fois : 3 + 2 - 1
    await expect(erin.getByRole("article")).toHaveCount(4);
    await erin.getByRole("button", { name: "Ajouter un jeu" }).click();
    const dialog = erin.getByRole("dialog");
    await dialog.getByRole("combobox", { name: "Chercher un jeu" }).fill("splat");
    await dialog.getByRole("option", { name: "Splatoon 3" }).click();
    await dialog.getByRole("button", { name: "Ajouter", exact: true }).click();
    await expect(erin.getByRole("article")).toHaveCount(5);
  });

  await test.step("Erin marque un jeu comme terminé", async () => {
    await erin.goto("/g/hollow-knight");
    await erin.getByRole("button", { name: "Marquer comme terminé" }).click();
    await expect(erin.getByRole("button", { name: "Terminé", exact: true })).toBeVisible();
    // Date du dernier succès, pas de la dernière partie
    await expect(erin.getByText("Terminé le 17 déc. 2025")).toBeVisible();
    await erin.goto("/u/erin");
    await erin.getByRole("button", { name: /^Terminés/ }).click();
    await expect(erin.getByRole("article")).toHaveCount(1);
  });

  await test.step("Erin ouvre la bibliothèque de Frank", async () => {
    // L'ancienne adresse de la bibliothèque mène au profil, qui la contient
    await erin.goto("/u/frank/library");
    await expect(erin).toHaveURL(/\/u\/frank$/);
    await expect(erin.getByRole("heading", { name: "Frank", exact: true })).toBeVisible();
    await expect(erin.getByText("Tous les succès obtenus").first()).toBeVisible();
    // Le succès secret de Frank est compté, jamais nommé
    await expect(erin.getByText("4 succès obtenus").first()).toBeVisible();
    await expect(erin.getByText("La dernière porte")).toHaveCount(0);
    await erin.getByRole("link", { name: "Voir tout le journal" }).click();
    await expect(erin.getByRole("heading", { name: "Journal de Frank" })).toBeVisible();
    await expect(erin.getByText("Sans trembler").first()).toBeVisible();
    await expect(erin.getByText("La dernière porte")).toHaveCount(0);
    await erin.getByRole("link", { name: "@frank" }).click();
  });

  await test.step("comparaison avec Frank", async () => {
    await erin.getByRole("link", { name: "Comparer", exact: true }).click();
    await expect(erin.getByRole("heading", { name: "Toi et Frank" })).toBeVisible();
    await erin.getByRole("link", { name: /Helldivers 2/ }).click();
    await expect(erin.getByText("Sans trembler")).toBeVisible();
    await expect(erin.getByText("Succès secret")).toBeVisible();
    await expect(erin.getByText("La dernière porte")).toHaveCount(0);
  });

  await test.step("la fiche d'un jeu montre où en sont les amis", async () => {
    // Mise en page chargée après la session : la page mélangeait visiteur et joueur
    await erin.route("**/_nuxt/*.js", async (route) => {
      const response = await route.fetch();
      if ((await response.text()).includes("min-h-dvh flex-col"))
        await new Promise((resolve) => setTimeout(resolve, 1_000));
      await route.fulfill({ response });
    });
    await erin.goto("/g/helldivers-2");
    const bar = erin
      .getByRole("complementary")
      .filter({ has: erin.getByRole("link", { name: "Moi" }) });
    await expect(bar).toBeVisible();
    const rail = await bar.boundingBox();
    const main = await erin.getByRole("main").boundingBox();
    expect(main!.x).toBeGreaterThanOrEqual(rail!.x + rail!.width);
    await erin.unrouteAll({ behavior: "wait" });
    await expect(erin.getByRole("heading", { name: "Tes amis sur ce jeu" })).toBeVisible();
    await erin.getByRole("link", { name: "Me comparer à Frank" }).click();
    await expect(erin).toHaveURL(/with=frank/);
    await erin.getByRole("button", { name: "Appeler Frank" }).click();
    await expect(erin.getByRole("dialog").getByRole("button", { name: "Frank" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  await test.step("une adresse d'API inconnue est une erreur, pas une page", async () => {
    expect((await erin.request.get("/api/inconnue")).status()).toBe(404);
    expect((await erin.request.get("/api/platforms/steam/inconnue")).status()).toBe(404);
  });

  await test.step("resynchroniser, puis délier Steam en gardant les données", async () => {
    await erin.goto("/settings");
    const synced = erin.waitForResponse((response) => response.url().endsWith("/steam/sync"));
    await erin.getByRole("button", { name: "Resynchroniser" }).first().click();
    expect(await (await synced).json()).toEqual({ ok: true });
    await erin.getByRole("button", { name: "Délier", exact: true }).first().click();
    await erin.getByRole("dialog").getByRole("button", { name: "Délier", exact: true }).click();
    await expect(erin.getByText("Tes jeux et succès sont gardés.")).toBeVisible();
    await erin.goto("/u/erin");
    await expect(erin.getByRole("article")).toHaveCount(5);
  });
});
