"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

export function AnalyticsFilters({ projects }: { projects: { id: string; title: string }[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const period = params.get("period") ?? "7d";
  const project = params.get("project") ?? "";

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    router.push(`${pathname}?${next.toString()}`);
  };

  const periods = [
    { id: "7d", label: t.overview.period7 },
    { id: "30d", label: t.overview.period30 },
    { id: "all", label: t.overview.periodAll },
  ];

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="inline-flex rounded-md border bg-card p-0.5" role="group">
        {periods.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={period === p.id}
            onClick={() => update("period", p.id)}
            className={cn(
              "rounded px-3 py-1.5 text-sm font-medium",
              period === p.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      <Select className="w-auto min-w-56" value={project} onChange={(e) => update("project", e.target.value)} aria-label="Projet">
        <option value="">{t.overview.allProjects}</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title}
          </option>
        ))}
      </Select>
    </div>
  );
}
