// Shared setup: Firebase, which data set we use (live / dev), default
// settings, and small helpers. Loaded first; everything hangs off window.KY.
(function(){
  'use strict';

  // Firebase web config: a public project identifier, not a secret.
  // Real access control lives in firestore.rules.
  var firebaseConfig = {
    apiKey: "AIzaSyAypH-Wjvx3Ff6j3D16qWouRMQzocNQdmg",
    authDomain: "st-anthony-koodarayogam.firebaseapp.com",
    projectId: "st-anthony-koodarayogam",
    storageBucket: "st-anthony-koodarayogam.firebasestorage.app",
    messagingSenderId: "165314634795",
    appId: "1:165314634795:web:9cb7f5af6bece4a23a366e"
  };

  // localhost works on the "dev" data set so test orders never mix with
  // real ones; ?emulator=1 on localhost uses the local Firebase emulator.
  var IS_LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var USE_EMULATOR = IS_LOCAL && /[?&]emulator=1\b/.test(location.search);
  var ENV = IS_LOCAL ? 'dev' : 'live';

  firebase.initializeApp(firebaseConfig);

  // App Check: an invisible reCAPTCHA score check (Google Cloud "Fraud
  // Defense", formerly reCAPTCHA Enterprise) proves requests come from
  // this site in a real browser, so scripts can't flood the database.
  // The site key is public, like the config above. Empty key = App Check off.
  // Localhost skips App Check unless this browser holds a debug token
  // that is registered in Firebase (App Check > Apps > Manage debug
  // tokens): localStorage.kyAppCheckDebug = '<token>'. An unregistered
  // token would block every database call, and tokens never go in code.
  var APP_CHECK_SITE_KEY = '6LcNwU0uAAAAAPL_yj1mtu6DyircStXtYTU5WfVZ';
  var debugToken = null;
  try { debugToken = localStorage.getItem('kyAppCheckDebug'); } catch (e) {}
  if (APP_CHECK_SITE_KEY && !USE_EMULATOR && firebase.appCheck && (!IS_LOCAL || debugToken)) {
    try {
      if (IS_LOCAL) self.FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
      firebase.appCheck().activate(new firebase.appCheck.ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY), true);
    } catch (e) { console.warn('App Check did not start', e); }
  }
  var auth = firebase.auth();
  var db = firebase.firestore();
  if (USE_EMULATOR) {
    auth.useEmulator('http://127.0.0.1:9099');
    db.useEmulator('127.0.0.1', 8080);
  }
  var envRef = db.collection('envs').doc(ENV);

  // Used until an admin saves Settings for the first time. People's phone
  // numbers and Zelle IDs are NOT here: they live only in the database.
  var DEFAULTS = {
    ordersOpen: false,
    deadline: null,
    announcement: '',
    shippingNote: '',
    keralaDisclaimer: 'Members choosing Kerala shipping are responsible for arranging and paying for onward shipment to the USA. The committee will not handle US delivery for Kerala orders.',
    items: [
      { id: 'saree', name: 'Saree', desc: '', note: 'Note: The saree comes with an unstitched blouse piece.', who: 'Ladies',
        price: 25, maxQty: 5, active: true, sizes: [] },
      { id: 'kurta', name: 'Kurta', desc: 'Choose how many in each size', who: 'Men',
        price: 25, maxQty: 5, active: true,
        sizes: [
          { id: 'S', label: 'Small (36)' }, { id: 'M', label: 'Medium (38)' },
          { id: 'L', label: 'Large (40)' }, { id: 'XL', label: 'Extra Large (42)' },
          { id: 'XXL', label: 'XXL (44)' }, { id: 'XXXL', label: '3XL (46)' }
        ] },
      { id: 'shawl', name: 'Brown Shawl / Dhawani', desc: 'For teen girls (13+), worn with your own cream skirt and blouse',
        who: 'Teen girls', price: null, maxQty: 5, active: true, sizes: [] }
    ],
    payees: [],     // [{ name, zelle }] set in Settings
    contacts: []    // [{ name, role, phone }] set in Settings
  };

  // Fixed feast facts (public parish information).
  var FEAST = {
    title: 'Solemn Feast of the Assumption of the Blessed Virgin Mary',
    church: "St. Mary's Knanaya Catholic Church",
    address: '7800 W. Lyons St., Morton Grove, IL 60053',
    parishPhone: '(847) 919-5279',
    kodiyettu: '2027-08-08',
    days: ['2027-08-13', '2027-08-14', '2027-08-15'],
    host: "St. Anthony Koodarayogam"
  };

  var PAYMENT_STATUSES = ['Pending', 'Paid', 'Partially paid', 'N/A'];
  var PAYMENT_METHODS = ['', 'Zelle', 'Cash', 'Check'];
  var DIST_STATUSES = ['Ordered', 'Shipped to Kerala', 'Ready for pickup', 'Delivered', 'N/A'];

  // ---------- settings ----------
  var settings = clone(DEFAULTS);
  var settingsLoaded = false;
  var listeners = [];
  function mergeSettings(data){
    var s = clone(DEFAULTS);
    Object.keys(data || {}).forEach(function(k){ s[k] = data[k]; });
    if (!Array.isArray(s.items) || !s.items.length) s.items = clone(DEFAULTS.items);
    // Sizes are set in code, not in Settings: always use the current list.
    s.items.forEach(function(it){
      DEFAULTS.items.forEach(function(d){
        if (d.id !== it.id) return;
        it.sizes = clone(d.sizes);
        // Older saved settings had the blouse-piece line as the description; it is now a note under the quantity.
        if (it.note === undefined) {
          it.note = d.note || '';
          if (/^with unstitched blouse piece\.?$/i.test((it.desc || '').trim())) it.desc = '';
        }
      });
    });
    return s;
  }
  function loadSettings(){
    return envRef.collection('config').doc('site').get().then(function(snap){
      settings = mergeSettings(snap.exists ? snap.data() : null);
      settingsLoaded = true;
      listeners.forEach(function(fn){ fn(settings); });
      return settings;
    }).catch(function(err){
      console.warn('Settings not loaded, using defaults:', err.code || err);
      settingsLoaded = true;
      return settings;
    });
  }
  function onSettings(fn){ listeners.push(fn); if (settingsLoaded) fn(settings); }

  function deadlineDate(s){
    var d = (s || settings).deadline;
    if (!d) return null;
    return d.toDate ? d.toDate() : new Date(d);
  }
  function ordersAreOpen(s){
    s = s || settings;
    if (!s.ordersOpen) return false;
    var d = deadlineDate(s);
    return !d || Date.now() < d.getTime();
  }

  // ---------- money ----------
  function itemById(id, s){
    var items = (s || settings).items || [];
    for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i];
    return null;
  }
  function sizeLabel(itemId, sizeId, s){
    var it = itemById(itemId, s);
    if (!it || !sizeId) return '';
    for (var i = 0; i < (it.sizes || []).length; i++) if (it.sizes[i].id === sizeId) return it.sizes[i].label;
    return sizeId;
  }
  // Current price wins; otherwise the price saved on the order line. A line for
  // an item we don't sell never uses the price it was sent with.
  function linePrice(line, s){
    var it = itemById(line.item, s);
    if (!it) return null;
    if (typeof it.price === 'number') return it.price;
    return typeof line.price === 'number' ? line.price : null;
  }
  // { total, unpricedQty } — unpriced = items whose price is still TBD.
  function orderTotal(lines, s){
    var total = 0, unpriced = 0;
    (lines || []).forEach(function(l){
      var p = linePrice(l, s);
      if (p == null) unpriced += l.qty; else total += p * l.qty;
    });
    return { total: total, unpricedQty: unpriced };
  }
  function money(n){
    n = Number(n) || 0;
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }
  function lineText(l, s){
    var it = itemById(l.item, s);
    var name = it ? it.name : l.item;
    var size = l.size ? ' – ' + sizeLabel(l.item, l.size, s) : '';
    return l.qty + ' × ' + name + size;
  }

  // ---------- helpers ----------
  function clone(o){ return JSON.parse(JSON.stringify(o)); }
  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
      return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
    });
  }
  // Status codes avoid look-alike characters (0/O, 1/I/L).
  var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function newStatusCode(){
    var bytes = new Uint8Array(12), out = '';
    crypto.getRandomValues(bytes);
    for (var i = 0; i < bytes.length; i++) out += CODE_CHARS[bytes[i] % CODE_CHARS.length];
    return out;
  }
  function prettyCode(c){ return String(c || '').replace(/(.{4})(?=.)/g, '$1-'); }
  function cleanCode(c){ return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function fmtDate(d, opts){
    if (!d) return '';
    if (d.toDate) d = d.toDate();
    if (typeof d === 'string') d = new Date(d.length === 10 ? d + 'T12:00:00' : d);
    return d.toLocaleDateString('en-US', opts || { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }
  function fmtDateTime(d){
    if (!d) return '';
    if (d.toDate) d = d.toDate();
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function siteUrl(){ return location.origin + location.pathname; }
  function statusUrl(code){ return siteUrl() + '#/status/' + code; }

  function toast(msg, kind){
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toast._t);
    toast._t = setTimeout(function(){ t.className = 'toast'; }, 2600);
  }
  function copyText(text, label){
    var done = function(){ toast((label || 'Copied') + ' ✓'); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, function(){ fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
  }
  function fallbackCopy(text){
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  if (IS_LOCAL) {
    document.addEventListener('DOMContentLoaded', function(){
      var b = document.createElement('div');
      b.className = 'test-badge';
      b.textContent = USE_EMULATOR ? 'EMULATOR' : 'TEST DATA (dev)';
      document.body.appendChild(b);
    });
  }

  window.KY = {
    recaptchaNote: function(){
      return APP_CHECK_SITE_KEY ? '<p class="muted recaptcha-note">This site is protected by reCAPTCHA and the Google ' +
        '<a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Privacy Policy</a> and ' +
        '<a href="https://policies.google.com/terms" target="_blank" rel="noopener">Terms of Service</a> apply.</p>' : '';
    },
    auth: auth, db: db, envRef: envRef, ENV: ENV, IS_LOCAL: IS_LOCAL, USE_EMULATOR: USE_EMULATOR,
    DEFAULTS: DEFAULTS, FEAST: FEAST,
    PAYMENT_STATUSES: PAYMENT_STATUSES, PAYMENT_METHODS: PAYMENT_METHODS, DIST_STATUSES: DIST_STATUSES,
    get settings(){ return settings; },
    loadSettings: loadSettings, onSettings: onSettings, mergeSettings: mergeSettings,
    ordersAreOpen: ordersAreOpen, deadlineDate: deadlineDate,
    itemById: itemById, sizeLabel: sizeLabel, linePrice: linePrice, orderTotal: orderTotal,
    money: money, lineText: lineText,
    esc: esc, newStatusCode: newStatusCode, prettyCode: prettyCode, cleanCode: cleanCode,
    fmtDate: fmtDate, fmtDateTime: fmtDateTime, siteUrl: siteUrl, statusUrl: statusUrl,
    toast: toast, copyText: copyText
  };
})();
