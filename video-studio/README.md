# StageReel — vidéos immobilières & commerciales avec Home Staging IA

Application SaaS Next.js 15 (App Router) : vidéos 16:9 + 9:16 avec Home Staging IA, Brand Kit, capture de leads
(landing page auto-générée `/p/[slug]` **ou** redirection tracée `/r/[slug]` + QR code) et tableau de bord Analytics.

Stack : Next.js 15 · TypeScript strict · Tailwind CSS 4 · composants style shadcn/ui · Lucide · Recharts · qrcode / qrcode.react ·
Supabase (`@supabase/ssr`, Postgres, Storage, RLS) · Stripe Checkout · webhook n8n · Claude (script voix off, optionnel).

## Démarrage

```bash
cd video-studio
npm install
cp .env.example .env.local     # remplir les valeurs
npm run dev                    # http://localhost:3000
```

1. **Supabase** : SQL Editor → exécuter `supabase/schema.sql` (tables, index, RPC, RLS, buckets, policies Storage).
   Puis, après votre inscription : `update public.profiles set role = 'admin' where email = 'vous@exemple.com';`
   Authentication → URL configuration : ajouter `https://VOTRE-DOMAINE/auth/callback` aux Redirect URLs.
2. **Stripe** : créer 3 prix « one-time » (1, 5, 10 vidéos) → `STRIPE_PRICE_PACK_*`. Webhook vers
   `https://VOTRE-DOMAINE/api/webhooks/stripe` avec `checkout.session.completed` et `checkout.session.async_payment_succeeded`.
   En local : `stripe listen --forward-to localhost:3000/api/webhooks/stripe`.
3. **n8n** : `N8N_WEBHOOK_URL` reçoit `project.queued` (voir ci-dessous) ; n8n rappelle `/api/webhooks/n8n-callback` avec l'en-tête
   `X-Webhook-Secret: $N8N_CALLBACK_SECRET`.
4. **Optionnel** : `RESEND_API_KEY` (email au propriétaire à chaque lead), `LEAD_NOTIFY_WEBHOOK_URL`, `ANTHROPIC_API_KEY`
   (sinon le script voix off est généré par un modèle interne).

Scripts : `npm run typecheck` · `npm test` (logique analytics, liens, WhatsApp, CSV) · `npm run test:sql` (schéma, RPC et RLS sur
Postgres en mémoire) · `npm run build`.

## Arborescence

```
video-studio/
├── supabase/schema.sql                 # schéma complet prêt à exécuter
├── scripts/test-schema.mjs             # 45 vérifications RLS / RPC / Storage (PGlite)
└── src/
    ├── middleware.ts                   # rafraîchit la session, protège /dashboard
    ├── app/
    │   ├── page.tsx · login/ · auth/callback · auth/signout
    │   ├── dashboard/
    │   │   ├── layout.tsx              # sidebar + badge crédits + « Créer une vidéo »
    │   │   ├── page.tsx                # Analytics : KPI, graphique, canaux, 10 derniers leads
    │   │   ├── projects/ · projects/new (wizard 4 étapes) · projects/[id] (vidéos + kit diffusion)
    │   │   ├── leads/ · brand-kit/ · billing/ · admin/
    │   ├── p/[slug]/page.tsx               # landing page publique haute conversion
    │   ├── r/[slug]/route.ts               # redirection tracée 302
    │   └── api/
    │       ├── projects/[id]/submit        # débite 1 crédit, met en file, appelle n8n
    │       ├── analytics/track             # beacon page_view / qr_scan / video_play / whatsapp_click
    │       ├── leads · leads/export        # capture de lead (+ notification) · export CSV
    │       ├── webhooks/n8n-callback · webhooks/stripe
    │       ├── checkout · generate-script · qr/[slug] · admin/projects/[id]
    ├── components/
    │   ├── ui/ (button, card, input, badge, switch, …)
    │   ├── dashboard/ (sidebar, filtres, KPI, graphique Recharts, canaux, table leads)
    │   ├── projects/ (wizard, boîte à outils diffusion + QR)
    │   ├── landing/ (BeforeAfterSlider, formulaire de lead, tracker, vidéo tracée)
    │   ├── brand-kit/ · admin/
    └── lib/ (supabase/, i18n/ FR·EN, analytics, liens, n8n, stripe, storage, validation, …)
```

## Comment ça marche

- **Sécurité des données** : les visiteurs anonymes n'accèdent jamais aux tables. Ils passent par des RPC `SECURITY DEFINER`
  (`get_public_project`, `track_event`, `submit_lead`) qui ne renvoient que les champs publics ; l'adresse exacte et le plan 2D ne
  sont renvoyés qu'après `submit_lead`. Les clients ne peuvent modifier ni `status`, ni les vidéos, ni les compteurs, ni leur solde
  de crédits ou leur rôle (privilèges par colonne). `consume_credit_and_queue` débite et met en file de façon atomique.
- **Médias** : `project-inputs` et `project-outputs` sont privés. Les colonnes média contiennent soit une URL absolue (CDN de n8n),
  soit une référence `bucket/chemin` ; le serveur génère des URL signées (24 h) pour la landing page, le dashboard et n8n.
- **Cycle d'un projet** : `draft` → (crédit ou paiement Stripe) `queued` → n8n `processing` → callback `completed` ⇒ `in_review`
  (validation admin) → « Valider & Livrer » ⇒ `completed`, la landing page devient publique. Ajoutez `?auto_deliver=1` à l'URL de
  callback pour livrer sans validation. `failed` rembourse le crédit une seule fois.
- **Tracking** : `?src=tiktok|instagram|ig|whatsapp|qr` est normalisé en canal. Un scan de QR compte comme vue (`qr_scan`) ;
  une vue par onglet ; robots et aperçus de liens ignorés.
- **Langues** : FR par défaut, EN via le sélecteur (cookie `locale`) ou `Accept-Language`. La landing page publique, la navigation
  et les écrans principaux sont traduits.

### Payload envoyé à n8n (`project.queued`)

```json
{
  "event": "project.queued",
  "project": { "id": "…", "slug": "appartement-paris-11e-a8f3", "title": "…", "sector": "real_estate", "staging_style": "parisien_chic",
               "voiceover_lang": "fr", "voiceover_script": "…", "destination_mode": "auto_landing", "…": "…" },
  "media":   { "photos": [{ "room": "living", "url": "https://…signed" }], "floorplan_url": "https://…signed" },
  "brand":   { "name": "…", "logo_url": "…", "primary_color": "#0F172A", "accent_color": "#2563EB", "phone_whatsapp": "…" },
  "tracking": { "short_url": "https://app/p/slug?src=qr", "qr_code_png": "https://app/api/qr/slug?format=png", "qr_code_svg": "…", "links": { } },
  "callback_url": "https://app/api/webhooks/n8n-callback"
}
```

Callback attendu : `{ "project_id", "status": "processing|in_review|completed|failed", "video_16_9_url", "video_9_16_url",
"before_after_pairs": [{ "room", "before_url", "after_url" }], "social_caption", "error" }`.

## À savoir

- La limite de débit de `/api/leads` est en mémoire (par instance) ; en production, placez un WAF ou un rate limiter partagé devant.
- L'aperçu flouté du plan 2D est une illustration : le vrai fichier n'est jamais envoyé avant le formulaire.
- Le badge ROI suppose 1 lead ≈ 150 € et 1 vidéo = 49 € (modifiable dans `app/dashboard/page.tsx`).
