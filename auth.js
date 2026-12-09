/* Lexica v7

 * Lexica auth + progress sync + profile (front-end helper).
 * Add as the FIRST script in <head> of every page:  <script src="auth.js"></script>
 *  - sends people without a valid login to login.html
 *  - saves study progress (the lexica* keys in localStorage) to the person's account
 *    and restores it on any device after login
 *  - shows the person's profile picture in the top bar (opens profile.html)
 *    The profile is stored in the synced key "lexicaProfile", so it follows the account.
 */
(function () {
  var API_URL = 'https://script.google.com/macros/s/AKfycbzy2r7bBSFZOU67nUx4GigaOb1WIdinsmKvW_FoQyf3AULQG_6avbzWvZvvtnzmNJ5D/exec';
  var LEXICA_URL = 'https://shuv0-otg.github.io/Lexica/';
  var OTHOY_URL  = 'https://shuv0-otg.github.io/Othoy/';
  var IS_OTHOY   = (window.LEXICA_THEME_KEY === 'othoyথিম') || document.documentElement.lang === 'bn' || /othoy/i.test(document.title);

  var KEY = 'lexica.session', CHECK_KEY = 'lexica.checked';
  var META_KEY = 'lexica.syncmeta', PULL_KEY = 'lexica.pulledAt', RELOAD_KEY = 'lexica.reloadAt';
  var RECHECK_MS = 5 * 60 * 1000;   // re-validate login at most every 5 min
  var PULL_EVERY_MS = 90 * 1000;    // fetch saved progress at most every 90 s per tab
  var FLUSH_DELAY_MS = 8000;        // save changes ~8 s after the last change
  // Progress keys that get synced (theme settings stay per-device).
  var SYNC_RE = /^(?:lexica|othoy|athoi)(?!Theme|IndexTheme)[A-Za-z0-9_]{1,40}$/;

  var PROFILE_KEY = 'lexicaProfile';   // matches SYNC_RE, so it is saved to the account automatically
  var PROFILE_MAX = 45000;             // keep the saved profile well under a spreadsheet-cell limit
  var NAME_MAX = 30;
  var PALETTE = [
    { name: 'Teal',   a: '#12786a', b: '#3fc1ab', fg: '#ffffff' },
    { name: 'Violet', a: '#7c5cff', b: '#22d3ee', fg: '#ffffff' },
    { name: 'Gold',   a: '#f6d08a', b: '#d99a3a', fg: '#1a1204' },
    { name: 'Rose',   a: '#f472b6', b: '#fbbf24', fg: '#2a1020' },
    { name: 'Blue',   a: '#2563eb', b: '#6366f1', fg: '#ffffff' },
    { name: 'Lime',   a: '#34d399', b: '#a3e635', fg: '#06231a' }
  ];

  var LS = window.localStorage;
  var nativeSet = Storage.prototype.setItem;
  var nativeGet = Storage.prototype.getItem;
  var nativeRemove = Storage.prototype.removeItem;

  /* ---------- session ---------- */
  function getSession() {
    try {
      var s = JSON.parse(nativeGet.call(LS, KEY) || 'null');
      return s && s.token ? s : null;
    } catch (e) { return null; }
  }
  function setSession(s) {
    try { nativeSet.call(LS, KEY, JSON.stringify(s)); sessionStorage.setItem(CHECK_KEY, String(Date.now())); } catch (e) {}
  }
  function clearSession() {
    try { nativeRemove.call(LS, KEY); sessionStorage.removeItem(CHECK_KEY); } catch (e) {}
  }

  /* ---------- guest mode: use the site with no account (progress stays on this device only) ---------- */
  var GUEST_KEY = 'lexica.guest', GUEST_OWNER = '__guest', GUEST_DAYS = 7;
  function guestInfo() {
    try { var g = JSON.parse(nativeGet.call(LS, GUEST_KEY) || 'null'); return g && typeof g.t === 'number' ? g : null; } catch (e) { return null; }
  }
  function isGuest() {
    var g = guestInfo();
    return !!(g && !getSession() && Date.now() - g.t < GUEST_DAYS * 86400000);
  }
  function startGuest() {
    if (getSession()) return false;
    var m = loadMeta();
    if (m.owner && m.owner !== GUEST_OWNER) { clearProgress(); m = { owner: '', keys: {} }; }   // never show a previous person's progress
    m.owner = GUEST_OWNER; saveMeta(m);
    var g = guestInfo();
    try { nativeSet.call(LS, GUEST_KEY, JSON.stringify({ t: g && Date.now() - g.t < GUEST_DAYS * 86400000 ? g.t : Date.now() })); } catch (e) {}
    return true;
  }
  // wipe = also delete the progress the guest made on this device
  function endGuest(wipe) {
    try { nativeRemove.call(LS, GUEST_KEY); } catch (e) {}
    if (wipe) clearProgress();
  }

  /* ---------- profile (display name, picture, avatar colour) ---------- */
  function getProfile() {
    var p = { n: '', p: '', c: null };
    try {
      var o = JSON.parse(nativeGet.call(LS, PROFILE_KEY) || 'null');
      if (o && typeof o === 'object') {
        if (typeof o.n === 'string') p.n = Array.from(o.n.replace(/\s+/g, ' ').trim()).slice(0, NAME_MAX).join('');
        if (typeof o.p === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(o.p)) p.p = o.p;
        if (typeof o.c === 'number' && o.c >= 0) p.c = Math.floor(o.c) % PALETTE.length;
      }
    } catch (e) {}
    return p;
  }
  function colorIndex(p) {
    if (p && typeof p.c === 'number') return p.c % PALETTE.length;
    var s = getSession(), u = s ? s.username : '', h = 0;
    for (var i = 0; i < u.length; i++) h = (h * 31 + u.charCodeAt(i)) >>> 0;
    return h % PALETTE.length;
  }
  // Returns true when saved. The normal sync then uploads it to the account.
  function saveProfile(p) {
    var o = {
      n: Array.from(String(p.n || '').replace(/\s+/g, ' ').trim()).slice(0, NAME_MAX).join(''),
      p: p.p || '',
      c: typeof p.c === 'number' ? p.c : colorIndex(p),
      t: Date.now()
    };
    var json = JSON.stringify(o);
    if (json.length > PROFILE_MAX) return false;
    try { LS.setItem(PROFILE_KEY, json); return true; } catch (e) { return false; }
  }
  // Fills an element with the profile picture, or with the first letter on a coloured gradient.
  function paintAvatar(el, p) {
    p = p || getProfile();
    var s = getSession(), label = p.n || (s ? s.username : '') || '?';
    var g = PALETTE[colorIndex(p)];
    el.textContent = '';
    el.style.background = 'linear-gradient(135deg,' + g.a + ',' + g.b + ')';
    el.style.color = g.fg;
    if (p.p) {
      var img = new Image();
      img.alt = '';
      img.draggable = false;
      img.src = p.p;
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;border-radius:inherit';
      el.appendChild(img);
    } else {
      el.appendChild(document.createTextNode((Array.from(label.trim())[0] || '?').toUpperCase()));
    }
  }


  /* ---------- v8: password strength (same rules as the server; the server has the final say) ---------- */
  var PW_MIN = 10, PW_MAX = 100;
  var COMMON_PW = ['password','passw0rd','password1','password12','password123','password1234','123456','1234567','12345678','123456789',
    '1234567890','0123456789','111111','000000','123123','654321','987654321','qwerty','qwerty123','qwertyuiop','1q2w3e4r','1q2w3e4r5t',
    '1qaz2wsx','qazwsx','abc123','abcd1234','abcdefgh','iloveyou','welcome','welcome1','welcome123','admin','admin123','administrator',
    'letmein','letmein123','monkey','dragon','football','baseball','master','sunshine','princess','shadow','superman','batman','trustno1',
    'freedom','whatever','login','passpass','changeme','secret','lexica','student','school','bangladesh','bangla','dhaka','chittagong',
    'mypassword','testtest','test1234','default','guest','hello123','google','facebook','allah','bismillah','muhammad','ronaldo','messi',
    'cricket','shakib','tamim'];
  function hasRun(s, len) {
    var rows = ['abcdefghijklmnopqrstuvwxyz', '0123456789', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    for (var r = 0; r < rows.length; r++) {
      var seq = rows[r], rev = seq.split('').reverse().join('');
      for (var i = 0; i + len <= seq.length; i++) if (s.indexOf(seq.substr(i, len)) !== -1 || s.indexOf(rev.substr(i, len)) !== -1) return true;
    }
    return false;
  }
  // Returns '' when fine, otherwise a short message.
  function passwordProblem(pw, username, email) {
    pw = String(pw || '');
    if (pw.length < PW_MIN) return 'Password must be at least ' + PW_MIN + ' characters.';
    if (pw.length > PW_MAX) return 'Password must be at most ' + PW_MAX + ' characters.';
    if (/^\s|\s$/.test(pw)) return 'Password must not start or end with a space.';
    if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw)) return 'Use both lowercase and UPPERCASE letters.';
    if (!/\d/.test(pw)) return 'Add at least one number.';
    if (!/[^A-Za-z0-9]/.test(pw)) return 'Add at least one symbol, like ! @ # $ % & * ?';
    var uniq = {}, n = 0, i;
    for (i = 0; i < pw.length; i++) if (!uniq[pw.charAt(i)]) { uniq[pw.charAt(i)] = 1; n++; }
    if (n < 6) return 'Too many repeated characters. Use more different characters.';
    if (/(.)\1{2,}/.test(pw)) return 'Do not repeat the same character 3 or more times in a row.';
    var low = pw.toLowerCase(), stripped = low.replace(/[^a-z0-9]/g, '');
    var plain = low.replace(/0/g, 'o').replace(/[1!|]/g, 'i').replace(/3/g, 'e').replace(/[4@]/g, 'a').replace(/[5$]/g, 's').replace(/7/g, 't').replace(/[^a-z0-9]/g, '');
    for (i = 0; i < COMMON_PW.length; i++) {
      var w = COMMON_PW[i];
      if (stripped === w || plain === w) return 'That password is too common. Pick something harder to guess.';
      if (w.length >= 6 && plain.indexOf(w) !== -1 && plain.length <= w.length + 5) return 'That password is built on a very common word. Pick something harder to guess.';
    }
    if (stripped.indexOf('lexica') !== -1) return 'Do not use the site name in your password.';
    if (hasRun(low, 4)) return 'Avoid easy runs like 1234, abcd or qwer.';
    var u = String(username || '').toLowerCase().replace(/_/g, '');
    if (u.length >= 3 && (stripped.indexOf(u) !== -1 || plain.indexOf(u) !== -1)) return 'Your password must not contain your username.';
    var local = String(email || '').toLowerCase().split('@')[0].replace(/[^a-z0-9]/g, '');
    if (local.length >= 4 && stripped.indexOf(local) !== -1) return 'Your password must not contain your email name.';
    return '';
  }
  // 0..4 for the meter (0 = rejected). Only a guide; passwordProblem() decides.
  function passwordScore(pw, username, email) {
    if (!pw) return 0;
    if (passwordProblem(pw, username, email)) return pw.length >= PW_MIN ? 1 : 0;
    var s = 2;
    if (pw.length >= 14) s++;
    if (pw.length >= 18 || /[^A-Za-z0-9].*[^A-Za-z0-9]/.test(pw) && pw.length >= 14) s++;
    return Math.min(4, s);
  }
  // Puts a live strength bar + rule message under an input. getCtx() returns {username, email}.
  function attachMeter(input, getCtx) {
    if (!input || input.getAttribute('data-meter')) return;
    input.setAttribute('data-meter', '1');
    input.setAttribute('maxlength', String(PW_MAX));
    input.setAttribute('minlength', String(PW_MIN));
    var box = document.createElement('div');
    box.setAttribute('aria-live', 'polite');
    box.style.cssText = 'margin-top:7px;font-size:12.5px;line-height:1.35';
    var bar = document.createElement('div');
    bar.style.cssText = 'height:5px;border-radius:99px;background:rgba(128,128,128,.25);overflow:hidden';
    var fill = document.createElement('div');
    fill.style.cssText = 'height:100%;width:0;border-radius:99px;transition:width .25s,background .25s';
    bar.appendChild(fill);
    var txt = document.createElement('div');
    txt.style.cssText = 'margin-top:5px;opacity:.9';
    box.appendChild(bar); box.appendChild(txt);
    input.parentNode.insertBefore(box, input.nextSibling);
    var COLORS = ['#e5484d', '#e5484d', '#e8a33d', '#4cae6a', '#12a37f'], NAMES = ['Too weak', 'Too weak', 'Okay', 'Strong', 'Very strong'];
    function update() {
      var c = (getCtx && getCtx()) || {}, v = input.value;
      if (!v) { fill.style.width = '0'; txt.textContent = 'Min ' + PW_MIN + ' characters with UPPER and lower case letters, a number and a symbol.'; return; }
      var bad = passwordProblem(v, c.username, c.email), sc = passwordScore(v, c.username, c.email);
      fill.style.width = (sc ? sc * 25 : 8) + '%';
      fill.style.background = COLORS[sc];
      txt.textContent = bad ? bad : NAMES[sc] + ' password.';
    }
    input.addEventListener('input', update);
    update();
  }

  /* ---------- API ---------- */
  function api(payload, keepalive) {
    if (API_URL.indexOf('PASTE_') === 0) {
      return Promise.resolve({ ok: false, error: 'The backend URL is not set yet (see auth.js).' });
    }
    if (!/^https:\/\/script\.google\.com\/macros\/(?:a\/[^\/]+\/)?s\/[\w-]+\/exec$/.test(API_URL)) {
      return Promise.resolve({ ok: false, error: 'Wrong backend URL in auth.js. It must look like https://script.google.com/macros/s/.../exec (get it from Deploy > Manage deployments, not from the address bar).' });
    }
    var body = JSON.stringify(payload);
    var opts = { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body };
    if (keepalive && body.length < 60000) opts.keepalive = true;   // lets the save finish while a page closes
    return fetch(API_URL, opts).then(function (r) { return r.json(); })
      .catch(function () {
        return { ok: false, network: true, error: 'Network problem. Check your connection and try again.' };
      });
  }

  /* ---------- navigation ---------- */
  function currentTarget() {
    var file = location.pathname.split('/').pop() || 'index.html';
    return file + location.search + location.hash;
  }
  function safeNext(raw) {
    try { raw = decodeURIComponent(raw || ''); } catch (e) { raw = ''; }
    return /^[\w\-.]+\.html?([?#].*)?$/i.test(raw) ? raw : 'index.html';
  }
  function goLogin() {
    location.replace('login.html?next=' + encodeURIComponent(currentTarget()));
  }

  /* ---------- progress sync ---------- */
  var ready = false;        // true once saved progress has been fetched in this page session
  var pending = {};         // keys the page wrote before we were ready (usually startup noise)
  var inflight = false, flushTimer = null;

  function loadMeta() {
    try { var m = JSON.parse(nativeGet.call(LS, META_KEY) || 'null'); if (m && m.keys) return m; } catch (e) {}
    return { owner: '', keys: {} };
  }
  function saveMeta(m) { try { nativeSet.call(LS, META_KEY, JSON.stringify(m)); } catch (e) {} }

  function syncKeys() {
    var out = [];
    try { for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (SYNC_RE.test(k)) out.push(k); } } catch (e) {}
    return out;
  }
  function clearProgress() {
    var all = [];
    try { for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (SYNC_RE.test(k) || k.indexOf('lexica.bak.') === 0) all.push(k); } } catch (e) {}
    all.forEach(function (k) { nativeRemove.call(LS, k); });
    nativeRemove.call(LS, META_KEY);
    pending = {};
  }
  // If a different person logs in on this browser, their progress must not mix with the previous one.
  function ownerCheck(username) {
    var m = loadMeta();
    if (m.owner && m.owner !== username && m.owner !== GUEST_OWNER) { clearProgress(); m = { owner: username, keys: {} }; }   // guest progress is kept and joins the account
    else m.owner = username;
    saveMeta(m);
  }
  function hasDirty() {
    if (Object.keys(pending).length) return true;
    var m = loadMeta();
    for (var k in m.keys) if (m.keys[k].dirty) return true;
    return false;
  }

  function noteChange(k) {
    if (!getSession()) return;
    if (!ready) { pending[k] = 1; return; }
    var m = loadMeta();
    var e = m.keys[k] || (m.keys[k] = { base: 0, dirty: 0 });
    e.dirty = Date.now();
    saveMeta(m);
    scheduleFlush();
  }
  function scheduleFlush() {
    clearTimeout(flushTimer);
    flushTimer = setTimeout(function () { flush(); }, FLUSH_DELAY_MS);
  }

  // Watch the page saving progress.
  try {
    Storage.prototype.setItem = function (k, v) {
      var track = false, key = String(k);
      if (this === LS && SYNC_RE.test(key)) track = nativeGet.call(this, key) !== String(v);
      nativeSet.call(this, k, v);
      if (track) noteChange(key);
    };
  } catch (e) {}

  function reloadOnce() {
    var last = 0;
    try { last = parseInt(sessionStorage.getItem(RELOAD_KEY) || '0', 10); } catch (e) {}
    if (Date.now() - last < 15000) return;
    try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch (e) {}
    location.reload();
  }

  // Merge what the server has with what this browser has.
  function reconcile(items, allowReload) {
    var m = loadMeta(), changed = false, now = Date.now(), k, e, r, local;
    items = items || {};
    for (k in items) {
      if (!SYNC_RE.test(k)) continue;
      r = items[k];
      // Never trust the network: only accept a JSON object/array string of sane size.
      if (!r || typeof r.v !== 'string' || r.v.length > 600000 || !/^[\[{]/.test(r.v) || typeof r.t !== 'number') continue;
      try { var chk = JSON.parse(r.v); if (!chk || typeof chk !== 'object') continue; } catch (x) { continue; }
      e = m.keys[k] || (m.keys[k] = { base: 0, dirty: 0 });
      local = nativeGet.call(LS, k);
      if (r.t > e.base) {                                // server has a version we have not seen
        var realEdit = e.dirty && !pending[k];
        if (realEdit && e.dirty > r.t) {
          e.base = r.t;                                  // our unsaved edit is newer: keep it, it will be pushed
        } else {
          if (local !== null && local !== r.v) {
            try { nativeSet.call(LS, 'lexica.bak.' + k, local); } catch (x) {}   // safety copy
          }
          if (local !== r.v) { nativeSet.call(LS, k, r.v); changed = true; }
          e.base = r.t; e.dirty = 0;
        }
      } else if (pending[k]) {
        e.dirty = now;                                   // we are up to date, so the page change is real
      }
      delete pending[k];
    }
    for (k in pending) {                                 // changed before ready, nothing on the server
      e = m.keys[k] || (m.keys[k] = { base: 0, dirty: 0 });
      e.dirty = now;
      delete pending[k];
    }
    syncKeys().forEach(function (key) {                  // progress made before accounts existed
      if (!items[key] && !m.keys[key]) m.keys[key] = { base: 0, dirty: now };
    });
    saveMeta(m);
    if (changed) {
      refreshAvatars();
      try { window.dispatchEvent(new CustomEvent('lexica:profile-updated')); } catch (e) {}
    }
    if (changed && allowReload) reloadOnce();
    return changed;
  }

  function refreshAvatars() {
    try {
      var t = document.getElementById('lexicaProfileTop');
      if (t) paintAvatar(t, guestMode ? { n: 'Guest', p: '', c: 2 } : null);
      var mp = document.querySelector('#drw [data-lexica-menu-profile] span:first-child');
      if (mp) paintAvatar(mp, guestMode ? { n: 'Guest', p: '', c: 2 } : null);
    } catch (e) {}
  }

  var pullPromise = null, inflightPromise = null;
  function pullAndReconcile(allowReload) {
    var s = getSession();
    if (!s) return Promise.resolve(false);
    pullPromise = api({ action: 'pull', token: s.token }).then(function (r) {
      if (r && r.ok) {
        try { sessionStorage.setItem(PULL_KEY, String(Date.now())); } catch (e) {}
        ready = true;
        reconcile(r.items, allowReload);
        return true;
      }
      if (r && r.auth && !window.LEXICA_LOGIN_PAGE) { clearSession(); goLogin(); }
      return false;
    });
    return pullPromise;
  }

  function flush(keepalive, depth) {
    var s = getSession();
    if (!s) return Promise.resolve();
    if (!ready) return (pullPromise || pullAndReconcile(false)).then(function () { return ready ? flush(keepalive, depth) : undefined; });
    if (inflight) return (inflightPromise || Promise.resolve()).then(function () { return hasDirty() ? flush(keepalive, depth) : undefined; });
    var m = loadMeta(), items = {}, sent = {}, n = 0, k;
    for (k in m.keys) {
      if (!m.keys[k].dirty) continue;
      var v = nativeGet.call(LS, k);
      if (v === null) continue;
      items[k] = { v: v, base: m.keys[k].base };
      sent[k] = m.keys[k].dirty;
      n++;
    }
    if (!n) return Promise.resolve();
    inflight = true;
    inflightPromise = api({ action: 'push', token: s.token, items: items }, keepalive).then(function (r) {
      inflight = false;
      if (!r) return;
      if (r.ok) {
        var mm = loadMeta(), kk, e;
        for (kk in (r.ts || {})) { e = mm.keys[kk]; if (!e) continue; e.base = r.ts[kk]; if (e.dirty <= sent[kk]) e.dirty = 0; }
        (r.rejected || []).forEach(function (rk) { if (mm.keys[rk]) mm.keys[rk].dirty = 0; });   // never retry rejected items
        saveMeta(mm);
        if (r.conflicts && r.conflicts.length && !(depth > 0)) {
          return pullAndReconcile(true).then(function () { return flush(false, 1); });
        }
        if (hasDirty()) scheduleFlush();
      } else if (r.auth) {
        clearSession();
        if (!window.LEXICA_LOGIN_PAGE) goLogin();
      } else if (hasDirty()) {
        scheduleFlush();                                  // network problem: try again later
      }
    });
    return inflightPromise;
  }

  // Called by login.html right after a successful login.
  function syncOnLogin(username) {
    endGuest(false);                                      // the guest session turns into a real account
    ownerCheck(username);
    return pullAndReconcile(false).then(function () { return flush(); });
  }

  // Called after the username (or session token) changes, so progress is not mistaken for another person's.
  function renamed(username, token) {
    var s = getSession();
    if (!s) return;
    setSession({ token: token || s.token, username: username });
    var m = loadMeta(); m.owner = username; saveMeta(m);
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flush(true);
    else if (document.visibilityState === 'visible' && !window.LEXICA_LOGIN_PAGE && getSession()) {
      var lp = 0; try { lp = parseInt(sessionStorage.getItem(PULL_KEY) || '0', 10); } catch (e) {}
      if (Date.now() - lp > 10000) pullAndReconcile(false).then(function () { return flush(); });
    }
  });
  window.addEventListener('pagehide', function () { flush(true); });

  /* ---------- logout ---------- */
  function logout() {
    var s = getSession(), finished = false;
    function done() { if (finished) return; finished = true; clearSession(); location.replace('login.html'); }
    if (!s) { endGuest(true); return done(); }
    var timer = setTimeout(done, 7000);
    flush().catch(function () {}).then(function () {
      if (!hasDirty()) clearProgress();                   // everything is saved online: wipe this device
      return api({ action: 'logout', token: s.token });
    }).then(function () { clearTimeout(timer); done(); }, function () { clearTimeout(timer); done(); });
  }

  window.LexicaAuth = {
    api: api, getSession: getSession, setSession: setSession, clearSession: clearSession,
    logout: logout, safeNext: safeNext, syncOnLogin: syncOnLogin, renamed: renamed,
    getProfile: getProfile, saveProfile: saveProfile, paintAvatar: paintAvatar,
    colorIndex: colorIndex, PALETTE: PALETTE, NAME_MAX: NAME_MAX,
    passwordProblem: passwordProblem, attachMeter: attachMeter,
    isGuest: isGuest, startGuest: startGuest, endGuest: endGuest,
    flushNow: function () { clearTimeout(flushTimer); return flush(); },
    isSynced: function () { return !isGuest() && ready && !hasDirty(); }
  };

  /* ---------- page gate ---------- */
  if (window.LEXICA_LOGIN_PAGE) return;

  var session = getSession(), guestMode = false;
  if (!session) {
    // Guests may use every learning page, but never the account page.
    if (isGuest() && !/profile\.html$/.test(location.pathname)) guestMode = true;
    else { if (guestInfo() && !isGuest()) endGuest(true); goLogin(); return; }   // expired guest: wipe and ask to sign in
  }

  // One-time migration: copy legacy athoi* keys to othoy* if othoy* is absent
  try {
    for (var mi = 0; mi < LS.length; mi++) {
      var mk = LS.key(mi);
      if (mk && mk.indexOf('athoi') === 0) {
        var nk = 'othoy' + mk.slice(5);
        if (nativeGet.call(LS, nk) === null) nativeSet.call(LS, nk, nativeGet.call(LS, mk));
      }
    }
  } catch (e) {}

  if (!guestMode) ownerCheck(session.username);   // runs before the page reads its progress

  var last = 0;
  try { last = parseInt(sessionStorage.getItem(CHECK_KEY) || '0', 10); } catch (e) {}
  if (!guestMode && Date.now() - last > RECHECK_MS) {
    api({ action: 'me', token: session.token }).then(function (r) {
      if (r && r.ok) { try { sessionStorage.setItem(CHECK_KEY, String(Date.now())); } catch (e) {} }
      else if (r && r.auth) { clearSession(); goLogin(); }
    });
  }

  var lastPull = 0;
  try { lastPull = parseInt(sessionStorage.getItem(PULL_KEY) || '0', 10); } catch (e) {}
  var onProfilePage = /profile\.html$/.test(location.pathname);
  if (guestMode) { /* nothing is sent anywhere: progress stays in this browser */ }
  else if (!onProfilePage && Date.now() - lastPull < PULL_EVERY_MS) { ready = true; if (hasDirty()) scheduleFlush(); }
  else pullAndReconcile(!onProfilePage).then(function () { return flush(); });

  /* ---------- top bar: profile picture button (next to the theme switch) + menu entries ---------- */
  function displayName() { return guestMode ? 'Guest' : (getProfile().n || session.username); }

  function addHeaderButton() {
    var tsw = document.getElementById('tsw');
    if (!tsw || window.LEXICA_NO_AVATAR || document.getElementById('lexicaProfileTop')) return;
    var a = document.createElement('a');
    a.id = 'lexicaProfileTop';
    a.href = 'profile.html';
    if (document.getElementById('menuList')) a.className = 'studio';   // Studio page uses a slightly smaller top bar
    var label = guestMode ? 'Guest mode: sign in to save your progress' : 'Profile: ' + displayName();
    if (guestMode) a.href = 'login.html?next=' + encodeURIComponent(currentTarget());
    a.title = label;
    a.setAttribute('aria-label', label);
    paintAvatar(a, guestMode ? { n: 'Guest', p: '', c: 2 } : null);
    tsw.parentNode.insertBefore(a, tsw.nextSibling);
  }

  var LOGOUT_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>';

  function addMenuItem() {
    // Classic pages: side drawer
    var nav = document.querySelector('#drw nav');
    if (nav && !nav.querySelector('[data-lexica-menu-logout]')) {
      var h = document.createElement('h4');
      h.textContent = 'Account';
      var pa = document.createElement('a');
      pa.href = guestMode ? 'login.html?next=' + encodeURIComponent(currentTarget()) : 'profile.html';
      pa.setAttribute('data-lexica-menu-profile', '1');
      var av = document.createElement('span');
      av.style.cssText = 'width:26px;height:26px;border-radius:50%;overflow:hidden;display:grid;place-items:center;flex:none;font-size:13px;font-weight:700';
      paintAvatar(av, guestMode ? { n: 'Guest', p: '', c: 2 } : null);
      var pn = document.createElement('span');
      pn.textContent = guestMode ? 'Guest \u00b7 Sign in to save progress' : 'Profile \u00b7 ' + displayName();
      pa.appendChild(av);
      pa.appendChild(pn);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-lexica-menu-logout', '1');
      btn.style.cssText = 'display:flex;align-items:center;gap:12px;width:100%;padding:13px 14px;border:0;border-radius:14px;background:none;color:var(--ink);font:inherit;font-weight:600;text-align:left;cursor:pointer';
      btn.innerHTML = LOGOUT_ICON;
      var span = document.createElement('span');
      span.textContent = guestMode ? 'End guest session' : 'Log out \u00b7 ' + session.username;
      btn.appendChild(span);
      btn.addEventListener('mouseenter', function () { btn.style.background = 'var(--sf2)'; });
      btn.addEventListener('mouseleave', function () { btn.style.background = 'none'; });
      btn.addEventListener('click', function () { if (!guestMode || confirm('End guest session? Your guest progress on this device will be deleted.')) logout(); });
      nav.appendChild(h);
      nav.appendChild(pa);
      var tw = document.createElement('a');
      tw.href = 'collab.html';
      tw.setAttribute('data-lexica-menu-twin', '1');
      tw.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg><span>' + (IS_OTHOY ? 'Othoy \u00d7 Lexica' : 'Lexica \u00d7 Othoy') + '</span>';
      nav.appendChild(tw);
      nav.appendChild(btn);
    }
    // Studio page: full-screen menu
    var list = document.getElementById('menuList');
    if (list && !list.querySelector('[data-lexica-menu-profile]')) {
      var pl = document.createElement('a');
      pl.href = guestMode ? 'login.html?next=' + encodeURIComponent(currentTarget()) : 'profile.html';
      pl.setAttribute('data-lexica-menu-profile', '1');
      pl.textContent = guestMode ? 'Sign in to save progress' : 'Profile';
      list.appendChild(pl);
    }
    if (list && !list.querySelector('[data-lexica-menu-twin]')) {
      var tl = document.createElement('a');
      tl.href = 'collab.html';
      tl.setAttribute('data-lexica-menu-twin', '1');
      tl.textContent = IS_OTHOY ? 'Othoy \u00d7 Lexica' : 'Lexica \u00d7 Othoy';
      list.appendChild(tl);
    }
    if (list && !list.querySelector('[data-lexica-menu-logout]')) {
      var a = document.createElement('a');
      a.href = '#logout';
      a.setAttribute('data-lexica-menu-logout', '1');
      a.textContent = guestMode ? 'End guest session' : 'Log out';
      a.style.color = 'var(--dim)';
      a.addEventListener('click', function (e) { e.preventDefault(); if (!guestMode || confirm('End guest session? Your guest progress on this device will be deleted.')) logout(); });
      list.appendChild(a);
    }
  }

  function addControls() {
    var st = document.createElement('style');
    st.textContent =
      '#lexicaProfileTop{flex:none;display:grid;place-items:center;overflow:hidden;box-sizing:border-box;width:38px;height:38px;margin:0 0 0 8px;padding:0;border-radius:50%;' +
      'border:2px solid var(--ln,var(--line,rgba(128,128,128,.45)));font-family:inherit;font-weight:700;font-size:15px;line-height:1;text-decoration:none;cursor:pointer;transition:border-color .2s,transform .2s}' +
      '#lexicaProfileTop:hover{border-color:var(--pr,var(--gold,currentColor))}#lexicaProfileTop:active{transform:scale(.94)}' +
      '#lexicaProfileTop.studio{width:36px;height:36px;margin:0}' +
      // Very narrow phones: keep every header button on screen.
      '@media(max-width:340px){header .hb{width:32px;height:32px;margin-right:4px}#lexicaProfileTop,#lexicaProfileTop.studio{width:32px;height:32px}#lexicaProfileTop{margin-left:4px}#lexicaProfileTop.studio{margin-left:0}.pills{gap:5px}.pills .pill{padding:0 10px;letter-spacing:.06em}}';
    document.head.appendChild(st);
    var wire = document.querySelectorAll('[data-lexica-logout]');
    for (var i = 0; i < wire.length; i++) wire[i].addEventListener('click', function (e) { e.preventDefault(); logout(); });
    var tsw = document.getElementById('tsw');
    var header = tsw && tsw.closest('header');
    var logo = header && header.querySelector('.logo');
    var back = header && header.querySelector('.back-home');
    if (back && logo && back.parentNode === logo.parentNode) logo.parentNode.insertBefore(back, logo);
    addHeaderButton();
    addMenuItem();
    // Some pages rebuild their menu; put the items back if that happens.
    ['drw', 'menuList'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && window.MutationObserver) new MutationObserver(addMenuItem).observe(el, { childList: true });
    });
    // Keep the avatar fresh when the profile changes in another tab.
    window.addEventListener('storage', function (e) {
      if (e.key !== PROFILE_KEY) return;
      var t = document.getElementById('lexicaProfileTop');
      if (t) paintAvatar(t);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addControls); else addControls();

  /* ---------- "feels slow?" toast: suggests the lighter Light / Dark themes ----------
   * Watches the frame rate for a few seconds on the heavy themes (Vivid, Studio). If the page
   * is struggling, a small pop-up appears at the bottom. It hides itself after a while,
   * or the person can close it with the cross. Add ?slowtest to any page URL to preview it. */
  (function () {
    var TIP_KEY = 'lexicaThemeTip';     // starts with "lexicaTheme", so it is NOT synced to the account
    var HEAVY = { vivid: 1, studio: 1 };
    var AUTO_HIDE_MS = 14000, SNOOZE_SHOWN = 6 * 3600e3, SNOOZE_CLOSED = 7 * 86400e3;
    var force = /[?&]slowtest\b/.test(location.search);
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

    var THEME_LS_KEY = window.LEXICA_THEME_KEY || ((document.documentElement.lang === 'bn' || nativeGet.call(LS, 'othoyথিম') !== null || nativeGet.call(LS, 'athoiথিম') !== null) ? 'othoyথিম' : 'lexicaTheme');
    function theme() { try { return LS.getItem(THEME_LS_KEY) || 'vivid'; } catch (e) { return 'vivid'; } }
    function snoozed() { try { return Date.now() < parseInt(nativeGet.call(LS, TIP_KEY) || '0', 10); } catch (e) { return false; } }
    function snooze(ms) { try { nativeSet.call(LS, TIP_KEY, String(Date.now() + ms)); } catch (e) {} }

    function switchTo(th) {
      try { nativeSet.call(LS, THEME_LS_KEY, th); } catch (e) {}
      if (/lexica-studio\.html$/.test(location.pathname)) location.href = 'index.html';
      else location.reload();
    }

    function show() {
      if (document.getElementById('lexicaLiteTip') || !document.body) return;
      snooze(SNOOZE_SHOWN);
      var st = document.createElement('style');
      st.textContent =
        '#lexicaLiteTip{position:fixed;left:50%;bottom:var(--lt-b,18px);z-index:2147483000;box-sizing:border-box;width:min(460px,calc(100vw - 24px));' +
        'display:grid;grid-template-columns:1fr auto;gap:10px 8px;align-items:start;padding:14px 12px 16px 16px;border-radius:16px;overflow:hidden;' +
        'background:rgba(18,18,26,.97);color:#f1eef8;border:1px solid rgba(255,255,255,.2);box-shadow:0 18px 50px -12px rgba(0,0,0,.75);' +
        'font:500 14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;transform:translate(-50%,28px);opacity:0;' +
        'transition:transform .45s cubic-bezier(.2,.8,.2,1),opacity .35s}' +
        '#lexicaLiteTip.on{transform:translate(-50%,0);opacity:1}' +
        '#lexicaLiteTip p{margin:0}#lexicaLiteTip p b{display:block;font-size:15px;margin-bottom:2px}' +
        '#lexicaLiteTip p span{color:#c9c4d8;font-weight:400}' +
        '#lexicaLiteTip .lt-acts{grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap}' +
        '#lexicaLiteTip .lt-acts button{border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.08);color:inherit;font:inherit;font-weight:700;font-size:13.5px;' +
        'line-height:1;padding:10px 14px;border-radius:99px;cursor:pointer}' +
        '#lexicaLiteTip .lt-acts button.go{background:#f1eef8;color:#14121c;border-color:transparent}' +
        '#lexicaLiteTip .lt-acts button:hover{filter:brightness(1.12)}' +
        '#lexicaLiteTip .lt-x{width:32px;height:32px;margin:-6px -4px 0 0;border:0;border-radius:50%;background:none;color:#c9c4d8;font:inherit;font-size:18px;line-height:1;cursor:pointer;display:grid;place-items:center}' +
        '#lexicaLiteTip .lt-x:hover{background:rgba(255,255,255,.12);color:#fff}' +
        '#lexicaLiteTip button:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
        '#lexicaLiteTip .lt-bar{position:absolute;left:0;bottom:0;height:3px;width:100%;background:#a78bfa;transform-origin:left;animation:lexTipBar ' + AUTO_HIDE_MS + 'ms linear forwards}' +
        '#lexicaLiteTip:hover .lt-bar,#lexicaLiteTip:focus-within .lt-bar{animation-play-state:paused}' +
        '@keyframes lexTipBar{to{transform:scaleX(0)}}' +
        '@media(prefers-reduced-motion:reduce){#lexicaLiteTip{transition:none}#lexicaLiteTip .lt-bar{animation:none;display:none}}';
      document.head.appendChild(st);

      // Sit above the phone bottom bar on pages that have one.
      var nm = document.querySelector('nav.m'), lift = 18;
      if (nm && getComputedStyle(nm).display !== 'none') lift = nm.offsetHeight + 14;
      var t = document.createElement('div');
      t.id = 'lexicaLiteTip';
      t.setAttribute('role', 'status');
      t.setAttribute('aria-live', 'polite');
      t.style.setProperty('--lt-b', 'calc(' + lift + 'px + env(safe-area-inset-bottom,0px))');
      t.innerHTML =
        '<p><b>Feeling slow?</b><span>Switch to a lighter theme. Light and Dark run smoothly on any device.</span></p>' +
        '<button type="button" class="lt-x" aria-label="Close">\u00d7</button>' +
        '<div class="lt-acts"><button type="button" class="go" data-th="light">Use Light</button><button type="button" data-th="dark">Use Dark</button></div>' +
        '<i class="lt-bar"></i>';
      document.body.appendChild(t);

      var gone = false, fallback = null;
      function hide(closedByUser) {
        if (gone) return; gone = true; clearTimeout(fallback);
        if (closedByUser) snooze(SNOOZE_CLOSED);
        t.classList.remove('on');
        setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 500);
      }
      t.querySelector('.lt-x').addEventListener('click', function () { hide(true); });
      [].forEach.call(t.querySelectorAll('[data-th]'), function (b) { b.addEventListener('click', function () { switchTo(b.dataset.th); }); });
      t.querySelector('.lt-bar').addEventListener('animationend', function () { hide(false); });   // pauses while hovered
      if (reduce) fallback = setTimeout(function () { hide(false); }, AUTO_HIDE_MS);
      requestAnimationFrame(function () { requestAnimationFrame(function () { t.classList.add('on'); }); });
    }

    function watch() {
      var last = 0, samples = [], windows = 0, raf = window.requestAnimationFrame;
      function slow(list) {
        var s = list.slice().sort(function (x, y) { return x - y; });
        var median = s[s.length >> 1], bad = 0;
        for (var i = 0; i < list.length; i++) if (list[i] > 50) bad++;
        return median > 30 || bad / list.length > 0.3;     // under ~33 fps, or lots of long stalls
      }
      function tick(now) {
        if (document.hidden) { last = 0; samples = []; }
        else {
          if (last && now - last < 1000) samples.push(now - last);
          last = now;
        }
        if (samples.length >= 90) {
          if (slow(samples)) { show(); return; }
          samples = []; last = 0;
          if (++windows >= 4) return;                        // looked 4 times, the device is fine
        }
        raf(tick);
      }
      raf(tick);
    }

    function init() {
      if (!HEAVY[theme()] && !force) return;
      if (force) { setTimeout(show, 600); return; }
      if (snoozed()) return;
      setTimeout(watch, 2500);                               // let the page finish loading first
    }
    if (document.readyState === 'complete') init(); else window.addEventListener('load', init);
  })();
})();
