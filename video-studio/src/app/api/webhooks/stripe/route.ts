import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchQueuedProject } from "@/lib/queue";

/** Credits the account after payment and, for a pay-per-video checkout, launches the project. */
export async function POST(request: NextRequest) {
  const signature = request.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature || !secret) return NextResponse.json({ error: "missing_signature" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await request.text(), signature, secret);
  } catch (e) {
    return NextResponse.json({ error: `invalid_signature: ${(e as Error).message}` }, { status: 400 });
  }

  const admin = createAdminClient();
  // Event-level idempotency: Stripe retries deliveries.
  const { error: dup } = await admin.from("stripe_events").insert({ id: event.id, type: event.type });
  if (dup) return NextResponse.json({ received: true, duplicate: true });

  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const s = event.data.object as Stripe.Checkout.Session;
      if (s.payment_status !== "paid") return NextResponse.json({ received: true, pending: true });
      const userId = s.metadata?.user_id;
      const credits = parseInt(s.metadata?.credits ?? "0", 10);
      if (!userId || !credits) throw new Error("missing metadata");

      await admin.rpc("add_credits", { p_user_id: userId, p_amount: credits, p_reason: "stripe_purchase", p_reference: s.id });

      const projectId = s.metadata?.project_id;
      if (projectId) {
        const { data: project } = await admin.from("projects").select("id, status, user_id").eq("id", projectId).maybeSingle();
        if (project && project.user_id === userId && project.status === "draft") {
          await admin.rpc("add_credits", { p_user_id: userId, p_amount: -1, p_reason: "project_submit", p_reference: `submit:${projectId}` });
          await admin.from("projects").update({ status: "queued" }).eq("id", projectId).eq("status", "draft");
          await dispatchQueuedProject(projectId);
        }
      }
    }
  } catch (e) {
    // Let Stripe retry: forget this event id.
    await admin.from("stripe_events").delete().eq("id", event.id);
    console.error("[stripe]", e);
    return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
