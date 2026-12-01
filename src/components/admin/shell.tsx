"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  ArrowDownUp, Badge, Boxes, CircleHelp, ClipboardList, CornerUpRight, Factory, FileText, Folder, FolderTree, Hammer, History,
  Image as ImageIcon, Images, Inbox, LayoutDashboard, LayoutTemplate, MapPin, Megaphone, Menu, Newspaper, Package, Palette, Plug,
  Quote, Receipt, Shield, SlidersHorizontal, Store, Tags, Truck, User, Users, Wrench, X, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { NavGroup } from "@/features/admin/nav";
import { signOut } from "@/features/auth/actions";

const icons: Record<string, LucideIcon> = {
  "layout-dashboard": LayoutDashboard, inbox: Inbox, "file-text": FileText, receipt: Receipt, users: Users, wrench: Wrench,
  hammer: Hammer, folder: Folder, package: Package, "folder-tree": FolderTree, "sliders-horizontal": SlidersHorizontal, badge: Badge,
  plug: Plug, "arrow-down-up": ArrowDownUp, boxes: Boxes, truck: Truck, factory: Factory, "map-pin": MapPin,
  "layout-template": LayoutTemplate, menu: Menu, image: ImageIcon, megaphone: Megaphone, quote: Quote, "circle-help": CircleHelp,
  images: Images, newspaper: Newspaper, tags: Tags, "clipboard-list": ClipboardList, "corner-up-right": CornerUpRight,
  store: Store, palette: Palette, shield: Shield, history: History, user: User,
};

export function AdminShell({ nav, staff, children }: {
  nav: NavGroup[]; staff: { name: string; email: string; role: string | null }; children: React.ReactNode;
}) {
  const pathname = usePathname();
  // The drawer belongs to the page it was opened on, so navigating closes it without an effect.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === pathname;
  const setOpen = (o: boolean) => setOpenFor(o ? pathname : null);
  const active = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`));

  const sidebar = (
    <nav aria-label="Admin" className="flex h-full flex-col overflow-y-auto bg-navy text-[var(--brand-on-navy)]">
      <Link href="/admin" className="block px-5 py-5 font-heading text-lg font-extrabold">Babar Sheikh<span className="block text-xs font-semibold opacity-70">Hardware · Admin</span></Link>
      <div className="flex-1 space-y-5 px-3 pb-6">
        {nav.map((g) => (
          <div key={g.label}>
            <p className="px-2 pb-1.5 text-[11px] font-bold uppercase tracking-wider opacity-60">{g.label}</p>
            <ul className="space-y-0.5">
              {g.items.map((i) => {
                const Icon = icons[i.icon] ?? Folder;
                return (
                  <li key={i.href}>
                    <Link href={i.href} aria-current={active(i.href) ? "page" : undefined}
                      className={cn("flex min-h-10 items-center gap-3 rounded-card px-3 text-sm font-medium", active(i.href) ? "bg-white/15 font-bold" : "hover:bg-white/10")}>
                      <Icon className="h-4 w-4 shrink-0" aria-hidden />{i.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[16rem_1fr] print:block">
      <aside className="sticky top-0 hidden h-screen lg:block print:hidden">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
          <button className="absolute inset-0 bg-black/50" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 start-0 w-72">{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-surface px-4 print:hidden">
          <button type="button" onClick={() => setOpen(true)} className="inline-flex h-10 w-10 items-center justify-center rounded-card hover:bg-surface-muted lg:hidden" aria-label="Open menu">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <Link href="/" target="_blank" className="text-sm font-semibold text-muted hover:text-foreground">View website ↗</Link>
          <div className="ms-auto flex items-center gap-3">
            <div className="hidden text-end text-sm sm:block">
              <p className="font-semibold leading-tight">{staff.name}</p>
              <p className="text-xs capitalize text-muted">{staff.role?.replace(/_/g, " ")}</p>
            </div>
            <form action={signOut}><button className="h-9 rounded-card border border-border px-3 text-sm font-semibold hover:bg-surface-muted">Sign out</button></form>
          </div>
        </header>
        <main id="main" className="flex-1 p-4 sm:p-6 lg:p-8 print:p-0">{children}</main>
      </div>
    </div>
  );
}
