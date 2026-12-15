"use client";

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DailyPoint } from "@/lib/types";
import { useI18n } from "@/lib/i18n/client";

// Categorical slots 1–3 of the validated reference palette (fixed order, never cycled).
const SERIES = { views: "#257de0", clicks: "#f47230", leads: "#00b894" };

export function AnalyticsChart({ data }: { data: DailyPoint[] }) {
  const { locale, t } = useI18n();
  const fmt = (d: string) =>
    new Date(d + "T00:00:00Z").toLocaleDateString(locale === "en" ? "en-SG" : "fr-FR", { day: "2-digit", month: "short", timeZone: "UTC" });
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="#e7e7e7" vertical={false} />
          <XAxis dataKey="day" tickFormatter={fmt} tick={{ fill: "#666666", fontSize: 12 }} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis allowDecimals={false} tick={{ fill: "#666666", fontSize: 12 }} tickLine={false} axisLine={false} />
          <Tooltip
            labelFormatter={(d) => fmt(String(d))}
            cursor={{ stroke: "#666666", strokeDasharray: "3 3" }}
            contentStyle={{ borderRadius: 8, borderColor: "#e2e8f0", fontSize: 13, color: "#191919" }}
          />
          <Legend iconType="plainline" wrapperStyle={{ fontSize: 13, color: "#666666" }} />
          <Line type="monotone" dataKey="views" name={t.overview.views} stroke={SERIES.views} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
          <Line type="monotone" dataKey="clicks" name={t.overview.clicks} stroke={SERIES.clicks} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
          <Line type="monotone" dataKey="leads" name={t.overview.leads} stroke={SERIES.leads} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
