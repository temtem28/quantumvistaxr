import "server-only";
import Stripe from "stripe";

let client: Stripe | null = null;

export function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not set");
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY);
  return client;
}

export const CREDIT_PACKS = [
  { id: "pack_1", credits: 1, priceEnv: "STRIPE_PRICE_PACK_1", label: { fr: "1 vidéo", en: "1 video" }, display: "49 €" },
  { id: "pack_5", credits: 5, priceEnv: "STRIPE_PRICE_PACK_5", label: { fr: "Pack 5 vidéos", en: "5-video pack" }, display: "199 €" },
  { id: "pack_10", credits: 10, priceEnv: "STRIPE_PRICE_PACK_10", label: { fr: "Pack 10 vidéos", en: "10-video pack" }, display: "349 €" },
] as const;

export type PackId = (typeof CREDIT_PACKS)[number]["id"];
