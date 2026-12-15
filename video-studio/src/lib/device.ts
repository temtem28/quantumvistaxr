export function deviceFromUserAgent(ua: string | null | undefined): "mobile" | "desktop" {
  return /Mobi|Android|iPhone|iPad|iPod|Opera Mini|IEMobile/i.test(ua ?? "") ? "mobile" : "desktop";
}

/** Crude bot filter so crawlers and link previews do not inflate views. */
export function isBot(ua: string | null | undefined): boolean {
  return /bot|crawler|spider|preview|facebookexternalhit|WhatsApp|Slackbot|TelegramBot|Discordbot|curl|wget|headless/i.test(
    ua ?? "",
  );
}
