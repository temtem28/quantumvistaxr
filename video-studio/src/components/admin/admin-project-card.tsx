"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Loader2, Plus, Send, Trash2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, Textarea } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { ROOM_TAGS, styleLabel } from "@/lib/constants";
import { formatDateTime } from "@/lib/utils";
import type { BeforeAfterPair, Project } from "@/lib/types";

export type AdminProject = Project & { client: string; sources: { label: string; url: string | null }[] };

/** Uploads a render to project-outputs/{owner}/{project}/… and returns the storage reference. */
function useUploader(project: AdminProject) {
  const supabase = useMemo(() => createClient(), []);
  return async (file: File, name: string) => {
    const ext = (file.name.split(".").pop() || "bin").toLowerCase();
    const path = `${project.user_id}/${project.id}/${name}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("project-outputs").upload(path, file, { contentType: file.type, upsert: true });
    if (error) throw error;
    return `project-outputs/${path}`;
  };
}

function FileField({ label, value, accept, onFile, busy }: { label: string; value: string | null; accept: string; onFile: (f: File) => void; busy: boolean }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted">
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
      <span className="font-medium">{label}</span>
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{value ? value.split("/").pop() : "—"}</span>
      <input type="file" accept={accept} className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
    </label>
  );
}

export function AdminProjectCard({ project }: { project: AdminProject }) {
  const { locale, t } = useI18n();
  const fr = locale === "fr";
  const router = useRouter();
  const upload = useUploader(project);
  const [v169, setV169] = useState(project.video_16_9_url);
  const [v916, setV916] = useState(project.video_9_16_url);
  const [pairs, setPairs] = useState<BeforeAfterPair[]>(project.before_after_pairs ?? []);
  const [caption, setCaption] = useState(project.social_caption ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function doUpload(key: string, file: File, apply: (ref: string) => void) {
    setBusy(key);
    setMsg(null);
    try {
      apply(await upload(file, key));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function call(action: "set_status" | "save_outputs" | "deliver", extra: Record<string, unknown> = {}) {
    setBusy(action);
    setMsg(null);
    const res = await fetch(`/api/admin/projects/${project.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        ...(action === "set_status"
          ? {}
          : {
              video_16_9_url: v169,
              video_9_16_url: v916,
              before_after_pairs: pairs.filter((p) => p.before_url && p.after_url),
              social_caption: caption || null,
            }),
        ...extra,
      }),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setMsg(json.error ?? "Erreur");
    setMsg(action === "deliver" ? (fr ? "Livré au client ✔" : "Delivered ✔") : t.common.saved);
    router.refresh();
  }

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-semibold">{project.title}</h2>
              <StatusBadge status={project.status} t={t} />
            </div>
            <p className="text-sm text-muted-foreground">
              {project.client} · {t.sectors[project.sector]} · {project.input_mode}
              {project.enable_home_staging ? ` · staging ${styleLabel(project.staging_style, locale)}` : ""} · {project.voiceover_lang.toUpperCase()} ·{" "}
              {formatDateTime(project.created_at, locale)}
            </p>
          </div>
          <Select
            className="h-8 w-44"
            value=""
            aria-label="Statut"
            onChange={(e) => e.target.value && call("set_status", { status: e.target.value })}
          >
            <option value="">{fr ? "Changer le statut…" : "Change status…"}</option>
            {(["queued", "processing", "in_review", "failed"] as const).map((s) => (
              <option key={s} value={s}>{t.status[s]}</option>
            ))}
          </Select>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase text-muted-foreground">{fr ? "Médias sources" : "Source media"}</p>
            <div className="flex flex-wrap gap-2">
              {project.sources.map((s, i) =>
                s.url ? (
                  <a key={i} href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs hover:bg-muted">
                    <Download className="size-3" /> {s.label}
                  </a>
                ) : null,
              )}
              {project.sources.length === 0 && <span className="text-xs text-muted-foreground">—</span>}
            </div>
            {project.voiceover_script && (
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">{fr ? "Script voix off" : "Voice-over script"}</summary>
                <p className="mt-2 whitespace-pre-line rounded-md bg-muted p-3">{project.voiceover_script}</p>
              </details>
            )}
            {project.key_highlights?.length > 0 && <p className="text-xs text-muted-foreground">{project.key_highlights.join(" · ")}</p>}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase text-muted-foreground">{fr ? "Rendus finaux" : "Final renders"}</p>
            <FileField label="Vidéo 16:9" value={v169} accept="video/mp4,video/quicktime,video/webm" busy={busy === "video-16x9"}
              onFile={(f) => doUpload("video-16x9", f, setV169)} />
            <FileField label="Vidéo 9:16" value={v916} accept="video/mp4,video/quicktime,video/webm" busy={busy === "video-9x16"}
              onFile={(f) => doUpload("video-9x16", f, setV916)} />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase text-muted-foreground">{fr ? "Paires Avant / Après" : "Before / After pairs"}</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => setPairs([...pairs, { room: "living", before_url: "", after_url: "" }])}>
              <Plus /> {fr ? "Ajouter" : "Add"}
            </Button>
          </div>
          {pairs.map((p, i) => (
            <div key={i} className="grid gap-2 rounded-md border p-2 md:grid-cols-[10rem_1fr_1fr_auto]">
              <Select className="h-9" value={p.room} onChange={(e) => setPairs(pairs.map((x, j) => (j === i ? { ...x, room: e.target.value } : x)))}>
                {ROOM_TAGS.map((r) => <option key={r.id} value={r.id}>{r[locale]}</option>)}
              </Select>
              <FileField label={t.landing.before} value={p.before_url || null} accept="image/*" busy={busy === `before-${i}`}
                onFile={(f) => doUpload(`before-${i}`, f, (ref) => setPairs((ps) => ps.map((x, j) => (j === i ? { ...x, before_url: ref } : x))))} />
              <FileField label={t.landing.after} value={p.after_url || null} accept="image/*" busy={busy === `after-${i}`}
                onFile={(f) => doUpload(`after-${i}`, f, (ref) => setPairs((ps) => ps.map((x, j) => (j === i ? { ...x, after_url: ref } : x))))} />
              <Button type="button" variant="ghost" size="icon" aria-label="Supprimer" onClick={() => setPairs(pairs.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            </div>
          ))}
        </div>

        <Textarea rows={3} placeholder={fr ? "Légende réseaux sociaux (optionnel)" : "Social caption (optional)"} value={caption} onChange={(e) => setCaption(e.target.value)} />

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" disabled={busy !== null} onClick={() => call("save_outputs")}>
            {busy === "save_outputs" && <Loader2 className="animate-spin" />} {t.common.save}
          </Button>
          <Button type="button" variant="accent" disabled={busy !== null || (!v169 && !v916)} onClick={() => call("deliver")}>
            {busy === "deliver" ? <Loader2 className="animate-spin" /> : <Send />} {fr ? "Valider & Livrer au client" : "Approve & deliver to client"}
          </Button>
          {msg && <span className="text-sm text-muted-foreground">{msg}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
