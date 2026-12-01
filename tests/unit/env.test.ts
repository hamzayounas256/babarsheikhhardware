import { describe, expect, it, vi, afterEach } from "vitest";
import { EnvConfigError, getPublicEnv, isPublicEnvConfigured } from "@/config/env";

afterEach(() => vi.unstubAllEnvs());

describe("environment validation", () => {
  it("reports missing public variables clearly", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    expect(isPublicEnvConfigured()).toBe(false);
    expect(() => getPublicEnv()).toThrow(EnvConfigError);
  });

  it("accepts a complete public configuration", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_" + "x".repeat(30));
    expect(isPublicEnvConfigured()).toBe(true);
    expect(getPublicEnv().NEXT_PUBLIC_SUPABASE_URL).toBe("https://abc.supabase.co");
  });
});
