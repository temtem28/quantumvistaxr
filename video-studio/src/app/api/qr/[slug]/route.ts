import { NextResponse, type NextRequest } from "next/server";
import QRCode from "qrcode";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteUrl, trackedUrl } from "@/lib/links";

/**
 * High-resolution QR code for a project (?format=png|svg, &download=1).
 * Encodes the traced link with src=qr so scans are counted as qr_scan.
 * Used by the dashboard downloads and by n8n to burn the code into the video.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return NextResponse.json({ error: "invalid_slug" }, { status: 400 });
  const { data: project } = await createAdminClient()
    .from("projects")
    .select("slug, destination_mode, status")
    .eq("slug", slug)
    .maybeSingle();
  if (!project) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const url = trackedUrl(siteUrl(), project.slug, project.destination_mode, "qr");
  const format = request.nextUrl.searchParams.get("format") === "svg" ? "svg" : "png";
  const size = Math.min(2048, Math.max(256, parseInt(request.nextUrl.searchParams.get("size") ?? "1024", 10) || 1024));
  const download = request.nextUrl.searchParams.get("download") === "1";
  const headers: Record<string, string> = { "Cache-Control": "public, max-age=86400" };
  if (download) headers["Content-Disposition"] = `attachment; filename="qr-${slug}.${format}"`;

  if (format === "svg") {
    const svg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 2, color: { dark: "#0f172a", light: "#ffffff" } });
    return new NextResponse(svg, { headers: { ...headers, "Content-Type": "image/svg+xml" } });
  }
  const png = await QRCode.toBuffer(url, { type: "png", errorCorrectionLevel: "M", margin: 2, width: size });
  return new NextResponse(new Uint8Array(png), { headers: { ...headers, "Content-Type": "image/png" } });
}
