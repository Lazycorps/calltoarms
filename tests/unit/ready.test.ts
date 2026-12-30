import { expect, it, vi } from "vitest";

const migrate = vi.fn();
vi.mock("../../server/utils/databaseMigrations", () => ({ runMigrations: migrate }));

it("attend la base injoignable, mais pas une migration en échec", async () => {
  const { waitForDatabase } = await import("../../server/utils/ready");
  vi.spyOn(console, "error").mockImplementation(() => {});
  const refused = Object.assign(new Error("refusée"), { code: "ECONNREFUSED" });
  migrate.mockRejectedValueOnce(refused).mockRejectedValueOnce(refused).mockResolvedValue(0);
  await waitForDatabase(1);
  expect(migrate).toHaveBeenCalledTimes(3);

  vi.resetModules();
  migrate.mockReset().mockRejectedValue(new Error("migration invalide"));
  const again = await import("../../server/utils/ready");
  await expect(again.waitForDatabase(1)).rejects.toThrow("migration invalide");
  expect(migrate).toHaveBeenCalledTimes(1);
});
