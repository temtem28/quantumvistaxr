import Link from "next/link";
import { Coins, LogOut, Plus } from "lucide-react";
import { Sidebar } from "@/components/dashboard/sidebar";
import { buttonVariants, Button } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/language-switcher";
import { requireUser } from "@/lib/supabase/session";
import { getDictionary } from "@/lib/i18n/server";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { profile, user } = await requireUser();
  const { t } = await getDictionary();
  return (
    <div className="min-h-screen">
      <Sidebar isAdmin={profile?.role === "admin"} />
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-end gap-3 border-b bg-card/90 px-4 backdrop-blur sm:px-6">
          <Link
            href="/dashboard/billing"
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900"
            title={t.nav.billing}
          >
            <Coins className="size-4" />
            {profile?.credits_balance ?? 0} {t.nav.credits}
          </Link>
          <Link href="/dashboard/projects/new" className={buttonVariants({ variant: "accent", size: "sm" })}>
            <Plus /> {t.nav.createVideo}
          </Link>
          <LanguageSwitcher className="hidden sm:inline-flex" />
          <form action="/auth/signout" method="post">
            <Button variant="ghost" size="icon" title={`${t.nav.signOut} (${user.email})`} aria-label={t.nav.signOut}>
              <LogOut />
            </Button>
          </form>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
