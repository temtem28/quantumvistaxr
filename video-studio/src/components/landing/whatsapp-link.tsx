"use client";

import { track } from "./track";

export function WhatsAppLink({
  slug,
  src,
  href,
  className,
  style,
  children,
  disabled,
}: {
  slug: string;
  src: string | null;
  href: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      style={style}
      onClick={() => !disabled && track(slug, "whatsapp_click", src)}
    >
      {children}
    </a>
  );
}
