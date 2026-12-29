import { definePublicApi } from "~~/server/utils/api";
import { closeUserSession } from "~~/server/utils/authSession";
import { endSessionUrl } from "~~/server/utils/logto";

export default definePublicApi(async ({ event }) => {
  await closeUserSession(event);
  return { url: endSessionUrl() };
});
