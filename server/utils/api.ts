import {
  type EventHandler,
  type H3Event,
  defineEventHandler,
  getQuery,
  isError,
  readBody,
} from "h3";
import { ZodError, type ZodType, z } from "zod";
import type { user as userTable } from "../database/schema";
import { fail } from "./errors";

export type AuthUser = typeof userTable.$inferSelect;

declare module "h3" {
  interface H3EventContext {
    user?: AuthUser;
  }
}

interface ApiContext {
  event: H3Event;
  user: AuthUser;
  body: <T>(schema: ZodType<T>) => Promise<T>;
  query: <T>(schema: ZodType<T>) => T;
  /** Paramètre de route au format UUID (404 sinon) */
  id: (name?: string) => string;
  /** Paramètre de route entier (404 sinon) */
  number: (name?: string) => number;
}

function toApiError(error: unknown): never {
  if (isError(error)) throw error;
  if (error instanceof ZodError) throw fail(400, "invalid_input");
  console.error("[api]", error);
  throw fail(500, "unexpected");
}

function context(event: H3Event): Omit<ApiContext, "user"> {
  return {
    event,
    body: async (schema) => schema.parse(await readBody(event)),
    query: (schema) => schema.parse(getQuery(event)),
    id: (name = "id") => {
      const parsed = z.uuid().safeParse(event.context.params?.[name]);
      if (!parsed.success) throw fail(404, "not_found");
      return parsed.data;
    },
    number: (name = "id") => {
      const parsed = z.coerce.number().int().positive().safeParse(event.context.params?.[name]);
      if (!parsed.success) throw fail(404, "not_found");
      return parsed.data;
    },
  };
}

/** Route réservée à un joueur connecté et inscrit (pseudo choisi, conditions acceptées). */
export function defineApi<T>(
  handler: (context: ApiContext) => T | Promise<T>,
  options: { onboarding?: boolean; admin?: boolean } = {},
): EventHandler {
  return defineEventHandler(async (event) => {
    try {
      const user = event.context.user;
      if (!user) throw fail(401, "auth_required");
      if (!options.onboarding && !user.username) throw fail(403, "onboarding_required");
      if (options.admin && user.role !== "admin") throw fail(404, "not_found");
      return await handler({ ...context(event), user });
    } catch (error) {
      return toApiError(error);
    }
  });
}

/** Route accessible sans compte ; `viewer` est renseigné si le visiteur est connecté. */
export function definePublicApi<T>(
  handler: (context: Omit<ApiContext, "user"> & { viewer?: AuthUser }) => T | Promise<T>,
): EventHandler {
  return defineEventHandler(async (event) => {
    try {
      return await handler({ ...context(event), viewer: event.context.user });
    } catch (error) {
      return toApiError(error);
    }
  });
}
