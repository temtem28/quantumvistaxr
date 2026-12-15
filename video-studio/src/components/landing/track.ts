"use client";

export type PublicEvent = "page_view" | "qr_scan" | "video_play" | "whatsapp_click" | "external_redirect";

/** Fire-and-forget analytics beacon; survives page unload (WhatsApp link opens). */
export function track(slug: string, event_type: PublicEvent, src: string | null) {
  const body = JSON.stringify({ slug, event_type, src });
  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon("/api/analytics/track", new Blob([body], { type: "application/json" }));
      return;
    }
  } catch {
    // fall through to fetch
  }
  fetch("/api/analytics/track", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
}
