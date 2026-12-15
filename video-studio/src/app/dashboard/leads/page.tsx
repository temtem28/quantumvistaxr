import { Download } from "lucide-react";
import { LeadsTable, type LeadRow } from "@/components/dashboard/leads-table";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getDictionary } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/session";

export const metadata = { title: "Leads" };

const STATUSES = ["new", "contacted", "qualified", "closed"] as const;

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const { locale, t } = await getDictionary();
  const status = STATUSES.find((s) => s === sp.status);
  let q = supabase.from("leads").select("*, projects(title)").order("created_at", { ascending: false }).limit(500);
  if (status) q = q.eq("status", status);
  const { data } = await q.returns<LeadRow[]>();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{t.leads.title}</h1>
          <p className="text-sm text-muted-foreground">{data?.length ?? 0} leads</p>
        </div>
        <a href="/api/leads/export" className={buttonVariants({ variant: "outline" })}>
          <Download /> {t.overview.exportCsv}
        </a>
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        <a href="/dashboard/leads" className={buttonVariants({ variant: status ? "ghost" : "secondary", size: "sm" })}>
          {locale === "fr" ? "Tous" : "All"}
        </a>
        {STATUSES.map((s) => (
          <a key={s} href={`/dashboard/leads?status=${s}`} className={buttonVariants({ variant: status === s ? "secondary" : "ghost", size: "sm" })}>
            {t.leads.statuses[s]}
          </a>
        ))}
      </div>
      <Card>
        <CardContent className="pt-5">
          <LeadsTable leads={data ?? []} t={t} locale={locale} editable />
        </CardContent>
      </Card>
    </div>
  );
}
