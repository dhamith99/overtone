// OVERTONE website: shows a download card for each device, with the newest version from the backend.
const API = 'https://tubetunes.hndds252f-neo.workers.dev';

const PLATFORMS = [
  { id: 'android', name: 'Android', needs: 'Android 8 or newer',
    files: [['apk', 'Download for Android', '/download']],
    steps: ['Open the downloaded file.', 'If asked, allow installing apps from your browser.', 'Open OVERTONE and sign in with Google.'] },
  { id: 'iphone', name: 'iPhone', needs: 'iOS 16 or newer (iPhone 8 and later)',
    files: [['ipa', 'Download for iPhone', '/download/ios']],
    steps: ['Install <b>ESign</b> on your iPhone and add a signing certificate to it (the .p12 file and its .mobileprovision).',
      'Download this file, then share it to ESign (or in ESign: Files → Import).',
      'In ESign, tap the file → <b>Signature</b> → <b>Install</b>.',
      'If asked, open Settings → General → VPN &amp; Device Management and trust the certificate. For a developer certificate also turn on Settings → Privacy &amp; Security → Developer Mode.',
      'Open OVERTONE and sign in with Google.',
      'If OVERTONE stops opening one day, Apple blocked that certificate: sign and install it again with a new one. Your playlists are safe in your account.'] },
  { id: 'windows', name: 'Windows', needs: 'Windows 10 or 11, 64-bit',
    files: [['win', 'Download for Windows', '/download/windows']],
    steps: ['Open the downloaded file.', 'If you see “Windows protected your PC”, click <b>More info → Run anyway</b>.', 'OVERTONE opens. Sign in with Google.'] },
  { id: 'mac', name: 'Mac', needs: 'macOS 13 Ventura or newer',
    files: [['mac-arm64', 'Apple Silicon (M1 and later)', '/download/mac'], ['mac-x64', 'Intel Mac', '/download/mac-intel']],
    steps: ['Not sure which Mac? Apple menu → <b>About This Mac</b>. “Chip: Apple M…” = Apple Silicon. “Processor: Intel” = Intel.',
      'Open the .dmg and drag OVERTONE into Applications.',
      'The first time, macOS blocks it. Open <b>System Settings → Privacy &amp; Security</b>, scroll down and click <b>Open Anyway</b>.'] },
  { id: 'linux', name: 'Linux', needs: 'Ubuntu or Debian, 64-bit',
    files: [['deb', 'Download for Linux (.deb)', '/download/linux']],
    steps: ['Open a terminal in your Downloads folder.', 'Run: <code>sudo apt install ./Overtone-*.deb</code>', 'Find OVERTONE in your apps.'] },
];

function myDevice() {
  const ua = navigator.userAgent;
  if (/iPhone|iPod/.test(ua)) return 'iphone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iphone';
  if (/Android/.test(ua)) return 'android';
  if (/Windows/.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/.test(ua)) return 'mac';
  if (/Linux|X11/.test(ua)) return 'linux';
  return null;
}
const mb = (n) => `${Math.round(n / 104857.6) / 10} MB`;
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

function render(files) {
  const mine = myDevice();
  const list = [...PLATFORMS].sort((a, b) => (b.id === mine) - (a.id === mine));
  const box = document.getElementById('platforms');
  box.replaceChildren();
  for (const p of list) {
    const card = el('article', 'pf' + (p.id === mine ? ' mine' : ''));
    card.append(el('h3', null, `${p.name}${p.id === mine ? ' <span class="tag">Your device</span>' : ''}`));
    card.append(el('p', 'needs', `Needs ${p.needs}`));
    const btns = el('div', 'btns');
    let shown = null;
    for (const [kind, label, path] of p.files) {
      const f = files && files[kind];
      const a = el('a', 'btn' + (files && !f ? ' off' : ''), files && !f ? `${label} · coming soon` : label);
      a.href = f ? f.url : API + path;
      btns.append(a);
      if (f && !shown) shown = f;
    }
    card.append(btns);
    if (shown) card.append(el('p', 'meta', `Version ${shown.version} · ${mb(shown.size)}`));
    const how = el('details');
    how.open = p.id === mine;
    how.append(el('summary', null, 'How to install'));
    const ol = el('ol');
    for (const s of p.steps) ol.append(el('li', null, s));
    how.append(ol);
    card.append(how);
    box.append(card);
  }
  const main = document.getElementById('mainBtn');
  const mp = PLATFORMS.find((p) => p.id === mine);
  if (mp) {
    const f = files && files[mp.files[0][0]];
    if (!files || f) {
      main.textContent = mp.files.length > 1 ? `Download for ${mp.name}` : mp.files[0][1];
      main.href = mp.files.length > 1 ? '#download' : (f ? f.url : API + mp.files[0][2]);
      if (f) document.getElementById('mainNote').textContent = `Version ${f.version} · ${mb(f.size)} · Free. For family and friends.`;
    }
  }
}

render(null);
fetch(`${API}/api/downloads`).then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
  .then(render)
  .catch(() => { document.getElementById('dlStatus').textContent = 'Could not check the newest versions right now. The buttons still work.'; });
