import Link from "next/link";
import { Suspense } from "react";
import { Download, Eye, MousePointerClick, Percent, Users } from "lucide-react";
import { AnalyticsChart } from "@/components/dashboard/analytics-chart";
import { ChannelBreakdown } from "@/components/dashboard/channel-breakdown";
import { AnalyticsFilters } from "@/components/dashboard/filters";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { LeadsTable, type LeadRow } from "@/components/dashboard/leads-table";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { channelBreakdown, conversionRate, parsePeriod, percentChange, periodRange, roiEstimate } from "@/lib/analytics";
import { getDictionary } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/session";
import type { ChannelPoint, DailyPoint } from "@/lib/types";

export const metadata = { title: "Analytics" };

type Totals = { views: number; clicks: number; leads: number; video_plays: number };
const ZERO: Totals = { views: 0, clicks: 0, leads: 0, video_plays: 0 };

export default async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireUser();
  const { locale, t } = await getDictionary();
  const period = parsePeriod(sp.period);
  const projectId = sp.project && /^[0-9a-f-]{36}$/.test(sp.project) ? sp.project : null;
  const range = periodRange(period, new Date(), profile?.created_at ? new Date(profile.created_at) : undefined);
  const args = { p_from: range.from.toISOString(), p_to: range.to.toISOString(), p_project_id: projectId };

  let leadsQuery = supabase
    .from("leads")
    .select("*, projects(title)")
    .order("created_at", { ascending: false })
    .limit(10);
  if (projectId) leadsQuery = leadsQuery.eq("project_id", projectId);

  const [projectsRes, totalsRes, prevRes, dailyRes, channelsRes, leadsRes] = await Promise.all([
    supabase.from("projects").select("id, title, status").eq("user_id", profile.id).order("created_at", { ascending: false }),
    supabase.rpc("analytics_totals", args).single<Totals>(),
    range.previous
      ? supabase
          .rpc("analytics_totals", { p_from: range.previous.from.toISOString(), p_to: range.previous.to.toISOString(), p_project_id: projectId })
          .single<Totals>()
      : Promise.resolve({ data: null }),
    supabase.rpc("analytics_daily", args),
    supabase.rpc("analytics_channels", args),
    leadsQuery.returns<LeadRow[]>(),
  ]);

  const totals = totalsRes.data ?? ZERO;
  const prev = prevRes.data;
  const conv = conversionRate(totals.leads, totals.views);
  const prevConv = prev ? conversionRate(prev.leads, prev.views) : null;
  const delivered = (projectsRes.data ?? []).filter((p) => p.status !== "draft").length;
  // ROI badge: assumes 1 lead ≈ 150 € of pipeline value and 49 € per video. Indicative only.
  const roi = roiEstimate(totals.leads, { leadValue: 150, videoCost: 49, videos: projectId ? 1 : delivered });
  const daily = (dailyRes.data ?? []) as DailyPoint[];
  const channels = channelBreakdown((channelsRes.data ?? []) as ChannelPoint[]);
  const vs = t.overview.vsPrevious;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{t.overview.title}</h1>
          <p className="text-sm text-muted-foreground">{t.overview.subtitle}</p>
        </div>
        <Suspense>
          <AnalyticsFilters projects={(projectsRes.data ?? []).map((p) => ({ id: p.id, title: p.title }))} />
        </Suspense>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label={t.overview.kpiViews} value={totals.views.toLocaleString()} change={percentChange(totals.views, prev?.views)} changeLabel={vs} icon={Eye} />
        <KpiCard label={t.overview.kpiClicks} value={totals.clicks.toLocaleString()} change={percentChange(totals.clicks, prev?.clicks)} changeLabel={vs} icon={MousePointerClick} />
        <KpiCard label={t.overview.kpiLeads} value={totals.leads.toLocaleString()} change={percentChange(totals.leads, prev?.leads)} changeLabel={vs} icon={Users} />
        <KpiCard
          label={t.overview.kpiConversion}
          value={`${conv.toLocaleString()} %`}
          change={percentChange(conv, prevConv)}
          changeLabel={vs}
          icon={Percent}
          extra={
            <Badge variant={roi >= 1 ? "success" : "secondary"} title={locale === "fr" ? "Hypothèse : 1 lead ≈ 150 €, 1 vidéo = 49 €" : "Assumes 1 lead ≈ €150, 1 video = €49"}>
              {t.overview.roi} ×{roi}
            </Badge>
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t.overview.chartTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            {daily.some((d) => d.views || d.clicks || d.leads) ? (
              <>
                <AnalyticsChart data={daily} />
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer text-muted-foreground">{locale === "fr" ? "Voir les données" : "View data"}</summary>
                  <table className="mt-2 w-full text-right tabular-nums">
                    <thead>
                      <tr className="text-xs text-muted-foreground">
                        <th className="text-left font-medium">Date</th>
                        <th className="font-medium">{t.overview.views}</th>
                        <th className="font-medium">{t.overview.clicks}</th>
                        <th className="font-medium">{t.overview.leads}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {daily.map((d) => (
                        <tr key={d.day} className="border-t">
                          <td className="text-left">{d.day}</td>
                          <td>{d.views}</td>
                          <td>{d.clicks}</td>
                          <td>{d.leads}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </>
            ) : (
              <p className="py-16 text-center text-sm text-muted-foreground">{t.overview.noData}</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t.overview.channelsTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            <ChannelBreakdown rows={channels} locale={locale} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>{t.overview.recentLeads}</CardTitle>
          <div className="flex gap-2">
            <Link href="/dashboard/leads" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              {t.nav.leads}
            </Link>
            <a href={`/api/leads/export${projectId ? `?project=${projectId}` : ""}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <Download /> {t.overview.exportCsv}
            </a>
          </div>
        </CardHeader>
        <CardContent>
          <LeadsTable leads={leadsRes.data ?? []} t={t} locale={locale} />
        </CardContent>
      </Card>
    </div>
  );
}
