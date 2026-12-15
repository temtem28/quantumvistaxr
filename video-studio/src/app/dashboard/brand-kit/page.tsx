import { BrandKitForm } from "@/components/brand-kit/brand-kit-form";
import { requireUser } from "@/lib/supabase/session";
import type { BrandKit } from "@/lib/types";

export const metadata = { title: "Brand Kit" };

export default async function BrandKitPage() {
  const { supabase, profile } = await requireUser();
  const { data } = await supabase.from("brand_kits").select("*").eq("user_id", profile.id).maybeSingle<BrandKit>();
  return <BrandKitForm userId={profile.id} initial={data} />;
}
