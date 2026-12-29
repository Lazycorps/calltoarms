import { defineApi } from "~~/server/utils/api";
import { listReports } from "~~/server/utils/services/moderationService";

export default defineApi(async () => await listReports(), { admin: true });
