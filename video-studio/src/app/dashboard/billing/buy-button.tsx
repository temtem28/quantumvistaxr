"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function BuyPackButton({ pack, label }: { pack: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <Button
        className="w-full"
        variant="accent"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const res = await fetch("/api/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pack }) });
          const json = await res.json().catch(() => ({}));
          if (res.ok && json.url) window.location.href = json.url;
          else {
            setError(json.error ?? "Erreur");
            setBusy(false);
          }
        }}
      >
        {busy && <Loader2 className="animate-spin" />} {label}
      </Button>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
