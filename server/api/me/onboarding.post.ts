import { z } from "zod";
import { profileFields } from "#shared/utils/validation";
import { defineApi } from "~~/server/utils/api";
import { toMe, updateProfile } from "~~/server/utils/services/userService";

const schema = z.strictObject({
  username: profileFields.username,
  timezone: profileFields.timezone,
  acceptTerms: z.literal(true),
  confirmAge: z.literal(true),
});

export default defineApi(
  async ({ user, body }) => {
    const { username, timezone } = await body(schema);
    const now = new Date();
    return await toMe(
      await updateProfile(user.id, {
        username,
        timezone,
        displayName: user.displayName || username,
        termsAcceptedAt: now,
        ageConfirmedAt: now,
      }),
    );
  },
  { onboarding: true },
);
