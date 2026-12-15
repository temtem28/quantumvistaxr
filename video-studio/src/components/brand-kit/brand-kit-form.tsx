"use client";

import { useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, ImagePlus, Loader2, Lock, MapPin, MessageCircle, Phone } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import type { BrandKit, BusinessType } from "@/lib/types";

type Form = Omit<BrandKit, "id" | "user_id" | "updated_at">;

const BUSINESS: { id: BusinessType; fr: string; en: string }[] = [
  { id: "real_estate_agency", fr: "Agence immobilière", en: "Real estate agency" },
  { id: "airbnb_host", fr: "Hôte Airbnb / conciergerie", en: "Airbnb host / concierge" },
  { id: "retail_commerce", fr: "Commerce / boutique", en: "Retail / shop" },
  { id: "developer_vefa", fr: "Promoteur VEFA", en: "Property developer (off-plan)" },
];

const HEX = /^#[0-9A-Fa-f]{6}$/;

export function BrandKitForm({ userId, initial }: { userId: string; initial: BrandKit | null }) {
  const { locale, t } = useI18n();
  const fr = locale === "fr";
  const supabase = useMemo(() => createClient(), []);
  const [f, setF] = useState<Form>({
    brand_name: initial?.brand_name ?? "",
    business_type: initial?.business_type ?? "real_estate_agency",
    logo_url: initial?.logo_url ?? null,
    primary_color: initial?.primary_color ?? "#0F172A",
    accent_color: initial?.accent_color ?? "#2563EB",
    phone_whatsapp: initial?.phone_whatsapp ?? "",
    contact_email: initial?.contact_email ?? "",
    address_city: initial?.address_city ?? "",
    website_url: initial?.website_url ?? "",
  });
  const [state, setState] = useState<"idle" | "saving" | "saved" | "uploading">("idle");
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setState("idle");
  };
  const primary = HEX.test(f.primary_color) ? f.primary_color : "#0F172A";
  const accent = HEX.test(f.accent_color) ? f.accent_color : "#2563EB";

  async function uploadLogo(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) return setError(fr ? "Image de 5 Mo max." : "Image up to 5 MB.");
    setState("uploading");
    setError(null);
    const ext = (file.name.split(".").pop() || "png").toLowerCase();
    const path = `${userId}/logo-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("brand-assets").upload(path, file, { contentType: file.type, upsert: true });
    if (error) {
      setError(error.message);
      setState("idle");
      return;
    }
    set("logo_url", supabase.storage.from("brand-assets").getPublicUrl(path).data.publicUrl);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!HEX.test(f.primary_color) || !HEX.test(f.accent_color)) return setError(fr ? "Couleurs au format #RRGGBB." : "Colours must be #RRGGBB.");
    if (f.website_url && !/^https?:\/\//i.test(f.website_url)) return setError(fr ? "Le site doit commencer par https://" : "Website must start with https://");
    setState("saving");
    setError(null);
    const row = {
      ...f,
      user_id: userId,
      brand_name: f.brand_name?.trim() || null,
      phone_whatsapp: f.phone_whatsapp?.trim() || null,
      contact_email: f.contact_email?.trim() || null,
      address_city: f.address_city?.trim() || null,
      website_url: f.website_url?.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from("brand_kits").upsert(row, { onConflict: "user_id" });
    if (error) {
      setError(error.message);
      setState("idle");
    } else setState("saved");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t.nav.brandKit}</h1>
        <p className="text-sm text-muted-foreground">
          {fr ? "Appliqué automatiquement à l'outro de vos vidéos et à vos landing pages." : "Automatically applied to your video outros and landing pages."}
        </p>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardContent className="pt-5">
            <form onSubmit={save} className="space-y-5">
              <div className="flex items-center gap-4">
                <div className="flex size-20 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {f.logo_url ? <img src={f.logo_url} alt="Logo" className="max-h-full max-w-full object-contain" /> : <ImagePlus className="size-6 text-muted-foreground" />}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted">
                  {state === "uploading" ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
                  {fr ? "Importer le logo (PNG/SVG)" : "Upload logo (PNG/SVG)"}
                  <input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="sr-only" onChange={(e) => uploadLogo(e.target.files?.[0])} />
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="bn">{fr ? "Nom de la marque" : "Brand name"}</Label>
                  <Input id="bn" value={f.brand_name ?? ""} onChange={(e) => set("brand_name", e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="bt">{fr ? "Activité" : "Business type"}</Label>
                  <Select id="bt" value={f.business_type ?? ""} onChange={(e) => set("business_type", e.target.value as BusinessType)}>
                    {BUSINESS.map((b) => <option key={b.id} value={b.id}>{b[locale]}</option>)}
                  </Select>
                </div>
                {(["primary_color", "accent_color"] as const).map((k) => (
                  <div key={k} className="space-y-2">
                    <Label htmlFor={k}>{k === "primary_color" ? (fr ? "Couleur principale" : "Primary colour") : fr ? "Couleur d'accent" : "Accent colour"}</Label>
                    <div className="flex gap-2">
                      <input type="color" aria-label={k} value={HEX.test(f[k]) ? f[k] : "#000000"} onChange={(e) => set(k, e.target.value.toUpperCase())} className="h-10 w-12 cursor-pointer rounded border bg-card p-1" />
                      <Input id={k} value={f[k]} onChange={(e) => set(k, e.target.value)} maxLength={7} className="font-mono uppercase" />
                    </div>
                  </div>
                ))}
                <div className="space-y-2">
                  <Label htmlFor="ph">{fr ? "Téléphone WhatsApp" : "WhatsApp phone"}</Label>
                  <Input id="ph" type="tel" placeholder="+33 6 12 34 56 78" value={f.phone_whatsapp ?? ""} onChange={(e) => set("phone_whatsapp", e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="em">{fr ? "Email de contact (reçoit les leads)" : "Contact email (receives leads)"}</Label>
                  <Input id="em" type="email" value={f.contact_email ?? ""} onChange={(e) => set("contact_email", e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="city">{fr ? "Ville" : "City"}</Label>
                  <Input id="city" value={f.address_city ?? ""} onChange={(e) => set("address_city", e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="web">{fr ? "Site web" : "Website"}</Label>
                  <Input id="web" type="url" placeholder="https://" value={f.website_url ?? ""} onChange={(e) => set("website_url", e.target.value)} />
                </div>
              </div>
              {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
              <Button type="submit" disabled={state === "saving" || state === "uploading"}>
                {state === "saving" ? <Loader2 className="animate-spin" /> : state === "saved" ? <Check /> : null}
                {state === "saved" ? t.common.saved : t.common.save}
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{fr ? "Aperçu de l'outro vidéo" : "Video outro preview"}</CardTitle>
              <CardDescription>{fr ? "Dernières secondes de vos vidéos 9:16." : "Last seconds of your 9:16 videos."}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="mx-auto flex aspect-[9/16] w-56 flex-col items-center justify-center gap-4 rounded-2xl p-5 text-center text-white shadow-xl" style={{ background: `linear-gradient(160deg, ${primary}, ${primary}dd 60%, ${accent})` }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {f.logo_url ? <img src={f.logo_url} alt="" className="max-h-14 max-w-[70%] object-contain" /> : <div className="text-lg font-bold">{f.brand_name || "Votre marque"}</div>}
                <div className="rounded-lg bg-white p-2">
                  <QRCodeSVG value="https://example.com/p/demo?src=qr" size={96} fgColor={primary} />
                </div>
                <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: "#fff" }}>{fr ? "Scannez pour le plan 2D" : "Scan for the 2D plan"}</div>
                {f.phone_whatsapp && (
                  <div className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold" style={{ backgroundColor: accent }}>
                    <Phone className="size-3.5" /> {f.phone_whatsapp}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{fr ? "Aperçu de la mini landing page" : "Mini landing page preview"}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-hidden rounded-xl border bg-slate-50 text-slate-900">
                <div className="flex h-12 items-center justify-between border-b bg-white px-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {f.logo_url ? <img src={f.logo_url} alt="" className="h-7 object-contain" /> : <span className="font-bold" style={{ color: primary }}>{f.brand_name || "Marque"}</span>}
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#25D366] px-3 py-1 text-xs font-semibold text-white"><MessageCircle className="size-3" /> WhatsApp</span>
                </div>
                <div className="space-y-2 p-4">
                  <p className="flex items-center gap-1 text-xs font-semibold uppercase" style={{ color: accent }}><MapPin className="size-3" /> {f.address_city || "Paris 11e"}</p>
                  <p className="text-lg font-extrabold" style={{ color: primary }}>{fr ? "Appartement lumineux 62 m²" : "Bright 62 sqm apartment"}</p>
                  <span className="inline-block rounded-full px-3 py-0.5 text-sm font-bold text-white" style={{ backgroundColor: primary }}>485 000 €</span>
                  <div className="aspect-video rounded-lg bg-slate-800" />
                  <div className="rounded-lg border bg-white p-3">
                    <div className="mb-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white" style={{ backgroundColor: accent }}><Lock className="size-2.5" /> {t.landing.lockedBadge}</div>
                    <div className="h-8 rounded-md text-center text-sm font-semibold leading-8 text-white" style={{ backgroundColor: accent }}>Recevoir le dossier complet & plan 2D</div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
