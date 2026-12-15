import { NextResponse, type NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { scriptSchema, type ScriptInput } from "@/lib/validation";
import { templateScript } from "@/lib/script-template";

const SYSTEM = `You write short voice-over scripts for vertical real-estate and retail videos (TikTok / Reels / YouTube).
Rules:
- 30 to 45 seconds when read aloud (about 75–110 words). Plain text only: no stage directions, no emojis, no hashtags, no markdown.
- Line 1 is a scroll-stopping hook. Then a quick tour built only from the facts given. Never invent features, prices, distances or numbers.
- The last line is a call to action telling viewers to scan the QR code on screen or tap the link in bio
  (for a landing page: to receive the 2D floor plan and exact address; for an external page: to book or see the listing).
- Never reveal an exact street address.
- Write in the requested language (fr = natural French as spoken in France; en = international English).`;

function userPrompt(i: ScriptInput) {
  return JSON.stringify(
    {
      language: i.lang,
      sector: i.sector,
      title: i.title,
      neighborhood: i.neighborhood,
      price: i.price_label,
      area_sqm: i.area_sqm,
      highlights: i.highlights,
      home_staging_style: i.staging_style,
      brand: i.brand_name,
      traffic_destination: i.destination_mode === "external_url" ? "external listing page" : "landing page with 2D plan unlock",
    },
    null,
    2,
  );
}

/** Voice-over script with a hook and a final CTA to the link / QR code. Uses Claude when configured, else a template. */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = scriptSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const input = parsed.data;

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ script: templateScript(input), source: "template" });
  }

  try {
    const client = new Anthropic();
    const response = await client.beta.messages.create(
      {
        model: "claude-opus-5-5",
        max_tokens: 2000,
        output_config: { effort: "low" },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: SYSTEM,
        messages: [{ role: "user", content: `Write the voice-over script for this listing:\n${userPrompt(input)}` }],
      },
      { timeout: 45_000 },
    );
    if (response.stop_reason === "refusal") throw new Error("refusal");
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (!text) throw new Error("empty response");
    return NextResponse.json({ script: text, source: "claude" });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) console.warn("[script] rate limited, using template");
    else if (e instanceof Anthropic.APIError) console.error(`[script] API error ${e.status}:`, e.message);
    else console.error("[script]", e);
    return NextResponse.json({ script: templateScript(input), source: "template" });
  }
}
