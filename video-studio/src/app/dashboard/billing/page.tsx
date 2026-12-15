import { Coins } from "lucide-react";
import { BuyPackButton } from "./buy-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CREDIT_PACKS } from "@/lib/stripe";
import { getDictionary } from "@/lib/i18n/server";
import { requireUser } from "@/lib/supabase/session";
import { formatDateTime } from "@/lib/utils";

export const metadata = { title: "Facturation" };

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ success?: string; canceled?: string }> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireUser();
  const { locale, t } = await getDictionary();
  const fr = locale === "fr";
  const { data: tx } = await supabase
    .from("credit_transactions")
    .select("id, amount, reason, created_at, projects(title)")
    .order("created_at", { ascending: false })
    .limit(50);
  const reasons: Record<string, string> = fr
    ? { stripe_purchase: "Achat Stripe", project_submit: "Vidéo lancée", refund: "Remboursement", admin_grant: "Offert" }
    : { stripe_purchase: "Stripe purchase", project_submit: "Video launched", refund: "Refund", admin_grant: "Granted" };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t.nav.billing}</h1>
      {sp.success && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {fr ? "Paiement reçu : vos crédits apparaissent dans quelques secondes." : "Payment received: your credits will appear in a few seconds."}
        </div>
      )}
      {sp.canceled && <div className="rounded-md border bg-muted p-3 text-sm">{fr ? "Paiement annulé." : "Payment canceled."}</div>}
      <Card>
        <CardContent className="flex items-center gap-4 p-5">
          <div className="flex size-12 items-center justify-center rounded-full bg-amber-100"><Coins className="size-6 text-amber-800" /></div>
          <div>
            <div className="text-3xl font-semibold tabular-nums">{profile.credits_balance}</div>
            <div className="text-sm text-muted-foreground">{fr ? "crédits disponibles · 1 crédit = 1 projet (vidéos 16:9 + 9:16 + landing page)" : "credits available · 1 credit = 1 project (16:9 + 9:16 videos + landing page)"}</div>
          </div>
        </CardContent>
      </Card>
      <div className="grid gap-4 md:grid-cols-3">
        {CREDIT_PACKS.map((p) => (
          <Card key={p.id} className={p.id === "pack_5" ? "border-accent ring-1 ring-accent" : ""}>
            <CardHeader>
              <CardTitle>{p.label[locale]}</CardTitle>
              <CardDescription>{p.credits} {t.nav.credits}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="text-3xl font-bold">{p.display}</div>
              <BuyPackButton pack={p.id} label={fr ? "Acheter" : "Buy"} />
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader><CardTitle>{fr ? "Historique" : "History"}</CardTitle></CardHeader>
        <CardContent>
          {!tx?.length ? (
            <p className="text-sm text-muted-foreground">{fr ? "Aucune transaction." : "No transactions."}</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {tx.map((r) => {
                  const proj = (Array.isArray(r.projects) ? r.projects[0] : r.projects) as { title: string } | null;
                  return (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-2 text-muted-foreground">{formatDateTime(r.created_at, locale)}</td>
                      <td className="py-2">{reasons[r.reason] ?? r.reason}{proj ? ` · ${proj.title}` : ""}</td>
                      <td className={`py-2 text-right font-semibold tabular-nums ${r.amount > 0 ? "text-emerald-700" : ""}`}>{r.amount > 0 ? `+${r.amount}` : r.amount}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
