import type { Metadata } from "next";
import { AuthCard } from "../login/auth-card";
import { ResetForm } from "../login/login-forms";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Choose a new password">
      <ResetForm />
    </AuthCard>
  );
}
