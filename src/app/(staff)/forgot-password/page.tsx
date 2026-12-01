import type { Metadata } from "next";
import { AuthCard } from "../login/auth-card";
import { ForgotForm } from "../login/login-forms";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Reset your password" subtitle="Enter your staff email and we'll send you a reset link.">
      <ForgotForm />
    </AuthCard>
  );
}
