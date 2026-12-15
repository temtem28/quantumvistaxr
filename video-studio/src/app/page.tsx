import Link from "next/link";
import { Film, LineChart, Magnet, Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/language-switcher";
import { getDictionary } from "@/lib/i18n/server";

export default async function Home() {
  const { locale, t } = await getDictionary();
  const fr = locale === "fr";
  const features = [
    { icon: Sparkles, title: fr ? "Home Staging IA" : "AI Home Staging", text: fr ? "Pièces vides meublées dans le style de votre choix, avec comparateur Avant / Après." : "Empty rooms furnished in the style you choose, with a before/after slider." },
    { icon: Film, title: fr ? "16:9 + 9:16" : "16:9 + 9:16", text: fr ? "Une vidéo pour votre annonce et une pour TikTok / Reels, à vos couleurs." : "One video for your listing and one for TikTok / Reels, in your brand colours." },
    { icon: Magnet, title: fr ? "Capture de leads" : "Lead capture", text: fr ? "Landing page auto-générée ou redirection tracée vers votre annonce, avec QR code." : "Auto-generated landing page or traced redirect to your listing, with QR code." },
    { icon: LineChart, title: "Analytics", text: fr ? "Vues, scans, clics WhatsApp, leads et conversion par canal." : "Views, scans, WhatsApp clicks, leads and conversion by channel." },
  ];
  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-950 to-slate-800 text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <span className="text-lg font-bold">{t.app.name}</span>
        <div className="flex items-center gap-3 text-foreground">
          <LanguageSwitcher />
          <Link href="/login" className={buttonVariants({ variant: "outline", size: "sm" })}>
            {fr ? "Connexion" : "Sign in"}
          </Link>
        </div>
      </header>
      <section className="mx-auto max-w-4xl px-6 pt-16 pb-20 text-center">
        <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
          {fr ? "Des vidéos qui vendent. Des leads qui arrivent." : "Videos that sell. Leads that come in."}
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-300">{t.app.tagline}</p>
        <div className="mt-10 flex justify-center gap-3">
          <Link href="/login" className={buttonVariants({ variant: "accent", size: "lg" })}>
            {fr ? "Créer ma première vidéo" : "Create my first video"}
          </Link>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-6 pb-24 sm:grid-cols-2 lg:grid-cols-4">
        {features.map((f) => (
          <div key={f.title} className="rounded-xl border border-white/10 bg-white/5 p-5">
            <f.icon className="size-6 text-blue-400" />
            <h2 className="mt-3 font-semibold">{f.title}</h2>
            <p className="mt-1 text-sm text-slate-300">{f.text}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
