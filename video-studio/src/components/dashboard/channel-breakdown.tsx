import { CHANNEL_LABELS } from "@/lib/analytics";
import type { Locale } from "@/lib/i18n/dictionaries";

/** One magnitude per channel: a single hue, labelled bars (identity is in the text, not the color). */
export function ChannelBreakdown({
  rows,
  locale,
}: {
  rows: { source: string; visits: number; leads: number; share: number }[];
  locale: Locale;
}) {
  return (
    <ul className="space-y-4">
      {rows.map((r) => (
        <li key={r.source}>
          <div className="mb-1.5 flex items-baseline justify-between text-sm">
            <span className="font-medium">{CHANNEL_LABELS[r.source]?.[locale] ?? r.source}</span>
            <span className="tabular-nums text-muted-foreground">
              {r.visits.toLocaleString()} · {r.share} % · {r.leads} lead{r.leads > 1 ? "s" : ""}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="presentation">
            <div className="h-full rounded-full bg-[#257de0]" style={{ width: `${Math.max(r.share, r.visits ? 2 : 0)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
