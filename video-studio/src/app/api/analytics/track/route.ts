import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { trackSchema } from "@/lib/validation";
import { deviceFromUserAgent, isBot } from "@/lib/device";

// Anonymous client: track_event is a SECURITY DEFINER RPC granted to anon.
const anon = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });

/** Lightweight beacon endpoint: page_view, qr_scan, video_play, whatsapp_click, external_redirect. */
export async function POST(request: NextRequest) {
  const ua = request.headers.get("user-agent");
  if (isBot(ua)) return new NextResponse(null, { status: 204 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = trackSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid_event" }, { status: 400 });
  const { slug, event_type, src } = parsed.data;
  const { error } = await anon().rpc("track_event", {
    p_slug: slug,
    p_event_type: event_type,
    p_source: src ?? "direct",
    p_device: deviceFromUserAgent(ua),
  });
  if (error) console.error("[track]", error.message);
  return new NextResponse(null, { status: 204 });
}
