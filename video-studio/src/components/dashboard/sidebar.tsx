"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BarChart3, Clapperboard, CreditCard, Factory, Menu, Palette, PlusCircle, Users, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n/client";

export function Sidebar({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const items = [
    { href: "/dashboard", label: t.nav.overview, icon: BarChart3, exact: true },
    { href: "/dashboard/projects", label: t.nav.projects, icon: Clapperboard, exact: true },
    { href: "/dashboard/projects/new", label: t.nav.newProject, icon: PlusCircle, exact: true },
    { href: "/dashboard/leads", label: t.nav.leads, icon: Users },
    { href: "/dashboard/brand-kit", label: t.nav.brandKit, icon: Palette },
    { href: "/dashboard/billing", label: t.nav.billing, icon: CreditCard },
    ...(isAdmin ? [{ href: "/dashboard/admin", label: t.nav.admin, icon: Factory }] : []),
  ];
  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href || (href === "/dashboard/projects" && /^\/dashboard\/projects\/(?!new)[^/]+/.test(pathname)) : pathname.startsWith(href);

  const nav = (
    <nav className="flex flex-col gap-1 p-3">
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          onClick={() => setOpen(false)}
          className={cn(
            "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
            isActive(it.href, it.exact) ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white",
          )}
        >
          <it.icon className="size-4" />
          {it.label}
        </Link>
      ))}
    </nav>
  );

  return (
    <>
      <button
        type="button"
        className="fixed left-3 top-3 z-50 rounded-md border bg-card p-2 lg:hidden"
        onClick={() => setOpen(!open)}
        aria-label="Menu"
      >
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-64 bg-slate-950 transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-16 items-center px-6 text-lg font-bold text-white">{t.app.name}</div>
        {nav}
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
    </>
  );
}
