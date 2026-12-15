import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";

/** CSV export of the signed-in user's leads (RLS limits rows to their own). */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const projectId = request.nextUrl.searchParams.get("project");
  let q = supabase
    .from("leads")
    .select("created_at, full_name, phone_whatsapp, email, buyer_intent, source_channel, status, projects(title, slug)")
    .order("created_at", { ascending: false })
    .limit(10000);
  if (projectId && /^[0-9a-f-]{36}$/.test(projectId)) q = q.eq("project_id", projectId);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = (data ?? []).map((l) => {
    const p = (Array.isArray(l.projects) ? l.projects[0] : l.projects) as { title: string; slug: string } | null;
    return [l.created_at, l.full_name, l.phone_whatsapp, l.email, l.buyer_intent, l.source_channel, l.status, p?.title, p?.slug];
  });
  const csv = "﻿" + toCsv(["date", "nom", "whatsapp", "email", "intention", "source", "statut", "projet", "slug"], rows);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
