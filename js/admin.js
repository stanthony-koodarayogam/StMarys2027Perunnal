// Committee area (#/admin): Google sign-in, then what your role allows.
//   owner       everything, including Staff access
//   manager     everything for outfit orders, including Settings
//   treasurer   read all orders, update payments
//   distribution read all orders, update delivery
//   viewer      read only (dashboard + exports)
// The database rules enforce the same limits; this screen only hides buttons.
(function(){
  'use strict';
  var KY = window.KY, esc = KY.esc;
  var view, me = null, orders = [], unsub = null, tab = 'dash', filters = { q: '', pay: '', dist: '', ship: '', showNo: false, only: '' };
  var authUnsub = null;

  function can(what){
    if (!me) return false;
    if (me.owner) return true;
    var r = me.role;
    if (what === 'pay') return r === 'manager' || r === 'treasurer';
    if (what === 'dist') return r === 'manager' || r === 'distribution';
    if (what === 'manage') return r === 'manager';
    if (what === 'read') return !!r;
    return false;
  }
  function roleName(){ return me.owner ? 'Owner' : ({ manager: 'Manager', treasurer: 'Treasurer', distribution: 'Distribution', viewer: 'Viewer' })[me.role] || 'No role'; }

  // ---------- mount / auth ----------
  function mount(el){
    view = el;
    view.innerHTML = '<p class="muted" style="text-align:center;margin-top:40px">Loading…</p>';
    if (authUnsub) authUnsub();
    authUnsub = KY.auth.onAuthStateChanged(function(user){
      if (!user || user.isAnonymous || !user.email) { me = null; stopOrders(); stopPledges(); renderLogin(); return; }
      KY.db.collection('allowedUsers').doc(user.email).get().then(function(snap){
        if (!snap.exists) { me = null; renderNoAccess(user.email); return; }
        var d = snap.data();
        me = { email: user.email, name: d.name || user.displayName || user.email, owner: d.owner === true,
               role: (d.access && d.access.outfits) || '' };
        if (!can('read')) { renderNoAccess(user.email); return; }
        startOrders();
      }).catch(function(err){ console.error(err); renderNoAccess(user.email); });
    });
  }
  function unmount(){
    if (authUnsub) { authUnsub(); authUnsub = null; }
    stopOrders();
    stopPledges();
  }
  function renderLogin(){
    var standalone = KY.install.isInstalled();
    view.innerHTML = '<div class="hero"><div class="eyebrow">Committee</div><h1>Committee login</h1>' +
      '<p class="muted">For Koodarayogam committee members who manage orders.</p></div>' +
      '<div class="card">' +
      (standalone && KY.install.isIOS ? '<p class="notice warn">On iPhone, please sign in from <b>Safari</b>, not from the Home Screen icon. Google sign-in can’t open inside home-screen apps.</p>' : '') +
      '<button class="btn block" type="button" id="gBtn">Sign in with Google</button>' +
      '<p class="muted" style="margin-top:10px">Only people added by the site owner can see orders.</p></div>' +
      '<a class="btn ghost block" href="#/">Back to the site</a>';
    document.getElementById('gBtn').onclick = function(){
      var p = new firebase.auth.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      KY.auth.signInWithPopup(p).catch(function(err){
        console.error(err);
        if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') return;
        KY.toast(standalone ? 'Please open this page in Safari to sign in.' : 'Sign-in didn’t work. Please try again.', 'bad');
      });
    };
  }
  function renderNoAccess(email){
    view.innerHTML = '<h1>Committee login</h1><div class="card"><p class="notice warn">' + esc(email) +
      ' doesn’t have committee access yet. Ask the site owner to add you.</p>' +
      '<button class="btn ghost block" type="button" id="outBtn">Sign out</button></div>' +
      '<a class="btn ghost block" href="#/">Back to the site</a>';
    document.getElementById('outBtn').onclick = function(){ KY.auth.signOut(); };
  }

  // ---------- data ----------
  function startOrders(){
    stopOrders();
    renderShell();
    unsub = KY.envRef.collection('orders').orderBy('createdAt', 'desc').onSnapshot(function(snap){
      orders = snap.docs.map(function(d){ var o = d.data(); o.id = d.id; return o; });
      // The Prasudenthis tab doesn't use orders: don't redraw it.
      if (tab === 'pras') return;
      renderTab();
    }, function(err){
      console.error(err);
      document.getElementById('adminBody').innerHTML = '<p class="notice bad">Couldn’t load orders (' + esc(err.code) + ').</p>';
    });
  }
  function stopOrders(){ if (unsub) { unsub(); unsub = null; } orders = []; }

  function yesOrders(){ return orders.filter(function(o){ return o.ordering; }); }
  function expected(o){ return KY.orderTotal(o.lines).total; }

  // ---------- shell ----------
  function renderShell(){
    var tabs = [['dash', 'Dashboard'], ['orders', 'Orders'], ['exports', 'Exports']];
    if (can('pay')) tabs.push(['pras', 'Prasudenthis']);
    if (can('manage')) tabs.push(['settings', 'Settings']);
    if (me.owner) tabs.push(['people', 'Staff access']);
    if (!tabs.some(function(t){ return t[0] === tab; })) tab = 'dash';   // e.g. after signing in as someone else
    view.innerHTML =
      '<div class="spread" style="margin-bottom:10px"><div><h1 style="margin:0">Committee</h1>' +
      '<small class="muted">' + esc(me.name) + ' · ' + roleName() + (KY.ENV === 'dev' ? ' · <b style="color:#C0392B">TEST DATA</b>' : '') + '</small></div>' +
      '<div class="row"><a class="btn small ghost" href="#/">Site</a><button class="btn small ghost" type="button" id="outBtn">Sign out</button></div></div>' +
      '<div class="admin-tabs" role="tablist">' + tabs.map(function(t){
        return '<button type="button" role="tab" data-tab="' + t[0] + '"' + (t[0] === tab ? ' class="active" aria-selected="true"' : ' aria-selected="false"') + '>' + t[1] + '</button>';
      }).join('') + '</div><div id="adminBody"><p class="muted">Loading orders…</p></div>';
    document.getElementById('outBtn').onclick = function(){ KY.auth.signOut(); };
    view.querySelectorAll('[data-tab]').forEach(function(b){
      b.onclick = function(){
        tab = b.dataset.tab;
        view.querySelectorAll('[data-tab]').forEach(function(x){ x.classList.toggle('active', x === b); x.setAttribute('aria-selected', x === b); });
        renderTab();
      };
    });
  }
  function renderTab(){
    var body = document.getElementById('adminBody');
    if (!body) return;
    ({ dash: renderDash, orders: renderOrders, exports: renderExports, settings: renderSettings, people: renderPeople, pras: renderPras })[tab](body);
  }

  // ---------- dashboard ----------
  function counts(list, key){
    var c = {};
    list.forEach(function(o){ var k = o[key] || '—'; c[k] = (c[k] || 0) + 1; });
    return c;
  }
  function itemTotals(list){
    var t = {};
    list.forEach(function(o){
      (o.lines || []).forEach(function(l){
        var k = l.item + '|' + (l.size || '');
        t[k] = (t[k] || 0) + l.qty;
      });
    });
    return t;
  }
  function renderDash(body){
    var yes = yesOrders(), no = orders.length - yes.length;
    var exp = 0, rec = 0, tbd = 0;
    yes.forEach(function(o){ var t = KY.orderTotal(o.lines); exp += t.total; tbd += t.unpricedQty; rec += Number(o.amountPaid) || 0; });
    var ship = counts(yes, 'shipping'), pay = counts(yes, 'paymentStatus'), dist = counts(yes, 'distributionStatus'), mail = counts(yes, 'emailStatus');
    var tot = itemTotals(yes);
    // Each box opens the Orders tab showing the orders behind its number.
    var stat = function(v, l, go){ return '<button type="button" class="stat" data-go="' + go + '"><b>' + v + '</b><span>' + l + '</span></button>'; };
    var html = '<div class="stats">' +
      stat(yes.length, 'Orders', 'all') + stat(no, 'Not ordering', 'no') +
      stat(KY.money(exp), 'Expected' + (tbd ? ' (+' + tbd + ' TBD)' : ''), 'all') + stat(KY.money(rec), 'Received', 'paid') +
      stat(KY.money(Math.max(0, exp - rec)), 'Outstanding', 'owing') + stat(pay['Pending'] || 0, 'Payments pending', 'pending') +
      stat(ship['USA'] || 0, 'Ship to USA', 'usa') + stat(ship['Kerala'] || 0, 'Ship to Kerala', 'kerala') +
      '</div>';
    html += '<div class="card"><h3>Items to order from the vendor</h3><table class="summary">';
    (KY.settings.items || []).forEach(function(it){
      if (it.sizes && it.sizes.length) {
        var sum = 0;
        it.sizes.forEach(function(z){ sum += tot[it.id + '|' + z.id] || 0; });
        html += '<tr><td><b>' + esc(it.name) + '</b></td><td><b>' + sum + '</b></td></tr>';
        it.sizes.forEach(function(z){ html += '<tr><td style="padding-left:14px">' + esc(z.label) + '</td><td>' + (tot[it.id + '|' + z.id] || 0) + '</td></tr>'; });
      } else {
        html += '<tr><td><b>' + esc(it.name) + '</b></td><td><b>' + (tot[it.id + '|'] || 0) + '</b></td></tr>';
      }
    });
    html += '</table></div>';
    var pills = function(c){ return Object.keys(c).map(function(k){ return '<span class="pill">' + esc(k) + ': ' + c[k] + '</span>'; }).join(' ') || '<span class="muted">None yet</span>'; };
    html += '<div class="card"><h3>Payments</h3><div class="row wrap">' + pills(pay) + '</div></div>' +
      '<div class="card"><h3>Delivery</h3><div class="row wrap">' + pills(dist) + '</div></div>' +
      '<div class="card"><h3>Confirmation emails</h3><div class="row wrap">' + pills(mail) + '</div>' +
      '<p class="muted" style="margin:8px 0 0">“pending” emails go out within a few minutes. “held” means the same email address already got 2 emails that day (a guard against fake orders): open the order and tap “Send the confirmation email again” if it’s real.</p></div>';
    body.innerHTML = html;
    body.querySelectorAll('.stat[data-go]').forEach(function(b){ b.onclick = function(){ showOrders(b.dataset.go); }; });
  }

  // Switch to the Orders tab with a fresh filter for one dashboard box.
  var ONLY_LABELS = { no: 'People who said No', paid: 'Orders with money received', owing: 'Orders with money still owed' };
  function showOrders(go){
    filters = { q: '', pay: '', dist: '', ship: '', showNo: false, only: '' };
    if (go === 'no' || go === 'paid' || go === 'owing') filters.only = go;
    if (go === 'pending') filters.pay = 'Pending';
    if (go === 'usa') filters.ship = 'USA';
    if (go === 'kerala') filters.ship = 'Kerala';
    tab = 'orders';
    view.querySelectorAll('[data-tab]').forEach(function(x){ var on = x.dataset.tab === 'orders'; x.classList.toggle('active', on); x.setAttribute('aria-selected', on); });
    renderTab();
    window.scrollTo(0, 0);
  }

  // ---------- orders list ----------
  function payPill(s){ return s === 'Paid' ? 'ok' : s === 'Partially paid' ? 'warn' : s === 'Pending' ? 'bad' : ''; }
  function matches(o){
    if (filters.only === 'no') { if (o.ordering) return false; }
    else if (!filters.showNo && !o.ordering) return false;
    if (filters.only === 'paid' && !(Number(o.amountPaid) > 0)) return false;
    if (filters.only === 'owing' && !(o.ordering && expected(o) - (Number(o.amountPaid) || 0) > 0)) return false;
    if (filters.pay && o.paymentStatus !== filters.pay) return false;
    if (filters.dist && o.distributionStatus !== filters.dist) return false;
    if (filters.ship && o.shipping !== filters.ship) return false;
    if (filters.q) {
      var q = filters.q.toLowerCase();
      var hay = [o.fullName, o.familyName, o.phone, o.email, o.statusCode, KY.prettyCode(o.statusCode)].join(' ').toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  }
  function opts(list, val, blank){
    return (blank ? '<option value="">' + blank + '</option>' : '') + list.filter(Boolean).map(function(v){
      return '<option' + (v === val ? ' selected' : '') + '>' + esc(v) + '</option>';
    }).join('');
  }
  function renderOrders(body){
    body.innerHTML = '<div class="filters">' +
      '<input type="search" id="fq" placeholder="Search name, phone, email or code" value="' + esc(filters.q) + '">' +
      '<select id="fpay" aria-label="Payment">' + opts(KY.PAYMENT_STATUSES, filters.pay, 'All payments') + '</select>' +
      '<select id="fdist" aria-label="Delivery">' + opts(KY.DIST_STATUSES, filters.dist, 'All delivery') + '</select>' +
      '<select id="fship" aria-label="Shipping">' + opts(['USA', 'Kerala'], filters.ship, 'USA + Kerala') + '</select></div>' +
      (filters.only
        ? '<div class="notice spread" style="align-items:center"><span>Showing: <b>' + ONLY_LABELS[filters.only] + '</b></span><button class="btn small ghost" type="button" id="fonly">Show all</button></div>'
        : '<label class="switch" style="padding-top:0"><span>Include “not ordering” responses</span><input type="checkbox" id="fno"' + (filters.showNo ? ' checked' : '') + '></label>') +
      '<div id="orderList"></div>';
    var redraw = function(){
      var list = orders.filter(matches);
      document.getElementById('orderList').innerHTML = '<p class="muted">' + list.length + ' shown</p>' + (list.length ? list.map(function(o){
        if (!o.ordering) return '<button class="order-row" type="button" data-id="' + esc(o.id) + '"><div class="top"><span>' + esc(o.fullName) + '</span><span class="pill">Not ordering</span></div>' +
          '<div class="meta">' + esc(o.familyName) + ' · ' + esc(KY.fmtDateTime(o.createdAt)) + '</div></button>';
        var t = KY.orderTotal(o.lines);
        return '<button class="order-row" type="button" data-id="' + esc(o.id) + '"><div class="top"><span>' + esc(o.fullName) + '</span><span>' + KY.money(t.total) + (t.unpricedQty ? '+' : '') + '</span></div>' +
          '<div class="meta">' + esc(o.familyName) + ' · ' + esc((o.lines || []).map(function(l){ return KY.lineText(l); }).join(', ')) + '</div>' +
          '<div class="pills"><span class="pill ' + payPill(o.paymentStatus) + '">' + esc(o.paymentStatus) + '</span><span class="pill">' + esc(o.distributionStatus) + '</span><span class="pill">' + esc(o.shipping) + '</span></div></button>';
      }).join('') : '<p class="card flat muted">No orders match.</p>');
      document.querySelectorAll('.order-row').forEach(function(b){ b.onclick = function(){ openOrder(b.dataset.id); }; });
    };
    document.getElementById('fq').oninput = function(e){ filters.q = e.target.value.trim(); redraw(); };
    document.getElementById('fpay').onchange = function(e){ filters.pay = e.target.value; redraw(); };
    document.getElementById('fdist').onchange = function(e){ filters.dist = e.target.value; redraw(); };
    document.getElementById('fship').onchange = function(e){ filters.ship = e.target.value; redraw(); };
    if (filters.only) document.getElementById('fonly').onclick = function(){ filters.only = ''; renderOrders(body); };
    else document.getElementById('fno').onchange = function(e){ filters.showNo = e.target.checked; redraw(); };
    redraw();
  }

  // ---------- one order ----------
  function openOrder(id){
    var o = orders.filter(function(x){ return x.id === id; })[0];
    if (!o) return;
    var t = KY.orderTotal(o.lines), k = o.kerala || {};
    var payees = (KY.settings.payees || []).map(function(p){ return p.name; }).filter(Boolean);
    var html = '<h2 id="sheetTitle">' + esc(o.fullName) + '</h2><p class="muted" style="margin-top:-6px">' + esc(o.familyName) +
      (o.statusCode ? ' · ' + esc(KY.prettyCode(o.statusCode)) : '') + '<br>Submitted ' + esc(KY.fmtDateTime(o.createdAt)) + '</p>';
    if (!o.ordering) {
      html += '<p class="notice info">Responded “No, I will not be ordering”.</p>';
      if (me.owner) html += '<button class="btn ghost block" type="button" id="delBtn">Delete this response</button>';
      KY.openSheet(html);
      wireDelete(o);
      return;
    }
    html += '<table class="summary">' + (o.lines || []).map(function(l){
      var p = KY.linePrice(l);
      return '<tr><td>' + esc(KY.lineText(l)) + '</td><td>' + (p == null ? 'TBD' : KY.money(p * l.qty)) + '</td></tr>';
    }).join('') + '<tr class="totalrow"><td>Total</td><td>' + KY.money(t.total) + (t.unpricedQty ? ' + TBD' : '') + '</td></tr></table>';
    html += '<dl class="kv" style="margin:12px 0">' +
      '<dt>Phone</dt><dd><a href="tel:' + esc(String(o.phone).replace(/[^\d+]/g, '')) + '">' + esc(o.phone) + '</a></dd>' +
      '<dt>Email</dt><dd><a href="mailto:' + esc(o.email) + '">' + esc(o.email) + '</a></dd>' +
      '<dt>Ship to</dt><dd>' + esc(o.shipping) + '</dd>' +
      (o.shipping === 'Kerala' ? '<dt>Kerala</dt><dd>' + esc([k.firstName + ' ' + k.lastName, k.address, k.apt, k.city, k.state, k.pin, k.phone].filter(Boolean).join(', ')) + '</dd>' : '') +
      '<dt>Email copy</dt><dd>' + esc(o.emailStatus || '') +
        (o.emailError && (o.emailStatus === 'held' || o.emailStatus === 'failed') ? '<br><small class="muted">' + esc(o.emailError) + '</small>' : '') + '</dd>' +
      '</dl>';
    if (can('pay')) {
      html += '<div class="card flat"><h3>Payment</h3>' +
        '<label class="field"><span>Status</span><select id="ePay">' + opts(KY.PAYMENT_STATUSES, o.paymentStatus) + '</select></label>' +
        '<div class="grid2"><label class="field"><span>Method</span><select id="eMethod">' + opts(['Zelle', 'Cash', 'Check'], o.paymentMethod || '', '—') + '</select></label>' +
        '<label class="field"><span>Received by</span><select id="eBy">' + opts(payees.concat(['Other']), o.receivedBy || '', '—') + '</select></label></div>' +
        '<label class="field"><span>Amount received ($)</span><input id="eAmt" type="number" inputmode="decimal" min="0" step="0.01" value="' + (Number(o.amountPaid) || 0) + '"></label>' +
        '<label class="field"><span>Payment note</span><input id="ePayNote" type="text" maxlength="200" value="' + esc(o.paymentNote || '') + '"></label>' +
        '<button class="linkbtn" type="button" id="fullBtn">Mark paid in full (' + KY.money(t.total) + ')</button></div>';
    } else {
      html += '<p><b>Payment:</b> ' + esc(o.paymentStatus) + ' · ' + KY.money(o.amountPaid || 0) + ' received</p>';
    }
    if (can('dist')) {
      html += '<div class="card flat"><h3>Delivery</h3>' +
        '<label class="field"><span>Status</span><select id="eDist">' + opts(KY.DIST_STATUSES, o.distributionStatus) + '</select></label>' +
        '<label class="field"><span>Delivery note</span><input id="eDistNote" type="text" maxlength="200" value="' + esc(o.distributionNote || '') + '"></label></div>';
    } else {
      html += '<p><b>Delivery:</b> ' + esc(o.distributionStatus) + '</p>';
    }
    if (can('manage')) {
      html += '<label class="field"><span>Committee note (private)</span><textarea id="eNote" maxlength="500">' + esc(o.adminNote || '') + '</textarea></label>';
    }
    if (can('pay') || can('dist') || can('manage')) html += '<button class="btn block" type="button" id="saveBtn">Save changes</button>';
    if (can('manage') && o.emailStatus !== 'pending') html += '<button class="btn ghost block" style="margin-top:8px" type="button" id="resendBtn">Send the confirmation email again</button>';
    if (me.owner) html += '<button class="linkbtn" style="margin-top:12px;color:var(--bad)" type="button" id="delBtn">Delete this order</button>';
    if ((o.history || []).length) {
      html += '<details style="margin-top:12px"><summary>Change history</summary><ul class="list">' + o.history.slice().reverse().map(function(h){
        return '<li><small>' + esc(h.at ? KY.fmtDateTime(new Date(h.at)) : '') + ' · ' + esc(h.by) + '<br>' + esc(h.what) + '</small></li>';
      }).join('') + '</ul></details>';
    }
    KY.openSheet(html);
    var full = document.getElementById('fullBtn');
    if (full) full.onclick = function(){
      document.getElementById('ePay').value = 'Paid';
      document.getElementById('eAmt').value = t.total;
    };
    var save = document.getElementById('saveBtn');
    if (save) save.onclick = function(){ saveOrder(o, save); };
    var resend = document.getElementById('resendBtn');
    if (resend) resend.onclick = function(){
      update(o, { emailStatus: 'pending', emailForce: true }, null, 'Asked to resend confirmation email').then(function(){ KY.toast('Email queued ✓'); KY.closeSheet(); });
    };
    wireDelete(o);
  }
  function wireDelete(o){
    var del = document.getElementById('delBtn');
    if (!del) return;
    del.onclick = function(){
      if (!confirm('Delete ' + o.fullName + '’s ' + (o.ordering ? 'order' : 'response') + ' permanently? This can’t be undone.')) return;
      var batch = KY.db.batch();
      batch.delete(KY.envRef.collection('orders').doc(o.id));
      if (o.statusCode) batch.delete(KY.envRef.collection('status').doc(o.statusCode));
      batch.commit().then(function(){ KY.toast('Deleted'); KY.closeSheet(); }, function(e){ console.error(e); KY.toast('Couldn’t delete', 'bad'); });
    };
  }
  function val(id){ var el = document.getElementById(id); return el ? el.value : undefined; }
  function saveOrder(o, btn){
    var fields = {}, statusFields = {}, notes = [];
    if (can('pay')) {
      var amt = Math.round(parseFloat(val('eAmt') || '0') * 100) / 100;
      if (isNaN(amt) || amt < 0) { KY.toast('Amount must be a number', 'bad'); return; }
      fields.paymentStatus = val('ePay'); fields.paymentMethod = val('eMethod'); fields.receivedBy = val('eBy');
      fields.amountPaid = amt; fields.paymentNote = val('ePayNote').trim();
      statusFields.paymentStatus = fields.paymentStatus; statusFields.amountPaid = amt;
      if (fields.paymentStatus !== o.paymentStatus || amt !== (Number(o.amountPaid) || 0))
        notes.push('Payment: ' + fields.paymentStatus + ', ' + KY.money(amt) + (fields.paymentMethod ? ' by ' + fields.paymentMethod : '') + (fields.receivedBy ? ' to ' + fields.receivedBy : ''));
    }
    if (can('dist')) {
      fields.distributionStatus = val('eDist'); fields.distributionNote = val('eDistNote').trim();
      statusFields.distributionStatus = fields.distributionStatus;
      if (fields.distributionStatus !== o.distributionStatus) notes.push('Delivery: ' + fields.distributionStatus);
    }
    if (can('manage')) {
      fields.adminNote = val('eNote').trim();
      if (fields.adminNote !== (o.adminNote || '')) notes.push('Note updated');
    }
    btn.disabled = true; btn.textContent = 'Saving…';
    update(o, fields, statusFields, notes.join('; ') || 'Details saved').then(function(){
      KY.toast('Saved ✓'); KY.closeSheet();
    }).catch(function(err){
      console.error(err);
      btn.disabled = false; btn.textContent = 'Save changes';
      KY.toast(err.code === 'permission-denied' ? 'Your role can’t change that.' : 'Couldn’t save. Try again.', 'bad');
    });
  }
  function update(o, fields, statusFields, what){
    var ts = firebase.firestore.FieldValue.serverTimestamp();
    var f = Object.assign({}, fields, {
      updatedAt: ts, updatedBy: me.email,
      history: firebase.firestore.FieldValue.arrayUnion({ at: new Date().toISOString(), by: me.name || me.email, what: what })
    });
    var batch = KY.db.batch();
    batch.update(KY.envRef.collection('orders').doc(o.id), f);
    if (statusFields && o.statusCode && Object.keys(statusFields).length) {
      batch.update(KY.envRef.collection('status').doc(o.statusCode), Object.assign({}, statusFields, { updatedAt: ts }));
    }
    return batch.commit();
  }

  // ---------- exports ----------
  function csvCell(v){
    v = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;        // stop spreadsheet formulas
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function download(name, rows){
    var csv = '\uFEFF' + rows.map(function(r){ return r.map(csvCell).join(','); }).join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name + (KY.ENV === 'dev' ? '-TEST' : '') + '-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 2000);
  }
  function qtyColumns(){
    var cols = [];
    (KY.settings.items || []).forEach(function(it){
      if (it.sizes && it.sizes.length) it.sizes.forEach(function(z){ cols.push({ item: it.id, size: z.id, label: it.name + ' ' + z.label }); });
      else cols.push({ item: it.id, size: '', label: it.name });
    });
    return cols;
  }
  function qtyOf(o, col){
    var n = 0;
    (o.lines || []).forEach(function(l){ if (l.item === col.item && (l.size || '') === col.size) n += l.qty; });
    return n;
  }
  function itemsText(o){ return (o.lines || []).map(function(l){ return KY.lineText(l); }).join('; '); }
  var EXPORTS = {
    all: function(){
      var cols = qtyColumns();
      var rows = [['Order code', 'Submitted', 'Full name', 'Family name (Veetuperu)', 'Ordering', 'Phone', 'Email']
        .concat(cols.map(function(c){ return c.label; }))
        .concat(['Shipping', 'Kerala first name', 'Kerala last name', 'Kerala address', 'Apartment', 'City', 'State', 'PIN', 'Kerala phone',
                 'Total expected', 'Items price TBD', 'Amount paid', 'Payment status', 'Method', 'Received by', 'Payment note',
                 'Delivery status', 'Delivery note', 'Committee note', 'Email copy'])];
      orders.forEach(function(o){
        var k = o.kerala || {}, t = KY.orderTotal(o.lines);
        rows.push([KY.prettyCode(o.statusCode), KY.fmtDateTime(o.createdAt), o.fullName, o.familyName, o.ordering ? 'Yes' : 'No', o.phone, o.email]
          .concat(cols.map(function(c){ return o.ordering ? qtyOf(o, c) : ''; }))
          .concat([o.shipping, k.firstName, k.lastName, k.address, k.apt, k.city, k.state, k.pin, k.phone,
                   o.ordering ? t.total : '', o.ordering ? t.unpricedQty : '', o.amountPaid, o.paymentStatus, o.paymentMethod, o.receivedBy, o.paymentNote,
                   o.distributionStatus, o.distributionNote, o.adminNote, o.emailStatus]));
      });
      download('all-orders', rows);
    },
    vendor: function(){
      var tot = itemTotals(yesOrders());
      var rows = [['Item', 'Size', 'Ship to USA', 'Ship to Kerala', 'Total']];
      var byShip = function(ship, col){ return yesOrders().filter(function(o){ return o.shipping === ship; }).reduce(function(n, o){ return n + qtyOf(o, col); }, 0); };
      qtyColumns().forEach(function(c){
        var it = KY.itemById(c.item);
        rows.push([it ? it.name : c.item, c.size ? KY.sizeLabel(c.item, c.size) : '', byShip('USA', c), byShip('Kerala', c), tot[c.item + '|' + c.size] || 0]);
      });
      download('vendor-totals', rows);
    },
    kerala: function(){
      var rows = [['First Name', 'Last Name', 'Address', 'Apartment, suite, etc.', 'City', 'State', 'PIN code', 'Phone', 'Items', 'Member', 'Veetuperu', 'Payment status']];
      yesOrders().filter(function(o){ return o.shipping === 'Kerala'; }).forEach(function(o){
        var k = o.kerala || {};
        rows.push([k.firstName, k.lastName, k.address, k.apt, k.city, k.state, k.pin, k.phone, itemsText(o), o.fullName, o.familyName, o.paymentStatus]);
      });
      download('kerala-shipping', rows);
    },
    payments: function(){
      var rows = [['Full name', 'Veetuperu', 'Phone', 'Order code', 'Expected', 'Price TBD items', 'Paid', 'Balance', 'Status', 'Method', 'Received by', 'Note']];
      yesOrders().forEach(function(o){
        var t = KY.orderTotal(o.lines), paid = Number(o.amountPaid) || 0;
        rows.push([o.fullName, o.familyName, o.phone, KY.prettyCode(o.statusCode), t.total, t.unpricedQty, paid, Math.max(0, t.total - paid),
                   o.paymentStatus, o.paymentMethod, o.receivedBy, o.paymentNote]);
      });
      download('payments', rows);
    },
    notordering: function(){
      var rows = [['Full name', 'Veetuperu', 'Responded']];
      orders.filter(function(o){ return !o.ordering; }).forEach(function(o){ rows.push([o.fullName, o.familyName, KY.fmtDateTime(o.createdAt)]); });
      download('not-ordering', rows);
    },
    print: function(){
      var list = yesOrders().filter(function(o){ return o.shipping === 'USA'; })
        .sort(function(a, b){ return (a.familyName + a.fullName).localeCompare(b.familyName + b.fullName); });
      var area = document.getElementById('printArea') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'printArea' }));
      area.innerHTML = '<h2>Perunnal 2027 outfits · USA distribution checklist</h2><p>Printed ' + esc(new Date().toLocaleString()) + ' · ' + list.length + ' orders</p>' +
        '<table><tr><th>✓</th><th>Name</th><th>Veetuperu</th><th>Phone</th><th>Items</th><th>Payment</th><th>Signature</th></tr>' +
        list.map(function(o){
          return '<tr><td>☐</td><td>' + esc(o.fullName) + '</td><td>' + esc(o.familyName) + '</td><td>' + esc(o.phone) + '</td><td>' + esc(itemsText(o)) +
            '</td><td>' + esc(o.paymentStatus) + '</td><td style="width:22%"></td></tr>';
        }).join('') + '</table>';
      document.body.classList.add('printing');
      setTimeout(function(){ window.print(); document.body.classList.remove('printing'); }, 50);
    }
  };
  function renderExports(body){
    var b = function(key, title, sub){
      return '<li><span><b>' + title + '</b><br><small class="muted">' + sub + '</small></span><button class="btn small" type="button" data-exp="' + key + '">' + (key === 'print' ? 'Print' : 'Download') + '</button></li>';
    };
    body.innerHTML = '<div class="card"><p class="muted">Files open in Excel, Numbers or Google Sheets. They contain members’ personal details: keep them private and delete them when you’re done.</p><ul class="list">' +
      b('all', 'All orders', 'Every response with all details') +
      b('vendor', 'Vendor totals', 'How many of each item and size, USA vs Kerala') +
      b('kerala', 'Kerala shipping list', 'Addresses in the vendor’s checkout order') +
      b('payments', 'Payments', 'Expected, paid and balance per member') +
      b('notordering', 'Not ordering', 'Members who answered No') +
      b('print', 'USA distribution checklist', 'Printable sign-off sheet') +
      '</ul></div>';
    body.querySelectorAll('[data-exp]').forEach(function(x){ x.onclick = function(){ EXPORTS[x.dataset.exp](); }; });
  }

  // ---------- settings ----------
  function dateInputValue(d){
    if (!d) return '';
    var p = function(n){ return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function renderSettings(body){
    var s = KY.mergeSettings(JSON.parse(JSON.stringify(KY.settings, function(k, v){ return k === 'deadline' ? undefined : v; })));
    s.deadline = KY.settings.deadline;
    var dl = KY.deadlineDate(s);
    var html = '<div class="card"><h3>Ordering</h3>' +
      '<label class="switch"><span>Ordering is open</span><input type="checkbox" id="sOpen"' + (s.ordersOpen ? ' checked' : '') + '></label>' +
      '<label class="field"><span>Last day to order</span><input type="date" id="sDeadline" value="' + dateInputValue(dl) + '"><small class="muted">Ordering closes automatically at the end of this day. Leave blank for no deadline.</small></label>' +
      '<label class="field"><span>Announcement on the Home page</span><textarea id="sAnn" maxlength="400">' + esc(s.announcement) + '</textarea></label>' +
      '<label class="field"><span>Shipping note (shown on the Delivery step)</span><input type="text" id="sShip" maxlength="200" value="' + esc(s.shippingNote) + '"></label>' +
      '<label class="field"><span>Kerala shipping disclaimer</span><textarea id="sKerala" maxlength="600">' + esc(s.keralaDisclaimer) + '</textarea></label></div>';
    html += '<div class="card"><h3>Outfits & prices</h3>';
    s.items.forEach(function(it, i){
      html += '<div class="settings-item" data-i="' + i + '"><div class="spread"><b>' + esc(it.name) + '</b>' +
        '<label class="row" style="font-weight:600">Show <input type="checkbox" data-f="active"' + (it.active !== false ? ' checked' : '') + ' style="width:22px;height:22px"></label></div>' +
        '<label class="field"><span>Name</span><input type="text" data-f="name" maxlength="60" value="' + esc(it.name) + '"></label>' +
        '<label class="field"><span>For</span><input type="text" data-f="who" maxlength="40" value="' + esc(it.who || '') + '"></label>' +
        '<label class="field"><span>Description</span><input type="text" data-f="desc" maxlength="160" value="' + esc(it.desc || '') + '"></label>' +
        '<label class="field"><span>Note (shown under the quantity)</span><input type="text" data-f="note" maxlength="160" value="' + esc(it.note || '') + '"></label>' +
        '<div class="grid2"><label class="field"><span>Price ($)</span><input type="number" inputmode="decimal" min="0" step="0.01" data-f="price" value="' + (typeof it.price === 'number' ? it.price : '') + '" placeholder="TBD"><small class="muted">Blank = to be confirmed</small></label>' +
        '<label class="field"><span>Max per order</span><input type="number" inputmode="numeric" min="1" max="20" data-f="maxQty" value="' + (it.maxQty || 5) + '"></label></div>' +
        (it.sizes && it.sizes.length ? '<small class="muted">Sizes: ' + esc(it.sizes.map(function(z){ return z.label; }).join(', ')) + '</small>' : '') +
        '</div>';
    });
    html += '</div>';
    html += '<div class="card"><h3>Who members pay</h3><p class="muted">Shown on the confirmation, status page and email.</p><div id="payees"></div>' +
      '<button class="btn small ghost" type="button" id="addPayee">+ Add person</button></div>';
    html += '<div class="card"><h3>Contacts (More page)</h3><p class="muted">Name, phone and email are shown publicly. Phone and email are optional.</p><div id="contacts"></div>' +
      '<button class="btn small ghost" type="button" id="addContact">+ Add contact</button></div>';
    html += '<button class="btn block" type="button" id="saveSettings">Save settings</button><div style="height:20px"></div>';
    body.innerHTML = html;

    var payees = (s.payees || []).slice(), contacts = (s.contacts || []).slice();
    function drawRows(id, list, fields){
      var el = document.getElementById(id);
      el.innerHTML = list.map(function(r, i){
        return '<div class="settings-item" data-row="' + i + '">' + fields.map(function(f){
          return '<label class="field"><span>' + f[1] + '</span><input type="' + (f[2] || 'text') + '" data-k="' + f[0] + '" maxlength="80" value="' + esc(r[f[0]] || '') + '"></label>';
        }).join('') + '<button class="linkbtn" type="button" data-del="' + i + '" style="color:var(--bad)">Remove</button></div>';
      }).join('') || '<p class="muted">None yet.</p>';
      el.querySelectorAll('input').forEach(function(inp){
        inp.oninput = function(){ list[+inp.closest('[data-row]').dataset.row][inp.dataset.k] = inp.value; };
      });
      el.querySelectorAll('[data-del]').forEach(function(b){ b.onclick = function(){ list.splice(+b.dataset.del, 1); drawRows(id, list, fields); }; });
    }
    var PF = [['name', 'Name'], ['zelle', 'Zelle ID (phone)', 'tel']];
    var CF = [['name', 'Name'], ['role', 'Role (e.g. Costume committee)'], ['phone', 'Phone', 'tel'], ['email', 'Email', 'email']];
    drawRows('payees', payees, PF);
    drawRows('contacts', contacts, CF);
    document.getElementById('addPayee').onclick = function(){ if (payees.length < 6) { payees.push({ name: '', zelle: '' }); drawRows('payees', payees, PF); } };
    document.getElementById('addContact').onclick = function(){ if (contacts.length < 30) { contacts.push({ name: '', role: '', phone: '', email: '' }); drawRows('contacts', contacts, CF); } };

    document.getElementById('saveSettings').onclick = function(){
      var btn = this;
      var items = s.items.map(function(it, i){
        var box = body.querySelector('.settings-item[data-i="' + i + '"]');
        var g = function(f){ return box.querySelector('[data-f="' + f + '"]'); };
        var price = g('price').value.trim();
        return Object.assign({}, it, {
          name: g('name').value.trim() || it.name, who: g('who').value.trim(), desc: g('desc').value.trim(), note: g('note').value.trim(),
          price: price === '' ? null : Math.round(parseFloat(price) * 100) / 100,
          maxQty: Math.max(1, Math.min(20, parseInt(g('maxQty').value, 10) || 5)),
          active: g('active').checked
        });
      });
      if (items.some(function(it){ return it.price !== null && (isNaN(it.price) || it.price < 0); })) { KY.toast('Check the prices', 'bad'); return; }
      var dval = document.getElementById('sDeadline').value;
      var deadline = dval ? firebase.firestore.Timestamp.fromDate(new Date(dval + 'T23:59:59')) : null;
      var data = {
        ordersOpen: document.getElementById('sOpen').checked,
        deadline: deadline,
        announcement: document.getElementById('sAnn').value.trim(),
        shippingNote: document.getElementById('sShip').value.trim(),
        keralaDisclaimer: document.getElementById('sKerala').value.trim() || KY.DEFAULTS.keralaDisclaimer,
        items: items,
        payees: payees.filter(function(p){ return (p.name || '').trim(); }).map(function(p){ return { name: p.name.trim(), zelle: (p.zelle || '').trim() }; }),
        contacts: contacts.filter(function(c){ return (c.name || '').trim(); }).map(function(c){ return { name: c.name.trim(), role: (c.role || '').trim(), phone: (c.phone || '').trim(), email: (c.email || '').trim() }; }),
        updatedBy: me.email,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      };
      btn.disabled = true; btn.textContent = 'Saving…';
      KY.envRef.collection('config').doc('site').set(data).then(function(){
        return KY.loadSettings();
      }).then(function(){
        KY.toast('Settings saved ✓');
        renderTab();
      }).catch(function(err){
        console.error(err);
        btn.disabled = false; btn.textContent = 'Save settings';
        KY.toast('Couldn’t save settings (' + (err.code || 'error') + ')', 'bad');
      });
    };
  }

  // ---------- Prasudenthis pledges (owner, manager, treasurer) ----------
  // One document, envs/{env}/prasudenthis/2027 = { people: [{ name, status: 'pledged' | 'paid' }] }.
  // It is public: the Prasudenthis page shows every name with Pledged or Paid.
  // ---------- Prasudenthis pledges (treasurer, managers, owners) ----------
  // Private records: envs/{env}/pledges/{id} = { name, amount, payments[] }.
  // The public list (prasudenthis/2027) is rebuilt from them after every
  // change and only says Pledged or Paid; amounts never leave these records.
  var MAX_PAYMENTS = 8, PAY_METHODS = ['Zelle', 'Cash', 'Check'];
  var plUnsub = null, pledges = null, plDefault = 400, plFilter = 'all', plQuery = '';
  function stopPledges(){ if (plUnsub) { plUnsub(); plUnsub = null; } pledges = null; }
  function received(p){ return (p.payments || []).reduce(function(s, x){ return s + (Number(x.amount) || 0); }, 0); }
  function plState(p){
    var r = received(p);
    if (r > 0 && r + 0.005 >= (Number(p.amount) || 0)) return 'paid';
    return r > 0 ? 'part' : 'none';
  }
  var PL_LABEL = { paid: 'Paid ✓', part: 'Partly paid', none: 'Not paid yet' };
  function lastWord(n){ var w = n.trim().split(/\s+/); return (w[w.length - 1] + ' ' + n).toLowerCase(); }
  function today(){ var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function cents(v){ return Math.round(Number(v) * 100) / 100; }
  function stamp(){ return { updatedBy: me.email, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }; }
  function plRef(id){ return KY.envRef.collection('pledges').doc(id); }
  var pubRef = function(){ return KY.envRef.collection('prasudenthis').doc('2027'); };

  // Rebuild the public Pledged/Paid list from the private records.
  function syncPublic(){
    if (!pledges) return Promise.resolve();
    var people = pledges.map(function(p){ return { name: p.name, status: plState(p) === 'paid' ? 'paid' : 'pledged' }; })
      .sort(function(a, b){ return lastWord(a.name) < lastWord(b.name) ? -1 : 1; });
    return pubRef().set({ people: people, updatedAt: firebase.firestore.FieldValue.serverTimestamp() })
      .catch(function(e){ console.error(e); KY.toast('Saved, but the public list didn’t update (' + (e.code || 'error') + ')', 'bad'); });
  }
  function saved(msg){ return function(){ return syncPublic().then(function(){ KY.toast(msg); }); }; }
  function failed(e){ console.error(e); KY.toast('Couldn’t save (' + (e.code || 'error') + ')', 'bad'); }

  function renderPras(body){
    if (pledges) return drawPledges(body);
    body.innerHTML = '<p class="muted">Loading pledges…</p>';
    KY.envRef.collection('pledgeSettings').doc('2027').get().then(function(s){
      if (s.exists && typeof s.data().defaultAmount === 'number') plDefault = s.data().defaultAmount;
    }).catch(function(){}).then(function(){
      stopPledges();
      plUnsub = KY.envRef.collection('pledges').onSnapshot(function(snap){
        pledges = snap.docs.map(function(d){ var p = d.data(); p.id = d.id; p.payments = p.payments || []; return p; })
          .sort(function(a, b){ return lastWord(a.name) < lastWord(b.name) ? -1 : 1; });
        if (tab !== 'pras') return;
        var b = document.getElementById('adminBody'); if (!b) return;
        var sh = document.getElementById('plSheet'), openId = sh && !document.getElementById('sheet').hidden && sh.dataset.id;
        keepScroll(function(){ drawPledges(b); });
        if (openId) { var p = pledges.filter(function(x){ return x.id === openId; })[0]; if (p) openPledge(p, true); else KY.closeSheet(); }
      }, function(err){ console.error(err); body.innerHTML = '<p class="notice bad">Couldn’t load pledges (' + esc(err.code || 'error') + ').</p>'; });
    });
  }
  function keepScroll(fn){ var y = window.scrollY; fn(); window.scrollTo(0, y); }

  function drawPledges(body){
    if (!pledges.length) return drawSetup(body);
    var tot = { pledged: 0, got: 0, paid: 0, part: 0, none: 0 };
    pledges.forEach(function(p){ tot.pledged += Number(p.amount) || 0; tot.got += received(p); tot[plState(p)]++; });
    var owed = pledges.reduce(function(s, p){ return s + Math.max(0, (Number(p.amount) || 0) - received(p)); }, 0);
    var F = [['all', 'All', pledges.length], ['none', 'Not paid', tot.none], ['part', 'Partly', tot.part], ['paid', 'Paid', tot.paid]];
    body.innerHTML =
      '<div class="card"><div class="spread"><b>' + pledges.length + ' families</b><small class="muted">Private: not shown on the site</small></div>' +
      '<div class="pl-sum">' +
        '<div><small>Pledged</small><b>' + KY.money(tot.pledged) + '</b></div>' +
        '<div><small>Received</small><b>' + KY.money(tot.got) + '</b></div>' +
        '<div><small>Still due</small><b>' + KY.money(owed) + '</b></div></div></div>' +
      '<div class="pras-filters four" role="group" aria-label="Show">' + F.map(function(f){
        return '<button type="button" data-f="' + f[0] + '" aria-pressed="' + (plFilter === f[0]) + '">' + f[1] + '<small>' + f[2] + '</small></button>';
      }).join('') + '</div>' +
      '<label class="field" style="margin-top:10px"><span>Find a family</span><input type="search" id="plQ" autocomplete="off" value="' + esc(plQuery) + '"></label>' +
      '<div id="plList"></div>' +
      '<div class="card"><h3>Add a family</h3>' +
        '<label class="field"><span>Name (shown publicly, “& Family” is added)</span><input type="text" id="plName" maxlength="80"></label>' +
        '<label class="field"><span>Pledge ($)</span><input type="number" id="plAmt" inputmode="decimal" min="0" step="0.01" value="' + plDefault + '"></label>' +
        '<button class="btn small ghost" type="button" id="plAdd">+ Add family</button></div>' +
      '<details class="card"><summary><b>Pledge settings &amp; download</b></summary>' +
        '<label class="field" style="margin-top:10px"><span>Usual pledge for new families ($)</span><input type="number" id="plDef" inputmode="decimal" min="0" step="0.01" value="' + plDefault + '"></label>' +
        '<button class="btn small ghost" type="button" id="plDefSave">Save usual pledge</button>' +
        '<p class="muted" style="margin-top:14px">Spreadsheet of every family with pledge, received, balance and each payment.</p>' +
        '<button class="btn small ghost" type="button" id="plCsv">Download pledges (CSV)</button></details>' +
      '<div style="height:20px"></div>';
    drawPledgeList();
    var q = document.getElementById('plQ');
    q.oninput = function(){ plQuery = q.value; drawPledgeList(); };
    body.querySelectorAll('[data-f]').forEach(function(b){
      b.onclick = function(){ plFilter = b.dataset.f; body.querySelectorAll('[data-f]').forEach(function(x){ x.setAttribute('aria-pressed', x === b); }); drawPledgeList(); };
    });
    document.getElementById('plAdd').onclick = function(){
      var n = document.getElementById('plName').value.trim().replace(/\s+/g, ' ').replace(/\s*&\s*family$/i, '');
      var a = cents(document.getElementById('plAmt').value);
      if (!n) { KY.toast('Enter a name', 'bad'); return; }
      if (!(a >= 0 && a <= 10000)) { KY.toast('Enter a pledge between $0 and $10,000', 'bad'); return; }
      if (pledges.some(function(p){ return p.name.toLowerCase() === n.toLowerCase(); }) && !confirm(n + ' is already on the list. Add again?')) return;
      var ref = KY.envRef.collection('pledges').doc();
      ref.set(Object.assign({ name: n, amount: a, payments: [] }, stamp())).then(saved(n + ' added ✓'), failed);
    };
    document.getElementById('plDefSave').onclick = function(){
      var a = cents(document.getElementById('plDef').value);
      if (!(a >= 0 && a <= 10000)) { KY.toast('Enter an amount between $0 and $10,000', 'bad'); return; }
      KY.envRef.collection('pledgeSettings').doc('2027').set(Object.assign({ defaultAmount: a }, stamp()))
        .then(function(){ plDefault = a; KY.toast('Saved. Existing families keep their own amount.'); }, failed);
    };
    document.getElementById('plCsv').onclick = function(){
      var rows = [['Family', 'Pledged', 'Received', 'Balance', 'Status', 'Payments']];
      pledges.forEach(function(p){
        var r = received(p);
        rows.push([p.name, p.amount, r, Math.max(0, p.amount - r), PL_LABEL[plState(p)].replace(' ✓', ''),
          p.payments.map(function(x){ return x.date + ' ' + KY.money(x.amount) + ' ' + (x.method || 'method not recorded') + (x.receivedBy ? ' to ' + x.receivedBy : '') + (x.note ? ' (' + x.note + ')' : ''); }).join('; ')]);
      });
      download('pledges', rows);
    };
  }
  function drawPledgeList(){
    var el = document.getElementById('plList'); if (!el) return;
    var t = plQuery.trim().toLowerCase();
    var list = pledges.filter(function(p){ return (plFilter === 'all' || plState(p) === plFilter) && (!t || p.name.toLowerCase().indexOf(t) >= 0); });
    el.innerHTML = list.length ? list.map(function(p){
      var st = plState(p), r = received(p);
      return '<button class="order-row" type="button" data-pl="' + esc(p.id) + '"><div class="top"><span>' + esc(p.name) + '</span>' +
        '<span class="pill' + (st === 'paid' ? ' ok' : st === 'part' ? ' warn' : '') + '">' + PL_LABEL[st] + '</span></div>' +
        '<div class="meta">' + KY.money(r) + ' of ' + KY.money(p.amount) + (p.payments.length ? ' · ' + p.payments.length + ' payment' + (p.payments.length > 1 ? 's' : '') : '') + '</div></button>';
    }).join('') : '<p class="muted">No families match.</p>';
    el.querySelectorAll('[data-pl]').forEach(function(b){
      b.onclick = function(){ openPledge(pledges.filter(function(p){ return p.id === b.dataset.pl; })[0]); };
    });
  }

  // First run: turn the public name list into private pledge records.
  function drawSetup(body){
    pubRef().get().then(function(snap){
      var people = (snap.exists && snap.data().people) || [];
      var paid = people.filter(function(p){ return p.status === 'paid'; });
      body.innerHTML = '<div class="card"><h3>Set up pledge tracking</h3>' +
        (people.length
          ? '<p>This creates a private pledge record for each of the <b>' + people.length + ' families</b> on the Prasudenthis list.</p>' +
            (paid.length ? '<p>' + paid.length + ' already marked Paid (' + esc(paid.map(function(p){ return p.name; }).join(', ')) + ') will get one payment of the full pledge, “recorded before pledge tracking”. You can fix the details afterwards.</p>' : '')
          : '<p>No families on the list yet. Set the usual pledge, then add families one by one.</p>') +
        '<label class="field"><span>Usual pledge per family ($)</span><input type="number" id="plSetAmt" inputmode="decimal" min="0" step="0.01" value="' + plDefault + '"></label>' +
        '<button class="btn block" type="button" id="plSetup">' + (people.length ? 'Set up ' + people.length + ' families' : 'Start') + '</button></div>';
      document.getElementById('plSetup').onclick = function(){
        var a = cents(document.getElementById('plSetAmt').value), btn = this;
        if (!(a >= 0 && a <= 10000)) { KY.toast('Enter an amount between $0 and $10,000', 'bad'); return; }
        btn.disabled = true; btn.textContent = 'Setting up…';
        var batches = [KY.db.batch()], n = 0;
        batches[0].set(KY.envRef.collection('pledgeSettings').doc('2027'), Object.assign({ defaultAmount: a }, stamp()));
        people.forEach(function(p){
          if (++n % 400 === 0) batches.push(KY.db.batch());
          var pays = p.status === 'paid' ? [{ id: payId(), amount: a, method: '', date: today(), receivedBy: '', note: 'Recorded before pledge tracking', by: me.name.slice(0, 60) }] : [];
          batches[batches.length - 1].set(KY.envRef.collection('pledges').doc(), Object.assign({ name: p.name, amount: a, payments: a > 0 ? pays : [] }, stamp()));
        });
        Promise.all(batches.map(function(b){ return b.commit(); })).then(function(){ plDefault = a; KY.toast('Pledge tracking is set up ✓'); }, function(e){
          failed(e); btn.disabled = false; btn.textContent = 'Try again';
        });
      };
    }).catch(function(err){ body.innerHTML = '<p class="notice bad">Couldn’t load the list (' + esc(err.code || 'error') + ').</p>'; });
  }
  function payId(){ return Math.random().toString(36).slice(2, 12); }

  function openPledge(p, refresh){
    var r = received(p), due = Math.max(0, cents(p.amount - r)), st = plState(p);
    var payees = (KY.settings.payees || []).map(function(x){ return x.name; }).filter(Boolean);
    var html = '<div id="plSheet" data-id="' + esc(p.id) + '"><h2>' + esc(p.name) + ' &amp; Family</h2>' +
      '<p><span class="pill' + (st === 'paid' ? ' ok' : st === 'part' ? ' warn' : '') + '">' + PL_LABEL[st] + '</span> ' +
      '<b>' + KY.money(r) + '</b> received of ' + KY.money(p.amount) + (due ? ' · <b>' + KY.money(due) + ' still due</b>' : '') + '</p>' +
      '<div class="card flat"><h3>Payments</h3>' +
      (p.payments.length ? '<ul class="list">' + p.payments.map(function(x){
        return '<li><span><b>' + KY.money(x.amount) + '</b> · ' + esc(x.method || 'method not recorded') + ' · ' + esc(x.date) +
          (x.receivedBy ? '<br><small class="muted">Received by ' + esc(x.receivedBy) + '</small>' : '') +
          (x.note ? '<br><small class="muted">' + esc(x.note) + '</small>' : '') +
          '<br><small class="muted">Recorded by ' + esc(x.by || '') + '</small></span>' +
          '<button type="button" class="linkbtn" data-rmpay="' + esc(x.id) + '" style="color:var(--bad)" aria-label="Remove this payment">✕</button></li>';
      }).join('') + '</ul>' : '<p class="muted">No payments yet.</p>') + '</div>';
    if (p.payments.length < MAX_PAYMENTS) {
      html += '<div class="card flat"><h3>Add a payment</h3>' +
        '<div class="grid2"><label class="field"><span>Amount ($)</span><input id="pyAmt" type="number" inputmode="decimal" min="0.01" step="0.01" value="' + (due || '') + '"></label>' +
        '<label class="field"><span>Date</span><input id="pyDate" type="date" value="' + today() + '"></label></div>' +
        '<div class="grid2"><label class="field"><span>Method</span><select id="pyMethod">' + opts(PAY_METHODS, 'Zelle') + '</select></label>' +
        '<label class="field"><span>Received by</span><input id="pyBy" type="text" maxlength="60" list="pyByList" value="' + esc(me.name.slice(0, 60)) + '">' +
        '<datalist id="pyByList">' + payees.map(function(n){ return '<option value="' + esc(n) + '">'; }).join('') + '</datalist></label></div>' +
        '<label class="field"><span>Note (check number, etc.)</span><input id="pyNote" type="text" maxlength="200"></label>' +
        '<button class="btn block" type="button" id="pyAdd">Add payment</button></div>';
    } else {
      html += '<p class="notice warn">This family has the most payments one record can hold (' + MAX_PAYMENTS + '). Remove one to add another.</p>';
    }
    html += '<details class="card flat"><summary><b>Edit name or pledge</b></summary>' +
      '<label class="field" style="margin-top:10px"><span>Name (shown publicly)</span><input id="edName" type="text" maxlength="80" value="' + esc(p.name) + '"></label>' +
      '<label class="field"><span>Pledge ($)</span><input id="edAmt" type="number" inputmode="decimal" min="0" step="0.01" value="' + p.amount + '"></label>' +
      '<p class="muted">Use this if a family pledged more or less than usual.</p>' +
      '<button class="btn small ghost" type="button" id="edSave">Save</button> ' +
      '<button class="btn small ghost" type="button" id="edDel" style="color:var(--bad)">Remove family</button></details></div>';
    if (refresh) document.getElementById('sheetBody').innerHTML = html; else KY.openSheet(html);

    var add = document.getElementById('pyAdd');
    if (add) add.onclick = function(){
      var a = cents(val('pyAmt')), d = val('pyDate');
      if (!(a > 0 && a <= 10000)) { KY.toast('Enter the amount received', 'bad'); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) { KY.toast('Pick the date it was received', 'bad'); return; }
      add.disabled = true; add.textContent = 'Saving…';
      var pay = { id: payId(), amount: a, method: val('pyMethod'), date: d, receivedBy: val('pyBy').trim().slice(0, 60), note: val('pyNote').trim().slice(0, 200), by: me.name.slice(0, 60) };
      plRef(p.id).update(Object.assign({ payments: firebase.firestore.FieldValue.arrayUnion(pay) }, stamp()))
        .then(saved('Payment recorded ✓'), function(e){ failed(e); add.disabled = false; add.textContent = 'Add payment'; });
    };
    document.querySelectorAll('[data-rmpay]').forEach(function(b){
      b.onclick = function(){
        var x = p.payments.filter(function(y){ return y.id === b.dataset.rmpay; })[0];
        if (!x || !confirm('Remove the ' + KY.money(x.amount) + ' payment from ' + x.date + '?')) return;
        plRef(p.id).update(Object.assign({ payments: firebase.firestore.FieldValue.arrayRemove(x) }, stamp())).then(saved('Payment removed'), failed);
      };
    });
    document.getElementById('edSave').onclick = function(){
      var n = val('edName').trim().replace(/\s+/g, ' ').replace(/\s*&\s*family$/i, ''), a = cents(val('edAmt'));
      if (!n) { KY.toast('Enter a name', 'bad'); return; }
      if (!(a >= 0 && a <= 10000)) { KY.toast('Enter a pledge between $0 and $10,000', 'bad'); return; }
      plRef(p.id).update(Object.assign({ name: n, amount: a }, stamp())).then(saved('Saved ✓'), failed);
    };
    document.getElementById('edDel').onclick = function(){
      if (!confirm('Remove ' + p.name + ' from the Prasudenthis list' + (p.payments.length ? ' and delete their ' + p.payments.length + ' payment record(s)' : '') + '? This can’t be undone.')) return;
      plRef(p.id).delete().then(function(){ KY.closeSheet(); return saved(p.name + ' removed')(); }, failed);
    };
  }

  // ---------- staff access (owner) ----------
  var ROLES = [['manager', 'Manager: everything for outfit orders'], ['treasurer', 'Treasurer: payments'], ['distribution', 'Distribution: delivery'], ['viewer', 'Viewer: read only']];
  function renderPeople(body){
    body.innerHTML = '<div class="card"><h3>Add a committee member</h3>' +
      '<p class="muted">They sign in with this Google email. Emails stay in the database, never in the website code.</p>' +
      '<label class="field"><span>Google email</span><input type="email" id="pEmail" autocapitalize="off" maxlength="120"></label>' +
      '<label class="field"><span>Name</span><input type="text" id="pName" maxlength="60"></label>' +
      '<label class="field"><span>Role</span><select id="pRole">' + ROLES.map(function(r){ return '<option value="' + r[0] + '">' + r[1] + '</option>'; }).join('') + '</select></label>' +
      '<button class="btn block" type="button" id="pAdd">Give access</button></div>' +
      '<div class="card"><h3>People with access</h3><div id="pList"><p class="muted">Loading…</p></div></div>';
    var ownerEmails = [];
    var load = function(){
      KY.db.collection('allowedUsers').get().then(function(snap){
        var rows = snap.docs.map(function(d){ var x = d.data(); x.email = d.id; return x; });
        ownerEmails = rows.filter(function(r){ return r.owner === true; }).map(function(r){ return r.email; });
        document.getElementById('pList').innerHTML = '<ul class="list">' + rows.map(function(r){
          var role = r.owner ? 'Owner' : ((r.access && r.access.outfits) || 'none');
          return '<li><span><b>' + esc(r.name || r.email) + '</b><br><small class="muted">' + esc(r.email) + ' · ' + esc(role) + '</small></span>' +
            (r.email !== me.email && !r.owner ? '<button class="btn small ghost" type="button" data-rm="' + esc(r.email) + '">Remove</button>' : '') + '</li>';
        }).join('') + '</ul>';
        document.querySelectorAll('[data-rm]').forEach(function(b){
          b.onclick = function(){
            if (!confirm('Remove access for ' + b.dataset.rm + '?')) return;
            KY.db.collection('allowedUsers').doc(b.dataset.rm).delete().then(load, function(){ KY.toast('Couldn’t remove', 'bad'); });
          };
        });
      }).catch(function(err){ document.getElementById('pList').innerHTML = '<p class="notice bad">' + esc(err.code) + '</p>'; });
    };
    document.getElementById('pAdd').onclick = function(){
      var email = document.getElementById('pEmail').value.trim().toLowerCase();
      var name = document.getElementById('pName').value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { KY.toast('Enter a valid email', 'bad'); return; }
      if (email === me.email || ownerEmails.indexOf(email) >= 0) { KY.toast(email === me.email ? 'You can’t change your own access.' : 'That person is an owner. Owners are managed in Firebase.', 'bad'); return; }
      KY.db.collection('allowedUsers').doc(email).set({ name: name || email, access: { outfits: document.getElementById('pRole').value } })
        .then(function(){ KY.toast('Access given ✓'); document.getElementById('pEmail').value = ''; document.getElementById('pName').value = ''; load(); },
              function(err){ console.error(err); KY.toast(err.code === 'permission-denied' ? 'Couldn’t add: owners and your own access can’t be changed here.' : 'Couldn’t add (' + err.code + ')', 'bad'); });
    };
    load();
  }

  KY.admin = { mount: mount, unmount: unmount };
})();
