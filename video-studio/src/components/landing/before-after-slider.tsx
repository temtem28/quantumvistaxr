"use client";

import { useCallback, useRef, useState } from "react";
import { MoveHorizontal } from "lucide-react";

/**
 * Touch/mouse/keyboard before-after comparison. The "after" image is clipped with
 * clip-path so both images keep the same geometry at any width.
 */
export function BeforeAfterSlider({
  before,
  after,
  label,
  beforeLabel = "Avant",
  afterLabel = "Après",
  accentColor = "#2563EB",
}: {
  before: string;
  after: string;
  label?: string;
  beforeLabel?: string;
  afterLabel?: string;
  accentColor?: string;
}) {
  const [pos, setPos] = useState(50);
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const moveTo = useCallback((clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setPos(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)));
  }, []);

  return (
    <figure className="space-y-2">
      <div
        ref={ref}
        className="relative aspect-[4/3] w-full cursor-ew-resize touch-none select-none overflow-hidden rounded-lg bg-slate-200"
        onPointerDown={(e) => {
          dragging.current = true;
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          moveTo(e.clientX);
        }}
        onPointerMove={(e) => dragging.current && moveTo(e.clientX)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={before} alt={`${label ?? ""} — ${beforeLabel}`} className="absolute inset-0 h-full w-full object-cover" draggable={false} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={after}
          alt={`${label ?? ""} — ${afterLabel}`}
          className="absolute inset-0 h-full w-full object-cover"
          style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
          draggable={false}
        />
        <span className="absolute left-3 top-3 rounded bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">{beforeLabel}</span>
        <span className="absolute right-3 top-3 rounded px-2 py-0.5 text-xs font-semibold text-white" style={{ backgroundColor: accentColor }}>
          {afterLabel}
        </span>
        <div className="absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${pos}%` }}>
          <div
            role="slider"
            tabIndex={0}
            aria-label={label ? `${label} : ${beforeLabel} / ${afterLabel}` : `${beforeLabel} / ${afterLabel}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(pos)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - 5));
              if (e.key === "ArrowRight") setPos((p) => Math.min(100, p + 5));
            }}
            className="absolute top-1/2 left-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-slate-900 shadow-lg focus:outline-none focus-visible:ring-2"
          >
            <MoveHorizontal className="size-5" />
          </div>
        </div>
      </div>
      {label && <figcaption className="text-sm font-medium text-slate-600">{label}</figcaption>}
    </figure>
  );
}
