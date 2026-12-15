import type { Metadata } from "next";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { Check, MapPin, MessageCircle, Phone, Ruler, Tag } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getDictionary } from "@/lib/i18n/server";
import { resolveMediaUrl } from "@/lib/storage";
import { roomLabel } from "@/lib/constants";
import { waLink } from "@/lib/whatsapp";
import { BeforeAfterSlider } from "@/components/landing/before-after-slider";
import { LeadCaptureForm } from "@/components/landing/lead-capture-form";
import { PageTracker } from "@/components/landing/page-tracker";
import { TrackedVideo } from "@/components/landing/tracked-video";
import { WhatsAppLink } from "@/components/landing/whatsapp-link";
import type { PublicProject } from "@/lib/types";

// Rendered per request: signed media URLs and owner preview depend on it.
export const dynamic = "force-dynamic";

const getProject = cache(async (slug: string) => {
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_public_project", { p_slug: slug });
  return (data as PublicProject | null) ?? null;
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProject(slug);
  if (!p) return { title: "Introuvable", robots: { index: false } };
  const desc = [p.public_neighborhood, p.area_sqm ? `${p.area_sqm} m²` : null, p.price_label].filter(Boolean).join(" · ");
  return {
    title: { absolute: `${p.title}${p.brand?.brand_name ? ` — ${p.brand.brand_name}` : ""}` },
    description: desc,
    robots: p.is_preview ? { index: false } : undefined,
    openGraph: { title: p.title, description: desc, images: p.brand?.logo_url ? [p.brand.logo_url] : undefined },
  };
}

export default async function PublicLandingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ src?: string }>;
}) {
  const { slug } = await params;
  const { src: rawSrc } = await searchParams;
  const src = rawSrc ? rawSrc.slice(0, 40) : null;
  const p = await getProject(slug);
  if (!p) notFound();
  if (p.destination_mode === "external_url" && p.external_target_url && !p.is_preview) {
    redirect(`/r/${slug}${src ? `?src=${encodeURIComponent(src)}` : ""}`);
  }
  const { locale, t } = await getDictionary();

  const primary = p.brand?.primary_color ?? "#0F172A";
  const accent = p.brand?.accent_color ?? "#2563EB";
  const [landscape, portrait, pairs] = await Promise.all([
    resolveMediaUrl(p.video_16_9_url),
    resolveMediaUrl(p.video_9_16_url),
    Promise.all(
      (p.before_after_pairs ?? []).map(async (x) => ({
        room: x.room,
        before: await resolveMediaUrl(x.before_url),
        after: await resolveMediaUrl(x.after_url),
      })),
    ),
  ]);
  const visiblePairs = pairs.filter((x) => x.before && x.after);
  const greeting =
    locale === "fr" ? `Bonjour, je suis intéressé(e) par « ${p.title} ».` : `Hello, I'm interested in "${p.title}".`;
  const wa = waLink(p.brand?.phone_whatsapp, greeting);
  const tel = p.brand?.phone_whatsapp ? `tel:${p.brand.phone_whatsapp.replace(/[^\d+]/g, "")}` : null;
  const highlights = (p.key_highlights ?? []).filter(Boolean);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900" style={{ ["--brand" as string]: primary, ["--accent" as string]: accent }}>
      <PageTracker slug={p.slug} src={src} disabled={p.is_preview} />
      {p.is_preview && (
        <div className="bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-900">{t.landing.preview}</div>
      )}

      <header className="sticky top-0 z-30 border-b bg-white/95 backdrop-blur" style={{ borderBottomColor: `${primary}1a` }}>
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          {p.brand?.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.brand.logo_url} alt={p.brand.brand_name ?? ""} className="h-10 w-auto max-w-[180px] object-contain" />
          ) : (
            <span className="text-lg font-bold" style={{ color: primary }}>{p.brand?.brand_name ?? ""}</span>
          )}
          <div className="flex items-center gap-2">
            {tel && (
              <a href={tel} className="hidden h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold sm:inline-flex" style={{ color: primary }}>
                <Phone className="size-4" /> {t.landing.call}
              </a>
            )}
            {wa && (
              <WhatsAppLink slug={p.slug} src={src} href={wa} disabled={p.is_preview}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-[#25D366] px-4 text-sm font-semibold text-white shadow hover:bg-[#1ebe5b]">
                <MessageCircle className="size-4" /> {t.landing.whatsapp}
              </WhatsAppLink>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24">
        <section className="grid gap-8 py-8 lg:grid-cols-5 lg:py-12">
          <div className="space-y-5 lg:col-span-3">
            <div>
              {p.public_neighborhood && (
                <p className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide" style={{ color: accent }}>
                  <MapPin className="size-4" /> {p.public_neighborhood}
                </p>
              )}
              <h1 className="mt-2 text-3xl font-extrabold leading-tight sm:text-4xl" style={{ color: primary }}>{p.title}</h1>
              <div className="mt-4 flex flex-wrap gap-2">
                {p.price_label && (
                  <span className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-base font-bold text-white" style={{ backgroundColor: primary }}>
                    <Tag className="size-4" /> {p.price_label}
                  </span>
                )}
                {p.area_sqm && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border bg-white px-4 py-1.5 text-base font-semibold">
                    <Ruler className="size-4" /> {p.area_sqm} m²
                  </span>
                )}
              </div>
            </div>
            <TrackedVideo slug={p.slug} src={src} landscape={landscape} portrait={portrait} disabled={p.is_preview} />
            {highlights.length > 0 && (
              <ul className="grid gap-2 sm:grid-cols-2">
                {highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2 rounded-lg bg-white p-3 text-sm shadow-sm">
                    <Check className="mt-0.5 size-4 shrink-0" style={{ color: accent }} /> {h}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <aside id="dossier" className="lg:col-span-2">
            <div className="lg:sticky lg:top-24">
              {p.gate_floorplan_and_address || !p.property_address ? (
                <LeadCaptureForm
                  slug={p.slug}
                  src={src}
                  sector={p.sector}
                  ctaText={p.cta_button_text}
                  gated={p.gate_floorplan_and_address}
                  hasFloorplan={p.has_floorplan}
                  primaryColor={primary}
                  accentColor={accent}
                  title={p.title}
                  preview={p.is_preview}
                />
              ) : (
                <div className="space-y-4">
                  <div className="flex items-start gap-2 rounded-2xl bg-white p-5 shadow">
                    <MapPin className="mt-0.5 size-5" style={{ color: accent }} />
                    <div>
                      <div className="text-xs uppercase text-slate-500">{t.landing.exactAddress}</div>
                      <div className="font-medium">{p.property_address}</div>
                    </div>
                  </div>
                  <LeadCaptureForm slug={p.slug} src={src} sector={p.sector} ctaText={p.cta_button_text} gated={false}
                    hasFloorplan={false} primaryColor={primary} accentColor={accent} title={p.title} preview={p.is_preview} />
                </div>
              )}
            </div>
          </aside>
        </section>

        {visiblePairs.length > 0 && (
          <section className="space-y-4 py-8">
            <div>
              <h2 className="text-2xl font-bold" style={{ color: primary }}>{t.landing.beforeAfter}</h2>
              <p className="text-sm text-slate-500">{t.landing.beforeAfterHint}</p>
            </div>
            <div className="grid gap-6 md:grid-cols-2">
              {visiblePairs.map((x, i) => (
                <BeforeAfterSlider key={i} before={x.before!} after={x.after!} label={roomLabel(x.room, locale)}
                  beforeLabel={t.landing.before} afterLabel={t.landing.after} accentColor={accent} />
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Sticky mobile CTA */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t bg-white p-3 lg:hidden">
        <a href="#dossier" className="flex h-12 flex-1 items-center justify-center rounded-lg text-sm font-semibold text-white" style={{ backgroundColor: accent }}>
          {p.cta_button_text}
        </a>
        {wa && (
          <WhatsAppLink slug={p.slug} src={src} href={wa} disabled={p.is_preview}
            className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#25D366] text-white">
            <MessageCircle className="size-5" aria-label="WhatsApp" />
          </WhatsAppLink>
        )}
      </div>

      <footer className="border-t bg-white py-6 pb-24 text-center text-xs text-slate-500 lg:pb-6">
        {p.brand?.brand_name}
        {p.brand?.address_city ? ` · ${p.brand.address_city}` : ""}
        {p.brand?.website_url ? (
          <>
            {" · "}
            <a href={p.brand.website_url} target="_blank" rel="noopener noreferrer" className="underline">{p.brand.website_url.replace(/^https?:\/\//, "")}</a>
          </>
        ) : null}
      </footer>
    </div>
  );
}
