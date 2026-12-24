# Détecteur de produits Shopee à revendre

Lit les produits Shopee Malaisie de `config.json`, relève les prix eBay (France, Allemagne, Italie,
Espagne), retire transport, douane, TVA, commissions et retours, et ne garde que les produits à au moins 40 % de marge.
Python 3, aucune dépendance.

## Utilisation

```bash
python3 revente.py calc --poids 0.3 --vente 95                 # prix maximum à payer sur Shopee
python3 revente.py calc --prix-myr 40 --poids 0.3 --vente 95   # bénéfice et marge
python3 revente.py calc --origine chine --prix 69 --poids 0.7 --vente 80 --lot 5   # 1688, Taobao, Pinduoduo, en CNY
python3 revente.py scan                                        # analyse produits.csv -> sortie/rapport.html
```

Si les variables `SHOPEE_APP_ID`, `SHOPEE_SECRET`, `EBAY_CLIENT_ID` et `EBAY_CLIENT_SECRET` existent, `scan` interroge
aussi les API officielles. Ne jamais écrire de clé dans ce dépôt public.

## Calcul

- **Marge** = bénéfice net ÷ total des coûts. Pour raisonner sur le prix de vente HT : `"base_marge": "vente"`, plus strict.
- **Direct** : un colis par acheteur. TVA du pays, 3 € de droit + 2 € de traitement jusqu'à 150 €, droit normal au-delà.
- **Lot** : 10 unités importées ensemble, puis vendues sur place. Droit normal, dédouanement et livraison locale.
- Le prix de vente retenu est le premier quartile des annonces eBay neuves : bas du marché, mais prix **demandés**, pas conclus.
- Le prix Shopee retenu est celui de la variante la plus chère.
- Amazon n'offre pas ici d'accès automatique aux prix : l'outil donne le prix minimum et un lien de recherche.

## À confirmer dans config.json

Hypothèses de départ, non vérifiées sur les barèmes officiels : tarifs de transport, commissions,
poids et droits par niche, frais de dédouanement, réserve retours, taux de change de secours.

## Règles à respecter

- eBay et Amazon interdisent d'acheter chez un autre détaillant qui expédie directement au client : recevoir la marchandise d'abord.
- Leboncoin Pro vise les professionnels établis en France : la plateforme est exclue des calculs.
- Stock importé en France par une société hors UE : numéro EORI, TVA française et, en général, représentant fiscal. Coût non compté.
- Produits de marque achetés hors Espace économique européen : pas de revente dans l'UE sans accord du titulaire.
- Le régime TVA `reel` suppose une TVA collectée et récupérable ; `franchise` compte la TVA d'import comme un coût.
- Pas de contrefaçons. Vérifier les normes du produit (CE, cosmétiques, espèces protégées) avant l'achat.
