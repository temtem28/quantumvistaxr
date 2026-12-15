"use client";

import { useRef } from "react";
import { track } from "./track";

export function TrackedVideo({
  slug,
  src,
  landscape,
  portrait,
  poster,
  disabled,
}: {
  slug: string;
  src: string | null;
  landscape: string | null;
  portrait: string | null;
  poster?: string;
  disabled?: boolean;
}) {
  const played = useRef(false);
  const onPlay = () => {
    if (played.current || disabled) return;
    played.current = true;
    track(slug, "video_play", src);
  };
  if (!landscape && !portrait) return null;
  return (
    <div className="overflow-hidden rounded-xl bg-black shadow-xl">
      {/* Portrait on phones, landscape on larger screens when both exist */}
      {portrait && (
        <video
          src={portrait}
          poster={poster}
          controls
          playsInline
          preload="metadata"
          onPlay={onPlay}
          className={`mx-auto aspect-[9/16] max-h-[80vh] w-full object-contain ${landscape ? "md:hidden" : ""}`}
        />
      )}
      {landscape && (
        <video
          src={landscape}
          poster={poster}
          controls
          playsInline
          preload="metadata"
          onPlay={onPlay}
          className={`aspect-video w-full ${portrait ? "hidden md:block" : ""}`}
        />
      )}
    </div>
  );
}
