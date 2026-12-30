import { expect, it } from "vite-plus/test";
import type { CommunityRole } from "../../shared/types/api";
import { canModerate, canRemove } from "../../shared/utils/community";

it("on n'exclut qu'un membre de rang inférieur, à partir de modérateur", () => {
  const roles: CommunityRole[] = ["owner", "moderator", "member"];
  const allowed = roles.flatMap((actor) =>
    roles.filter((target) => canRemove(actor, target)).map((target) => `${actor}>${target}`),
  );
  expect(allowed).toEqual(["owner>moderator", "owner>member", "moderator>member"]);
  expect(roles.filter(canModerate)).toEqual(["owner", "moderator"]);
});
