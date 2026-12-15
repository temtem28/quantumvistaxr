import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { leadSchema } from "@/lib/validation";
import { deviceFromUserAgent } from "@/lib/device";
import { notifyNewLead } from "@/lib/notify";
import { resolveMediaUrl } from "@/lib/storage";
import { waLink } from "@/lib/whatsapp";

// Very small in-memory rate limit per IP (per server instance). Put a WAF / Upstash in front for production.
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 5;
}

interface SubmitResult {
  lead_id: string;
  project_id: string;
  owner_id: string;
  project_title: string;
  property_address: string | null;
  floorplan_path: string | null;
  phone_whatsapp: string | null;
}

/** Stores a lead from /p/[slug], logs lead_submitted, notifies the owner, returns the unlocked content. */
export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (limited(ip)) return NextResponse.json({ error: "too_many_requests" }, { status: 429 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = leadSchema.safeParse(body);
  if (!parsed.success) {
    const phone = parsed.error.issues.some((i) => i.path[0] === "phone_whatsapp");
    return NextResponse.json({ error: phone ? "invalid_phone" : "invalid_lead" }, { status: 400 });
  }
  const d = parsed.data;
  if (d.website) return NextResponse.json({ ok: true, unlocked: { property_address: null, floorplan_url: null, whatsapp_url: null } });

  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  const { data, error } = await anon.rpc("submit_lead", {
    p_slug: d.slug,
    p_full_name: d.full_name,
    p_phone: d.phone_whatsapp,
    p_email: d.email || null,
    p_intent: d.buyer_intent ?? null,
    p_source: d.src ?? "direct",
    p_device: deviceFromUserAgent(request.headers.get("user-agent")),
  });
  if (error || !data) {
    const notFound = error?.message.includes("project_not_found");
    return NextResponse.json({ error: notFound ? "not_found" : "invalid_lead" }, { status: notFound ? 404 : 400 });
  }
  const r = data as SubmitResult;

  // Owner notification (email/webhook) — never blocks the visitor for long.
  const admin = createAdminClient();
  const ownerEmailPromise = admin
    .from("brand_kits")
    .select("contact_email")
    .eq("user_id", r.owner_id)
    .maybeSingle()
    .then(async ({ data: b }) => {
      if (b?.contact_email) return b.contact_email as string;
      const { data: p } = await admin.from("profiles").select("email").eq("id", r.owner_id).single();
      return (p?.email as string) ?? null;
    });
  const notification = ownerEmailPromise.then((ownerEmail) =>
    notifyNewLead({
      ownerEmail,
      projectTitle: r.project_title,
      projectId: r.project_id,
      lead: { full_name: d.full_name, phone_whatsapp: d.phone_whatsapp, email: d.email || null, buyer_intent: d.buyer_intent, source: d.src ?? "direct" },
    }),
  );
  await Promise.race([notification, new Promise((res) => setTimeout(res, 1500))]);

  const firstName = d.full_name.split(" ")[0];
  return NextResponse.json({
    ok: true,
    unlocked: {
      property_address: r.property_address,
      floorplan_url: await resolveMediaUrl(r.floorplan_path, "project-inputs"),
      whatsapp_url: waLink(r.phone_whatsapp, `Bonjour, je suis ${firstName}. Je viens de recevoir le dossier de « ${r.project_title} » et j'aimerais en discuter.`),
    },
  });
}
