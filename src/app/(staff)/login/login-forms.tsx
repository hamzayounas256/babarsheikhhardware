"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset, signIn, updatePassword, type AuthState } from "@/features/auth/actions";
import { Alert, Button, Field, Input } from "@/components/ui";

export function LoginForm({ next, notice }: { next: string; notice?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(signIn, null);
  return (
    <form action={action} noValidate>
      <input type="hidden" name="next" value={next} />
      {notice && !state?.error && <Alert tone="info" className="mb-4">{notice}</Alert>}
      {state?.error && <Alert tone="danger" className="mb-4">{state.error}</Alert>}
      <Field label="Email" htmlFor="email" required>
        <Input id="email" name="email" type="email" autoComplete="username" required autoFocus />
      </Field>
      <Field label="Password" htmlFor="password" required>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>Sign in</Button>
      <p className="mt-4 text-center text-sm"><Link href="/forgot-password" className="font-semibold text-orange-strong hover:underline">Forgot your password?</Link></p>
    </form>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(requestPasswordReset, null);
  return (
    <form action={action} noValidate>
      {state?.error && <Alert tone="danger" className="mb-4">{state.error}</Alert>}
      {state?.message && <Alert tone="success" className="mb-4">{state.message}</Alert>}
      <Field label="Email" htmlFor="email" required><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>Send reset link</Button>
      <p className="mt-4 text-center text-sm"><Link href="/login" className="font-semibold text-orange-strong hover:underline">Back to sign in</Link></p>
    </form>
  );
}

export function ResetForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(updatePassword, null);
  return (
    <form action={action} noValidate>
      {state?.error && <Alert tone="danger" className="mb-4">{state.error}</Alert>}
      <Field label="New password" htmlFor="password" required help="At least 10 characters, with letters and a number.">
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} />
      </Field>
      <Field label="Confirm new password" htmlFor="confirm" required>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>Save new password</Button>
    </form>
  );
}
