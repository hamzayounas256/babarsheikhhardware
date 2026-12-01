import type { Metadata } from "next";
import { Suspense } from "react";
import { safeNextPath } from "@/lib/utils/links";
import { LoginForm } from "./login-forms";
import { AuthCard } from "./auth-card";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthCard title="Staff sign in" subtitle="Babar Sheikh Hardware dashboard">
      <Suspense fallback={null}>
        {searchParams.then((sp) => {
          const notice = sp.error === "inactive" ? "This account has not been activated by the business owner yet."
            : sp.signed_out ? "You have been signed out." : undefined;
          return <LoginForm next={safeNextPath(typeof sp.next === "string" ? sp.next : null, "/admin")} notice={notice} />;
        })}
      </Suspense>
    </AuthCard>
  );
}
