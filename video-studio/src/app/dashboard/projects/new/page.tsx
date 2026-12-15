import { NewProjectWizard } from "@/components/projects/new-project-wizard";
import { requireUser } from "@/lib/supabase/session";
import type { BrandKit, Project } from "@/lib/types";

export const metadata = { title: "Nouveau projet" };

export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ id?: string; paid?: string; canceled?: string }> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireUser();
  const [{ data: brand }, draftRes] = await Promise.all([
    supabase.from("brand_kits").select("*").eq("user_id", profile.id).maybeSingle<BrandKit>(),
    sp.id
      ? supabase.from("projects").select("*").eq("id", sp.id).eq("status", "draft").maybeSingle<Project>()
      : Promise.resolve({ data: null }),
  ]);
  return (
    <NewProjectWizard
      userId={profile.id}
      credits={profile.credits_balance}
      brand={brand}
      draft={draftRes.data}
      canceled={sp.canceled === "1"}
    />
  );
}
