# Build Report — IP Lookup site

Built 2026-12-01 in `~/workspace/iplookup-site/`. Static single-page site, **no build step** — Vercel serves the files as-is. Not pushed or deployed (parent handles repo + Vercel).

## Files & weight

| File | Bytes |
|---|---|
| index.html | 8,128 |
| style.css | 9,708 |
| app.js | 19,107 |
| vercel.json | 675 |
| **Total served payload** | **37,618 B (~36.7 KB)** |

README.md and this report are repo docs, not served page weight. External at runtime (not counted): Figtree font (one Google Fonts stylesheet, 3 weights), flag image from flagcdn, 9 OSM tiles for the map (lazy-loaded), and the IP API JSON.

## Verification

- `node --check app.js` → syntax OK.
- `vercel.json` → valid JSON (python json.load).
- `grep innerHTML app.js` → 0 uses; every dynamic value is written via `textContent`, map tiles via `createElement`/`setAttribute`.
- Not browser-tested in this sandbox (no live browser available to the builder) — first live open should confirm the map tile alignment and WebRTC behaviour on a real phone.

## Feature checklist

- [x] Whoer-style big % anonymity score at the TOP, deductions listed under it, "rough guide" label
- [x] Hero: flagcdn flag (never emoji) + country/city/region, exit IP very large, tap-to-copy, IPv4/IPv6 chip
- [x] IP data: hostname (shown honestly as "Not provided by the lookup service" — neither API returns one), ISP, organisation, ASN, domain, continent
- [x] Location: capital, postal code, calling code, currency, coordinates
- [x] Map ON the page: 3×3 static OSM tile composition at z=12, CSS pin centred on the point, lazy-loaded, attribution overlay, "Open in OpenStreetMap" link; no Leaflet or map library
- [x] Time: IP timezone vs device timezone, LIVE local-time clock at the IP location + device clock, amber MISMATCH verdict
- [x] Privacy checks section: timezone match, WebRTC leak (srflx vs reported IP; honest wording when nothing is exposed), language-region vs IP country — OK/Warning pills feeding the score
- [x] DNS row: honestly "Not checkable from a web page", N/A pill, no deduction, nothing faked
- [x] System: full UA + parsed browser/OS/device, language(s), screen, viewport (updates on resize), colour depth, platform (userAgentData-aware), CPU cores, device memory, touch, cookies, Do Not Track
- [x] Per-row tap-to-copy on every detail value (+ UA block), with ⧉ affordance and "Copied" toast; Copy-all-details and Refresh buttons
- [x] Day/night toggle, dark default, persisted in localStorage; pre-paint theme set by the deferred script + dark default attribute
- [x] Design: flat Astryx neutrals (#1B1B1B/#262626 dark, #F1F1F1/white light), one blue accent, premium finish from CSS alone (gradient score hero, layered shadows, rounded cards) — light in bytes
- [x] Security headers in vercel.json: nosniff, X-Frame-Options DENY, referrer policy, permissions policy, plus a strict CSP (scripts/styles self + fonts, images self/flagcdn/OSM tiles, connect only to the two IP APIs)
- [x] NO ads, NO trackers, NO third-party marketing scripts

## Caveats

- **Hostname/reverse DNS** cannot be obtained from ipwho.is or ipapi.co (neither returns it), and a DNS-over-HTTPS PTR lookup was deliberately NOT added — it would be an extra third-party call beyond the approved list. The row says so honestly.
- **WebRTC check** needs a public STUN server (uses Google's public STUN, standard for this test — it's a WebRTC protocol call, not a data API); browsers with WebRTC disabled report N/A rather than a pass.
- **Language check** only fires when the browser language carries a region (e.g. en-GB); region-less languages show N/A instead of guessing.
- Score deductions: −30 timezone mismatch, −25 WebRTC leak, −15 language/country mismatch, −20 lookup failed — all listed on the page itself.
