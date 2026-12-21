/**
 * St. Anthony Koodarayogam – order confirmation emails (free).
 *
 * Runs inside the group Gmail account (script.google.com) every 5 minutes:
 * finds new orders with emailStatus "pending", emails the member a copy of
 * their order (CC the group Gmail), then marks the order "sent".
 *
 * Setup (once): paste this file and appsscript.json into a new Apps Script
 * project owned by the group Gmail, run `setup` and approve the permissions.
 * See README.md, "Order confirmation emails".
 *
 * Gmail limit: a free account can email ~100 recipients a day. Each order uses
 * 2 (member + CC), so about 50 a day; extras go out automatically the next day.
 */

var PROJECT_ID = 'st-anthony-koodarayogam';
var SITE_URL = 'https://stanthony-koodarayogam.github.io/StMarys2027Perunnal/';
// 'live' = the real website. Add 'dev' while testing from localhost.
var ENVS = ['live'];
var DEV_SITE_URL = 'http://localhost:5510/';
var BATCH = 20;

var BASE = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID + '/databases/(default)/documents';

/** Run once by hand: creates the 5-minute timer. */
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sendPendingEmails') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sendPendingEmails').timeBased().everyMinutes(5).create();
  Logger.log('Timer created. Checking the database now…');
  testConnection();
}

/** Safe check: reads settings and counts pending emails, sends nothing. */
function testConnection() {
  ENVS.forEach(function (env) {
    var cfg = getConfig(env);
    var pending = findPending(env);
    Logger.log(env + ': settings ' + (cfg ? 'found' : 'NOT saved yet') + ', ' + pending.length + ' email(s) waiting. Mail quota left today: ' + MailApp.getRemainingDailyQuota());
  });
}

/** Called by the timer. */
function sendPendingEmails() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    var me = Session.getEffectiveUser().getEmail();
    ENVS.forEach(function (env) {
      var cfg = getConfig(env) || {};
      findPending(env).forEach(function (doc) {
        if (MailApp.getRemainingDailyQuota() < 2) return;   // try again tomorrow
        var o = doc.data;
        try {
          if (!o.email || !o.ordering) { markOrder(doc.name, 'none', ''); return; }
          var mail = buildEmail(o, cfg, env);
          MailApp.sendEmail({
            to: o.email, cc: me, replyTo: me, name: 'St. Anthony Koodarayogam',
            subject: mail.subject, body: mail.text, htmlBody: mail.html
          });
          markOrder(doc.name, 'sent', '');
        } catch (err) {
          Logger.log('Email failed for ' + doc.name + ': ' + err);
          markOrder(doc.name, 'failed', String(err).slice(0, 300));
        }
      });
    });
  } finally {
    lock.releaseLock();
  }
}

// ---------- email ----------
function money(n) { n = Number(n) || 0; return '$' + (n % 1 ? n.toFixed(2) : String(n)); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function prettyCode(c) { return String(c || '').replace(/(.{4})(?=.)/g, '$1-'); }

function buildEmail(o, cfg, env) {
  var items = {};
  (cfg.items || []).forEach(function (it) { items[it.id] = it; });
  var total = 0, tbd = 0;
  var lines = (o.lines || []).map(function (l) {
    var known = !!items[l.item];
    var it = items[l.item] || { name: l.item, sizes: [] };
    var price = typeof it.price === 'number' ? it.price : (known && typeof l.price === 'number' ? l.price : null);
    var size = '';
    (it.sizes || []).forEach(function (z) { if (z.id === l.size) size = ' – ' + z.label; });
    if (price == null) tbd += l.qty; else total += price * l.qty;
    return { text: l.qty + ' × ' + it.name + size, amount: price == null ? 'Price to be confirmed' : money(price * l.qty) };
  });
  var payees = (cfg.payees || []).filter(function (p) { return p.name; });
  var url = (env === 'dev' ? DEV_SITE_URL : SITE_URL) + '#/status/' + o.statusCode;
  var memo = o.fullName + ' – ' + o.familyName;
  var tbdText = tbd ? '(+ ' + tbd + ' item' + (tbd > 1 ? 's' : '') + ' with price to be confirmed – we will let you know the amount.)' : '';
  var payNames = payees.map(function (p) { return p.name; }).join(' or ');
  var k = o.kerala || {};
  var ship = o.shipping === 'Kerala'
    ? 'Ship to Kerala: ' + [k.firstName + ' ' + k.lastName, k.address, k.apt, k.city, k.state, k.pin, k.phone].filter(function (x) { return x && String(x).trim(); }).join(', ')
    : 'Ship to USA';

  var subject = (env === 'dev' ? '[TEST] ' : '') + 'Your Perunnal 2027 outfit order – ' + money(total) + (tbd ? ' + TBD' : '');

  var text = 'Thank you for submitting your order for the St. Anthony Koodarayogam Perunnal procession outfits!\n\n' +
    'Name: ' + o.fullName + '\nFamily Name (Veetuperu): ' + o.familyName + '\n\n' +
    lines.map(function (l) { return '  ' + l.text + '  ' + l.amount; }).join('\n') + '\n' +
    '  TOTAL: ' + money(total) + '\n' + (tbdText ? tbdText + '\n' : '') + '\n' + ship + '\n\n' +
    'Please complete your order by sending ' + money(total) + ' via Zelle to one of:\n' +
    payees.filter(function (p) { return p.zelle; }).map(function (p) { return '  • ' + p.zelle + ' (' + p.name + ' – Committee Member)'; }).join('\n') + '\n' +
    (payNames ? 'Or pay by cash, or by check payable to ' + payNames + '.\n' : '') +
    'Memo: please include your Full Name and Family Name (Veetuperu) so we can match your payment to your order: ' + memo + '\n\n' +
    'Order code: ' + prettyCode(o.statusCode) + '\nCheck your payment and delivery status any time: ' + url + '\n\n' +
    'Questions? Just reply to this email.\n\nSt. Anthony Koodarayogam\nSt. Mary\'s Knanaya Catholic Parish, Morton Grove';

  var brown = '#5A2E17', gold = '#B8913F', cream = '#FBF6EC';
  var html = '<div style="background:' + cream + ';padding:20px;font-family:Arial,Helvetica,sans-serif;color:#33200F">' +
    '<div style="max-width:560px;margin:0 auto;background:#FFFDF8;border:1px solid #E6D8BE;border-radius:14px;padding:22px">' +
    '<div style="color:' + gold + ';font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:bold">St. Anthony Koodarayogam · Perunnal 2027</div>' +
    '<h1 style="color:' + brown + ';font-family:Georgia,serif;font-size:26px;margin:6px 0 10px">Thank you, ' + esc(String(o.fullName).split(' ')[0]) + '!</h1>' +
    '<p>We received your order for the Perunnal procession outfits.</p>' +
    '<p style="margin:0 0 12px"><b>' + esc(o.fullName) + '</b> · ' + esc(o.familyName) + '</p>' +
    '<table style="width:100%;border-collapse:collapse;font-size:15px">' +
    lines.map(function (l) { return '<tr><td style="padding:6px 0;border-top:1px solid #E6D8BE">' + esc(l.text) + '</td><td style="padding:6px 0;border-top:1px solid #E6D8BE;text-align:right">' + esc(l.amount) + '</td></tr>'; }).join('') +
    '<tr><td style="padding:8px 0;border-top:2px solid #EBD9AE;font-weight:bold;color:' + brown + ';font-size:18px">Total</td><td style="padding:8px 0;border-top:2px solid #EBD9AE;text-align:right;font-weight:bold;color:' + brown + ';font-size:18px">' + money(total) + '</td></tr></table>' +
    (tbdText ? '<p style="background:#FBEFD0;color:#8A5A00;padding:8px 10px;border-radius:8px;font-size:14px">' + esc(tbdText) + '</p>' : '') +
    '<p style="font-size:14px;color:#74604E">' + esc(ship) + '</p>' +
    '<h2 style="color:' + brown + ';font-family:Georgia,serif;font-size:20px;margin:18px 0 6px">Please complete your order</h2>' +
    '<p>Send <b>' + money(total) + '</b> via Zelle to one of:</p><ul>' +
    payees.filter(function (p) { return p.zelle; }).map(function (p) { return '<li><b>' + esc(p.zelle) + '</b> – ' + esc(p.name) + ' (Committee Member)</li>'; }).join('') + '</ul>' +
    (payNames ? '<p>Or pay by cash, or by check payable to ' + esc(payNames) + '.</p>' : '') +
    '<p><b>Memo:</b> please include your Full Name and Family Name (Veetuperu) so we can match your payment: <i>' + esc(memo) + '</i></p>' +
    '<p style="margin:18px 0 6px">Your order code: <b style="font-family:Consolas,monospace;font-size:17px;color:' + brown + '">' + esc(prettyCode(o.statusCode)) + '</b></p>' +
    '<p><a href="' + esc(url) + '" style="display:inline-block;background:' + brown + ';color:#FFF7E6;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:bold">Check my order status</a></p>' +
    '<p style="font-size:13px;color:#74604E;margin-top:18px">Questions? Just reply to this email.<br>St. Anthony Koodarayogam · St. Mary\'s Knanaya Catholic Parish, Morton Grove</p>' +
    '</div></div>';
  return { subject: subject, text: text, html: html };
}

// ---------- Firestore (REST, using this Google account's own access) ----------
function call(method, url, body) {
  var res = UrlFetchApp.fetch(url, {
    method: method,
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROJECT_ID },
    payload: body ? JSON.stringify(body) : undefined,
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code === 404) return null;
  if (code >= 300) throw new Error('Firestore ' + code + ': ' + res.getContentText().slice(0, 300));
  return JSON.parse(res.getContentText() || '{}');
}
function getConfig(env) {
  var doc = call('get', BASE + '/envs/' + env + '/config/site');
  return doc ? decode({ mapValue: { fields: doc.fields || {} } }) : null;
}
function findPending(env) {
  var res = call('post', BASE + '/envs/' + env + ':runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'orders' }],
      where: { fieldFilter: { field: { fieldPath: 'emailStatus' }, op: 'EQUAL', value: { stringValue: 'pending' } } },
      limit: BATCH
    }
  }) || [];
  return res.filter(function (r) { return r.document; }).map(function (r) {
    return { name: r.document.name, data: decode({ mapValue: { fields: r.document.fields || {} } }) };
  });
}
function markOrder(name, status, error) {
  var url = 'https://firestore.googleapis.com/v1/' + name +
    '?updateMask.fieldPaths=emailStatus&updateMask.fieldPaths=emailedAt&updateMask.fieldPaths=emailError';
  call('patch', url, { fields: {
    emailStatus: { stringValue: status },
    emailedAt: { timestampValue: new Date().toISOString() },
    emailError: { stringValue: error || '' }
  } });
}
function decode(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return new Date(v.timestampValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  if ('mapValue' in v) {
    var out = {}, f = v.mapValue.fields || {};
    Object.keys(f).forEach(function (k) { out[k] = decode(f[k]); });
    return out;
  }
  return null;
}
