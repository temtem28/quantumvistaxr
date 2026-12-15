import { Badge } from "./badge";
import type { ProjectStatus } from "@/lib/types";
import type { Dictionary } from "@/lib/i18n/dictionaries";

const variant: Record<ProjectStatus, "secondary" | "info" | "warning" | "success" | "danger"> = {
  draft: "secondary",
  queued: "info",
  processing: "warning",
  in_review: "warning",
  completed: "success",
  failed: "danger",
};

export function StatusBadge({ status, t }: { status: ProjectStatus; t: Dictionary }) {
  return <Badge variant={variant[status]}>{t.status[status]}</Badge>;
}
