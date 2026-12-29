import { defineApi } from "~~/server/utils/api";
import { exportUserData } from "~~/server/utils/services/userService";

export default defineApi(
  async ({ event, user }) => {
    setHeader(event, "Content-Disposition", 'attachment; filename="calltoarms-export.json"');
    return await exportUserData(user);
  },
  { onboarding: true },
);
