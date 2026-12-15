import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { CREDIT_PACKS, stripe } from "@/lib/stripe";
import { siteUrl } from "@/lib/links";

const schema = z.object({
  pack: z.enum(["pack_1", "pack_5", "pack_10"]),
  projectId: z.string().uuid().optional(),
});

/** Creates a Stripe Checkout session for a credit pack, optionally tied to a draft project to launch after payment. */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const pack = CREDIT_PACKS.find((p) => p.id === parsed.data.pack)!;
  const price = process.env[pack.priceEnv];
  if (!price) return NextResponse.json({ error: `${pack.priceEnv} non configuré` }, { status: 500 });

  if (parsed.data.projectId) {
    const { data: p } = await supabase.from("projects").select("id, status").eq("id", parsed.data.projectId).maybeSingle();
    if (!p || p.status !== "draft") return NextResponse.json({ error: "project_not_draft" }, { status: 409 });
  }

  const { data: profile } = await supabase.from("profiles").select("email, stripe_customer_id").eq("id", user.id).single();
  let customer = profile?.stripe_customer_id ?? undefined;
  if (!customer) {
    const c = await stripe().customers.create({ email: profile?.email ?? user.email, metadata: { user_id: user.id } });
    customer = c.id;
    await createAdminClient().from("profiles").update({ stripe_customer_id: customer }).eq("id", user.id);
  }

  const base = siteUrl();
  const projectId = parsed.data.projectId;
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    customer,
    line_items: [{ price, quantity: 1 }],
    client_reference_id: user.id,
    metadata: { user_id: user.id, credits: String(pack.credits), project_id: projectId ?? "" },
    success_url: projectId ? `${base}/dashboard/projects/${projectId}?paid=1` : `${base}/dashboard/billing?success=1`,
    cancel_url: projectId ? `${base}/dashboard/projects/new?id=${projectId}&canceled=1` : `${base}/dashboard/billing?canceled=1`,
    allow_promotion_codes: true,
  });
  return NextResponse.json({ url: session.url });
}
