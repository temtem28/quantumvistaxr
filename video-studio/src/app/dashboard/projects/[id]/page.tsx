import { notFound } from "next/navigation";
import { CheckCircle2, Download, Eye, MousePointerClick, Users } from "lucide-react";
import { DistributionToolkit } from "@/components/projects/distribution-toolkit";
import { BeforeAfterSlider } from "@/components/landing/before-after-slider";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { styleLabel, roomLabel } from "@/lib/constants";
import { getDictionary } from "@/lib/i18n/server";
import { projectLinks, siteUrl } from "@/lib/links";
import { resolveMediaUrl } from "@/lib/storage";
import { requireUser } from "@/lib/supabase/session";
import { formatDate } from "@/lib/utils";
import type { BrandKit, Project } from "@/lib/types";

export const metadata = { title: "Projet" };

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ launched?: string; paid?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, profile } = await requireUser();
  const { locale, t } = await getDictionary();
  const fr = locale === "fr";
  const { data: project } = await supabase.from("projects").select("*").eq("id", id).maybeSingle<Project>();
  if (!project) notFound();
  const { data: brand } = await supabase.from("brand_kits").select("*").eq("user_id", project.user_id).maybeSingle<BrandKit>();

  // Owner reads private outputs through short-lived signed URLs.
  const [v169, v916, pairs] = await Promise.all([
    resolveMediaUrl(project.video_16_9_url),
    resolveMediaUrl(project.video_9_16_url),
    Promise.all(
      (project.before_after_pairs ?? []).map(async (p) => ({
        room: p.room,
        before: await resolveMediaUrl(p.before_url),
        after: await resolveMediaUrl(p.after_url),
      })),
    ),
  ]);
  const links = projectLinks(siteUrl(), project.slug, project.destination_mode);
  const isOwner = project.user_id === profile.id;

  return (
    <div className="space-y-6">
      {(sp.launched || sp.paid) && project.status !== "draft" && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <CheckCircle2 className="size-4" />
          {fr ? "Production lancée ! Vous serez notifié dès la livraison." : "Production launched! You'll be notified on delivery."}
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold">{project.title}</h1>
            <StatusBadge status={project.status} t={t} />
          </div>
          <p className="text-sm text-muted-foreground">
            {t.sectors[project.sector]}
            {project.public_neighborhood ? ` · ${project.public_neighborhood}` : ""}
            {project.price_label ? ` · ${project.price_label}` : ""}
            {project.enable_home_staging && project.staging_style ? ` · ${styleLabel(project.staging_style, locale)}` : ""}
            {" · "}
            {formatDate(project.created_at, locale)}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
          {[
            { icon: Eye, label: t.overview.views, v: project.views_count },
            { icon: MousePointerClick, label: t.overview.clicks, v: project.clicks_count },
            { icon: Users, label: t.overview.leads, v: project.leads_count },
          ].map((k) => (
            <div key={k.label} className="rounded-md border bg-card px-4 py-2">
              <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground"><k.icon className="size-3" />{k.label}</div>
              <div className="text-lg font-semibold tabular-nums">{k.v}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-3">
          <Card>
            <CardHeader><CardTitle>{fr ? "Vidéos livrées" : "Delivered videos"}</CardTitle></CardHeader>
            <CardContent>
              {v169 || v916 ? (
                <div className="grid gap-4 md:grid-cols-5">
                  {v169 && (
                    <div className="space-y-2 md:col-span-3">
                      <p className="text-sm font-medium">16:9</p>
                      <video src={v169} controls playsInline preload="metadata" className="aspect-video w-full rounded-md bg-black" />
                      <a href={v169} download className={buttonVariants({ variant: "outline", size: "sm" })}><Download /> {t.common.download} 16:9</a>
                    </div>
                  )}
                  {v916 && (
                    <div className="space-y-2 md:col-span-2">
                      <p className="text-sm font-medium">9:16 TikTok / Reels</p>
                      <video src={v916} controls playsInline preload="metadata" className="mx-auto aspect-[9/16] max-h-[480px] rounded-md bg-black" />
                      <a href={v916} download className={buttonVariants({ variant: "outline", size: "sm" })}><Download /> {t.common.download} 9:16</a>
                    </div>
                  )}
                </div>
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {project.status === "draft"
                    ? fr ? "Brouillon : terminez le wizard pour lancer la production." : "Draft: finish the wizard to launch production."
                    : fr ? "Vos vidéos sont en cours de production." : "Your videos are being produced."}
                </p>
              )}
            </CardContent>
          </Card>

          {pairs.some((p) => p.before && p.after) && (
            <Card>
              <CardHeader><CardTitle>{t.landing.beforeAfter}</CardTitle></CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                {pairs.filter((p) => p.before && p.after).map((p, i) => (
                  <BeforeAfterSlider key={i} before={p.before!} after={p.after!} label={roomLabel(p.room, locale)}
                    beforeLabel={t.landing.before} afterLabel={t.landing.after} />
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="xl:col-span-2">
          {isOwner && project.status !== "draft" ? (
            <DistributionToolkit
              links={links}
              mode={project.destination_mode}
              slug={project.slug}
              title={project.title}
              accentColor={brand?.accent_color ?? "#2563EB"}
              socialCaption={project.social_caption}
            />
          ) : (
            <Card>
              <CardContent className="p-5 text-sm text-muted-foreground">
                {fr ? "Les liens tracés et le QR code apparaissent une fois la production lancée." : "Tracked links and the QR code appear once production is launched."}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
