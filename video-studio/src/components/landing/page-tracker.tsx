"use client";

import { useEffect, useRef } from "react";
import { track } from "./track";

/** Logs one page_view (or qr_scan when ?src=qr) per page load. Skipped in owner preview. */
export function PageTracker({ slug, src, disabled }: { slug: string; src: string | null; disabled?: boolean }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current || disabled) return;
    done.current = true;
    const key = `pv:${slug}`;
    // One view per tab session, so reloads do not inflate the numbers.
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    track(slug, src === "qr" || src === "qr_code" ? "qr_scan" : "page_view", src);
  }, [slug, src, disabled]);
  return null;
}
