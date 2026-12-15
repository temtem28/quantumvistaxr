export type Period = "7d" | "30d" | "all";

export interface Range {
  from: Date;
  to: Date;
  /** Same-length window just before `from`, for the % variation. Null for "all". */
  previous: { from: Date; to: Date } | null;
}

const DAY = 24 * 60 * 60 * 1000;

export function parsePeriod(value: string | undefined | null): Period {
  return value === "30d" || value === "all" ? value : "7d";
}

/**
 * Builds the date window for a period. `allSince` is the start used for "all"
 * (typically the account creation date).
 */
export function periodRange(period: Period, now: Date = new Date(), allSince?: Date): Range {
  const to = new Date(now.getTime() + 60_000); // include events written this minute
  if (period === "all") {
    const from = allSince ?? new Date(now.getTime() - 365 * DAY);
    return { from: startOfDay(from), to, previous: null };
  }
  const days = period === "7d" ? 7 : 30;
  const from = startOfDay(new Date(now.getTime() - (days - 1) * DAY));
  return { from, to, previous: { from: new Date(from.getTime() - days * DAY), to: from } };
}

function startOfDay(d: Date) {
  const c = new Date(d);
  c.setUTCHours(0, 0, 0, 0);
  return c;
}

/** % change vs previous period. Null when there is nothing to compare with. */
export function percentChange(current: number, previous: number | null | undefined): number | null {
  if (previous === null || previous === undefined) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Leads / views in %, one decimal. */
export function conversionRate(leads: number, views: number): number {
  if (views <= 0) return 0;
  return Math.round((leads / views) * 1000) / 10;
}

/** Rough ROI estimate shown as a badge: value of the leads vs cost of the video. */
export function roiEstimate(leads: number, opts: { leadValue: number; videoCost: number; videos: number }) {
  const cost = opts.videoCost * Math.max(opts.videos, 1);
  return Math.round((leads * opts.leadValue) / cost * 10) / 10;
}

export const CHANNEL_LABELS: Record<string, { fr: string; en: string }> = {
  tiktok: { fr: "TikTok", en: "TikTok" },
  instagram: { fr: "Instagram Reels", en: "Instagram Reels" },
  whatsapp: { fr: "WhatsApp", en: "WhatsApp" },
  qr_code: { fr: "QR Code Vidéo", en: "Video QR code" },
  facebook: { fr: "Facebook", en: "Facebook" },
  email: { fr: "Email", en: "Email" },
  direct: { fr: "Direct", en: "Direct" },
};

/** Channels with their share of visits, always including the 5 main ones. */
export function channelBreakdown(rows: { source: string; visits: number; leads: number }[]) {
  const main = ["tiktok", "instagram", "whatsapp", "qr_code", "direct"];
  const map = new Map<string, { visits: number; leads: number }>();
  for (const key of main) map.set(key, { visits: 0, leads: 0 });
  for (const r of rows) {
    const cur = map.get(r.source) ?? { visits: 0, leads: 0 };
    map.set(r.source, { visits: cur.visits + r.visits, leads: cur.leads + r.leads });
  }
  const total = [...map.values()].reduce((s, v) => s + v.visits, 0);
  return [...map.entries()]
    .map(([source, v]) => ({ source, ...v, share: total ? Math.round((v.visits / total) * 1000) / 10 : 0 }))
    .sort((a, b) => b.visits - a.visits);
}
