import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendToN8n } from "@/lib/n8n";
import type { BrandKit, Project } from "@/lib/types";

/** After a project is queued (credit spent or Stripe paid): hand it to the pipeline. */
export async function dispatchQueuedProject(projectId: string) {
  const admin = createAdminClient();
  const { data: project } = await admin.from("projects").select("*").eq("id", projectId).single<Project>();
  if (!project) return { sent: false as const, reason: "not_found" };
  const { data: brand } = await admin.from("brand_kits").select("*").eq("user_id", project.user_id).maybeSingle<BrandKit>();
  return sendToN8n(project, brand);
}
