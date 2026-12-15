import { MessageCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CHANNEL_LABELS } from "@/lib/analytics";
import { waLink } from "@/lib/whatsapp";
import { formatDateTime } from "@/lib/utils";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import type { Lead } from "@/lib/types";
import { LeadStatusSelect } from "./lead-status-select";

export type LeadRow = Lead & { projects: { title: string } | null };

export function LeadsTable({ leads, t, locale, editable }: { leads: LeadRow[]; t: Dictionary; locale: Locale; editable?: boolean }) {
  if (!leads.length) return <p className="py-8 text-center text-sm text-muted-foreground">{t.leads.empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="py-2 pr-3 font-medium">{t.leads.name}</th>
            <th className="py-2 pr-3 font-medium">{t.leads.project}</th>
            <th className="py-2 pr-3 font-medium">{t.leads.intent}</th>
            <th className="py-2 pr-3 font-medium">{t.leads.source}</th>
            <th className="py-2 pr-3 font-medium">{t.leads.status}</th>
            <th className="py-2 pr-3 font-medium">{t.leads.date}</th>
            <th className="py-2 font-medium" />
          </tr>
        </thead>
        <tbody>
          {leads.map((l) => {
            const firstName = l.full_name.split(" ")[0];
            const text =
              locale === "fr"
                ? `Bonjour ${firstName}, merci pour votre intérêt pour « ${l.projects?.title ?? ""} ». Quand êtes-vous disponible ?`
                : `Hi ${firstName}, thanks for your interest in "${l.projects?.title ?? ""}". When are you available?`;
            const wa = waLink(l.phone_whatsapp, text);
            return (
              <tr key={l.id} className="border-b last:border-0">
                <td className="py-2.5 pr-3">
                  <div className="font-medium">{l.full_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {l.phone_whatsapp}
                    {l.email ? ` · ${l.email}` : ""}
                  </div>
                </td>
                <td className="py-2.5 pr-3">{l.projects?.title ?? "—"}</td>
                <td className="py-2.5 pr-3">{l.buyer_intent ? t.leads.intents[l.buyer_intent] : "—"}</td>
                <td className="py-2.5 pr-3">
                  <Badge variant="outline">{CHANNEL_LABELS[l.source_channel]?.[locale] ?? l.source_channel}</Badge>
                </td>
                <td className="py-2.5 pr-3">
                  {editable ? <LeadStatusSelect id={l.id} status={l.status} /> : <Badge variant="secondary">{t.leads.statuses[l.status]}</Badge>}
                </td>
                <td className="whitespace-nowrap py-2.5 pr-3 text-muted-foreground">{formatDateTime(l.created_at, locale)}</td>
                <td className="py-2.5 text-right">
                  {wa && (
                    <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "whatsapp", size: "sm" })}>
                      <MessageCircle /> {t.leads.contact}
                    </a>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
