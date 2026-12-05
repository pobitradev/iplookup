'use strict';
/* BulletMail — the generator is a faithful port of the BulletTool desktop
   engine (engine.py, the v6.0 byname_* system, synced in v1.1); the checker is limited to
   what a web page can honestly test. External calls: DNS-over-HTTPS
   (Cloudflare, Google fallback) and a Gravatar avatar probe. A web page
   cannot run the desktop app's SMTP mailbox probe — nothing here claims
   a Valid/Invalid verdict. No ads, no trackers. */

const $ = (id) => document.getElementById(id);

/* ---------- theme (shared with the IP Lookup page) ---------- */
function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  $('btn-theme').textContent = t === 'dark' ? '☀ Day' : '☾ Night';
  try { localStorage.setItem('iplookup-theme', t); } catch (e) { /* private mode */ }
}
(function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem('iplookup-theme'); } catch (e) { /* ignore */ }
  applyTheme(saved === 'light' ? 'light' : 'dark');
})();
$('btn-theme').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme');
  applyTheme(cur === 'dark' ? 'light' : 'dark');
});

/* ---------- toast + clipboard ---------- */
let toastTimer = null;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch (e) {
    toast('Copy failed — your browser blocked it');
  }
}

/* ==================================================================
   Email Generator — faithful port of the BulletTool desktop
   engine (engine.py, the v6.0 byname_* system, synced in
   BulletTool v1.1): name-part variants (full / initial /
   minus-1 / minus-2), priority-ordered assemblies, joins of
   "." or nothing ONLY (Gmail usernames allow letters,
   numbers and dots — no hyphen, no underscore), the Gmail
   gate on every candidate (6–30 chars, at most two dots, no
   leading / trailing / doubled dots), number suffixes
   interleaved after each core local, and results grouped
   into the two format sections — "firstname.lastname"
   (dotted) first, then "firstnamelastname" (bare).
   ================================================================== */
const BYNAME_NUMBER_SUFFIXES = [
  '1', '2', '3', '5', '7', '9', '11', '12', '21', '22',
  '99', '100', '123', '007',
];
const BYNAME_MAX = 5000;
const BYNAME_MIN_LOCAL = 6;
const BYNAME_MAX_LOCAL = 30;
const BYNAME_SECTION_ORDER = ['dot', 'none'];
const BYNAME_SECTION_TITLES = {
  dot: 'firstname.lastname',
  none: 'firstnamelastname',
};
/* kind -> [full, minus-1, minus-2, initial] format-label tokens */
const KIND_TOKENS = {
  first: ['first', 'first-1', 'first-2', 'f'],
  middle: ['middle', 'middle-1', 'middle-2', 'm'],
  last: ['last', 'last-1', 'last-2', 'l'],
};
const PROVIDER_DOMAINS = [
  ['gmail', 'gmail.com'],
  ['yahoo', 'yahoo.com'],
  ['outlook', 'outlook.com'],
  ['hotmail', 'hotmail.com'],
];

/* engine.sanitize_part: lower-case, keep only a-z / 0-9 */
function sanitizePart(name) {
  return (name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/* engine.parse_name_parts: split ONE typed name into [first, middle, last] */
function parseNameParts(fullName) {
  const words = (fullName || '').split(/\s+/).filter((w) => sanitizePart(w));
  if (!words.length) return ['', '', ''];
  if (words.length === 1) return [words[0], '', ''];
  if (words.length === 2) return [words[0], '', words[1]];
  return [words[0], words.slice(1, -1).join(' '), words[words.length - 1]];
}

/* engine._part_variant_pairs: [(text, label-token)] for one name part —
   full, minus-1, minus-2 (never below 3 chars), initial; deduped by text.
   A multi-word middle contributes its combined initials, plus the
   variants of its single long word when there is exactly one. */
function partVariantPairs(part, kind) {
  const tokens = KIND_TOKENS[kind];
  if (kind === 'middle') {
    const words = (part || '').split(/\s+/).map(sanitizePart).filter(Boolean);
    if (words.length > 1) {
      let pairs = [[words.map((w) => w[0]).join(''), tokens[3]]];
      const longWords = words.filter((w) => w.length > 1);
      if (longWords.length === 1) {
        pairs = pairs.concat(partVariantPairs(longWords[0], kind));
      }
      const seen = new Set();
      return pairs.filter(([text]) => !seen.has(text) && seen.add(text));
    }
  }
  const word = sanitizePart(part);
  if (!word) return [];
  const pairs = [[word, tokens[0]]];
  if (word.length - 1 >= 3) pairs.push([word.slice(0, -1), tokens[1]]);
  if (word.length - 2 >= 3) pairs.push([word.slice(0, -2), tokens[2]]);
  pairs.push([word[0], tokens[3]]);
  const seen = new Set();
  return pairs.filter(([text]) => !seen.has(text) && seen.add(text));
}

/* engine._byname_join_patterns (v6.0): joins for an assembly with
   `gaps` gaps, at most ONE separator — the dot in each gap position
   in turn, then the bare join. "." and "" are the only joins left. */
function joinPatterns(gaps) {
  if (gaps <= 0) return [[]];
  const patterns = [];
  for (let gap = 0; gap < gaps; gap++) {
    const pattern = Array(gaps).fill('');
    pattern[gap] = '.';
    patterns.push(pattern);
  }
  patterns.push(Array(gaps).fill(''));
  return patterns;
}

/* engine._byname_two_sep_patterns (v6.0): 3-part assemblies only —
   the single two-dot join is all that remains. */
function twoSepPatterns(gaps) {
  return gaps === 2 ? [['.', '.']] : [];
}

/* itertools.product equivalent (rightmost pool varies fastest) */
function product(pools) {
  let out = [[]];
  for (const pool of pools) {
    const next = [];
    for (const prefix of out) {
      for (const item of pool) next.push([...prefix, item]);
    }
    out = next;
  }
  return out;
}

/* engine._byname_gmail_ok: the gate every candidate passes —
   6–30 chars, letters/digits/dots only, a dot never first, last
   or doubled, at most two dots. */
const GMAIL_LOCAL_RE = /^[a-z0-9]+(\.[a-z0-9]+)*$/;
function gmailOk(local) {
  return local.length >= BYNAME_MIN_LOCAL
    && local.length <= BYNAME_MAX_LOCAL
    && (local.match(/\./g) || []).length <= 2
    && GMAIL_LOCAL_RE.test(local);
}

/* engine._byname_local_entries: priority-ordered, deduped
   {local, label, section} entries — the no/one-dot list first,
   then the two-dot block for the 3-part assembly. */
function bynameLocalEntries(first, middle, last) {
  const f = partVariantPairs(first, 'first');
  const m = partVariantPairs(middle, 'middle');
  const l = partVariantPairs(last, 'last');
  const assemblies = [];
  if (f.length && l.length) { assemblies.push([f, l]); assemblies.push([l, f]); }
  if (f.length && m.length && l.length) assemblies.push([f, m, l]);
  if (f.length && m.length) assemblies.push([f, m]);
  if (m.length && l.length) assemblies.push([m, l]);
  if (f.length) assemblies.push([f]);
  if (l.length) assemblies.push([l]);
  const out = [];
  const seen = new Set();
  function emit(assembly, patterns) {
    for (const combo of product(assembly)) {
      for (const joins of patterns) {
        let local = combo[0][0];
        let label = combo[0][1];
        for (let i = 1; i < combo.length; i++) {
          local += joins[i - 1] + combo[i][0];
          label += joins[i - 1] + combo[i][1];
        }
        if (!seen.has(local)) {
          seen.add(local);
          out.push({ local, label, section: joins.includes('.') ? 'dot' : 'none' });
        }
      }
    }
  }
  for (const assembly of assemblies) {
    emit(assembly, joinPatterns(assembly.length - 1));
  }
  for (const assembly of assemblies) {
    if (assembly.length !== 3) continue;
    emit(assembly, twoSepPatterns(2));
  }
  return out;
}

/* engine._byname_all_locals: each core local followed IMMEDIATELY
   by its own number-suffix variants (suffix interleave), every
   entry through the Gmail gate, deduped. */
function bynameAllLocals(first, middle, last) {
  const entries = bynameLocalEntries(first, middle, last);
  const out = [];
  const seen = new Set();
  for (const entry of entries) {
    const variants = [entry];
    for (const suffix of BYNAME_NUMBER_SUFFIXES) {
      variants.push({ local: entry.local + suffix, label: entry.label + '+' + suffix, section: entry.section });
    }
    for (const variant of variants) {
      if (seen.has(variant.local)) continue;
      seen.add(variant.local);
      if (!gmailOk(variant.local)) continue;
      out.push(variant);
    }
  }
  return out;
}

/* engine.byname_sections: records grouped by format section —
   sections in BYNAME_SECTION_ORDER (dotted first), empty ones
   omitted; total counts everything before the BYNAME_MAX cap. */
function bynameGenerate(first, middle, last, domains) {
  const locals = bynameAllLocals(first, middle, last);
  const total = locals.length * domains.length;
  const sections = [];
  let made = 0;
  for (const key of BYNAME_SECTION_ORDER) {
    const emails = [];
    for (const entry of locals) {
      if (entry.section !== key) continue;
      for (const domain of domains) {
        if (made >= BYNAME_MAX) break;
        emails.push(entry.local + '@' + domain);
        made++;
      }
      if (made >= BYNAME_MAX) break;
    }
    if (emails.length) {
      sections.push({ key, title: BYNAME_SECTION_TITLES[key], emails });
    }
    if (made >= BYNAME_MAX) break;
  }
  const emails = sections.flatMap((s) => s.emails);
  return { sections, emails, total, capped: total > BYNAME_MAX };
}

/* ---------- generator UI ---------- */
const genState = { emails: [], sections: [] };
const RENDER_CAP = 500;
const DOMAIN_RE = /^[a-z0-9.\-]+\.[a-z]{2,}$/;

function selectedDomains() {
  const domains = [];
  for (const [key, domain] of PROVIDER_DOMAINS) {
    const chip = $('dom-' + key);
    if (chip && chip.getAttribute('aria-pressed') === 'true') domains.push(domain);
  }
  const custom = $('gen-custom').value.trim().toLowerCase();
  if (custom && DOMAIN_RE.test(custom) && !domains.includes(custom)) {
    domains.push(custom);
  }
  return domains;
}

function customDomainInvalid() {
  const custom = $('gen-custom').value.trim().toLowerCase();
  return custom !== '' && !DOMAIN_RE.test(custom);
}

function updateCount() {
  const label = $('gen-count');
  const [first, middle, last] = parseNameParts($('gen-name').value);
  if (!sanitizePart(first) && !sanitizePart(last)) {
    label.textContent = 'Type the person\u2019s name \u2014 every permutation of it is generated below.';
    return;
  }
  if (customDomainInvalid()) {
    label.textContent = 'Custom domain doesn\u2019t look like a domain (e.g. company.com) \u2014 fix it or clear the field.';
    return;
  }
  const domains = selectedDomains();
  if (!domains.length) {
    label.textContent = 'No mailbox provider selected \u2014 tick at least one provider or add a custom domain.';
    return;
  }
  const total = bynameAllLocals(first, middle, last).length * domains.length;
  if (total > BYNAME_MAX) {
    label.textContent = total.toLocaleString('en-US') + ' candidates \u2014 capped at ' +
      BYNAME_MAX.toLocaleString('en-US') + ' per generation; every format section keeps its share.';
  } else {
    label.textContent = total.toLocaleString('en-US') + ' candidates from this name across ' +
      domains.length + ' domain(s) \u2014 press Generate.';
  }
}

function renderGenerated() {
  const list = $('gen-list');
  list.replaceChildren();
  const frag = document.createDocumentFragment();
  let shown = 0;
  genState.shown = [];
  for (const section of genState.sections) {
    const head = document.createElement('div');
    head.className = 'result-section';
    head.textContent = section.title + ' \u2014 ' + section.emails.length.toLocaleString('en-US') + ' addresses';
    frag.appendChild(head);
    for (const email of section.emails) {
      if (shown >= RENDER_CAP) break;
      const row = document.createElement('div');
      row.className = 'result-row';
      row.textContent = email;
      frag.appendChild(row);
      genState.shown.push(email);
      shown++;
    }
    if (shown >= RENDER_CAP) break;
  }
  list.appendChild(frag);
  $('gen-results').hidden = false;
  $('gen-summary').textContent = 'Generated ' + genState.emails.length.toLocaleString('en-US') + ' addresses';
  $('gen-more').textContent = genState.emails.length > RENDER_CAP
    ? 'Showing the first ' + RENDER_CAP + ' \u2014 Copy shown copies these ' + RENDER_CAP +
      '; Copy all and Download include all ' +
      genState.emails.length.toLocaleString('en-US') + '.'
    : '';
}

$('gen-btn').addEventListener('click', () => {
  const [first, middle, last] = parseNameParts($('gen-name').value);
  if (!sanitizePart(first) && !sanitizePart(last)) { toast('Enter a name'); return; }
  if (customDomainInvalid()) { toast('Custom domain doesn\u2019t look like a domain (e.g. company.com)'); return; }
  const domains = selectedDomains();
  if (!domains.length) { toast('Select at least one provider or add a custom domain'); return; }
  const { sections, emails, total, capped } = bynameGenerate(first, middle, last, domains);
  genState.sections = sections;
  genState.emails = emails;
  renderGenerated();
  if (capped) {
    toast('Generated the first ' + BYNAME_MAX.toLocaleString('en-US') + ' of ' + total.toLocaleString('en-US') + ' candidates');
  }
});

$('gen-copy-shown').addEventListener('click', () => {
  if (!genState.shown || !genState.shown.length) { toast('Generate some addresses first'); return; }
  copyText(genState.shown.join('\n'), 'Copied ' + genState.shown.length.toLocaleString('en-US') + ' shown addresses');
});

$('gen-copy').addEventListener('click', () => {
  if (!genState.emails.length) { toast('Generate some addresses first'); return; }
  copyText(genState.emails.join('\n'), 'Copied ' + genState.emails.length.toLocaleString('en-US') + ' addresses');
});

$('gen-download').addEventListener('click', () => {
  if (!genState.emails.length) { toast('Generate some addresses first'); return; }
  const blob = new Blob([genState.emails.join('\n') + '\n'], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'bulletmail-emails.txt';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});

for (const [key] of PROVIDER_DOMAINS) {
  $('dom-' + key).addEventListener('click', (ev) => {
    const chip = ev.currentTarget;
    chip.setAttribute('aria-pressed', chip.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    updateCount();
  });
}
$('gen-name').addEventListener('input', updateCount);
$('gen-custom').addEventListener('input', updateCount);
updateCount();

/* ==================================================================
   Email Checker — web-honest subset: format, MX (via DNS-over-HTTPS),
   disposable list, Gravatar presence. NOT an SMTP verdict.
   ================================================================== */
const EMAIL_RE = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
const CHECK_CAP = 200;

/* Disposable / throwaway domains — the same bundled list ProxyPulse
   uses (~126 best-known temp-mail providers). A signal, not a verdict. */
const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.co.za', '10minutemail.com', '10minutemail.net', '10minutemail.org',
  '20minutemail.com', 'anonymbox.com', 'anonymail.de', 'antispam.de', 'bobmail.info',
  'discard.email', 'discardmail.com', 'discardmail.de', 'disposableemailaddresses.com',
  'disposablemail.com', 'disposemail.com', 'dispostable.com', 'email-temp.com',
  'emailondeck.com', 'emailtemporaneo.com.br', 'etempmail.com', 'etempmail.net',
  'fake-mail.net', 'fakeinbox.com', 'fakeinbox.info', 'fakemail.net',
  'fakemailgenerator.com', 'getairmail.com', 'getairmail.org', 'getnada.com', 'grr.la',
  'guerrillamail.biz', 'guerrillamail.com', 'guerrillamail.de', 'guerrillamail.info',
  'guerrillamail.net', 'guerrillamail.org', 'guerrillamailblock.com',
  'incognitomail.com', 'incognitomail.net', 'incognitomail.org', 'jetable.com',
  'jetable.net', 'jetable.org', 'mail-temporaire.fr', 'mailblocks.com',
  'mailbucket.org', 'mailbox72.biz', 'mailbox80.biz', 'mailbox92.biz',
  'mailcatch.com', 'mailcuk.com', 'maildrop.cc', 'maildu.de', 'maileater.com',
  'mailexpire.com', 'mailforspam.com', 'mailfreeonline.com', 'mailguard.me',
  'mailhazard.com', 'mailhazard.us', 'mailhero.io', 'mailhub.pro', 'mailin8r.com',
  'mailinatar.com', 'mailinator.com', 'mailinator.net', 'mailinator.org',
  'mailinator2.com', 'mailme.gq', 'mailme.lv', 'mailme24.com', 'mailmetrash.com',
  'mailmoat.com', 'mailnesia.com', 'mailnull.com', 'mailscrap.com', 'mailtemp.com',
  'mailtemp.info', 'mailtemporaire.com', 'mailzilla.com', 'mailzilla.org',
  'mintemail.com', 'mohmal.com', 'mytemp.email', 'mytempmail.com', 'nada.email',
  'pokemail.net', 'sharklasers.com', 'spam4.me', 'spambog.com', 'spambog.de',
  'spambog.ru', 'spambox.info', 'spambox.us', 'spamfree24.org', 'spamgourmet.com',
  'spamgourmet.net', 'spamgourmet.org', 'spamhole.com', 'temp-mail.io',
  'temp-mail.net', 'temp-mail.org', 'tempail.com', 'tempemail.co.za',
  'tempemail.com', 'tempemail.net', 'tempinbox.com', 'tempmail.com',
  'tempmailaddress.com', 'tempmailer.com', 'tempmailer.net', 'tempmailo.com',
  'temporary-mail.net', 'temporaryinbox.com', 'temporarymail.com',
  'throwawayemail.com', 'throwawaymail.com', 'trash-mail.com', 'trashmail.com',
  'trashmail.de', 'trashmail.io', 'trashmail.me', 'trashmail.net', 'yopmail.com',
  'yopmail.fr', 'yopmail.net',
]);

/* MX lookup via DNS-over-HTTPS JSON. Returns {state:'found', hosts} |
   {state:'none'} | {state:'error'} — cached per domain. */
const mxCache = new Map();
function mxLookup(domain) {
  if (mxCache.has(domain)) return mxCache.get(domain);
  const promise = (async () => {
    const urls = [
      'https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(domain) + '&type=MX',
      'https://dns.google/resolve?name=' + encodeURIComponent(domain) + '&type=MX',
    ];
    for (const url of urls) {
      try {
        const res = await fetch(url, { headers: { Accept: 'application/dns-json' } });
        if (!res.ok) continue;
        const j = await res.json();
        if (j.Status === 3) return { state: 'none' };
        const answers = (j.Answer || []).filter((a) => a.type === 15);
        if (answers.length) {
          const hosts = answers.map((a) => String(a.data).trim().split(/\s+/).pop().replace(/\.$/, ''));
          return { state: 'found', hosts };
        }
        if (j.Status === 0) return { state: 'none' };
      } catch (e) { /* fall through to the next resolver */ }
    }
    return { state: 'error' };
  })();
  mxCache.set(domain, promise);
  return promise;
}

/* Gravatar presence: SHA-256 of the trimmed, lower-cased address
   (Gravatar accepts SHA-256 hashes), probed with an image load —
   ?d=404 makes a missing avatar a load error instead of a default image. */
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function gravatarPresent(hash) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = 'https://www.gravatar.com/avatar/' + hash + '?d=404&s=64';
  });
}

function makePill(text, cls, title) {
  const s = document.createElement('span');
  s.className = 'pill ' + cls;
  s.textContent = text;
  if (title) s.title = title;
  return s;
}

async function checkOne(email, chipsEl) {
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  const formatOk = EMAIL_RE.test(email);
  chipsEl.replaceChildren(makePill(formatOk ? 'Format OK' : 'Bad format', formatOk ? 'pill-ok' : 'pill-bad'));
  if (!formatOk) return { formatOk };
  if (DISPOSABLE_DOMAINS.has(domain)) {
    chipsEl.appendChild(makePill('Disposable', 'pill-warn', 'Throwaway / temp-mail domain — a signal, not a verdict'));
  }
  const [mx, gravatar] = await Promise.all([
    mxLookup(domain),
    (async () => {
      try { return await gravatarPresent(await sha256Hex(email.trim().toLowerCase())); }
      catch (e) { return null; }
    })(),
  ]);
  if (mx.state === 'found') {
    chipsEl.appendChild(makePill('MX found', 'pill-ok', 'Mail servers: ' + mx.hosts.join(', ')));
  } else if (mx.state === 'none') {
    chipsEl.appendChild(makePill('No MX', 'pill-bad', 'The domain publishes no MX records'));
  } else {
    chipsEl.appendChild(makePill('MX check failed', 'pill-na', 'The DNS lookup itself failed — no conclusion'));
  }
  if (gravatar === true) {
    chipsEl.appendChild(makePill('Gravatar ✓', 'pill-accent', 'This address has a public Gravatar'));
  }
  return { formatOk, mx: mx.state, gravatar };
}

$('chk-btn').addEventListener('click', async () => {
  const lines = $('chk-input').value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const emails = [...new Set(lines)];
  if (!emails.length) { toast('Paste at least one email address'); return; }
  let trimmedNote = '';
  if (emails.length > CHECK_CAP) {
    trimmedNote = ' Showing the first ' + CHECK_CAP + ' of ' + emails.length + '.';
    emails.length = CHECK_CAP;
  }
  const list = $('chk-list');
  list.replaceChildren();
  $('chk-summary').textContent = '';
  const rows = emails.map((email) => {
    const li = document.createElement('li');
    li.className = 'chk-row';
    const addr = document.createElement('span');
    addr.className = 'chk-email';
    addr.textContent = email;
    const chips = document.createElement('span');
    chips.className = 'chk-chips';
    chips.appendChild(makePill('Checking…', 'pill-wait'));
    li.append(addr, chips);
    list.appendChild(li);
    return { email, chips };
  });
  $('chk-btn').disabled = true;
  let done = 0, formatOk = 0, mxFound = 0, disposable = 0, grav = 0;
  const queue = [...rows];
  async function worker() {
    while (queue.length) {
      const row = queue.shift();
      const r = await checkOne(row.email, row.chips);
      done++;
      if (r.formatOk) {
        formatOk++;
        if (r.mx === 'found') mxFound++;
        if (r.gravatar) grav++;
        const d = row.email.slice(row.email.lastIndexOf('@') + 1).toLowerCase();
        if (DISPOSABLE_DOMAINS.has(d)) disposable++;
      }
      $('chk-progress').textContent = 'Checked ' + done + ' of ' + rows.length + '…';
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, rows.length) }, worker));
  $('chk-progress').textContent = '';
  $('chk-btn').disabled = false;
  $('chk-summary').textContent =
    'Format OK ' + formatOk + ' · MX found ' + mxFound + ' · Disposable ' + disposable +
    ' · Gravatar ' + grav + ' — of ' + rows.length + ' checked.' + trimmedNote;
});
