# Détecteur de produits Shopee à revendre

Chaque jour : lit les produits Shopee Malaisie de `config.json`, relève les prix eBay (France, Allemagne, Italie,
Espagne), retire transport, douane, TVA, commissions et retours, et ne garde que les produits à au moins 40 % de marge.
Python 3, aucune dépendance.

## Mise en route

1. **Shopee** : s'inscrire sur affiliate.shopee.com.my, demander l'accès « Open API », récupérer AppID et Secret.
2. **eBay** : créer une application sur developer.ebay.com, récupérer Client ID et Client Secret (production).
   L'usage des Buy API en production est soumis à l'accord d'eBay.
3. **Telegram** : créer un bot avec @BotFather, lui écrire un message, récupérer le jeton et l'identifiant de conversation.
4. GitHub → Settings → Secrets and variables → Actions. Secrets : `SHOPEE_APP_ID`, `SHOPEE_SECRET`, `EBAY_CLIENT_ID`,
   `EBAY_CLIENT_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`. Variable : `REVENTE_ACTIF` = `true`.
5. Le planning (08:17 à Kuala Lumpur) ne tourne que depuis la branche par défaut.

Le dépôt est public : ne jamais y écrire de clé, et ne pas y committer une liste de produits confidentielle.

## Sans aucune clé

```bash
python3 revente.py calc --prix-myr 40 --poids 0.3 --vente 95   # prix minimum et bénéfice
python3 revente.py scan                                        # analyse produits.csv -> sortie/rapport.html
```

`produits.csv` : nom, lien, prix en RM, poids en kg, droit de douane (0.12 = 12 %), prix de revente en EUR, pays (FR, DE, IT, ES).

## Calcul

- **Marge** = bénéfice net ÷ total des coûts. Pour raisonner sur le prix de vente HT : `"base_marge": "vente"`, plus strict.
- **Direct** : un colis par acheteur. TVA du pays, 3 € de droit + 2 € de traitement jusqu'à 150 €, droit normal au-delà.
- **Lot** : 10 unités importées ensemble, puis vendues sur place. Droit normal, dédouanement et livraison locale.
- Le prix de vente retenu est le premier quartile des annonces eBay neuves : bas du marché, mais prix **demandés**, pas conclus.
- Le prix Shopee retenu est celui de la variante la plus chère.
- Amazon et Leboncoin n'offrent pas ici d'accès automatique aux prix : l'outil donne le prix minimum et un lien de recherche.

## À confirmer dans config.json

Hypothèses de départ, non vérifiées sur les barèmes officiels : tarifs de transport, commissions (surtout Leboncoin),
poids et droits par niche, frais de dédouanement, réserve retours, taux de change de secours.

## Règles à respecter

- eBay et Amazon interdisent d'acheter chez un autre détaillant qui expédie directement au client : recevoir la marchandise d'abord.
- Leboncoin Pro vise les professionnels établis en France.
- Le régime TVA `reel` suppose une TVA collectée et récupérable ; `franchise` compte la TVA d'import comme un coût.
- Pas de contrefaçons. Vérifier les normes du produit (CE, cosmétiques, espèces protégées) avant l'achat.
