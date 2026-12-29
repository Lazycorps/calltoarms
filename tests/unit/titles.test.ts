import { expect, it } from "vite-plus/test";
import { cleanTitle, titleKey } from "../../server/platforms/titles";

it("retire marques et noms de console", () => {
  expect(cleanTitle("Halo Infinite™ (Xbox Series X|S)")).toBe("Halo Infinite");
  expect(cleanTitle("Minecraft for Windows")).toBe("Minecraft");
  expect(cleanTitle("Prey - Xbox One")).toBe("Prey");
  expect(cleanTitle("ELDEN RING PS4 & PS5")).toBe("ELDEN RING");
  expect(cleanTitle("Windows of the Soul")).toBe("Windows of the Soul");
});
it("compare sans accents ni ponctuation, mais distingue les éditions et les suites", () => {
  expect(titleKey("Pokémon: Épée & Bouclier")).toBe(titleKey("POKEMON Epee and Bouclier"));
  expect(titleKey("Forza Horizon 5")).not.toBe(titleKey("Forza Horizon 4"));
  expect(titleKey("Doom Deluxe Edition")).not.toBe(titleKey("Doom"));
});
