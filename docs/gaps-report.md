# Seed data — gaps and conflicts (29 Nov 2026)

All 24 rows are loaded with `verified = false`. Nothing below was guessed: missing values are `null` and show as
"Not confirmed". This is the input for the verification workflow (developer page + one independent source per row,
then you approve `verified = true`). **The verification research pass itself has not been done yet.**

## Conflicting or doubtful dates — check first

| Project | Issue |
|---|---|
| TRX Residences A & B | CTBUH lists completion 2024; a 2026 listing says "scheduled 2025". Seeded as 2024. |
| Core Residence @ TRX | Expected Q2 2024 (2023 article). Actual completion not confirmed; seeded `under_construction`, so the map shows it delivered from 2024. |
| Lucentia Residences | 2021 was the *target*; actual completion year not confirmed. |
| 8 Conlay Tower A | CTBUH says 2027, but OpenStreetMap tags the site "8 Conlay (On Hold)". Possible stall — check before publishing. |
| One Sultan Ismail | "Completion by December" in a March 2026 article — year not stated. Seeded as TBA. |
| Skylon Residences | 2025 from a single listing only. |
| SWNK Houze | 2026 from the PropertyGuru launch list only; stage unknown. |
| Imperial Residences | 2028 from EdgeProp record only; stage unknown, so the map shows it as Announced until 2028. |
| Armani Hallson KLCC | No date found; OSM tags the site "U/C" (under construction) — unconfirmed. |
| Pavilion Damansara Heights | Floors "about 57"; units 568–581 per tower (Windsor/Regent) and 165–166 (Crown): left `null`, ranges in notes. |
| Lucentia | Two towers (47 and 35 fl) stored as one row with 47 fl; units 666–700 left `null`. |

No seed row has an **original (launch-material) completion date**, so no delay can be measured yet; the red
"!" flag will appear once a launch date is entered or the completion date is changed in admin (the first recorded
date becomes the baseline).

## Locations

Geocoded with OpenStreetMap Nominatim (sources recorded per row). Precision:
- **building** — OSM building outline used as footprint: Lucentia, SWNK Houze.
- **site** — OSM feature named after the project; a 36 m square is drawn at its centre. Where several towers share one
  site (TRX A/B, Pavilion DH Windsor/Regent/Crown + Imperial), squares are spread 45 m apart: **tower positions on the
  site are approximate**.
- **area** — only the street/district was found: Imperial Residences, BBCC Signature Tower, Astoria Ceylon (Jalan Ceylon),
  One Sultan Ismail (Jalan Sultan Ismail), Beverly Group TRX (TRX station).
- **not found** — not drawn on the map, listed with "no location": Fairmont KL Tower 1, Embassy Garden Aurum and
  Brion towers, SO/ Sofitel Residences.

Overpass (for footprints by area) was not reachable during the build; footprints come from Nominatim only.

## Sources to fix

Some seed sources only named an article, so the stored URL is the publisher's home page with "(exact URL to find)":
NST 2020 TRX Tower B, The Star 2023-03-27 Core tops out, Construction Plus Asia, EdgeProp SG TA Global (24 Jul 2026),
EdgeProp "top million-ringgit transactions 2025". The PropertyGuru listing URL for Skylon (501410352) was built from
the ID and may need the full slug.

## Missing fields per row
| Project | Missing | Location |
|---|---|---|
| TRX Residences — Tower A | height, tenure, launch date, price/psf | site (square) |
| TRX Residences — Tower B | height, tenure, launch date, price/psf | site (square) |
| Core Residence @ TRX | tenure, launch date, price/psf | site (square) |
| Pavilion Damansara Heights — Windsor | height, units, tenure, launch date | site (square) |
| Pavilion Damansara Heights — Regent | height, units, tenure, launch date | site (square) |
| Pavilion Damansara Heights — Crown | height, units, tenure, launch date | site (square) |
| Imperial Residences @ Pavilion Damansara Heights | floors, height, tenure, stage, launch date, price/psf | area (square) |
| Lucentia Residences @ BBCC | height, units, launch date | building (osm) |
| SWNK Houze @ BBCC | floors, height, units, stage, launch date, price/psf | building (osm) |
| BBCC Signature Tower | height, units, tenure, completion, launch date, price/psf | area (square) |
| Skylon Residences | developer, floors, height, units, stage, launch date, price/psf | site (square) |
| Astoria Ceylon | developer, floors, height, units, stage, launch date | area (square) |
| CloutHaus Residences KLCC | tenure, stage, completion, launch date, price/psf | site (square) |
| Armani Hallson KLCC | floors, height, units, tenure, stage, completion, launch date, price/psf | site (square) |
| 8 Conlay — Tower A | developer, units, tenure, stage, launch date, price/psf | site (square) |
| Fairmont Kuala Lumpur — Tower 1 | developer, units, tenure, stage, launch date, price/psf, location | not found |
| Embassy Garden — Aurum Tower | floors, height, units, tenure, launch date, price/psf, location | not found |
| Embassy Garden — Brion Tower | floors, height, units, tenure, launch date, price/psf, location | not found |
| One Sultan Ismail | height, units, tenure, stage, completion, launch date, price/psf | area (square) |
| Beverly Group serviced apartments @ TRX | floors, height, units, completion, launch date, price/psf | area (square) |
| MAIA Mont'Kiara | floors, height, units, tenure, stage, completion, launch date, price/psf | site (square) |
| Jewel by Oxley KLCC | units, tenure, stage, launch date, price/psf | site (square) |
| SO/ Sofitel Residences | developer, units, tenure, stage, launch date, price/psf, location | not found |
| Four Seasons Place KL | developer, units, tenure, launch date, price/psf | site (square) |
