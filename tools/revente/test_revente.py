import copy, hashlib, json, os, tempfile, unittest
from pathlib import Path
from unittest import mock

import revente as R

CFG = json.loads((R.ICI / "config.json").read_text(encoding="utf-8"))


def annonce(prix, port="0"):
    return {"itemId": "v1|1|0", "price": {"value": str(prix), "currency": "EUR"},
            "shippingOptions": [{"shippingCost": {"value": port, "currency": "EUR"}}]}


class Calcul(unittest.TestCase):
    def test_direct_a_la_main(self):
        r = R.calcul(CFG, 40, 0.3, 0.12, 120, "FR", "eBay", "direct", 5.0)
        self.assertAlmostEqual(r["achat"], 10)          # (40+6+4)/5
        self.assertAlmostEqual(r["port"], 56.46)
        self.assertAlmostEqual(r["douane"], 5)          # 3 + 2
        self.assertAlmostEqual(r["tva"], 20)
        self.assertAlmostEqual(r["frais"], 120 * 0.1815 + 0.40)
        self.assertAlmostEqual(r["net"], 100 - 10 - 56.46 - 5 - 22.18 - 6)

    def test_droit_normal_au_dessus_de_150(self):
        self.assertAlmostEqual(R.calcul(CFG, 40, 0.3, 0.12, 180, "FR", "eBay", "direct", 5)["douane"], 5)
        self.assertAlmostEqual(R.calcul(CFG, 40, 0.3, 0.12, 240, "FR", "eBay", "direct", 5)["douane"], 24)

    def test_lot(self):
        r = R.calcul(CFG, 40, 0.3, 0.12, 60, "FR", "Leboncoin", "lot", 5.0)
        port = (259.5 + 4 * 42) * 1.4 / 5 / 10          # 3 kg
        self.assertAlmostEqual(r["port"], port)
        self.assertAlmostEqual(r["douane"], 0.12 * (10 + port) + 2)

    def test_franchise_tva(self):
        c = copy.deepcopy(CFG)
        c["lot"]["regime_tva"] = "franchise"
        self.assertEqual(R.calcul(c, 40, 0.3, 0.12, 60, "FR", "eBay", "lot", 5)["tva"], 0)

    def test_trop_lourd(self):
        self.assertIsNone(R.calcul(CFG, 40, 31, 0, 60, "FR", "eBay", "direct", 5))

    def test_prix_plancher(self):
        k = dict(pays="FR", plateforme="eBay", circuit="lot", taux=5)
        p = R.prix_plancher(CFG, 40, 0.3, 0.12, **k)
        ok = lambda v: R.rentable(CFG, R.calcul(CFG, 40, 0.3, 0.12, v, *(k[x] for x in ("pays", "plateforme", "circuit", "taux"))))
        self.assertTrue(ok(p))
        self.assertFalse(ok(p - 0.5))


class Filtres(unittest.TestCase):
    niche = CFG["niches"][1]

    def test_filtres(self):
        ok = {"productName": "Batik Sarong Premium", "sales": 50, "ratingStar": "4.9"}
        self.assertTrue(R.accepte(CFG, self.niche, ok))
        self.assertFalse(R.accepte(CFG, self.niche, {**ok, "productName": "Batik Gucci copy"}))
        self.assertFalse(R.accepte(CFG, self.niche, {**ok, "productName": "Sarong"}))
        self.assertFalse(R.accepte(CFG, self.niche, {**ok, "sales": 3}))
        self.assertFalse(R.accepte(CFG, self.niche, {**ok, "ratingStar": "3.9"}))
        self.assertTrue(R.accepte(CFG, self.niche, {"productName": "Batik"}))  # champs non fournis par l'API

    def test_mot_entier(self):
        self.assertFalse(R.mot_present("lv", "Silver batik"))

    def test_prix_variante_la_plus_chere(self):
        self.assertEqual(R.prix_shopee({"price": "5", "priceMin": "5", "priceMax": "80"}), 80)

    def test_quartile_avec_port(self):
        self.assertEqual(R.resume_marche([annonce(x, "5") for x in (10, 20, 30)], 3, 0)["prix"], 15)


class Bout(unittest.TestCase):
    def lancer(self, shopee, env=None):
        env = env or dict(SHOPEE_APP_ID="a", SHOPEE_SECRET="b", EBAY_CLIENT_ID="c", EBAY_CLIENT_SECRET="d")

        def http(url, data=None, headers=None, essais=3):
            if "ecb" in url:
                return b'<x><Cube currency="MYR" rate="4.8"/></x>'
            if "oauth2" in url:
                return b'{"access_token":"t"}'
            if "/item/" in url:
                return b'{"estimatedAvailabilities":[{"estimatedSoldQuantity":7}]}'
            if "item_summary" in url:
                return json.dumps({"total": 8, "itemSummaries": [annonce(95) for _ in range(8)]}).encode()
            return shopee(json.loads(data)["query"], data.decode(), headers)
        with tempfile.TemporaryDirectory() as d, mock.patch.object(R, "http", http), mock.patch.dict(os.environ, env, clear=True):
            code = R.scan(CFG, Path(d))
            return code, {f.name: f.read_text(encoding="utf-8") for f in Path(d).iterdir()}

    def test_repli_champs_signature_et_echappement(self):
        noeud = {"itemId": 1, "productName": "=Batik <script>x</script> | sarong", "price": "30", "productLink": "https://shopee.com.my/p"}

        def shopee(q, corps, h):
            ts = h["Authorization"].split("Timestamp=")[1].split(",")[0]
            self.assertTrue(h["Authorization"].endswith(hashlib.sha256(f"a{ts}{corps}b".encode()).hexdigest()))
            if "ratingStar" in q:
                return b'{"errors":[{"message":"Cannot query field sales"}]}'
            return json.dumps({"data": {"productOfferV2": {"nodes": [noeud]}}}).encode()
        code, f = self.lancer(shopee)
        self.assertEqual(code, 0)
        self.assertIn("&lt;script&gt;", f["rapport.html"])
        self.assertNotIn("<script>", f["rapport.html"] + f["rapport.md"])
        self.assertIn("'=Batik", f["produits.csv"])

    def test_panne_totale_signalee(self):
        code, f = self.lancer(lambda *a: b'{"errors":[{"message":"Invalid Signature"}]}')
        self.assertEqual(code, 1)
        self.assertIn("Invalid Signature", f["rapport.md"])

    def test_telegram(self):
        envois = []
        produit = {"nom": "x" * 90, "lien": "https://s", "prix_myr": 10, "recherche": "x",
                   "option": R.calcul(CFG, 10, 0.1, 0, 90, "FR", "eBay", "lot", 5)}
        with mock.patch.dict(os.environ, {"TELEGRAM_BOT_TOKEN": "SECRET", "TELEGRAM_CHAT_ID": "1"}):
            with mock.patch.object(R, "http", lambda u, d, h: envois.append(json.loads(d)["text"])):
                self.assertIsNone(R.telegram(CFG, [produit] * 20, [], 50))
            with mock.patch.object(R, "http", side_effect=RuntimeError("botSECRET refusé")):
                self.assertNotIn("SECRET", R.telegram(CFG, [], [], 0))
        self.assertGreater(len(envois), 1)
        self.assertTrue(all(len(t) <= 4096 for t in envois))

    def test_sans_cles(self):
        code, f = self.lancer(None, {"X": "1"})
        self.assertEqual(code, 0)
        self.assertIn("absentes", f["rapport.md"])


if __name__ == "__main__":
    unittest.main()
