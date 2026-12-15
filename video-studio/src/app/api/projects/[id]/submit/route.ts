import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { dispatchQueuedProject } from "@/lib/queue";
import { projectLinks, siteUrl } from "@/lib/links";

const MESSAGES: Record<string, { status: number; error: string }> = {
  insufficient_credits: { status: 402, error: "Crédits insuffisants" },
  project_not_draft: { status: 409, error: "Ce projet a déjà été lancé" },
  project_not_found: { status: 404, error: "Projet introuvable" },
  not_authenticated: { status: 401, error: "Non connecté" },
};

/** Spends 1 credit, queues the project and sends it to n8n with its traced links + QR code. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non connecté" }, { status: 401 });

  const { data: project } = await supabase
    .from("projects")
    .select("id, title, input_mode, input_photos, floorplan_url, destination_mode, external_target_url")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!project) return NextResponse.json({ error: "Projet introuvable" }, { status: 404 });
  if (project.input_mode !== "floorplan_2d" && !(project.input_photos as unknown[])?.length)
    return NextResponse.json({ error: "Ajoutez au moins une photo" }, { status: 422 });
  if (project.input_mode !== "photos_only" && !project.floorplan_url)
    return NextResponse.json({ error: "Ajoutez le plan 2D" }, { status: 422 });
  if (project.destination_mode === "external_url" && !project.external_target_url)
    return NextResponse.json({ error: "URL de destination manquante" }, { status: 422 });

  const { data, error } = await supabase.rpc("consume_credit_and_queue", { p_project_id: id });
  if (error) {
    const known = Object.keys(MESSAGES).find((k) => error.message.includes(k));
    const m = known ? MESSAGES[known] : { status: 500, error: error.message };
    return NextResponse.json({ error: m.error, code: known }, { status: m.status });
  }

  const pipeline = await dispatchQueuedProject(id);
  const result = data as { slug: string; credits_balance: number };
  return NextResponse.json({
    ok: true,
    credits_balance: result.credits_balance,
    links: projectLinks(siteUrl(), result.slug, project.destination_mode),
    pipeline,
  });
}
