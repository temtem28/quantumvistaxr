import { AdminProjectCard, type AdminProject } from "@/components/admin/admin-project-card";
import { getDictionary } from "@/lib/i18n/server";
import { requireAdmin } from "@/lib/supabase/session";
import { resolveMediaUrl } from "@/lib/storage";
import type { Project } from "@/lib/types";

export const metadata = { title: "Production Admin" };

const ACTIVE = ["queued", "processing", "in_review", "failed"];

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const { locale, t } = await getDictionary();
  const statuses = sp.status && [...ACTIVE, "completed"].includes(sp.status) ? [sp.status] : ACTIVE;
  const { data } = await supabase
    .from("projects")
    .select("*, profiles(email, full_name)")
    .in("status", statuses)
    .order("created_at", { ascending: true })
    .limit(100)
    .returns<(Project & { profiles: { email: string | null; full_name: string | null } | null })[]>();

  // Signed download links for the source media (private bucket).
  const projects: AdminProject[] = await Promise.all(
    (data ?? []).map(async (p) => ({
      ...p,
      client: p.profiles?.email ?? p.profiles?.full_name ?? p.user_id,
      sources: [
        ...(await Promise.all(
          (p.input_photos ?? []).map(async (ph, i) => ({ label: `${ph.room} #${i + 1}`, url: await resolveMediaUrl(ph.path, "project-inputs") })),
        )),
        ...(p.floorplan_url ? [{ label: "plan 2D", url: await resolveMediaUrl(p.floorplan_url, "project-inputs") }] : []),
      ],
    })),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{t.nav.admin}</h1>
          <p className="text-sm text-muted-foreground">{projects.length} {locale === "fr" ? "commande(s)" : "order(s)"}</p>
        </div>
        <nav className="flex flex-wrap gap-1 text-sm">
          {[["", locale === "fr" ? "À traiter" : "To do"], ...[...ACTIVE, "completed"].map((s) => [s, t.status[s as keyof typeof t.status]])].map(([s, l]) => (
            <a key={s} href={s ? `/dashboard/admin?status=${s}` : "/dashboard/admin"}
              className={`rounded-md px-3 py-1.5 ${(sp.status ?? "") === s ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
              {l}
            </a>
          ))}
        </nav>
      </div>
      {projects.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted-foreground">{locale === "fr" ? "Aucune commande dans cette file." : "No orders in this queue."}</p>
      ) : (
        <div className="space-y-4">
          {projects.map((p) => <AdminProjectCard key={p.id} project={p} />)}
        </div>
      )}
    </div>
  );
}
