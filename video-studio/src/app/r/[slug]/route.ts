import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { deviceFromUserAgent, isBot } from "@/lib/device";
import { siteUrl } from "@/lib/links";

/**
 * Traced short link: /r/[slug]?src=tiktok|instagram|whatsapp|qr
 * Logs external_redirect (or qr_scan) then 302 to the client's own page.
 * Projects on auto_landing mode are sent to their /p/[slug] page instead.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const src = request.nextUrl.searchParams.get("src")?.slice(0, 40) ?? null;
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return NextResponse.redirect(siteUrl(), 302);

  const admin = createAdminClient();
  const { data: project } = await admin
    .from("projects")
    .select("slug, status, destination_mode, external_target_url")
    .eq("slug", slug)
    .neq("status", "draft")
    .maybeSingle();

  if (!project) return NextResponse.redirect(siteUrl(), 302);

  if (project.destination_mode !== "external_url" || !project.external_target_url) {
    const to = new URL(`/p/${slug}`, request.url);
    if (src) to.searchParams.set("src", src);
    return NextResponse.redirect(to, 302);
  }

  const ua = request.headers.get("user-agent");
  if (!isBot(ua)) {
    const eventType = src === "qr" || src === "qr_code" ? "qr_scan" : "external_redirect";
    // Fast path: do not let analytics delay the redirect for more than ~800 ms.
    await Promise.race([
      admin.rpc("track_event", { p_slug: slug, p_event_type: eventType, p_source: src ?? "direct", p_device: deviceFromUserAgent(ua) }),
      new Promise((r) => setTimeout(r, 800)),
    ]);
  }

  const res = NextResponse.redirect(project.external_target_url, 302);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Referrer-Policy", "no-referrer-when-downgrade");
  return res;
}
