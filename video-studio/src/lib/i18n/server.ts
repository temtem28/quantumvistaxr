import "server-only";
import { cookies, headers } from "next/headers";
import { dictionaries, defaultLocale, isLocale, type Locale } from "./dictionaries";

export const LOCALE_COOKIE = "locale";

/** Cookie first, then Accept-Language, then French. */
export async function getLocale(): Promise<Locale> {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(c)) return c;
  const accept = (await headers()).get("accept-language") ?? "";
  return accept.toLowerCase().startsWith("en") ? "en" : defaultLocale;
}

export async function getDictionary() {
  const locale = await getLocale();
  return { locale, t: dictionaries[locale] };
}
