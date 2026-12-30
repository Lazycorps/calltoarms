import { expect, it } from "vite-plus/test";
import { findMentions, splitMessage } from "../../shared/utils/chat";

it("trouve les pseudos cités, pas les adresses e-mail ni web", () => {
  expect(
    findMentions("@Bob, viens avec @carol-9 ! a@mail.fr https://x.fr/@dave (@bob) @ab @trop"),
  ).toEqual(["bob", "carol-9", "trop"]);
});

it("ne rend cliquables que les liens http(s)", () => {
  const links = (text: string) =>
    splitMessage(text, []).flatMap((part) => (part.type === "link" ? [part.href] : []));
  expect(links("vois https://exemple.fr/a?b=1. Et (http://x.fr/y) !")).toEqual([
    "https://exemple.fr/a?b=1",
    "http://x.fr/y",
  ]);
  expect(links("https://fr.wikipedia.org/wiki/Halo_(jeu)")).toEqual([
    "https://fr.wikipedia.org/wiki/Halo_(jeu)",
  ]);
  expect(links("javascript:alert(1) data:text/html,x ftp://x.fr //x.fr")).toEqual([]);
  // Le texte affiché reste toujours celui qui a été écrit
  for (const text of ["<b>gras</b> https://a.fr/<x>", "https://", "@bob https://a.fr/@bob.", ""])
    expect(
      splitMessage(text, ["Bob"])
        .map((part) => part.text)
        .join(""),
    ).toBe(text);
});

it("ne met en valeur que les joueurs vraiment cités", () => {
  expect(splitMessage("@BOB et @inconnu", ["bob"])).toEqual([
    { type: "mention", text: "@BOB" },
    { type: "text", text: " et @inconnu" },
  ]);
});
