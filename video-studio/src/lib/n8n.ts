import "server-only";
import type { Project, BrandKit } from "@/lib/types";
import { projectLinks, siteUrl } from "@/lib/links";
import { resolveMediaUrl } from "@/lib/storage";

/**
 * Sends a paid project to the n8n production pipeline. n8n gets signed URLs for the
 * source media, the brand kit, the traced links and the QR code to burn into the video,
 * and calls back /api/webhooks/n8n-callback with the rendered files.
 */
export async function sendToN8n(project: Project, brand: BrandKit | null) {
  const url = process.env.N8N_WEBHOOK_URL;
  if (!url) {
    console.warn("[n8n] N8N_WEBHOOK_URL not set, project queued without notifying the pipeline", project.id);
    return { sent: false as const, reason: "not_configured" };
  }
  const base = siteUrl();
  const links = projectLinks(base, project.slug, project.destination_mode);
  const photos = await Promise.all(
    (project.input_photos ?? []).map(async (p) => ({ room: p.room, url: await resolveMediaUrl(p.path, "project-inputs") })),
  );
  const payload = {
    event: "project.queued",
    project: {
      id: project.id,
      slug: project.slug,
      title: project.title,
      sector: project.sector,
      input_mode: project.input_mode,
      public_neighborhood: project.public_neighborhood,
      price_label: project.price_label,
      area_sqm: project.area_sqm,
      key_highlights: project.key_highlights,
      enable_home_staging: project.enable_home_staging,
      staging_style: project.staging_style,
      voiceover_lang: project.voiceover_lang,
      voiceover_script: project.voiceover_script,
      destination_mode: project.destination_mode,
      cta_button_text: project.cta_button_text,
    },
    media: {
      photos,
      floorplan_url: await resolveMediaUrl(project.floorplan_url, "project-inputs"),
    },
    brand: brand && {
      name: brand.brand_name,
      logo_url: brand.logo_url,
      primary_color: brand.primary_color,
      accent_color: brand.accent_color,
      phone_whatsapp: brand.phone_whatsapp,
      contact_email: brand.contact_email,
      website_url: brand.website_url,
    },
    tracking: {
      short_url: links.qr,
      qr_code_png: links.qrPng,
      qr_code_svg: links.qrSvg,
      links,
    },
    callback_url: `${base}/api/webhooks/n8n-callback`,
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.N8N_CALLBACK_SECRET ? { "X-Webhook-Secret": process.env.N8N_CALLBACK_SECRET } : {}),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  }).catch((e: unknown) => {
    console.error("[n8n] webhook failed", e);
    return null;
  });
  return res?.ok ? { sent: true as const } : { sent: false as const, reason: `http_${res?.status ?? "error"}` };
}
