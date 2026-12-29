import { z } from "zod";
import { profileFields } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { toMe, updateProfile } from "~~/server/utils/services/userService";

const schema = z.strictObject(profileFields).partial();

export default defineApi(async ({ user, body }) => {
  const changes = await body(schema);
  return await toMe(Object.keys(changes).length ? await updateProfile(user.id, changes) : user);
});
