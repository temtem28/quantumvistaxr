"use client";

import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n/client";
import type { LeadStatus } from "@/lib/types";

export function LeadStatusSelect({ id, status }: { id: string; status: LeadStatus }) {
  const { t } = useI18n();
  const [value, setValue] = useState(status);
  const [pending, start] = useTransition();
  return (
    <select
      className="h-8 rounded-md border bg-card px-2 text-xs"
      value={value}
      disabled={pending}
      aria-label={t.leads.status}
      onChange={(e) => {
        const next = e.target.value as LeadStatus;
        const prev = value;
        setValue(next);
        start(async () => {
          const { error } = await createClient().from("leads").update({ status: next }).eq("id", id);
          if (error) setValue(prev);
        });
      }}
    >
      {(Object.keys(t.leads.statuses) as LeadStatus[]).map((s) => (
        <option key={s} value={s}>
          {t.leads.statuses[s]}
        </option>
      ))}
    </select>
  );
}
