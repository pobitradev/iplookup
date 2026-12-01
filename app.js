'use strict';
/* IP Lookup — all checks run client-side. External calls: ipwho.is / ipapi.co,
   flagcdn flag images, OpenStreetMap tiles, Google Fonts. No ads, no trackers. */

const $ = (id) => document.getElementById(id);
const state = { data: null, ipTz: null, webrtcIps: [], webrtcDone: false, deductions: [] };

/* ---------- theme ---------- */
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
  toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
}
function copyText(text, label) {
  if (!text || text === '—' || text === '…') return;
  const done = () => toast(label ? 'Copied: ' + label : 'Copied');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else {
    fallbackCopy(text, done);
  }
}
function fallbackCopy(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); done(); } catch (e) { toast('Copy failed'); }
  document.body.removeChild(ta);
}

/* Tap any detail value to copy it */
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('dd.val, .ua-full');
  if (el) copyText(el.textContent.trim(), el.closest('.row') ? el.closest('.row').querySelector('dt').textContent : 'User Agent');
});
$('ip').addEventListener('click', () => {
  if (state.data) copyText(state.data.ip, 'IP address');
});

/* ---------- helpers ---------- */
function setText(id, value) {
  $(id).textContent = value === undefined || value === null || value === '' ? '—' : String(value);
}
function fetchJson(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || 9000);
  return fetch(url, { signal: ctrl.signal, headers: { 'Accept': 'application/json' } })
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .finally(() => clearTimeout(timer));
}

/* ---------- system & browser info (no network needed) ---------- */
function parseUA(ua) {
  let browser = 'Unknown', os = 'Unknown', device = 'Desktop';
  let m;
  if ((m = ua.match(/Edg\/([\d.]+)/))) browser = 'Microsoft Edge ' + m[1].split('.')[0];
  else if ((m = ua.match(/OPR\/([\d.]+)/))) browser = 'Opera ' + m[1].split('.')[0];
  else if ((m = ua.match(/SamsungBrowser\/([\d.]+)/))) browser = 'Samsung Internet ' + m[1].split('.')[0];
  else if ((m = ua.match(/Firefox\/([\d.]+)/))) browser = 'Firefox ' + m[1].split('.')[0];
  else if ((m = ua.match(/Chrome\/([\d.]+)/))) browser = 'Chrome ' + m[1].split('.')[0];
  else if ((m = ua.match(/Version\/([\d.]+).*Safari/))) browser = 'Safari ' + m[1].split('.')[0];

  if (/Windows NT 10/.test(ua)) os = 'Windows 10/11';
  else if (/Windows NT 6\.3/.test(ua)) os = 'Windows 8.1';
  else if (/Windows/.test(ua)) os = 'Windows';
  else if ((m = ua.match(/Android ([\d.]+)/))) os = 'Android ' + m[1];
  else if (/Android/.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/.test(ua)) { const v = ua.match(/OS (\d+)[_.]/); os = 'iOS' + (v ? ' ' + v[1] : ''); }
  else if ((m = ua.match(/Mac OS X ([\d_.]+)/))) os = 'macOS ' + m[1].replace(/_/g, '.');
  else if (/CrOS/.test(ua)) os = 'ChromeOS';
  else if (/Linux/.test(ua)) os = 'Linux';

  if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) device = 'Tablet';
  else if (/Mobi|iPhone|iPod/.test(ua)) device = 'Mobile';
  return { browser, os, device };
}
function fillSystemInfo() {
  const ua = navigator.userAgent || '';
  const p = parseUA(ua);
  setText('ua-browser', p.browser);
  setText('ua-os', p.os);
  setText('ua-device', p.device);
  setText('ua-full', ua || 'Not reported');

  const langs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language];
  setText('sys-lang', langs.filter(Boolean).join(', ') || 'Not reported');
  setText('sys-screen', screen.width + ' × ' + screen.height);
  setText('sys-viewport', window.innerWidth + ' × ' + window.innerHeight);
  setText('sys-colour', screen.colorDepth ? screen.colorDepth + '-bit' : 'Not reported');
  let platform = navigator.platform || 'Not reported';
  if (navigator.userAgentData && navigator.userAgentData.platform) platform = navigator.userAgentData.platform;
  setText('sys-platform', platform);
  setText('sys-cpu', navigator.hardwareConcurrency ? String(navigator.hardwareConcurrency) : 'Not reported');
  setText('sys-mem', navigator.deviceMemory ? '≈ ' + navigator.deviceMemory + ' GB' : 'Not reported');
  const touch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  setText('sys-touch', touch ? 'Yes (' + navigator.maxTouchPoints + ' touch points)' : 'No');
  setText('sys-cookies', navigator.cookieEnabled ? 'Yes' : 'No');
  setText('sys-dnt', navigator.doNotTrack === '1' ? 'On' : 'Off / not set');
  try { setText('tz-device', Intl.DateTimeFormat().resolvedOptions().timeZone); }
  catch (e) { setText('tz-device', 'Not reported'); }
}
window.addEventListener('resize', () => setText('sys-viewport', window.innerWidth + ' × ' + window.innerHeight));

/* ---------- clocks ---------- */
function tickClocks() {
  const now = new Date();
  try {
    $('clock-device').textContent = now.toLocaleString('en-GB', { hour12: false });
  } catch (e) { /* ignore */ }
  if (state.ipTz) {
    try {
      $('clock-ip').textContent = now.toLocaleString('en-GB', { timeZone: state.ipTz, hour12: false });
    } catch (e) { $('clock-ip').textContent = '—'; }
  }
}
setInterval(tickClocks, 1000);

/* ---------- WebRTC leak check ---------- */
function collectWebrtcIps() {
  return new Promise((resolve) => {
    const ips = new Set();
    if (typeof RTCPeerConnection === 'undefined') { resolve({ supported: false, ips: [] }); return; }
    let pc;
    try {
      pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    } catch (e) { resolve({ supported: false, ips: [] }); return; }
    try { pc.createDataChannel('probe'); } catch (e) { /* ignore */ }
    pc.onicecandidate = (ev) => {
      if (!ev.candidate || !ev.candidate.candidate) return;
      const c = ev.candidate.candidate;
      if (c.indexOf('typ srflx') === -1 && c.indexOf('typ relay') === -1) return;
      const parts = c.split(' ');
      if (parts.length > 4 && /^\d{1,3}(\.\d{1,3}){3}$/.test(parts[4])) ips.add(parts[4]);
      const v6 = c.match(/([0-9a-fA-F]{1,4}:){2,}[0-9a-fA-F:]+/);
      if (v6 && c.indexOf('typ srflx') !== -1) ips.add(v6[0]);
    };
    pc.createOffer()
      .then((o) => pc.setLocalDescription(o))
      .catch(() => { /* ignore */ });
    setTimeout(() => { try { pc.close(); } catch (e) { /* ignore */ } resolve({ supported: true, ips: Array.from(ips) }); }, 3500);
  });
}

/* ---------- map (static OSM tiles, no library) ---------- */
function buildMap(lat, lon) {
  const map = $('map');
  const tiles = $('map-tiles');
  while (tiles.firstChild) tiles.removeChild(tiles.firstChild);
  map.hidden = false;
  const z = 12, size = 256, n = Math.pow(2, z);
  const worldX = (lon + 180) / 360 * n * size;
  const latRad = lat * Math.PI / 180;
  const worldY = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n * size;
  const cx = Math.floor(worldX / size), cy = Math.floor(worldY / size);
  const fracX = worldX - cx * size, fracY = worldY - cy * size;
  const w = map.clientWidth || 600, h = map.clientHeight || 250;
  tiles.style.left = (w / 2 - (size + fracX)) + 'px';
  tiles.style.top = (h / 2 - (size + fracY)) + 'px';
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const tx = ((cx + dx) % n + n) % n, ty = cy + dy;
      if (ty < 0 || ty >= n) continue;
      const img = document.createElement('img');
      img.setAttribute('src', 'https://tile.openstreetmap.org/' + z + '/' + tx + '/' + ty + '.png');
      img.setAttribute('alt', '');
      img.setAttribute('loading', 'lazy');
      img.style.left = (dx + 1) * size + 'px';
      img.style.top = (dy + 1) * size + 'px';
      tiles.appendChild(img);
    }
  }
}

/* ---------- lookup: ipwho.is primary, ipapi.co fallback ---------- */
const CONTINENTS = { AF: 'Africa', AN: 'Antarctica', AS: 'Asia', EU: 'Europe', NA: 'North America', OC: 'Oceania', SA: 'South America' };
function fromWho(d) {
  if (!d || d.success !== true || !d.ip) throw new Error('ipwho.is: bad response');
  const c = d.connection || {}, tz = d.timezone || {}, cur = d.currency || {};
  return {
    ip: d.ip, type: d.type || (String(d.ip).indexOf(':') !== -1 ? 'IPv6' : 'IPv4'),
    country: d.country, cc: (d.country_code || '').toLowerCase(), ccUpper: (d.country_code || '').toUpperCase(),
    region: d.region, city: d.city, capital: d.capital, continent: d.continent,
    postal: d.postal, calling: d.calling_code ? '+' + d.calling_code : null,
    currency: cur.code ? (cur.name ? cur.name + ' (' + cur.code + ')' : cur.code) : null,
    lat: d.latitude, lon: d.longitude,
    isp: c.isp, org: c.org, asn: c.asn ? 'AS' + c.asn : null, domain: c.domain,
    hostname: d.hostname || null, tz: tz.id || null
  };
}
function fromApiCo(d) {
  if (!d || d.error || !d.ip) throw new Error('ipapi.co: bad response');
  return {
    ip: d.ip, type: d.version || (String(d.ip).indexOf(':') !== -1 ? 'IPv6' : 'IPv4'),
    country: d.country_name, cc: (d.country_code || '').toLowerCase(), ccUpper: (d.country_code || '').toUpperCase(),
    region: d.region, city: d.city, capital: d.country_capital,
    continent: CONTINENTS[d.continent_code] || d.continent_code,
    postal: d.postal, calling: d.country_calling_code || null,
    currency: d.currency ? (d.currency_name ? d.currency_name + ' (' + d.currency + ')' : d.currency) : null,
    lat: d.latitude, lon: d.longitude,
    isp: d.org, org: d.org, asn: d.asn || null, domain: null,
    hostname: null, tz: d.timezone || null
  };
}
function doLookup() {
  return fetchJson('https://ipwho.is/')
    .then(fromWho)
    .catch(() => fetchJson('https://ipapi.co/json/').then(fromApiCo));
}

/* ---------- rendering ---------- */
function setPill(id, kind, text) {
  const el = $(id);
  el.className = 'pill ' + kind;
  el.textContent = text;
}
function renderData(d) {
  setText('country', d.country);
  const cityline = [d.city, d.region].filter(Boolean).join(', ');
  setText('cityline', cityline || 'Location not reported');
  setText('iptype', d.type);
  $('ip').textContent = d.ip;
  const flag = $('flag');
  if (d.cc) {
    flag.setAttribute('src', 'https://flagcdn.com/w160/' + d.cc + '.png');
    flag.setAttribute('alt', 'Flag of ' + (d.country || ''));
    flag.hidden = false;
  } else { flag.hidden = true; }

  setText('d-hostname', d.hostname || 'Not provided by the lookup service');
  setText('d-isp', d.isp);
  setText('d-org', d.org);
  setText('d-asn', d.asn);
  setText('d-domain', d.domain);
  setText('d-continent', d.continent);
  setText('d-capital', d.capital);
  setText('d-postal', d.postal);
  setText('d-calling', d.calling);
  setText('d-currency', d.currency);
  setText('tz-ip', d.tz);

  if (typeof d.lat === 'number' && typeof d.lon === 'number') {
    setText('d-coords', d.lat.toFixed(4) + ', ' + d.lon.toFixed(4));
    const link = $('maplink');
    link.setAttribute('href', 'https://www.openstreetmap.org/?mlat=' + d.lat + '&mlon=' + d.lon + '#map=12/' + d.lat + '/' + d.lon);
    link.hidden = false;
    buildMap(d.lat, d.lon);
  } else {
    setText('d-coords', 'Not reported');
    $('maplink').hidden = true;
    $('map').hidden = true;
  }
  state.ipTz = d.tz || null;
  tickClocks();
}

function langRegion() {
  const langs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language];
  for (const l of langs) {
    if (!l) continue;
    const m = String(l).match(/[-_]([A-Za-z]{2})\b/);
    if (m) return { lang: l, region: m[1].toUpperCase() };
  }
  return { lang: langs[0] || null, region: null };
}

function renderChecksAndScore(lookupOk, webrtc) {
  const deductions = [];
  const d = state.data;
  let deviceTz = null;
  try { deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { /* ignore */ }

  /* Timezone check */
  const tzVerdict = $('tz-verdict');
  if (lookupOk && d.tz && deviceTz) {
    if (d.tz === deviceTz) {
      setPill('chk-tz', 'pill-ok', 'OK');
      $('chk-tz-detail').textContent = 'Device timezone matches the IP location (' + deviceTz + ').';
      tzVerdict.className = 'verdict ok';
      tzVerdict.textContent = '✓ Timezones match — your device clock agrees with your IP location.';
    } else {
      setPill('chk-tz', 'pill-warn', 'Warning');
      $('chk-tz-detail').textContent = 'Device is ' + deviceTz + ' but the IP is in ' + d.tz + '.';
      tzVerdict.className = 'verdict warn';
      tzVerdict.textContent = '⚠ Timezone mismatch — websites can spot that your device timezone (' + deviceTz + ') does not match your IP location (' + d.tz + ').';
      deductions.push({ label: 'Timezone mismatch', points: 30 });
    }
  } else {
    setPill('chk-tz', 'pill-na', 'N/A');
    $('chk-tz-detail').textContent = 'Could not compare — lookup data incomplete.';
    tzVerdict.className = 'verdict';
    tzVerdict.textContent = 'Timezone check unavailable.';
  }

  /* WebRTC check */
  if (!webrtc.supported) {
    setPill('chk-webrtc', 'pill-na', 'N/A');
    $('chk-webrtc-detail').textContent = 'This browser does not expose WebRTC, so no leak can be measured here.';
  } else if (webrtc.ips.length === 0) {
    setPill('chk-webrtc', 'pill-ok', 'OK');
    $('chk-webrtc-detail').textContent = 'No public IP exposed through WebRTC (your browser may restrict it, or mDNS masking is on).';
  } else if (lookupOk && webrtc.ips.indexOf(d.ip) !== -1 && webrtc.ips.length === 1) {
    setPill('chk-webrtc', 'pill-ok', 'OK');
    $('chk-webrtc-detail').textContent = 'WebRTC exposes only the same IP as your connection (' + d.ip + ').';
  } else {
    setPill('chk-webrtc', 'pill-bad', 'Leak');
    $('chk-webrtc-detail').textContent = 'WebRTC exposes a different public IP: ' + webrtc.ips.join(', ') + ' — sites can see it even behind a VPN.';
    deductions.push({ label: 'WebRTC IP leak', points: 25 });
  }

  /* Language vs IP country check */
  const lr = langRegion();
  if (!lookupOk || !d.ccUpper) {
    setPill('chk-lang', 'pill-na', 'N/A');
    $('chk-lang-detail').textContent = 'Could not compare — lookup data incomplete.';
  } else if (!lr.region) {
    setPill('chk-lang', 'pill-na', 'N/A');
    $('chk-lang-detail').textContent = 'Browser language "' + (lr.lang || 'unknown') + '" has no region, so it cannot be compared with ' + d.ccUpper + '.';
  } else if (lr.region === d.ccUpper) {
    setPill('chk-lang', 'pill-ok', 'OK');
    $('chk-lang-detail').textContent = 'Browser language region (' + lr.region + ') matches the IP country (' + d.ccUpper + ').';
  } else {
    setPill('chk-lang', 'pill-warn', 'Warning');
    $('chk-lang-detail').textContent = 'Browser language is ' + lr.lang + ' (region ' + lr.region + ') but the IP is in ' + d.ccUpper + '.';
    deductions.push({ label: 'Language / country mismatch', points: 15 });
  }

  if (!lookupOk) deductions.push({ label: 'IP lookup failed — less could be verified', points: 20 });

  /* Score */
  const score = Math.max(0, 100 - deductions.reduce((s, x) => s + x.points, 0));
  $('score-num').textContent = String(score);
  $('score-fill').style.width = score + '%';
  const list = $('score-list');
  while (list.firstChild) list.removeChild(list.firstChild);
  if (deductions.length === 0) {
    const li = document.createElement('li');
    li.className = 'none';
    li.textContent = 'No deductions — every check passed.';
    list.appendChild(li);
  } else {
    for (const ded of deductions) {
      const li = document.createElement('li');
      const a = document.createElement('span'); a.textContent = ded.label;
      const b = document.createElement('span'); b.textContent = '−' + ded.points;
      li.appendChild(a); li.appendChild(b);
      list.appendChild(li);
    }
  }
  state.deductions = deductions;
  state.score = score;
}

/* ---------- copy all ---------- */
$('btn-copy-all').addEventListener('click', () => {
  const d = state.data;
  const lines = ['IP Lookup — my connection details', ''];
  if (d) {
    lines.push('IP: ' + d.ip + ' (' + d.type + ')');
    lines.push('Location: ' + [d.city, d.region, d.country].filter(Boolean).join(', '));
    lines.push('ISP: ' + (d.isp || '—') + ' · ASN: ' + (d.asn || '—'));
    lines.push('IP timezone: ' + (d.tz || '—'));
    if (typeof d.lat === 'number') lines.push('Coordinates: ' + d.lat.toFixed(4) + ', ' + d.lon.toFixed(4));
  } else {
    lines.push('IP: lookup failed');
  }
  try { lines.push('Device timezone: ' + Intl.DateTimeFormat().resolvedOptions().timeZone); } catch (e) { /* ignore */ }
  lines.push('Browser: ' + $('ua-browser').textContent + ' on ' + $('ua-os').textContent + ' (' + $('ua-device').textContent + ')');
  lines.push('User Agent: ' + (navigator.userAgent || ''));
  lines.push('Anonymity score: ' + (state.score !== undefined ? state.score : '–') + '% (rough guide)');
  copyText(lines.join('\n'), 'all details');
});

/* ---------- main run ---------- */
function run() {
  const status = $('status');
  status.className = 'status';
  status.textContent = 'Looking up your connection…';
  state.data = null;
  state.ipTz = null;

  const webrtcPromise = collectWebrtcIps();
  doLookup()
    .then((d) => {
      state.data = d;
      renderData(d);
      status.textContent = 'Last updated ' + new Date().toLocaleTimeString('en-GB', { hour12: false }) + ' · data from the lookup service, checks run in your browser.';
      return webrtcPromise.then((w) => renderChecksAndScore(true, w));
    })
    .catch(() => {
      status.className = 'status error';
      status.textContent = 'The IP lookup failed (both services unreachable). Your system details below are still accurate.';
      $('ip').textContent = 'Lookup failed';
      setText('country', 'Unknown');
      setText('cityline', 'Could not reach the lookup services');
      return webrtcPromise.then((w) => renderChecksAndScore(false, w));
    });
}
$('btn-refresh').addEventListener('click', run);

fillSystemInfo();
tickClocks();
run();
