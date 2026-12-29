import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import messages from "../../i18n/locales/fr.json";

const files = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.(vue|ts)$/.test(name))
    .map((name) => readFileSync(join(dir, name), "utf8"));
const has = (key: string) => {
  let node: unknown = messages;
  for (const part of key.split(".")) node = (node as Record<string, unknown> | undefined)?.[part];
  return typeof node === "string";
};

describe("traductions", () => {
  it("chaque clé utilisée dans l'interface existe", () => {
    const keys = files("app").flatMap((text) =>
      [...text.matchAll(/\bt\(\s*"([a-zA-Z0-9_.]+)"/g)].map((match) => match[1]!),
    );
    expect(keys.length).toBeGreaterThan(100);
    expect(keys.filter((key) => !has(key))).toEqual([]);
  });
  it("chaque code d'erreur du serveur est traduit", () => {
    const codes = files("server").flatMap((text) =>
      [...text.matchAll(/fail\(\s*\d+,\s*"(\w+)"/g)].map((match) => match[1]!),
    );
    expect(codes.length).toBeGreaterThan(20);
    expect(codes.filter((code) => !has(`errors.${code}`))).toEqual([]);
  });
});
