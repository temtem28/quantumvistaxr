"use client";

import { QRCodeSVG } from "qrcode.react";
import { Camera, Download, ExternalLink, MessageCircle, Music2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { Textarea } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/client";

export interface ToolkitLinks {
  primary: string;
  landing: string;
  tiktok: string;
  instagram: string;
  whatsapp: string;
  qr: string;
  qrPng: string;
  qrSvg: string;
}

export function DistributionToolkit({
  links,
  mode,
  slug,
  title,
  accentColor,
  socialCaption,
}: {
  links: ToolkitLinks;
  mode: "auto_landing" | "external_url";
  slug: string;
  title: string;
  accentColor: string;
  socialCaption: string | null;
}) {
  const { locale, t } = useI18n();
  const fr = locale === "fr";
  const keyword = fr ? "DOSSIER" : "INFO";
  const dmScript = fr
    ? `Commentaire contenant « ${keyword} » → réponse publique :\n« Merci ! Je vous envoie le plan 2D et l'adresse exacte en message privé 📩 »\n\nMessage privé :\n« Bonjour ! Voici le dossier complet de "${title}" (plan 2D, adresse, disponibilités) : ${links.instagram}\nVous préférez planifier une visite cette semaine ? »`
    : `Comment containing "${keyword}" → public reply:\n"Thanks! Sending you the 2D plan and exact address by DM 📩"\n\nDirect message:\n"Hi! Here is the full brochure for "${title}" (2D plan, address, availability): ${links.instagram}\nWould you like to book a viewing this week?"`;

  const rows = [
    { icon: Music2, label: fr ? "Lien Bio TikTok" : "TikTok bio link", url: links.tiktok },
    { icon: Camera, label: fr ? "Lien Story / Bio Instagram" : "Instagram story / bio link", url: links.instagram },
    { icon: MessageCircle, label: fr ? "Lien Partage WhatsApp" : "WhatsApp share link", url: links.whatsapp },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{fr ? "Boîte à outils Diffusion & Leads" : "Distribution & Leads toolkit"}</CardTitle>
        <CardDescription>
          {mode === "external_url"
            ? fr ? "Liens tracés vers votre page existante (/r/…)." : "Tracked links to your existing page (/r/…)."
            : fr ? "Liens tracés vers votre landing page (/p/…)." : "Tracked links to your landing page (/p/…)."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          <div className="rounded-lg border bg-white p-3">
            <QRCodeSVG value={links.qr} size={160} level="M" fgColor="#0f172a" marginSize={1} title={`QR ${slug}`} />
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-medium">{fr ? "QR Code haute résolution" : "High-resolution QR code"}</p>
            <p className="break-all text-muted-foreground">{links.qr}</p>
            <div className="flex flex-wrap gap-2">
              <a href={`${links.qrPng}&download=1`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <Download /> PNG
              </a>
              <a href={`${links.qrSvg}&download=1`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <Download /> SVG
              </a>
              <a href={links.primary} target="_blank" rel="noopener noreferrer"
                className={buttonVariants({ size: "sm" })} style={{ backgroundColor: accentColor }}>
                <ExternalLink />
                {mode === "external_url" ? (fr ? "Tester la redirection" : "Test the redirect") : fr ? "Prévisualiser ma Landing Page" : "Preview my landing page"}
              </a>
            </div>
          </div>
        </div>

        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.label} className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center">
              <r.icon className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{r.label}</div>
                <div className="truncate text-xs text-muted-foreground">{r.url}</div>
              </div>
              <CopyButton value={r.url} label={t.common.copy} copiedLabel={t.common.copied} />
            </li>
          ))}
        </ul>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">{fr ? "Script « Comment-to-DM »" : "Comment-to-DM script"}</p>
            <CopyButton value={dmScript} label={t.common.copy} copiedLabel={t.common.copied} />
          </div>
          <Textarea readOnly rows={7} value={dmScript} className="font-mono text-xs" />
        </div>

        {socialCaption && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">{fr ? "Légende réseaux sociaux" : "Social caption"}</p>
              <CopyButton value={socialCaption} label={t.common.copy} copiedLabel={t.common.copied} />
            </div>
            <Textarea readOnly rows={4} value={socialCaption} className="text-sm" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
