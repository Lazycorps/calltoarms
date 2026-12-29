import { defineApi } from "~~/server/utils/api";
import { getPsnAccount } from "~~/server/utils/services/psnAccountService";

export default defineApi(() => getPsnAccount(), { admin: true });
