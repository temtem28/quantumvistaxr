import "server-only";

interface LeadNotification {
  ownerEmail: string | null;
  projectTitle: string;
  projectId: string;
  lead: { full_name: string; phone_whatsapp: string; email?: string | null; buyer_intent?: string | null; source: string };
}

/** Notifies the project owner of a new lead: optional webhook + optional email (Resend). */
export async function notifyNewLead(n: LeadNotification) {
  const tasks: Promise<unknown>[] = [];

  if (process.env.LEAD_NOTIFY_WEBHOOK_URL) {
    tasks.push(
      fetch(process.env.LEAD_NOTIFY_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: "lead.created", ...n }),
        signal: AbortSignal.timeout(5000),
      }),
    );
  }

  if (process.env.RESEND_API_KEY && n.ownerEmail) {
    const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    tasks.push(
      fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.LEAD_NOTIFY_FROM || "Leads <onboarding@resend.dev>",
          to: n.ownerEmail,
          subject: `Nouveau lead : ${n.lead.full_name} — ${n.projectTitle}`,
          html: `<p><strong>${esc(n.lead.full_name)}</strong> vient de demander le dossier de <em>${esc(n.projectTitle)}</em>.</p>
<ul><li>WhatsApp : ${esc(n.lead.phone_whatsapp)}</li><li>Email : ${esc(n.lead.email ?? "—")}</li>
<li>Intention : ${esc(n.lead.buyer_intent ?? "—")}</li><li>Source : ${esc(n.lead.source)}</li></ul>`,
        }),
        signal: AbortSignal.timeout(5000),
      }),
    );
  }

  const results = await Promise.allSettled(tasks);
  results.forEach((r) => r.status === "rejected" && console.error("[notify] lead notification failed", r.reason));
}
