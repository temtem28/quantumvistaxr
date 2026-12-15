import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

const SIGNED_TTL = 60 * 60 * 24; // 24 h, the landing page is re-rendered on each visit

/**
 * Output and input media are stored either as absolute URLs (e.g. returned by n8n/CDN)
 * or as "bucket/path" storage references. Returns a browser-usable URL.
 */
export async function resolveMediaUrl(value: string | null | undefined, defaultBucket = "project-outputs") {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  const { bucket, path } = splitRef(value, defaultBucket);
  const { data } = await createAdminClient().storage.from(bucket).createSignedUrl(path, SIGNED_TTL);
  return data?.signedUrl ?? null;
}

export function splitRef(value: string, defaultBucket: string) {
  const known = ["project-outputs", "project-inputs", "brand-assets"];
  const [first, ...rest] = value.split("/");
  if (known.includes(first)) return { bucket: first, path: rest.join("/") };
  return { bucket: defaultBucket, path: value };
}

export async function resolveMany<T extends Record<string, unknown>>(items: T[], keys: (keyof T)[], bucket?: string) {
  return Promise.all(
    items.map(async (item) => {
      const copy: Record<string, unknown> = { ...item };
      for (const k of keys) copy[k as string] = await resolveMediaUrl(item[k] as string, bucket);
      return copy as T;
    }),
  );
}
