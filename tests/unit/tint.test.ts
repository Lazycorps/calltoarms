import { describe, expect, it } from "vite-plus/test";
import { initialsOf, tintOf } from "../../app/utils/tint";

describe("pastilles de couleur", () => {
  it("prend les initiales des mots qui comptent", () => {
    expect(initialsOf("Pipe de poulpe")).toBe("PP");
    expect(initialsOf("Les Diplomates")).toBe("LD");
    expect(initialsOf("Escouade du soir")).toBe("ES");
    expect(initialsOf("Zed")).toBe("ZE");
    expect(initialsOf("Le 7")).toBe("L7");
    expect(initialsOf("🎮")).toBe("?");
  });
  it("garde la même couleur, assez sombre pour du texte blanc", () => {
    const channel = (value: number) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    for (let index = 0; index < 100; index++) {
      const tint = tintOf(`jeu-${index}`);
      expect(tintOf(`jeu-${index}`)).toBe(tint);
      const [r, g, b] = [1, 3, 5].map((at) =>
        channel(Number.parseInt(tint.slice(at, at + 2), 16) / 255),
      );
      const light = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      expect(1.05 / (light + 0.05)).toBeGreaterThan(4.5);
    }
  });
});
