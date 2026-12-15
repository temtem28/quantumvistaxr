import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export function KpiCard({
  label,
  value,
  change,
  changeLabel,
  icon: Icon,
  extra,
}: {
  label: string;
  value: string;
  change: number | null;
  changeLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  extra?: React.ReactNode;
}) {
  const up = change !== null && change > 0;
  const down = change !== null && change < 0;
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>{label}</span>
          <Icon className="size-4" />
        </div>
        <div className="mt-2 text-3xl font-semibold tabular-nums">{value}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {change === null ? (
            <span className="inline-flex items-center gap-1"><Minus className="size-3" /> —</span>
          ) : (
            <span className={`inline-flex items-center gap-0.5 font-semibold ${up ? "text-emerald-700" : down ? "text-red-700" : ""}`}>
              {up ? <ArrowUpRight className="size-3.5" aria-label="hausse" /> : down ? <ArrowDownRight className="size-3.5" aria-label="baisse" /> : <Minus className="size-3" />}
              {change > 0 ? "+" : ""}
              {change.toLocaleString()} %
            </span>
          )}
          <span>{changeLabel}</span>
          {extra}
        </div>
      </CardContent>
    </Card>
  );
}
