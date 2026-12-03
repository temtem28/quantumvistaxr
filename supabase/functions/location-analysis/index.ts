// Supabase Edge Function (Deno). Deploy: supabase functions deploy location-analysis
// Secrets (never in the browser, never in git):
//   supabase secrets set GOOGLE_PLACES_SERVER_KEY=... ALLOWED_ORIGINS=https://your-app.vercel.app,http://localhost:5173
//   optional: GLOBAL_DAILY_LIMIT=300   (circuit breaker across all users; default 300)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createHandler } from '../_shared/handler.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(
  createHandler({
    googleKey: Deno.env.get('GOOGLE_PLACES_SERVER_KEY') ?? '',
    allowedOrigins: (Deno.env.get('ALLOWED_ORIGINS') ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
    globalDailyLimit: Number(Deno.env.get('GLOBAL_DAILY_LIMIT') ?? 300),
    fetchImpl: fetch,
    async getUserId(jwt) {
      // The anon key is also a valid JWT at the gateway, so we require a real user here.
      const { data, error } = await admin.auth.getUser(jwt);
      return error || !data.user ? null : data.user.id;
    },
    async consumeQuota(userId, globalLimit) {
      const { data, error } = await admin.rpc('consume_analysis_quota', { p_user: userId, p_global_limit: globalLimit });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return { allowed: row.out_allowed, reason: row.out_reason, used: row.out_used, limit: row.out_limit };
    },
    async refundQuota(userId) {
      await admin.rpc('refund_analysis_quota', { p_user: userId });
    },
    async saveRun(run) {
      const { data, error } = await admin.from('analysis_runs').insert(run).select('id').single();
      if (error) throw error;
      return data.id as string;
    },
  }),
);
