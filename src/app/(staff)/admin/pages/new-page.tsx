"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createPage, setHomePage } from "@/features/admin/cms-actions";
import { slugify } from "@/lib/utils/format";
import { Alert, Button, Checkbox, Field, Input, Select } from "@/components/ui";

export function NewPageForm({ hasHome }: { hasHome: boolean }) {
  const router = useRouter();
  const [v, setV] = useState({ title: hasHome ? "" : "Home", slug: hasHome ? "" : "home", template: "default", is_legal: false, make_home: !hasHome });
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <details className="mb-6 rounded-card border border-border bg-surface p-4" open={!hasHome}>
      <summary className="cursor-pointer font-semibold text-orange-strong">+ New page</summary>
      {error && <Alert tone="danger" className="mt-3">{error}</Alert>}
      <form className="mt-4 grid gap-x-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await createPage({ title: v.title, slug: v.slug, template: v.template, is_legal: v.is_legal });
          if (!r.ok) { setError(r.error); return; }
          if (v.make_home) await setHomePage(r.id);
          router.push(`/admin/pages/${r.id}`);
        });
      }}>
        <Field label="Title" htmlFor="np-t" required><Input id="np-t" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value, slug: touched ? v.slug : slugify(e.target.value) })} /></Field>
        <Field label="Address" htmlFor="np-s" required help="e.g. about-us or legal/privacy-policy"><Input id="np-s" value={v.slug} onChange={(e) => { setTouched(true); setV({ ...v, slug: e.target.value }); }} /></Field>
        <Field label="Layout" htmlFor="np-l"><Select id="np-l" value={v.template} onChange={(e) => setV({ ...v, template: e.target.value })}><option value="default">Standard</option><option value="landing">Landing page</option><option value="legal">Policy / legal</option><option value="blank">Blank</option></Select></Field>
        <div className="flex flex-col justify-end gap-2 pb-4">
          <Checkbox label="This is a policy page" checked={v.is_legal} onChange={(e) => setV({ ...v, is_legal: e.target.checked })} />
          <Checkbox label="Use as homepage" checked={v.make_home} onChange={(e) => setV({ ...v, make_home: e.target.checked })} />
        </div>
        <div className="sm:col-span-2 lg:col-span-4"><Button type="submit" loading={pending}>Create page</Button></div>
      </form>
    </details>
  );
}
