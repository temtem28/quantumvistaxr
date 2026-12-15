import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const schema = z.object({
  action: z.enum(["set_status", "save_outputs", "deliver"]),
  status: z.enum(["queued", "processing", "in_review", "failed"]).optional(),
  video_16_9_url: z.string().max(2000).nullable().optional(),
  video_9_16_url: z.string().max(2000).nullable().optional(),
  dollhouse_3d_url: z.string().max(2000).nullable().optional(),
  before_after_pairs: z
    .array(z.object({ room: z.string().max(50), before_url: z.string().max(2000), after_url: z.string().max(2000) }))
    .max(30)
    .optional(),
  social_caption: z.string().max(5000).nullable().optional(),
});

/** Admin production actions. Checks the admin role, then writes with the service role. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const d = parsed.data;
  const admin = createAdminClient();
  const { data: project } = await admin.from("projects").select("id, user_id, status, video_16_9_url, video_9_16_url").eq("id", id).maybeSingle();
  if (!project) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (project.status === "draft") return NextResponse.json({ error: "project_not_submitted" }, { status: 409 });

  const update: Record<string, unknown> = {};
  if (d.action === "set_status") {
    if (!d.status) return NextResponse.json({ error: "status_required" }, { status: 400 });
    update.status = d.status;
  } else {
    for (const k of ["video_16_9_url", "video_9_16_url", "dollhouse_3d_url", "before_after_pairs", "social_caption"] as const) {
      if (d[k] !== undefined) update[k] = d[k];
    }
    if (d.action === "deliver") {
      const v169 = (update.video_16_9_url as string | undefined) ?? project.video_16_9_url;
      const v916 = (update.video_9_16_url as string | undefined) ?? project.video_9_16_url;
      if (!v169 && !v916) return NextResponse.json({ error: "Uploadez au moins une vidéo avant de livrer" }, { status: 422 });
      update.status = "completed";
      update.delivered_at = new Date().toISOString();
    } else if (project.status === "queued") {
      update.status = "processing";
    }
  }
  const { error } = await admin.from("projects").update(update).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
