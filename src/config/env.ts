import { z } from "zod";

/**
 * Environment validation.
 *
 * NEXT_PUBLIC_* variables must be referenced statically (process.env.NEXT_PUBLIC_X)
 * so that Next.js can inline them into the browser bundle. Server-only secrets are
 * validated separately and must never be imported from client code.
 */

const publicSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z
    .string()
    .url("NEXT_PUBLIC_SITE_URL must be a full URL, e.g. https://example.com"),
  NEXT_PUBLIC_SUPABASE_URL: z
    .string()
    .url("NEXT_PUBLIC_SUPABASE_URL must be your Supabase project URL"),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .min(20, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing or too short"),
});

const serverSchema = z.object({
  SUPABASE_SECRET_KEY: z
    .string()
    .min(20, "SUPABASE_SECRET_KEY is missing or too short"),
});

export type PublicEnv = z.infer<typeof publicSchema>;
export type ServerEnv = z.infer<typeof serverSchema>;

export class EnvConfigError extends Error {
  readonly missing: string[];
  constructor(missing: string[]) {
    super(
      `Missing or invalid environment configuration: ${missing.join(", ")}. ` +
        `Copy .env.example to .env.local and fill in the values (see docs/ENVIRONMENT_VARIABLES.md).`,
    );
    this.name = "EnvConfigError";
    this.missing = missing;
  }
}

function collectIssues(error: z.ZodError): string[] {
  return error.issues.map((i) => String(i.path[0] ?? "unknown"));
}

/** Returns validated public config, or throws EnvConfigError. Safe on server and client. */
export function getPublicEnv(): PublicEnv {
  const parsed = publicSchema.safeParse({
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  if (!parsed.success) throw new EnvConfigError(collectIssues(parsed.error));
  return parsed.data;
}

/** Non-throwing check used by setup screens. */
export function isPublicEnvConfigured(): boolean {
  return publicSchema.safeParse({
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  }).success;
}

/** Server-only. Never import this module's server helpers from a Client Component. */
export function getServerEnv(): ServerEnv {
  const parsed = serverSchema.safeParse({
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  });
  if (!parsed.success) throw new EnvConfigError(collectIssues(parsed.error));
  return parsed.data;
}
