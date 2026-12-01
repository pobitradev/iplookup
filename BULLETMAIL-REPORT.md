# Build Report — BulletMail tool on the IP Lookup site

Built 2026-12-01 in `~/workspace/iplookup-site/`. A second tool page on the same static site, same design system (flat Astryx neutrals, Figtree, day/night dark-default persisted under the shared `iplookup-theme` key), no build step, no ads/trackers. Both pages now carry a two-tab tool nav ("IP Lookup" / "BulletMail") under the top bar, linked both ways.

## Files

| File | Change | Bytes |
|---|---|---|
| `bulletmail.html` | NEW — the BulletMail page (generator card + checker card) | 5,190 |
| `bulletmail.js` | NEW — generator port + web checker | 20,708 |
| `style.css` | tool nav + BulletMail styles appended (existing rules untouched) | 13,509 (was 9,708) |
| `index.html` | tool nav added under the top bar (nothing else changed) | 8,324 (was 8,128) |
| `vercel.json` | CSP extended (see below) | — |
| `README.md` | intro now describes both tools | — |

## Email Generator — fidelity

A line-by-line port of the desktop engine (`~/workspace/bulletmail-combined-src/engine.py`, the `byname_*` functions), not a re-imagining:

- `parse_name_parts` — one name box, whitespace split, words with no usable letters dropped; 1 word → first only, 2 → first+last, 3+ → first / space-joined middle / last.
- `_part_variant_pairs` — full, minus-1, minus-2 (never below 3 chars), initial, deduped by text; the multi-word-middle rule (combined initials, plus the variants of the single long word when there is exactly one) is ported as-is.
- Assemblies in the engine's priority order (first+last, last+first, first+middle+last, first+middle, middle+last, first only, last only); the v4.10 join patterns (at most one separator) in exact order, then the v4.11 two-separator block for 3-part assemblies (9 patterns, dotted pair first), then number-suffix blocks in the engine's suffix order (`1 2 3 5 7 9 11 12 21 22 99 100 123 007`), with the ≤2-separator-chars hard rule enforced in the generator, exactly as `_byname_all_locals` does.
- Candidates iterate locals-outer / domains-inner and cap at `BYNAME_MAX = 5000`, with `total` counting everything — the desktop cap behaviour, including "core patterns first, number variants trimmed first".

**Verification (run against the real Python engine):** "David J. Tubbs" → 424 core locals, 6,360 with suffixes, generate caps at 5,000 with `total = 6360, capped = true`; "Madonna" → 4 / 60; messy input `"  dAVID   j.   TUBBS "` → same 424; multi-word middle "J. Kevin" → `jk, kevin, kevi, kev, k`. Strongest check: for "John Kevin Smith" the JS port's full ordered list of 14,745 locals is **item-for-item identical** to the Python engine's output.

UI: name input; provider chips for the engine's four provider domains (Gmail / Yahoo / Outlook / Hotmail) plus a custom-domain field validated with the app's own regex (`^[a-z0-9.\-]+\.[a-z]{2,}$`); live candidate-count line mirroring the desktop app's wording (including the capped message); Generate → results list renders the first 500 for performance while **Copy All and Download .txt always carry the full generated set** (up to the 5,000 cap).

**One spec point interpreted:** the desktop app's By-Name tab starts with "Auto (All)" — all four providers selected. This task's spec said "gmail.com default + common domains", so the web page starts with **Gmail only** selected; the other three providers are one tap away and the count/total logic is unchanged. Flagged here rather than silently diverging.

## Email Checker — web-honest subset only

Per email (single or bulk paste, one per line, deduped, capped at 200 per run with the trim stated on the page):

- **Format** — the engine's own syntax regex (`_EMAIL_RE` from `validate_email`).
- **MX** — real MX records via DNS-over-HTTPS JSON (Cloudflare `cloudflare-dns.com/dns-query`, Google `dns.google/resolve` as fallback), cached per domain, 6 concurrent workers (the app's batch size). Chips: "MX found" (hosts in the tooltip) / "No MX" / "MX check failed" (the lookup failing is reported as no-conclusion, never dressed up as a result). No Gmail special case is needed on the web — DoH returns gmail.com's real MX, the same hosts the desktop app hardcodes.
- **Disposable** — the exact bundled list ProxyPulse uses (`api/_disposable.js`, 126 domains), labelled as a signal, not a verdict, matching that file's own framing.
- **Gravatar** — presence probed the modern way: SHA-256 of the trimmed lower-cased address (Gravatar accepts SHA-256 hashes; `crypto.subtle` computes it natively, so no MD5 code is bundled), loaded as `gravatar.com/avatar/<hash>?d=404` — a load error means no Gravatar, so no chip is shown; presence shows a "Gravatar ✓" chip.

**Nothing is labelled Valid/Invalid/Risky** — those words are reserved for the SMTP verdict this page cannot produce. The honesty line at the top of the checker card reads, verbatim:

> "A web page can't run the final mailbox (SMTP) check — browsers can't open that connection, so no page can honestly say an address is Valid or Invalid. For the full SMTP verdict, use the BulletMail desktop or Android app. What this page checks is real: address format, the domain's MX records, disposable domains, and Gravatar."

## Security

- `grep innerHTML bulletmail.js` → 0 uses; every user-supplied value (names, emails, custom domain) reaches the DOM via `textContent` / `createElement` only.
- CSP in `vercel.json` extended only where the new tool truly calls out: `connect-src` gains `https://cloudflare-dns.com` and `https://dns.google` (DoH), `img-src` gains `https://*.gravatar.com` (avatar probe). Scripts and styles remain `'self'` + Google Fonts; everything else unchanged.
- External calls from the new page: the two DoH resolvers and Gravatar only. No trackers, no analytics.

## Live verification

Pushed to `pobitradev/iplookup` main (commit `b18c075`); Vercel auto-deployed. Verified with curl on 2026-12-01:

- `https://iplookup-five.vercel.app/bulletmail` → HTTP 200, **5,190 bytes — byte-identical to the local `bulletmail.html`**; contains the BulletMail brand, both tool cards, the tool nav, and the SMTP honesty line. (`/bulletmail.html` 308-redirects to `/bulletmail` under cleanUrls, as designed — the nav links use the `.html` form and land correctly.)
- `https://iplookup-five.vercel.app/bulletmail.js` → **20,708 bytes, byte-identical**, contains the generator port (`BYNAME_MAX = 5000`).
- `https://iplookup-five.vercel.app/` → HTTP 200, **8,324 bytes, byte-identical** to the updated local `index.html` — IP Lookup page unchanged apart from the added nav (title and all sections intact, BulletMail tab present).
- Live CSP header confirmed: `connect-src` includes `cloudflare-dns.com` + `dns.google`, `img-src` includes `*.gravatar.com`, scripts/styles still `'self'` + Google Fonts.
- Local pre-push checks: `node --check bulletmail.js` OK, `vercel.json` parses, `grep innerHTML bulletmail.js` → 0, generator fidelity suite passed (see above).

## Caveats

- Not browser-tested in this sandbox; first live open should confirm the checker chips on a real phone (DoH + Gravatar probe) and the download on mobile Chrome.
- MX-over-DoH reflects public DNS; a domain with no MX but an A record (implicit MX fallback in SMTP) is reported as "No MX" — the fact as published, not a delivery verdict.
