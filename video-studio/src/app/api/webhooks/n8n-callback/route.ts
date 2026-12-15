import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

const schema = z.object({
  project_id: z.string().uuid(),
  status: z.enum(["processing", "in_review", "completed", "failed"]),
  video_16_9_url: z.string().max(2000).optional(),
  video_9_16_url: z.string().max(2000).optional(),
  dollhouse_3d_url: z.string().max(2000).optional(),
  before_after_pairs: z
    .array(z.object({ room: z.string().max(50), before_url: z.string().max(2000), after_url: z.string().max(2000) }))
    .max(30)
    .optional(),
  social_caption: z.string().max(5000).optional(),
  error: z.string().max(2000).optional(),
});

function authorized(req: NextRequest) {
  const secret = process.env.N8N_CALLBACK_SECRET;
  const got = req.headers.get("x-webhook-secret") ?? "";
  if (!secret) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * n8n reports progress and delivers renders. Media values may be absolute URLs or
 * "project-outputs/{user_id}/{project_id}/…" storage references.
 * "completed" from n8n moves the project to in_review unless `auto_deliver` is set,
 * so an admin validates before the client sees it.
 */
export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const json = await request.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "invalid_payload", issues: parsed.error.issues }, { status: 400 });
  const d = parsed.data;
  const autoDeliver = request.nextUrl.searchParams.get("auto_deliver") === "1";

  const admin = createAdminClient();
  const { data: project } = await admin.from("projects").select("id, user_id, status").eq("id", d.project_id).maybeSingle();
  if (!project) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (project.status === "draft") return NextResponse.json({ error: "project_not_submitted" }, { status: 409 });

  const status = d.status === "completed" && !autoDeliver ? "in_review" : d.status;
  const update: Record<string, unknown> = { status };
  for (const k of ["video_16_9_url", "video_9_16_url", "dollhouse_3d_url", "before_after_pairs", "social_caption"] as const) {
    if (d[k] !== undefined) update[k] = d[k];
  }
  if (status === "completed") update.delivered_at = new Date().toISOString();

  const { error } = await admin.from("projects").update(update).eq("id", d.project_id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (status === "failed") {
    // Give the credit back once (idempotent on the reference).
    await admin.rpc("add_credits", { p_user_id: project.user_id, p_amount: 1, p_reason: "refund", p_reference: `refund:${project.id}` });
    console.error("[n8n] project failed", d.project_id, d.error);
  }
  return NextResponse.json({ ok: true, status });
}
