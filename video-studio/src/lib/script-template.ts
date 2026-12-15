import type { ScriptInput } from "./validation";

/**
 * Deterministic voice-over script (≈30–45 s) used when no LLM key is configured,
 * and as a fallback when the API call fails. Hook → tour → proof → CTA to link/QR.
 */
export function templateScript(i: ScriptInput): string {
  const hl = i.highlights.filter(Boolean).slice(0, 4);
  const place = i.neighborhood ? (i.lang === "fr" ? ` à ${i.neighborhood}` : ` in ${i.neighborhood}`) : "";
  const area = i.area_sqm ? (i.lang === "fr" ? `${i.area_sqm} m²` : `${i.area_sqm} sqm`) : "";
  const cta =
    i.destination_mode === "external_url"
      ? i.lang === "fr" ? "Scannez le QR code ou cliquez sur le lien en bio pour réserver." : "Scan the QR code or tap the link in bio to book."
      : i.lang === "fr" ? "Scannez le QR code ou cliquez sur le lien en bio : plan 2D et adresse exacte envoyés immédiatement." : "Scan the QR code or tap the link in bio: get the 2D floor plan and exact address instantly.";

  if (i.lang === "en") {
    const hooks: Record<ScriptInput["sector"], string> = {
      real_estate: `Stop scrolling: this ${area || "home"}${place} won't stay on the market for long.`,
      airbnb: `Looking for the perfect stay${place}? Wait until you see this.`,
      commerce: `Your next favourite spot${place} just opened its doors.`,
      vefa: `Off-plan${place}: here is what your future home will really look like.`,
    };
    return [
      hooks[i.sector],
      `Welcome to ${i.title}.`,
      hl.length ? `${hl.join(". ")}.` : "",
      i.staging_style ? `Virtually staged in a ${i.staging_style} style, so you can picture yourself here.` : "",
      i.price_label ? `Offered at ${i.price_label}.` : "",
      cta,
      i.brand_name ? `${i.brand_name}.` : "",
    ].filter(Boolean).join("\n");
  }

  const hooks: Record<ScriptInput["sector"], string> = {
    real_estate: `Stop ! Ce ${area || "bien"}${place} ne restera pas longtemps sur le marché.`,
    airbnb: `Vous cherchez le séjour parfait${place} ? Regardez bien.`,
    commerce: `Votre nouvelle adresse préférée${place} vient d'ouvrir.`,
    vefa: `Programme neuf${place} : voici à quoi ressemblera vraiment votre futur logement.`,
  };
  return [
    hooks[i.sector],
    `Bienvenue dans ${i.title}.`,
    hl.length ? `${hl.join(". ")}.` : "",
    i.staging_style ? `Home staging virtuel style ${i.staging_style} : projetez-vous dès maintenant.` : "",
    i.price_label ? `Proposé à ${i.price_label}.` : "",
    cta,
    i.brand_name ? `${i.brand_name}.` : "",
  ].filter(Boolean).join("\n");
}
