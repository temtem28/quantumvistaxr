"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useI18n } from "@/lib/i18n/client";

export function LoginForm() {
  const { locale, t } = useI18n();
  const fr = locale === "fr";
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next")?.startsWith("/") ? params.get("next")! : "/dashboard";
  const [mode, setMode] = useState<"password" | "magic">("password");
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    const supabase = createClient();
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
    try {
      if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } });
        if (error) throw error;
        setMessage(fr ? "Lien de connexion envoyé. Vérifiez votre boîte mail." : "Sign-in link sent. Check your inbox.");
      } else if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
        if (error) throw error;
        if (data.session) router.replace(next);
        else setMessage(fr ? "Compte créé. Confirmez votre email pour continuer." : "Account created. Confirm your email to continue.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next);
        router.refresh();
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-xl">{t.app.name}</CardTitle>
          <LanguageSwitcher />
        </div>
        <CardDescription>
          {isSignUp ? (fr ? "Créez votre compte" : "Create your account") : fr ? "Connectez-vous à votre espace" : "Sign in to your workspace"}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {mode === "password" && (
            <div className="space-y-2">
              <Label htmlFor="password">{fr ? "Mot de passe" : "Password"}</Label>
              <Input
                id="password"
                type="password"
                autoComplete={isSignUp ? "new-password" : "current-password"}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? t.common.loading : mode === "magic" ? (fr ? "Recevoir un lien magique" : "Email me a magic link") : isSignUp ? (fr ? "Créer mon compte" : "Create account") : fr ? "Se connecter" : "Sign in"}
          </Button>
          {message && <p className="text-sm text-muted-foreground">{message}</p>}
          <div className="flex flex-col gap-1 text-sm">
            <button type="button" className="text-accent hover:underline" onClick={() => setMode(mode === "magic" ? "password" : "magic")}>
              {mode === "magic" ? (fr ? "Utiliser un mot de passe" : "Use a password") : fr ? "Connexion par lien magique" : "Sign in with a magic link"}
            </button>
            {mode === "password" && (
              <button type="button" className="text-muted-foreground hover:underline" onClick={() => setIsSignUp(!isSignUp)}>
                {isSignUp ? (fr ? "J'ai déjà un compte" : "I already have an account") : fr ? "Pas de compte ? Inscription" : "No account? Sign up"}
              </button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
