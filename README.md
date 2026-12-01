# IP Lookup + BulletMail

A standalone, ad-free tool site with two pages — no build step, no server code, no trackers. The home page is a "what's my IP" lookup; `/bulletmail` is the BulletMail email generator & checker (see `BULLETMAIL-REPORT.md`).

**What it shows**

- Big anonymity score at the top (whoer-style percentage) with every deduction listed
- Public IP (tap to copy), flag + country/city/region banner, IPv4/IPv6
- IP & connection: hostname (when the service provides it), ISP, organisation, ASN, domain, continent
- Location: capital, postal code, calling code, currency, coordinates, and a map drawn on the page from static OpenStreetMap tiles (no map library), plus an "Open in OpenStreetMap" link
- Time & timezone: IP timezone vs device timezone, live local time at the IP's location and on the device, clear amber mismatch warning
- Privacy checks: timezone match, WebRTC leak, language-vs-IP-country — each as an OK / Warning row feeding the score. DNS is honestly marked "not checkable from a web page" rather than faked.
- System & browser: parsed browser/OS/device, languages, screen, viewport, colour depth, platform, CPU cores, device memory, touch, cookies, Do Not Track, full User Agent
- Every detail value copies with a tap; there's also Copy-all and Refresh
- Day/night toggle (dark default, remembered)

**How it works**

Everything runs in the visitor's browser. Data comes from ipwho.is (primary) with ipapi.co as fallback; if both fail, the page degrades gracefully and still shows system details. All values are written with `textContent` — no injection surface. The only external calls are the two IP APIs, flagcdn flag images, OpenStreetMap tiles and one Google Fonts stylesheet. No ads, no analytics, no marketing scripts, nothing stored server-side.

Scoring (rough guide, labelled as such on the page): start at 100, −30 timezone mismatch, −25 WebRTC leak, −15 language/country mismatch, −20 lookup failed.

**Deploy to Vercel**

1. Push this folder to its own GitHub repo.
2. In Vercel: New Project → import the repo → Framework Preset: **Other** → no build command, output directory = project root → Deploy.
3. `vercel.json` already provides clean URLs and the security headers (nosniff, frame deny, referrer policy, permissions policy, and a CSP limited to the services above).

Or with the CLI: `vercel deploy` from this folder.

**Files**

| File | Purpose |
|---|---|
| `index.html` | The page |
| `style.css` | Astryx-spirit flat design, dark/light themes |
| `app.js` | Lookup, WebRTC check, scoring, clocks, tile map, copy |
| `vercel.json` | Clean URLs + security headers |
