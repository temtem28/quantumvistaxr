"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ExternalLink,
  FileImage,
  ImagePlus,
  Link2,
  Loader2,
  Rocket,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { ROOM_TAGS, STAGING_STYLES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { BrandKit, DestinationMode, InputMode, InputPhoto, Project, Sector } from "@/lib/types";

type Form = {
  title: string;
  sector: Sector;
  public_neighborhood: string;
  property_address: string;
  price_label: string;
  area_sqm: string;
  key_highlights: string;
  input_mode: InputMode;
  input_photos: InputPhoto[];
  floorplan_url: string | null;
  enable_home_staging: boolean;
  staging_style: string;
  destination_mode: DestinationMode;
  external_target_url: string;
  gate_floorplan_and_address: boolean;
  cta_button_text: string;
  voiceover_lang: "fr" | "en";
  voiceover_script: string;
};

const MAX_PHOTOS = 30;
const MAX_FILE_MB = 25;

function fromDraft(d: Project | null, sectorDefault: Sector): Form {
  return {
    title: d?.title ?? "",
    sector: d?.sector ?? sectorDefault,
    public_neighborhood: d?.public_neighborhood ?? "",
    property_address: d?.property_address ?? "",
    price_label: d?.price_label ?? "",
    area_sqm: d?.area_sqm ? String(d.area_sqm) : "",
    key_highlights: (d?.key_highlights ?? []).join("\n"),
    input_mode: d?.input_mode ?? "photos_only",
    input_photos: d?.input_photos ?? [],
    floorplan_url: d?.floorplan_url ?? null,
    enable_home_staging: d?.enable_home_staging ?? true,
    staging_style: d?.staging_style ?? "contemporain_epure",
    destination_mode: d?.destination_mode ?? "auto_landing",
    external_target_url: d?.external_target_url ?? "",
    gate_floorplan_and_address: d?.gate_floorplan_and_address ?? true,
    cta_button_text: d?.cta_button_text ?? "Recevoir le dossier complet & plan 2D",
    voiceover_lang: (d?.voiceover_lang as "fr" | "en") ?? "fr",
    voiceover_script: d?.voiceover_script ?? "",
  };
}

const SECTOR_FROM_BUSINESS: Record<string, Sector> = {
  real_estate_agency: "real_estate",
  airbnb_host: "airbnb",
  retail_commerce: "commerce",
  developer_vefa: "vefa",
};

export function NewProjectWizard({
  userId,
  credits,
  brand,
  draft,
  canceled,
}: {
  userId: string;
  credits: number;
  brand: BrandKit | null;
  draft: Project | null;
  canceled: boolean;
}) {
  const { locale, t } = useI18n();
  const fr = locale === "fr";
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [step, setStep] = useState(draft ? 2 : 1);
  const [projectId, setProjectId] = useState<string | null>(draft?.id ?? null);
  const [form, setForm] = useState<Form>(() =>
    fromDraft(draft, SECTOR_FROM_BUSINESS[brand?.business_type ?? ""] ?? "real_estate"),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(canceled ? (fr ? "Paiement annulé." : "Payment canceled.") : null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const steps = [
    fr ? "Le bien / commerce" : "Property / shop",
    fr ? "Médias sources" : "Source media",
    fr ? "Home Staging IA" : "AI Home Staging",
    fr ? "Leads & lancement" : "Leads & launch",
  ];

  function payload() {
    return {
      title: form.title.trim(),
      sector: form.sector,
      public_neighborhood: form.public_neighborhood.trim() || null,
      property_address: form.property_address.trim() || null,
      price_label: form.price_label.trim() || null,
      area_sqm: form.area_sqm ? Math.max(1, parseInt(form.area_sqm, 10)) || null : null,
      key_highlights: form.key_highlights.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 12),
      input_mode: form.input_mode,
      input_photos: form.input_photos,
      floorplan_url: form.floorplan_url,
      enable_home_staging: form.enable_home_staging,
      staging_style: form.enable_home_staging ? form.staging_style : null,
      destination_mode: form.destination_mode,
      external_target_url: form.destination_mode === "external_url" ? form.external_target_url.trim() || null : null,
      gate_floorplan_and_address: form.gate_floorplan_and_address,
      cta_button_text: form.cta_button_text.trim() || "Recevoir le dossier complet & plan 2D",
      voiceover_lang: form.voiceover_lang,
      voiceover_script: form.voiceover_script.trim() || null,
    };
  }

  /** Creates the draft on first save, then updates it. Returns the project id. */
  async function save(): Promise<string> {
    if (!projectId) {
      const { data, error } = await supabase
        .from("projects")
        .insert({ ...payload(), user_id: userId })
        .select("id")
        .single();
      if (error) throw error;
      setProjectId(data.id);
      router.replace(`/dashboard/projects/new?id=${data.id}`, { scroll: false });
      return data.id;
    }
    const { error } = await supabase.from("projects").update(payload()).eq("id", projectId);
    if (error) throw error;
    return projectId;
  }

  function validate(s: number): string | null {
    if (s === 1 && !form.title.trim()) return fr ? "Le titre est obligatoire." : "Title is required.";
    if (s === 2) {
      if (form.input_mode !== "floorplan_2d" && form.input_photos.length === 0)
        return fr ? "Ajoutez au moins une photo." : "Add at least one photo.";
      if (form.input_mode !== "photos_only" && !form.floorplan_url) return fr ? "Ajoutez le plan 2D." : "Add the 2D floor plan.";
    }
    if (s === 4 && form.destination_mode === "external_url" && !/^https?:\/\/.+\..+/i.test(form.external_target_url.trim()))
      return fr ? "Collez une URL valide (https://…)." : "Paste a valid URL (https://…).";
    return null;
  }

  async function next() {
    const v = validate(step);
    if (v) return setError(v);
    setError(null);
    setBusy("save");
    try {
      await save();
      setStep((s) => Math.min(4, s + 1));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function upload(files: FileList | null, kind: "photo" | "floorplan") {
    if (!files?.length) return;
    setError(null);
    setBusy(kind);
    try {
      const id = projectId ?? (await save());
      if (kind === "floorplan") {
        const f = files[0];
        if (f.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`> ${MAX_FILE_MB} MB`);
        const ext = (f.name.split(".").pop() || "png").toLowerCase();
        const path = `${userId}/${id}/floorplan-${Date.now()}.${ext}`;
        const { error } = await supabase.storage.from("project-inputs").upload(path, f, { contentType: f.type });
        if (error) throw error;
        const ref = `project-inputs/${path}`;
        set("floorplan_url", ref);
        await supabase.from("projects").update({ floorplan_url: ref }).eq("id", id);
      } else {
        const added: InputPhoto[] = [];
        for (const f of Array.from(files).slice(0, MAX_PHOTOS - form.input_photos.length)) {
          if (!f.type.startsWith("image/") || f.size > MAX_FILE_MB * 1024 * 1024) continue;
          const ext = (f.name.split(".").pop() || "jpg").toLowerCase();
          const path = `${userId}/${id}/photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
          const { error } = await supabase.storage.from("project-inputs").upload(path, f, { contentType: f.type });
          if (error) throw error;
          added.push({ path: `project-inputs/${path}`, room: "living", name: f.name });
        }
        const photos = [...form.input_photos, ...added];
        set("input_photos", photos);
        await supabase.from("projects").update({ input_photos: photos }).eq("id", id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function removePhoto(i: number) {
    const photo = form.input_photos[i];
    const photos = form.input_photos.filter((_, j) => j !== i);
    set("input_photos", photos);
    if (projectId) await supabase.from("projects").update({ input_photos: photos }).eq("id", projectId);
    await supabase.storage.from("project-inputs").remove([photo.path.replace(/^project-inputs\//, "")]);
  }

  async function generateScript() {
    setBusy("script");
    setError(null);
    try {
      const res = await fetch("/api/generate-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          sector: form.sector,
          lang: form.voiceover_lang,
          neighborhood: form.public_neighborhood || null,
          price_label: form.price_label || null,
          area_sqm: form.area_sqm ? parseInt(form.area_sqm, 10) : null,
          highlights: form.key_highlights.split("\n").map((s) => s.trim()).filter(Boolean),
          staging_style: form.enable_home_staging
            ? STAGING_STYLES.find((s) => s.id === form.staging_style)?.[form.voiceover_lang] ?? null
            : null,
          brand_name: brand?.brand_name ?? null,
          destination_mode: form.destination_mode,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "error");
      set("voiceover_script", json.script);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function launch() {
    for (const s of [1, 2, 4]) {
      const v = validate(s);
      if (v) {
        setStep(s);
        return setError(v);
      }
    }
    setBusy("launch");
    setError(null);
    try {
      const id = await save();
      if (credits < 1) {
        const res = await fetch("/api/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pack: "pack_1", projectId: id }),
        });
        const json = await res.json();
        if (!res.ok || !json.url) throw new Error(json.error ?? "checkout_error");
        window.location.href = json.url;
        return;
      }
      const res = await fetch(`/api/projects/${id}/submit`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "submit_error");
      router.push(`/dashboard/projects/${id}?launched=1`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t.nav.newProject}</h1>
        <ol className="mt-4 grid grid-cols-4 gap-2">
          {steps.map((label, i) => {
            const n = i + 1;
            const done = n < step;
            return (
              <li key={label}>
                <button
                  type="button"
                  disabled={!projectId && n > 1}
                  onClick={() => projectId && setStep(n)}
                  className="w-full text-left disabled:cursor-not-allowed"
                >
                  <div className={cn("h-1.5 rounded-full", n <= step ? "bg-accent" : "bg-muted")} />
                  <div className={cn("mt-2 flex items-center gap-1 text-xs font-medium", n === step ? "text-foreground" : "text-muted-foreground")}>
                    {done ? <Check className="size-3.5 text-accent" /> : <span>{n}.</span>}
                    <span className="truncate">{label}</span>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {error && <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</div>}

      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle>{steps[0]}</CardTitle>
            <CardDescription>
              {fr ? "Ces informations alimentent la vidéo, le script et la landing page." : "This feeds the video, the script and the landing page."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="title">{fr ? "Titre *" : "Title *"}</Label>
              <Input id="title" required maxLength={120} value={form.title} onChange={(e) => set("title", e.target.value)}
                placeholder={fr ? "Appartement haussmannien lumineux" : "Bright 3-bedroom condo"} />
            </div>
            <div className="space-y-2">
              <Label>{fr ? "Secteur" : "Sector"}</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(Object.keys(t.sectors) as Sector[]).map((s) => (
                  <button key={s} type="button" onClick={() => set("sector", s)}
                    className={cn("rounded-md border p-3 text-sm font-medium", form.sector === s ? "border-accent bg-blue-50 text-accent" : "hover:bg-muted")}>
                    {t.sectors[s]}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="nb">{fr ? "Quartier public" : "Public neighbourhood"}</Label>
                <Input id="nb" value={form.public_neighborhood} onChange={(e) => set("public_neighborhood", e.target.value)}
                  placeholder={fr ? "Paris 11e - Bastille" : "Orchard, Singapore"} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="addr">{fr ? "Adresse exacte (confidentielle)" : "Exact address (private)"}</Label>
                <Input id="addr" value={form.property_address} onChange={(e) => set("property_address", e.target.value)}
                  placeholder={fr ? "Révélée après le formulaire" : "Revealed after the form"} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="price">{fr ? "Prix / loyer affiché" : "Displayed price / rent"}</Label>
                <Input id="price" value={form.price_label} onChange={(e) => set("price_label", e.target.value)}
                  placeholder={fr ? "485 000 € · 185 € / nuit · Loyer 3 200 €/mois" : "S$1.8M · S$250 / night"} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="area">{fr ? "Surface (m²)" : "Area (sqm)"}</Label>
                <Input id="area" type="number" min={1} inputMode="numeric" value={form.area_sqm} onChange={(e) => set("area_sqm", e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="hl">{fr ? "Points forts (un par ligne)" : "Highlights (one per line)"}</Label>
              <Textarea id="hl" value={form.key_highlights} onChange={(e) => set("key_highlights", e.target.value)}
                placeholder={fr ? "Balcon plein sud\nParquet d'origine\n5 min du métro" : "Infinity pool\nWalk to MRT\nUnblocked view"} />
            </div>
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle>{steps[1]}</CardTitle>
            <CardDescription>{fr ? "Photos (avec le type de pièce) et/ou plan 2D." : "Photos (tagged by room) and/or 2D floor plan."}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-3 gap-2">
              {([
                ["photos_only", fr ? "Photos uniquement" : "Photos only"],
                ["floorplan_2d", fr ? "Plan 2D uniquement" : "2D plan only"],
                ["hybrid", fr ? "Photos + Plan 2D" : "Photos + 2D plan"],
              ] as [InputMode, string][]).map(([m, l]) => (
                <button key={m} type="button" onClick={() => set("input_mode", m)}
                  className={cn("rounded-md border p-3 text-sm font-medium", form.input_mode === m ? "border-accent bg-blue-50 text-accent" : "hover:bg-muted")}>
                  {l}
                </button>
              ))}
            </div>

            {form.input_mode !== "floorplan_2d" && (
              <div className="space-y-3">
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-center text-sm text-muted-foreground hover:bg-muted/50">
                  {busy === "photo" ? <Loader2 className="size-6 animate-spin" /> : <ImagePlus className="size-6" />}
                  <span>{fr ? `Ajouter des photos (JPG, PNG, WebP — ${MAX_PHOTOS} max)` : `Add photos (JPG, PNG, WebP — up to ${MAX_PHOTOS})`}</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only"
                    disabled={busy !== null} onChange={(e) => { upload(e.target.files, "photo"); e.target.value = ""; }} />
                </label>
                {form.input_photos.length > 0 && (
                  <ul className="divide-y rounded-md border">
                    {form.input_photos.map((p, i) => (
                      <li key={p.path} className="flex items-center gap-3 p-2 text-sm">
                        <FileImage className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">{p.name ?? p.path.split("/").pop()}</span>
                        <Select className="h-8 w-44" value={p.room} aria-label={fr ? "Pièce" : "Room"}
                          onChange={(e) => {
                            const photos = form.input_photos.map((x, j) => (j === i ? { ...x, room: e.target.value } : x));
                            set("input_photos", photos);
                          }}>
                          {ROOM_TAGS.map((r) => <option key={r.id} value={r.id}>{r[locale]}</option>)}
                        </Select>
                        <Button type="button" variant="ghost" size="icon" onClick={() => removePhoto(i)} aria-label="Supprimer">
                          <Trash2 />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {form.input_mode !== "photos_only" && (
              <div className="space-y-2">
                <Label>{fr ? "Plan 2D (PNG, JPG, PDF)" : "2D floor plan (PNG, JPG, PDF)"}</Label>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed p-4 text-sm text-muted-foreground hover:bg-muted/50">
                  {busy === "floorplan" ? <Loader2 className="size-5 animate-spin" /> : <FileImage className="size-5" />}
                  <span className="flex-1">
                    {form.floorplan_url ? form.floorplan_url.split("/").pop() : fr ? "Choisir un fichier" : "Choose a file"}
                  </span>
                  {form.floorplan_url && <Badge variant="success"><Check className="size-3" /> OK</Badge>}
                  <input type="file" accept="image/png,image/jpeg,application/pdf" className="sr-only" disabled={busy !== null}
                    onChange={(e) => { upload(e.target.files, "floorplan"); e.target.value = ""; }} />
                </label>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle>{steps[2]}</CardTitle>
            <CardDescription>{fr ? "Meublez virtuellement les pièces vides dans le style de votre clientèle." : "Virtually furnish empty rooms in your audience's style."}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-center justify-between rounded-md border p-4">
              <div>
                <Label htmlFor="hs">{fr ? "Activer le Home Staging IA" : "Enable AI Home Staging"}</Label>
                <p className="text-sm text-muted-foreground">{fr ? "Inclut le comparateur Avant / Après sur la landing page." : "Includes the before/after slider on the landing page."}</p>
              </div>
              <Switch id="hs" checked={form.enable_home_staging} onCheckedChange={(v) => set("enable_home_staging", v)} />
            </div>
            {form.enable_home_staging && (
              <div className="grid gap-3 sm:grid-cols-2">
                {STAGING_STYLES.map((s) => (
                  <button key={s.id} type="button" onClick={() => set("staging_style", s.id)}
                    className={cn("rounded-lg border p-4 text-left", form.staging_style === s.id ? "border-accent bg-blue-50 ring-1 ring-accent" : "hover:bg-muted")}>
                    <div className="flex items-center gap-2 font-medium"><Sparkles className="size-4 text-accent" />{s[locale]}</div>
                    <p className="mt-1 text-sm text-muted-foreground">{s.desc[locale]}</p>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {step === 4 && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{fr ? "Destination du trafic vidéo" : "Where should video traffic go?"}</CardTitle>
              <CardDescription>{fr ? "Le QR code et le lien en bio de la vidéo pointeront ici." : "The video's QR code and bio link will point here."}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <button type="button" onClick={() => set("destination_mode", "auto_landing")}
                className={cn("w-full rounded-lg border p-4 text-left", form.destination_mode === "auto_landing" ? "border-accent bg-blue-50 ring-1 ring-accent" : "hover:bg-muted")}>
                <div className="flex items-center gap-2 font-medium">
                  <Rocket className="size-4 text-accent" />
                  {fr ? "Générer automatiquement ma Landing Page haute conversion" : "Auto-generate my high-converting landing page"}
                  <Badge variant="info">{fr ? "Recommandé" : "Recommended"}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {fr
                    ? "Aucune configuration : vidéo, comparateur Avant/Après, formulaire de déblocage du plan 2D et bouton WhatsApp direct."
                    : "Zero setup: video, before/after slider, 2D-plan unlock form and direct WhatsApp button."}
                </p>
              </button>
              <button type="button" onClick={() => set("destination_mode", "external_url")}
                className={cn("w-full rounded-lg border p-4 text-left", form.destination_mode === "external_url" ? "border-accent bg-blue-50 ring-1 ring-accent" : "hover:bg-muted")}>
                <div className="flex items-center gap-2 font-medium">
                  <Link2 className="size-4 text-accent" />
                  {fr ? "Rediriger vers ma page existante" : "Redirect to my existing page"}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {fr
                    ? "Annonce Airbnb, fiche agence, site web : chaque clic est tracé via un lien court /r/… + QR code avant la redirection."
                    : "Airbnb listing, agency page, website: every click is tracked through a short /r/… link + QR code before redirecting."}
                </p>
              </button>

              {form.destination_mode === "external_url" ? (
                <div className="space-y-2">
                  <Label htmlFor="ext">{fr ? "URL de destination" : "Destination URL"}</Label>
                  <Input id="ext" type="url" placeholder="https://www.airbnb.fr/rooms/…" value={form.external_target_url}
                    onChange={(e) => set("external_target_url", e.target.value)} />
                </div>
              ) : (
                <div className="space-y-4 rounded-md border p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <Label htmlFor="gate">{fr ? "Débloquer plan 2D + adresse exacte contre les coordonnées" : "Unlock 2D plan + exact address in exchange for contact details"}</Label>
                      <p className="text-sm text-muted-foreground">{fr ? "Maximise la capture de leads." : "Maximises lead capture."}</p>
                    </div>
                    <Switch id="gate" checked={form.gate_floorplan_and_address} onCheckedChange={(v) => set("gate_floorplan_and_address", v)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="cta">{fr ? "Texte du bouton d'appel à l'action" : "Call-to-action button text"}</Label>
                    <Input id="cta" maxLength={60} value={form.cta_button_text} onChange={(e) => set("cta_button_text", e.target.value)} />
                  </div>
                  {projectId && draft?.slug && (
                    <a href={`/p/${draft.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-accent hover:underline">
                      <ExternalLink className="size-3.5" /> {fr ? "Prévisualiser la landing page" : "Preview the landing page"}
                    </a>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{fr ? "Script voix off" : "Voice-over script"}</CardTitle>
              <CardDescription>{fr ? "Hook d'accroche, visite, appel à l'action vers le lien / QR code." : "Hook, tour, call to action to the link / QR code."}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <Select className="w-40" value={form.voiceover_lang} onChange={(e) => set("voiceover_lang", e.target.value as "fr" | "en")} aria-label={t.common.language}>
                  <option value="fr">Français</option>
                  <option value="en">English</option>
                </Select>
                <Button type="button" variant="outline" onClick={generateScript} disabled={busy !== null}>
                  {busy === "script" ? <Loader2 className="animate-spin" /> : <Wand2 />}
                  {form.voiceover_script ? (fr ? "Régénérer" : "Regenerate") : fr ? "Générer le script" : "Generate script"}
                </Button>
              </div>
              <Textarea rows={8} value={form.voiceover_script} onChange={(e) => set("voiceover_script", e.target.value)}
                placeholder={fr ? "Générez ou écrivez votre script…" : "Generate or write your script…"} />
              <p className="text-xs text-muted-foreground">{form.voiceover_script.split(/\s+/).filter(Boolean).length} {fr ? "mots (~2,5 mots / seconde)" : "words (~2.5 words / second)"}</p>
            </CardContent>
          </Card>

          <Card className="border-accent/40">
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm">
                <p className="font-medium">{fr ? "Lancer la production" : "Launch production"}</p>
                <p className="text-muted-foreground">
                  {credits >= 1
                    ? fr ? `1 crédit sera débité (solde : ${credits}).` : `1 credit will be used (balance: ${credits}).`
                    : fr ? "Aucun crédit : vous serez redirigé vers le paiement sécurisé Stripe." : "No credits: you'll be redirected to secure Stripe checkout."}
                </p>
              </div>
              <Button type="button" variant="accent" size="lg" onClick={launch} disabled={busy !== null}>
                {busy === "launch" ? <Loader2 className="animate-spin" /> : <Rocket />}
                {credits >= 1 ? (fr ? "Lancer la production" : "Launch production") : fr ? "Payer & lancer" : "Pay & launch"}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="flex justify-between">
        <Button type="button" variant="ghost" onClick={() => setStep((s) => Math.max(1, s - 1))} disabled={step === 1 || busy !== null}>
          {t.common.back}
        </Button>
        {step < 4 && (
          <Button type="button" onClick={next} disabled={busy !== null}>
            {busy === "save" && <Loader2 className="animate-spin" />}
            {t.common.next}
          </Button>
        )}
      </div>
    </div>
  );
}
