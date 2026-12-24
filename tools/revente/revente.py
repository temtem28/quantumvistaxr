#!/usr/bin/env python3
"""Détecteur de produits Shopee Malaisie à revendre dans l'UE. Bibliothèque standard uniquement.

  revente.py scan                       analyse du jour (API Shopee et eBay, plus produits.csv)
  revente.py calc --prix-myr 40 --poids 0.3 [--vente 60]
"""
import argparse, base64, csv, datetime as dt, hashlib, html, json, math, os, re, statistics, sys, time
import urllib.error, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ICI = Path(__file__).resolve().parent


def http(url, data=None, headers=None, essais=3):
    for i in range(essais):
        try:
            req = urllib.request.Request(url, data=data, headers=headers or {})
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503) or i == essais - 1:
                raise RuntimeError(f"HTTP {e.code} : {e.read()[:300].decode(errors='replace')}") from e
        except (urllib.error.URLError, TimeoutError) as e:
            if i == essais - 1:
                raise RuntimeError(f"connexion impossible : {e}") from e
        time.sleep(2 ** i)


# ---------- Calcul ----------

def transport(cfg, poids, taux):
    """Transporteur actif le moins cher : (coût en EUR, nom), ou None si le poids dépasse tous les maximums."""
    offres = []
    for t in cfg["transport_international"]:
        if not t["actif"] or poids > t["poids_max_kg"]:
            continue
        prix, reste = t["prix_premier"], poids - t["premier_kg"]
        if reste > 1e-9:
            if "prix_500g_sup" not in t:
                continue
            prix += math.ceil(round(reste / 0.5, 6)) * t["prix_500g_sup"]
        prix *= 1 + t.get("surcharge", 0)
        offres.append((prix / taux if t["devise"] == "MYR" else prix, t["nom"]))
    return min(offres) if offres else None


def calcul(cfg, prix_myr, poids, droit, vente, pays, plateforme, circuit, taux):
    """Bénéfice net par unité. `vente` = prix total payé par l'acheteur (port et TVA compris), en EUR."""
    p, c, d, lot = cfg["plateformes"][plateforme], cfg["couts"], cfg["douane_ue"], cfg["lot"]
    tva = cfg["pays"][pays]["tva"]
    achat = (prix_myr + c["livraison_shopee_myr"] + c["emballage_myr"]) / taux
    n = 1 if circuit == "direct" else lot["unites"]
    tr = transport(cfg, poids * n, taux)
    if tr is None:
        return None
    port = tr[0] / n
    ht = vente / (1 + tva)
    taxe = vente - ht
    if circuit == "direct":
        # Vente à distance importée : valeur taxable = prix de vente HT.
        if ht <= d["seuil_eur"]:
            douane = d["forfait_par_categorie_eur"] + d["frais_traitement_eur"]
        else:
            douane = droit * ht
        local, taux_com = 0, p["commission"] + p["international"] + p["change"]
    else:
        # Importation d'un stock : droit normal sur marchandise + transport.
        valeur = achat + port
        douane = droit * valeur + lot["frais_dedouanement_eur"] / n
        if lot["regime_tva"] == "franchise":  # pas de TVA sur la vente, TVA d'import non récupérable
            douane += tva * (valeur * (1 + droit))
            ht, taxe = vente, 0
        local, taux_com = lot["livraison_locale_eur"], p["commission"] + p["change"]
    frais = vente * taux_com + p["fixe_eur"]
    reserve = vente * c["reserve_retours"]
    cout = achat + port + douane + local + frais + reserve
    net = ht - cout
    return {"pays": pays, "plateforme": plateforme, "circuit": circuit, "unites": n, "transporteur": tr[1],
            "vente": vente, "tva": taxe, "achat": achat, "port": port, "douane": douane, "livraison_locale": local,
            "frais": frais, "reserve": reserve, "cout": cout, "net": net,
            "marge_cout": net / cout, "marge_vente": net / ht}


def marge(cfg, r):
    return r["marge_cout"] if cfg["objectif"]["base_marge"] == "cout" else r["marge_vente"]


def rentable(cfg, r):
    return marge(cfg, r) >= cfg["objectif"]["marge_min"] and r["net"] >= cfg["objectif"]["benefice_min_eur"]


def prix_plancher(cfg, *args_avant_vente, pays, plateforme, circuit, taux):
    """Plus petit prix (au demi-euro) à partir duquel l'objectif est atteint. None au-delà de 3 000 EUR."""
    for demi in range(2, 6001):
        r = calcul(cfg, *args_avant_vente, demi / 2, pays, plateforme, circuit, taux)
        if r is None:
            return None
        if rentable(cfg, r):
            return demi / 2
    return None


def options(cfg):
    for nom, p in cfg["plateformes"].items():
        for pays in p.get("pays", cfg["pays"]):
            for circuit in p["circuits"]:
                yield nom, pays, circuit


# ---------- Sources ----------

def taux_change(cfg):
    try:
        racine = ET.fromstring(http("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", essais=2))
        return float(next(e.get("rate") for e in racine.iter() if e.get("currency") == "MYR")), None
    except Exception as e:
        t = cfg["couts"]["taux_secours_myr_par_eur"]
        return t, f"Taux BCE indisponible ({e}) : taux de secours {t} MYR/EUR utilisé."


class Shopee:
    URL = "https://open-api.affiliate.shopee.com.my/graphql"
    COMPLET = "itemId productName price priceMin priceMax sales ratingStar imageUrl productLink offerLink shopName"
    MINIMAL = "itemId productName price productLink offerLink"

    def __init__(self, app_id, secret):
        self.app_id, self.secret, self.champs = app_id, secret, self.COMPLET

    def signature(self, corps, ts):
        return hashlib.sha256(f"{self.app_id}{ts}{corps}{self.secret}".encode()).hexdigest()

    def _appel(self, mot, page):
        q = f"{{productOfferV2(keyword:{json.dumps(mot)},page:{page},limit:50){{nodes{{{self.champs}}}}}}}"
        corps, ts = json.dumps({"query": q}), int(time.time())
        auth = f"SHA256 Credential={self.app_id}, Timestamp={ts}, Signature={self.signature(corps, ts)}"
        return json.loads(http(self.URL, corps.encode(), {"Content-Type": "application/json", "Authorization": auth}))

    def chercher(self, mot, pages=2):
        noeuds = []
        for page in range(1, pages + 1):
            rep = self._appel(mot, page)
            # Les champs disponibles varient selon le compte : on réessaie avec le strict minimum.
            if rep.get("errors") and self.champs == self.COMPLET and "field" in json.dumps(rep["errors"]).lower():
                self.champs = self.MINIMAL
                rep = self._appel(mot, page)
            if rep.get("errors"):
                raise RuntimeError(f"Shopee : {rep['errors'][0].get('message')}")
            lot = rep["data"]["productOfferV2"]["nodes"]
            noeuds += lot
            if len(lot) < 50:
                break
        return noeuds


class Ebay:
    BASE = "https://api.ebay.com"

    def __init__(self, cid, secret):
        b = base64.b64encode(f"{cid}:{secret}".encode()).decode()
        corps = urllib.parse.urlencode({"grant_type": "client_credentials", "scope": f"{self.BASE}/oauth/api_scope"}).encode()
        rep = http(f"{self.BASE}/identity/v1/oauth2/token", corps,
                   {"Authorization": f"Basic {b}", "Content-Type": "application/x-www-form-urlencoded"})
        self.jeton = json.loads(rep)["access_token"]

    def _get(self, chemin, marche):
        return json.loads(http(self.BASE + chemin, headers={"Authorization": f"Bearer {self.jeton}",
                                                           "X-EBAY-C-MARKETPLACE-ID": marche}))

    def marche(self, recherche, pays, site):
        q = urllib.parse.urlencode({"q": recherche, "limit": 100,
            "filter": f"conditions:{{NEW}},buyingOptions:{{FIXED_PRICE}},deliveryCountry:{pays}"})
        rep = self._get(f"/buy/browse/v1/item_summary/search?{q}", site)
        annonces = rep.get("itemSummaries", [])
        vendus = 0
        for a in annonces[:3]:  # quantités vendues : seulement dans le détail d'une annonce
            try:
                det = self._get("/buy/browse/v1/item/" + urllib.parse.quote(a["itemId"], safe=""), site)
                vendus += sum(e.get("estimatedSoldQuantity", 0) for e in det.get("estimatedAvailabilities", []))
            except RuntimeError:
                pass
        return resume_marche(annonces, rep.get("total", len(annonces)), vendus)


def resume_marche(annonces, total, vendus):
    prix = []
    for a in annonces:
        if a.get("price", {}).get("currency") != "EUR":
            continue
        port = [float(o["shippingCost"]["value"]) for o in a.get("shippingOptions", [])
                if o.get("shippingCost", {}).get("currency") == "EUR"]
        prix.append(float(a["price"]["value"]) + (min(port) if port else 0))
    if len(prix) < 2:
        return {"n": len(prix), "total": total, "vendus": vendus, "prix": None}
    # Premier quartile : on vise le bas du marché, pas la moyenne.
    return {"n": len(prix), "total": total, "vendus": vendus, "prix": round(statistics.quantiles(prix, n=4)[0], 2)}


# ---------- Analyse ----------

def mot_present(mot, titre):
    return re.search(rf"(?<!\w){re.escape(mot)}(?!\w)", titre, re.I) is not None


def accepte(cfg, niche, n):
    titre, o = n.get("productName", ""), cfg["objectif"]
    if any(mot_present(m, titre) for m in cfg["mots_interdits"]):
        return False
    if not all(any(mot_present(m, titre) for m in e.split("|")) for e in niche["exiger"]):
        return False
    if n.get("sales") is not None and int(n["sales"]) < o["ventes_shopee_min"]:
        return False
    note = float(n.get("ratingStar") or 0)
    return not (note and note < o["note_shopee_min"])


def prix_shopee(n):
    # Le prix affiché est celui de la variante la moins chère : on compte la plus chère.
    return max(float(n[k]) for k in ("price", "priceMin", "priceMax") if n.get(k))


def evaluer(cfg, produit, marches, taux):
    """Meilleure option rentable parmi celles dont un prix de marché est connu ; Amazon et Leboncoin : prix plancher."""
    base = (produit["prix_myr"], produit["poids_kg"], produit["droit"])
    resultats = []
    for nom, pays, circuit in options(cfg):
        m = marches.get(pays)
        if nom == "eBay" and m and m["prix"]:
            r = calcul(cfg, *base, m["prix"], pays, nom, circuit, taux)
            if r and rentable(cfg, r):
                resultats.append(r)
    if not resultats:
        return None
    meilleur = max(resultats, key=lambda r: marge(cfg, r))
    planchers = {}
    for nom, pays, circuit in options(cfg):
        if pays == meilleur["pays"]:
            pp = prix_plancher(cfg, *base, pays=pays, plateforme=nom, circuit=circuit, taux=taux)
            if pp and pp < planchers.get(nom, (1e9,))[0]:
                planchers[nom] = (pp, circuit)
    return {**produit, "option": meilleur, "marche": marches[meilleur["pays"]], "planchers": planchers}


def lire_csv(chemin):
    with open(chemin, encoding="utf-8-sig", newline="") as f:
        for ligne in csv.DictReader(f):
            if ligne.get("nom"):
                yield ({"nom": ligne["nom"], "lien": ligne["lien"], "prix_myr": float(ligne["prix_myr"]),
                        "poids_kg": float(ligne["poids_kg"]), "droit": float(ligne["droit"] or 0.12),
                        "ventes": None, "niche": "Liste manuelle", "recherche": ligne["nom"]},
                       ligne.get("pays") or "FR", float(ligne["prix_revente_eur"]))


def scan(cfg, dossier):
    alertes, trouves, vus = [], [], 0
    taux, a = taux_change(cfg)
    if a:
        alertes.append(a)
    for p, pays, vente in lire_csv(ICI / "produits.csv"):
        vus += 1
        r = evaluer(cfg, p, {pays: {"prix": vente, "n": None, "total": None, "vendus": None}}, taux)
        if r:
            trouves.append(r)
    env = os.environ.get
    pannes = 0
    if not (env("SHOPEE_APP_ID") and env("SHOPEE_SECRET") and env("EBAY_CLIENT_ID") and env("EBAY_CLIENT_SECRET")):
        alertes.append("Clés API Shopee ou eBay absentes : seul produits.csv a été analysé.")
    else:
        shopee, ebay = Shopee(env("SHOPEE_APP_ID"), env("SHOPEE_SECRET")), Ebay(env("EBAY_CLIENT_ID"), env("EBAY_CLIENT_SECRET"))
        for niche in cfg["niches"]:
            try:
                marches = {}
                for pays, inf in cfg["pays"].items():
                    m = ebay.marche(niche["recherche"][pays], pays, inf["ebay"])
                    if m["prix"] and m["n"] >= cfg["objectif"]["annonces_comparables_min"]:
                        marches[pays] = m
                noeuds = {n["itemId"]: n for n in shopee.chercher(niche["shopee"])}.values()
            except Exception as e:
                pannes += 1
                alertes.append(f"Niche « {niche['nom']} » non analysée : {e}")
                continue
            for n in noeuds:
                vus += 1
                if not accepte(cfg, niche, n):
                    continue
                r = evaluer(cfg, {"nom": n["productName"], "lien": n.get("productLink") or n.get("offerLink", ""),
                                  "prix_myr": prix_shopee(n), "poids_kg": niche["poids_kg"], "droit": niche["droit"],
                                  "ventes": n.get("sales"), "niche": niche["nom"], "recherche": niche["recherche"]["FR"]},
                            marches, taux)
                if r:
                    trouves.append(r)
    trouves.sort(key=lambda r: marge(cfg, r["option"]), reverse=True)
    trouves = trouves[:cfg["objectif"]["max_produits_par_jour"]]
    dossier.mkdir(parents=True, exist_ok=True)
    (dossier / "rapport.html").write_text(rapport_html(cfg, trouves, alertes, vus, taux), encoding="utf-8")
    (dossier / "rapport.md").write_text(rapport_md(cfg, trouves, alertes, vus), encoding="utf-8")
    with open(dossier / "produits.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow("nom lien niche prix_myr pays circuit unites achat port douane frais prix_vente benefice marge_sur_cout marge_sur_vente".split())
        for r in trouves:
            o = r["option"]
            w.writerow([neutre(r["nom"]), r["lien"], r["niche"], r["prix_myr"], o["pays"], o["circuit"], o["unites"]]
                       + [round(o[k], 2) for k in ("achat", "port", "douane", "frais", "vente", "net")]
                       + [round(o["marge_cout"], 3), round(o["marge_vente"], 3)])
    echec = telegram(cfg, trouves, alertes, vus)
    if echec:
        alertes.append(echec)
    print(f"{len(trouves)} produit(s) retenu(s) sur {vus} analysé(s). Rapport : {dossier / 'rapport.html'}")
    for a in alertes:
        print("ATTENTION :", a, file=sys.stderr)
    return 1 if echec or (pannes and pannes == len(cfg["niches"])) else 0


# ---------- Rapport ----------

def neutre(t):  # un titre de vendeur ne doit pas devenir une formule de tableur
    return "'" + t if t[:1] in "=+-@" else t


def eur(x):
    return f"{x:,.2f} €".replace(",", " ").replace(".", ",")


def pct(x):
    return f"{x * 100:.0f} %"


def lien_sur(u):
    return u if u.startswith("https://") else ""


CIRCUIT = {"direct": "Colis envoyé de Malaisie à l'acheteur", "lot": "Lot expédié dans le pays, puis vente locale"}


def liens(cfg, r):
    q, pays = urllib.parse.quote_plus(r["recherche"]), r["option"]["pays"]
    ext = cfg["pays"][pays]["ebay"][-2:].lower()
    l = {"eBay (vendus)": f"https://www.ebay.{ext}/sch/i.html?_nkw={q}&LH_Sold=1&LH_Complete=1",
         "Amazon": f"https://{cfg['pays'][pays]['amazon']}/s?k={q}"}
    if pays == "FR":
        l["Leboncoin"] = f"https://www.leboncoin.fr/recherche?text={q}"
    return l


def rapport_md(cfg, trouves, alertes, vus):
    s = [f"**{len(trouves)} produit(s) retenu(s)** sur {vus} analysé(s), marge visée : {pct(cfg['objectif']['marge_min'])}.", ""]
    s += [f"> ⚠️ {a}" for a in alertes] + [""]
    if trouves:
        s += ["| Produit | Achat | Vente eBay | Bénéfice/unité | Marge sur coût | Pays | Circuit |", "|---|---|---|---|---|---|---|"]
    for r in trouves:
        o, nom = r["option"], re.sub(r"[\[\]|<>`@\r\n]", " ", r["nom"])[:80]
        url = lien_sur(r["lien"]).replace(")", "%29").replace("|", "%7C")
        s.append(f"| {f'[{nom}]({url})' if url else nom} | RM {r['prix_myr']:.2f} | {eur(o['vente'])} | {eur(o['net'])} | "
                 f"{pct(o['marge_cout'])} | {o['pays']} | {o['circuit']} ×{o['unites']} |")
    s += ["", "Avant de commander : comparer les photos, vérifier les ventes conclues et le devis de transport."]
    return "\n".join(s)


def rapport_html(cfg, trouves, alertes, vus, taux):
    e, cartes = html.escape, []
    for r in trouves:
        o = r["option"]
        lignes = [("Achat Shopee, livraison et emballage", o["achat"]), (f"Transport ({o['transporteur']})", o["port"]),
                  ("Douane", o["douane"]), ("Livraison locale", o["livraison_locale"]), ("Commissions et change", o["frais"]),
                  ("Réserve retours", o["reserve"]), ("TVA", o["tva"])]
        detail = "".join(f"<tr><td>{e(k)}</td><td>{eur(v)}</td></tr>" for k, v in lignes if v)
        planch = " · ".join(f"{e(k)} : {eur(v[0])} ({v[1]})" for k, v in r["planchers"].items())
        m = r["marche"]
        marche = (f"{m['n']} annonces comparées, {m['vendus']} ventes vues sur les 3 premières" if m["n"] else "Prix de vente saisi à la main")
        ext = " · ".join(f'<a href="{e(u)}">{e(k)}</a>' for k, u in liens(cfg, r).items())
        url = lien_sur(r["lien"])
        titre = f'<a href="{e(url)}">{e(r["nom"])}</a>' if url else e(r["nom"])
        ventes = f" · {e(str(r['ventes']))} ventes Shopee" if r["ventes"] is not None else ""
        cartes.append(f"""<article><h2>{titre}</h2><p class=g>{e(r['niche'])} · RM {r['prix_myr']:.2f}{ventes}</p>
<p class=k><b>{eur(o['net'])}</b> par unité · marge {pct(o['marge_cout'])} sur coût, {pct(o['marge_vente'])} sur vente HT</p>
<p>Vendre {eur(o['vente'])} sur eBay {e(cfg['pays'][o['pays']]['nom'])}. {CIRCUIT[o['circuit']]} ({o['unites']} unité(s)).</p>
<details><summary>Détail des coûts</summary><table>{detail}</table></details>
<p class=g>{marche}</p><p>Prix minimum pour tenir l'objectif : {planch}</p><p>Vérifier : {ext}</p></article>""")
    vide = "<p>Aucun produit n'atteint l'objectif aujourd'hui.</p>" if not trouves else ""
    al = "".join(f"<p class=a>{e(a)}</p>" for a in alertes)
    return f"""<!doctype html><html lang=fr><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Produits à revendre</title><style>
:root{{color-scheme:light dark}}body{{font:16px/1.5 system-ui;max-width:760px;margin:auto;padding:20px}}
article{{border-top:1px solid #8886;padding:14px 0}}h2{{font-size:1.05rem;margin:0}}p{{margin:.35rem 0}}
.g{{opacity:.7;font-size:.9rem}}.k b{{font-size:1.4rem}}.a{{border-left:4px solid #d80;padding-left:10px}}
td{{padding:2px 16px 2px 0}}td+td{{text-align:right;font-variant-numeric:tabular-nums}}</style>
<h1>Produits à revendre</h1><p>{dt.date.today():%d/%m/%Y} · {len(trouves)} retenu(s) sur {vus} analysé(s) · 1 € = {taux:.3f} MYR</p>
{al}{vide}{''.join(cartes)}</html>"""


def telegram(cfg, trouves, alertes, vus):
    """Envoi privé du résultat du jour. Renvoie une alerte en cas d'échec, sans jamais afficher le jeton."""
    jeton, chat = os.environ.get("TELEGRAM_BOT_TOKEN"), os.environ.get("TELEGRAM_CHAT_ID")
    if not (jeton and chat):
        return None
    blocs = [f"{len(trouves)} produit(s) à revendre sur {vus} analysé(s)"] + [f"⚠️ {a[:300]}" for a in alertes]
    for i, r in enumerate(trouves, 1):
        o = r["option"]
        blocs.append(f"{i}. {r['nom'][:90]}\nAchat RM {r['prix_myr']:.2f} → vente {eur(o['vente'])} (eBay {o['pays']}, {o['circuit']} ×{o['unites']})\n"
                     f"Bénéfice {eur(o['net'])}/unité, marge {pct(o['marge_cout'])}\n{r['lien']}\nVentes conclues : {liens(cfg, r)['eBay (vendus)']}")
    messages = [""]
    for b in blocs:  # limite Telegram : 4096 caractères
        if len(messages[-1]) + len(b) > 3800:
            messages.append("")
        messages[-1] += b + "\n\n"
    try:
        for m in messages:
            http(f"https://api.telegram.org/bot{jeton}/sendMessage",
                 json.dumps({"chat_id": chat, "text": m, "disable_web_page_preview": True}).encode(),
                 {"Content-Type": "application/json"})
    except RuntimeError as e:
        return f"Envoi Telegram échoué : {str(e).replace(jeton, '***')}"


def calc(cfg, a):
    taux, alerte = taux_change(cfg)
    if alerte:
        print("ATTENTION :", alerte, file=sys.stderr)
    base = (a.prix_myr, a.poids, a.droit)
    print(f"{'Plateforme':<11}{'Circuit':<9}{'Prix minimum':>13}" + ("" if not a.vente else f"{'Bénéfice':>12}{'Marge/coût':>12}"))
    for nom, pays, circuit in options(cfg):
        if pays != a.pays:
            continue
        pp = prix_plancher(cfg, *base, pays=pays, plateforme=nom, circuit=circuit, taux=taux)
        l = f"{nom:<11}{circuit:<9}{eur(pp) if pp else 'impossible':>13}"
        if a.vente:
            r = calcul(cfg, *base, a.vente, pays, nom, circuit, taux)
            l += f"{eur(r['net']):>12}{pct(r['marge_cout']):>12}" if r else ""
        print(l)


def main():
    p = argparse.ArgumentParser(description="Détecteur de produits Shopee à revendre dans l'UE")
    p.add_argument("--config", default=ICI / "config.json", type=Path)
    sp = p.add_subparsers(dest="cmd", required=True)
    s = sp.add_parser("scan")
    s.add_argument("--sortie", default=ICI / "sortie", type=Path)
    c = sp.add_parser("calc")
    c.add_argument("--prix-myr", type=float, required=True)
    c.add_argument("--poids", type=float, required=True, help="kg")
    c.add_argument("--droit", type=float, default=0.12)
    c.add_argument("--vente", type=float, help="EUR, port et TVA compris")
    c.add_argument("--pays", default="FR")
    a = p.parse_args()
    cfg = json.loads(a.config.read_text(encoding="utf-8"))
    return scan(cfg, a.sortie) if a.cmd == "scan" else calc(cfg, a)


if __name__ == "__main__":
    sys.exit(main())
