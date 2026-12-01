import Link from "next/link";
import { buttonClass } from "@/components/ui";

export default function AccessDenied() {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <h1 className="text-2xl font-extrabold text-navy">You don&apos;t have access to this section</h1>
      <p className="mt-2 text-muted">Ask the business owner to give your account the permission you need.</p>
      <Link href="/admin" className={buttonClass("primary", "md", "mt-6")}>Back to dashboard</Link>
    </div>
  );
}
