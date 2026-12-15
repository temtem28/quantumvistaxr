"use client";

import { useState } from "react";
import { CalendarCheck, CalendarSearch, FileText, Loader2, Lock, MapPin, MessageCircle, Download, CheckCircle2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { Input, Label } from "@/components/ui/input";
import { track } from "./track";
import type { BuyerIntent, Sector } from "@/lib/types";

interface Unlocked {
  property_address: string | null;
  floorplan_url: string | null;
  whatsapp_url: string | null;
}

export function LeadCaptureForm({
  slug,
  src,
  sector,
  ctaText,
  gated,
  hasFloorplan,
  primaryColor,
  accentColor,
  title,
  preview,
}: {
  slug: string;
  src: string | null;
  sector: Sector;
  ctaText: string;
  gated: boolean;
  hasFloorplan: boolean;
  primaryColor: string;
  accentColor: string;
  title: string;
  preview: boolean;
}) {
  const { t } = useI18n();
  const visitIntent: BuyerIntent = sector === "airbnb" ? "rent_airbnb" : sector === "commerce" ? "commercial_lease" : "visit_buy";
  const intents: { id: BuyerIntent; label: string; icon: typeof CalendarCheck }[] = [
    { id: visitIntent, label: t.landing.intentVisit, icon: CalendarCheck },
    { id: "get_brochure", label: t.landing.intentPlan, icon: FileText },
    { id: "check_availability", label: t.landing.intentAvailability, icon: CalendarSearch },
  ];
  const [intent, setIntent] = useState<BuyerIntent>("get_brochure");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<Unlocked | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setState("sending");
    setError(null);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          src,
          full_name: fd.get("full_name"),
          phone_whatsapp: fd.get("phone_whatsapp"),
          email: fd.get("email") || "",
          buyer_intent: intent,
          website: fd.get("website") || "",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error === "invalid_phone" ? t.landing.phone : t.landing.error);
      setUnlocked(json.unlocked);
      setState("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : t.landing.error);
      setState("error");
    }
  }

  if (state === "done" && unlocked) {
    return (
      <div className="space-y-4 rounded-2xl border bg-white p-6 shadow-lg">
        <div className="flex items-center gap-2 text-lg font-semibold" style={{ color: primaryColor }}>
          <CheckCircle2 className="size-6" style={{ color: accentColor }} /> {t.landing.unlockedTitle}
        </div>
        {unlocked.property_address && (
          <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-3">
            <MapPin className="mt-0.5 size-5 shrink-0" style={{ color: accentColor }} />
            <div>
              <div className="text-xs uppercase tracking-wide text-slate-500">{t.landing.exactAddress}</div>
              <div className="font-medium">{unlocked.property_address}</div>
            </div>
          </div>
        )}
        {unlocked.floorplan_url && (
          <div className="space-y-2">
            {!/\.pdf(\?|$)/i.test(unlocked.floorplan_url) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={unlocked.floorplan_url} alt={t.landing.lockedPlan} className="w-full rounded-lg border bg-white" />
            )}
            <a href={unlocked.floorplan_url} target="_blank" rel="noopener noreferrer"
              className="flex h-11 items-center justify-center gap-2 rounded-lg border font-medium hover:bg-slate-50">
              <Download className="size-4" /> {t.landing.downloadPlan}
            </a>
          </div>
        )}
        {unlocked.whatsapp_url && (
          <a href={unlocked.whatsapp_url} target="_blank" rel="noopener noreferrer"
            onClick={() => !preview && track(slug, "whatsapp_click", src)}
            className="flex h-12 items-center justify-center gap-2 rounded-lg bg-[#25D366] font-semibold text-white hover:bg-[#1ebe5b]">
            <MessageCircle className="size-5" /> {t.landing.chatNow}
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border bg-white shadow-lg">
      {gated && hasFloorplan && (
        <div className="relative h-40 overflow-hidden border-b bg-slate-50">
          {/* Decorative blurred blueprint — the real plan is only sent after the form. */}
          <svg viewBox="0 0 400 160" className="h-full w-full blur-[3px]" aria-hidden>
            <g fill="none" stroke={primaryColor} strokeWidth="3" opacity=".55">
              <rect x="20" y="15" width="360" height="130" />
              <path d="M150 15v70M150 105v40M260 15v130M20 80h130M260 70h120M190 85h70" />
              <path d="M60 145v-20h40v20M300 15v20h40V15" strokeWidth="2" />
            </g>
            <g fill={primaryColor} opacity=".4" fontSize="12" fontFamily="sans-serif">
              <text x="60" y="50">18,4 m²</text><text x="190" y="50">12,1 m²</text><text x="300" y="110">9,7 m²</text>
            </g>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/40">
            <Lock className="size-6" style={{ color: primaryColor }} />
            <span className="text-sm font-semibold" style={{ color: primaryColor }}>{t.landing.lockedPlan}</span>
          </div>
        </div>
      )}
      <form onSubmit={submit} className="space-y-4 p-6">
        {gated && (
          <div className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-white" style={{ backgroundColor: accentColor }}>
            <Lock className="size-3" /> {t.landing.lockedBadge}
          </div>
        )}
        <h2 className="text-xl font-bold" style={{ color: primaryColor }}>{t.landing.formTitle}</h2>
        <p className="sr-only">{title}</p>
        <fieldset className="grid gap-2">
          <legend className="sr-only">{t.leads.intent}</legend>
          {intents.map((it) => (
            <button key={it.id} type="button" onClick={() => setIntent(it.id)} aria-pressed={intent === it.id}
              className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-colors"
              style={intent === it.id ? { borderColor: accentColor, backgroundColor: `${accentColor}14`, color: primaryColor } : undefined}>
              <it.icon className="size-4" style={{ color: accentColor }} /> {it.label}
            </button>
          ))}
        </fieldset>
        <div className="space-y-1.5">
          <Label htmlFor="full_name">{t.landing.fullName}</Label>
          <Input id="full_name" name="full_name" required minLength={2} maxLength={120} autoComplete="name" className="h-11" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="phone_whatsapp">{t.landing.phone}</Label>
          <Input id="phone_whatsapp" name="phone_whatsapp" type="tel" required autoComplete="tel" inputMode="tel"
            minLength={6} maxLength={25} placeholder="+33 6 12 34 56 78" className="h-11" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">{t.landing.email}</Label>
          <Input id="email" name="email" type="email" autoComplete="email" className="h-11" />
        </div>
        {/* Honeypot */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        <button type="submit" disabled={state === "sending" || preview}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-lg font-semibold text-white shadow-md transition-opacity hover:opacity-90 disabled:opacity-60"
          style={{ backgroundColor: accentColor }}>
          {state === "sending" ? <><Loader2 className="size-4 animate-spin" /> {t.landing.sending}</> : ctaText}
        </button>
        <p className="text-center text-xs text-slate-500">{t.landing.privacy}</p>
      </form>
    </div>
  );
}
