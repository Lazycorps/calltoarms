import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { seal, secretsConfigured, unseal } from "../../server/utils/secretBox";

const key = (byte: number) => Buffer.alloc(32, byte).toString("base64");
beforeEach(() => vi.stubEnv("PLATFORM_TOKEN_KEY", key(1)));
afterEach(() => vi.unstubAllEnvs());

it("rend le secret à son seul propriétaire", () => {
  const sealed = seal({ token: "abc" }, "alice:xbox");
  expect(sealed).not.toContain("abc");
  expect(unseal(sealed, "alice:xbox")).toEqual({ token: "abc" });
  expect(unseal(sealed, "bob:xbox")).toBeNull();
});
it("refuse une valeur altérée ou une autre clé", () => {
  const sealed = seal("x", "a");
  const raw = Buffer.from(sealed, "base64");
  raw[raw.length - 1]! ^= 1;
  expect(unseal(raw.toString("base64"), "a")).toBeNull();
  expect(unseal("", "a")).toBeNull();
  vi.stubEnv("PLATFORM_TOKEN_KEY", key(2));
  expect(unseal(sealed, "a")).toBeNull();
});
it("n'est pas disponible avec une clé absente ou trop courte", () => {
  vi.stubEnv("PLATFORM_TOKEN_KEY", "court");
  expect(secretsConfigured()).toBe(false);
  expect(() => seal("x", "a")).toThrow();
});
