"use client";

import { useRouter } from "next/navigation";
import { Globe } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";

export function LanguageSwitcher({ className }: { className?: string }) {
  const router = useRouter();
  const { locale } = useI18n();
  const set = (l: "fr" | "en") => {
    document.cookie = `locale=${l}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  };
  return (
    <div className={`inline-flex items-center gap-1 rounded-md border bg-card p-0.5 text-xs ${className ?? ""}`}>
      <Globe className="mx-1 size-3.5 text-muted-foreground" aria-hidden />
      {(["fr", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => set(l)}
          aria-pressed={locale === l}
          className={`rounded px-2 py-1 font-medium uppercase ${locale === l ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
