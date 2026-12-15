import { z } from "zod";

export const trackSchema = z.object({
  slug: z.string().min(1).max(120),
  event_type: z.enum(["page_view", "qr_scan", "video_play", "whatsapp_click", "external_redirect"]),
  src: z.string().max(40).optional().nullable(),
});

export const leadSchema = z.object({
  slug: z.string().min(1).max(120),
  full_name: z.string().trim().min(2).max(120),
  phone_whatsapp: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ().-]{6,25}$/, "invalid_phone"),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  buyer_intent: z
    .enum(["visit_buy", "rent_airbnb", "commercial_lease", "get_brochure", "check_availability"])
    .optional(),
  src: z.string().max(40).optional().nullable(),
  // Honeypot: real users leave it empty.
  website: z.string().max(0).optional(),
});

export const scriptSchema = z.object({
  title: z.string().min(1).max(200),
  sector: z.enum(["real_estate", "airbnb", "commerce", "vefa"]),
  lang: z.enum(["fr", "en"]),
  neighborhood: z.string().max(200).optional().nullable(),
  price_label: z.string().max(100).optional().nullable(),
  area_sqm: z.number().int().positive().optional().nullable(),
  highlights: z.array(z.string().max(200)).max(12).default([]),
  staging_style: z.string().max(100).optional().nullable(),
  brand_name: z.string().max(120).optional().nullable(),
  destination_mode: z.enum(["auto_landing", "external_url"]).default("auto_landing"),
});
export type ScriptInput = z.infer<typeof scriptSchema>;
