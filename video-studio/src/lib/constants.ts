export const STAGING_STYLES = [
  { id: "parisien_chic", fr: "Parisien Chic", en: "Parisian Chic", desc: { fr: "Moulures, parquet chevron, laiton", en: "Mouldings, herringbone parquet, brass" } },
  { id: "contemporain_epure", fr: "Contemporain Épuré", en: "Clean Contemporary", desc: { fr: "Lignes nettes, tons neutres, bois clair", en: "Clean lines, neutral tones, light wood" } },
  { id: "condo_luxe_sg", fr: "Condo Luxe Singapour", en: "Singapore Luxury Condo", desc: { fr: "Marbre, verdure tropicale, lumière chaude", en: "Marble, tropical greenery, warm light" } },
  { id: "boutique_cafe", fr: "Boutique / Café Design", en: "Designer Shop / Café", desc: { fr: "Retail moderne, éclairage d'ambiance", en: "Modern retail, mood lighting" } },
] as const;

export const ROOM_TAGS = [
  { id: "living", fr: "Séjour", en: "Living room" },
  { id: "kitchen", fr: "Cuisine", en: "Kitchen" },
  { id: "bedroom", fr: "Chambre", en: "Bedroom" },
  { id: "bathroom", fr: "Salle de bain", en: "Bathroom" },
  { id: "office", fr: "Bureau", en: "Office" },
  { id: "terrace", fr: "Terrasse / Balcon", en: "Terrace / Balcony" },
  { id: "facade", fr: "Façade / Extérieur", en: "Facade / Exterior" },
  { id: "shop", fr: "Espace de vente", en: "Shop floor" },
  { id: "other", fr: "Autre", en: "Other" },
] as const;

export function styleLabel(id: string | null | undefined, locale: "fr" | "en") {
  const s = STAGING_STYLES.find((x) => x.id === id);
  return s ? s[locale] : (id ?? "");
}

export function roomLabel(id: string, locale: "fr" | "en") {
  return ROOM_TAGS.find((x) => x.id === id)?.[locale] ?? id;
}
