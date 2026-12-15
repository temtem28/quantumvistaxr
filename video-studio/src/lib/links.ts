export const TRACKED_CHANNELS = ["tiktok", "instagram", "whatsapp", "qr"] as const;
export type TrackedChannel = (typeof TRACKED_CHANNELS)[number];

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}

/**
 * Public destination of a project's traffic: the auto landing page /p/[slug],
 * or the traced redirect /r/[slug] when the client sends traffic to their own page.
 */
export function publicPath(slug: string, mode: "auto_landing" | "external_url") {
  return mode === "external_url" ? `/r/${slug}` : `/p/${slug}`;
}

export function trackedUrl(base: string, slug: string, mode: "auto_landing" | "external_url", src?: string) {
  const url = new URL(publicPath(slug, mode), base);
  if (src) url.searchParams.set("src", src);
  return url.toString();
}

/** All links handed to the client and to n8n (QR code to burn into the video). */
export function projectLinks(base: string, slug: string, mode: "auto_landing" | "external_url") {
  return {
    landing: trackedUrl(base, slug, "auto_landing"),
    redirect: trackedUrl(base, slug, "external_url"),
    primary: trackedUrl(base, slug, mode),
    tiktok: trackedUrl(base, slug, mode, "tiktok"),
    instagram: trackedUrl(base, slug, mode, "instagram"),
    whatsapp: trackedUrl(base, slug, mode, "whatsapp"),
    qr: trackedUrl(base, slug, mode, "qr"),
    qrPng: `${base}/api/qr/${slug}?format=png`,
    qrSvg: `${base}/api/qr/${slug}?format=svg`,
  };
}
