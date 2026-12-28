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
 * 2 (member + CC), so about 40 a day (some is kept in reserve); extras go out
 * automatically the next day.
 *
 * Guard rails against fake orders (anyone can type any email address):
 *  - At most PER_ADDRESS_PER_DAY emails to the same address per day. Extra ones
 *    are marked "held"; the committee can still use "Send the confirmation email
 *    again" on a real order, which skips this limit.
 *  - If more than FLOOD_LIMIT new orders arrive within FLOOD_WINDOW_MIN minutes,
 *    all emails pause and the group inbox gets one alert. Emails resume on their
 *    own once the waiting list is back to normal (e.g. the fake orders were
 *    deleted), or straight away if you run resumeEmails.
 *  - KEEP_IN_RESERVE of the daily Gmail limit is never used by this script.
 */

var PROJECT_ID = 'st-anthony-koodarayogam';
var SITE_URL = 'https://stanthony-koodarayogam.github.io/StMarys2027Perunnal/';
// 'live' = the real website. Add 'dev' while testing from localhost.
var ENVS = ['live'];
var DEV_SITE_URL = 'http://localhost:5510/';
var BATCH = 20;                 // emails sent per run (every 5 minutes)
var PER_ADDRESS_PER_DAY = 2;    // emails to one address per day
var FLOOD_WINDOW_MIN = 10;      // flood check: look at orders from the last 10 minutes...
var FLOOD_LIMIT = 20;           // ...more new orders waiting than this = pause
var RESUME_AT = 5;              // paused: resume once 5 or fewer emails are waiting
var KEEP_IN_RESERVE = 20;       // of Gmail's daily limit, never used by this script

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
    var paused = PropertiesService.getScriptProperties().getProperty('paused:' + env);
    Logger.log(env + ': settings ' + (cfg ? 'found' : 'NOT saved yet') + ', ' + pending.length + ' email(s) waiting' +
      (paused ? ', EMAILS PAUSED since ' + JSON.parse(paused).at : '') + '. Mail quota left today: ' + MailApp.getRemainingDailyQuota());
  });
}

/** Run by hand after an "emails paused" alert, once you've checked the orders. */
function resumeEmails() {
  var props = PropertiesService.getScriptProperties();
  ENVS.forEach(function (env) {
    props.deleteProperty('paused:' + env);
    // Orders already waiting were checked by a person: don't let them trip the pause again.
    props.setProperty('resumedAt:' + env, String(Date.now()));
  });
  Logger.log('Emails resumed. Waiting emails go out within 5 minutes.');
}

/** Called by the timer. */
function sendPendingEmails() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    var me = Session.getEffectiveUser().getEmail();
    var props = PropertiesService.getScriptProperties();
    ENVS.forEach(function (env) {
      var cfg = getConfig(env) || {};
      var pending = findPending(env);
      if (floodPaused(env, pending, me, props)) return;
      var sent = loadSentToday(props);
      pending.slice(0, BATCH).forEach(function (doc) {
        if (MailApp.getRemainingDailyQuota() < KEEP_IN_RESERVE + 2) return;   // try again tomorrow
        var o = doc.data;
        try {
          if (!o.email || !o.ordering) { markOrder(doc.name, 'none', ''); return; }
          var addr = String(o.email).trim().toLowerCase();
          if (!o.emailForce && (sent.counts[addr] || 0) >= PER_ADDRESS_PER_DAY) {
            markOrder(doc.name, 'held', 'Not sent: this address already got ' + PER_ADDRESS_PER_DAY +
              ' emails today. If the order is real, use "Send the confirmation email again".');
            return;
          }
          var mail = buildEmail(o, cfg, env);
          MailApp.sendEmail({
            to: o.email, cc: me, replyTo: me, name: 'St. Anthony Koodarayogam',
            subject: mail.subject, body: mail.text, htmlBody: mail.html
          });
          sent.counts[addr] = (sent.counts[addr] || 0) + 1;
          props.setProperty('sentToday', JSON.stringify(sent));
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

// ---------- guard rails ----------
function today() { return Utilities.formatDate(new Date(), 'America/Chicago', 'yyyy-MM-dd'); }
// { day, counts: { address: emails sent today } }. Starts fresh each day.
function loadSentToday(props) {
  var s = null;
  try { s = JSON.parse(props.getProperty('sentToday') || 'null'); } catch (e) {}
  return s && s.day === today() ? s : { day: today(), counts: {} };
}
// True = don't send this run. Pauses (with one alert) when too many new orders
// arrive at once; resumes on its own when the waiting list is small again.
function floodPaused(env, pending, me, props) {
  var key = 'paused:' + env;
  var paused = props.getProperty(key);
  if (paused) {
    if (pending.length > RESUME_AT) return true;
    props.deleteProperty(key);
    Logger.log(env + ': emails resumed (' + pending.length + ' waiting).');
    return false;
  }
  var cutoff = Math.max(Date.now() - FLOOD_WINDOW_MIN * 60000, Number(props.getProperty('resumedAt:' + env)) || 0);
  var recent = pending.filter(function (d) {
    var c = d.data.createdAt;
    return c instanceof Date && c.getTime() >= cutoff;
  }).length;
  if (recent <= FLOOD_LIMIT) return false;
  props.setProperty(key, JSON.stringify({ at: new Date().toISOString(), recent: recent }));
  var site = env === 'dev' ? DEV_SITE_URL : SITE_URL;
  MailApp.sendEmail({
    to: me, name: 'Perunnal order emails',
    subject: (env === 'dev' ? '[TEST] ' : '') + 'Order emails paused: ' + recent + ' orders in ' + FLOOD_WINDOW_MIN + ' minutes',
    body: recent + ' orders were submitted in the last ' + FLOOD_WINDOW_MIN + ' minutes, which is unusual, so confirmation emails are paused.\n\n' +
      'Please open the committee area (' + site + '#/admin), Orders tab, and check them.\n' +
      '- If they are fake: an owner deletes them. Emails resume by themselves once 5 or fewer are waiting.\n' +
      '- If they are real (for example, right after a WhatsApp announcement): open script.google.com, this project, choose resumeEmails at the top and click Run.\n\n' +
      'Members still see their order and code on screen; only the email copy waits.'
  });
  Logger.log(env + ': EMAILS PAUSED, ' + recent + ' new orders in ' + FLOOD_WINDOW_MIN + ' minutes.');
  return true;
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
  var toWhom = payees.filter(function (p) { return p.zelle; }).length > 1 ? 'to one of' : 'to';
  // The Kerala address isn't repeated here: it's free text anyone can fill in,
  // and the member typed it in themselves.
  var ship = o.shipping === 'Kerala'
    ? 'Ship to Kerala (to the address you entered on the order form)'
    : 'Ship to USA';

  var subject = (env === 'dev' ? '[TEST] ' : '') + 'Your Perunnal 2027 outfit order – ' + money(total) + (tbd ? ' + TBD' : '');

  var text = 'Thank you for submitting your order for the St. Anthony Koodarayogam Perunnal procession outfits!\n\n' +
    'Name: ' + o.fullName + '\nFamily Name (Veetuperu): ' + o.familyName + '\n\n' +
    lines.map(function (l) { return '  ' + l.text + '  ' + l.amount; }).join('\n') + '\n' +
    '  TOTAL: ' + money(total) + '\n' + (tbdText ? tbdText + '\n' : '') + '\n' + ship + '\n\n' +
    'Please complete your order by sending ' + money(total) + ' via Zelle ' + toWhom + ':\n' +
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
    '<p>Send <b>' + money(total) + '</b> via Zelle ' + toWhom + ':</p><ul>' +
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
      limit: 50
    }
  }) || [];
  return res.filter(function (r) { return r.document; }).map(function (r) {
    return { name: r.document.name, data: decode({ mapValue: { fields: r.document.fields || {} } }) };
  });
}
function markOrder(name, status, error) {
  var url = 'https://firestore.googleapis.com/v1/' + name +
    '?updateMask.fieldPaths=emailStatus&updateMask.fieldPaths=emailedAt&updateMask.fieldPaths=emailError' +
    '&updateMask.fieldPaths=emailForce';
  call('patch', url, { fields: {
    emailStatus: { stringValue: status },
    emailForce: { booleanValue: false },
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
