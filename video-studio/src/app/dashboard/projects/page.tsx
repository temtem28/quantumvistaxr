import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { getDictionary } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/session";
import { formatDate } from "@/lib/utils";
import type { Project } from "@/lib/types";

export const metadata = { title: "Projets" };

export default async function ProjectsPage() {
  const { supabase, profile } = await requireUser();
  const { locale, t } = await getDictionary();
  const { data: projects } = await supabase
    .from("projects")
    .select("id, title, slug, status, sector, public_neighborhood, price_label, views_count, clicks_count, leads_count, created_at")
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false })
    .returns<Project[]>();

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t.nav.projects}</h1>
        <Link href="/dashboard/projects/new" className={buttonVariants({ variant: "accent" })}>
          <Plus /> {t.nav.newProject}
        </Link>
      </div>
      {!projects?.length ? (
        <Card>
          <CardContent className="py-16 text-center text-sm text-muted-foreground">
            {locale === "fr" ? "Aucun projet pour l'instant." : "No projects yet."}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => (
            <Link key={p.id} href={p.status === "draft" ? `/dashboard/projects/new?id=${p.id}` : `/dashboard/projects/${p.id}`}>
              <Card className="h-full transition-shadow hover:shadow-md">
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-semibold">{p.title}</h2>
                      <p className="text-sm text-muted-foreground">
                        {t.sectors[p.sector]} {p.public_neighborhood ? `· ${p.public_neighborhood}` : ""}
                      </p>
                    </div>
                    <StatusBadge status={p.status} t={t} />
                  </div>
                  {p.price_label && <p className="text-sm font-medium">{p.price_label}</p>}
                  <dl className="grid grid-cols-3 gap-2 border-t pt-3 text-center text-xs text-muted-foreground">
                    <div><dt>{t.overview.views}</dt><dd className="text-base font-semibold text-foreground tabular-nums">{p.views_count}</dd></div>
                    <div><dt>{t.overview.clicks}</dt><dd className="text-base font-semibold text-foreground tabular-nums">{p.clicks_count}</dd></div>
                    <div><dt>{t.overview.leads}</dt><dd className="text-base font-semibold text-foreground tabular-nums">{p.leads_count}</dd></div>
                  </dl>
                  <p className="text-xs text-muted-foreground">{formatDate(p.created_at, locale)}</p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
