// The member order form (#/order), the confirmation screen and the public
// status page (#/status/<code>). No login: we sign in anonymously only at
// the moment of submitting, so plain visitors never create accounts.
(function(){
  'use strict';
  var KY = window.KY, esc = KY.esc;
  var DRAFT_KEY = 'ky-order-draft-2';
  var MINE_KEY = 'ky-my-orders';
  var STEPS = ['You', 'Contact', 'Outfits', 'Delivery', 'Review'];
  var st, view, bar;

  function fresh(){
    return { step: 0, fullName: '', familyName: '', ordering: null, sel: {}, phone: '', email: '',
      shipping: null, kerala: { firstName: '', lastName: '', address: '', apt: '', city: '', state: 'Kerala', pin: '', phone: '+91 ' } };
  }
  function loadDraft(){
    try { var d = JSON.parse(sessionStorage.getItem(DRAFT_KEY)); if (d && d.sel) return d; } catch (e) {}
    return fresh();
  }
  function saveDraft(){ try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(st)); } catch (e) {} }
  function activeItems(){ return (KY.settings.items || []).filter(function(i){ return i.active !== false; }); }
  function selFor(item){
    if (!st.sel[item.id]) st.sel[item.id] = { on: null, qty: 1, sizes: {} };
    return st.sel[item.id];
  }

  // ---------- lines + totals ----------
  function buildLines(){
    var lines = [];
    activeItems().forEach(function(it){
      var s = st.sel[it.id];
      if (!s || s.on !== true) return;
      var price = typeof it.price === 'number' ? it.price : null;
      if (it.sizes && it.sizes.length) {
        it.sizes.forEach(function(z){
          var q = s.sizes[z.id] || 0;
          if (q > 0) lines.push({ item: it.id, size: z.id, qty: q, price: price });
        });
      } else if (s.qty > 0) {
        lines.push({ item: it.id, size: '', qty: s.qty, price: price });
      }
    });
    return lines;
  }
  function totalText(t){
    if (!t.total && !t.unpricedQty) return KY.money(0);
    var s = KY.money(t.total);
    return s;
  }
  function tbdNote(t){
    return t.unpricedQty ? '+ ' + t.unpricedQty + ' outfit' + (t.unpricedQty > 1 ? 's' : '') + ' (price to be confirmed)' : '';
  }

  // ---------- mounting ----------
  function mount(el){
    view = el;
    st = loadDraft();
    if (!KY.ordersAreOpen()) { renderClosed(); return; }
    render();
  }
  function unmount(){
    if (bar) { bar.remove(); bar = null; }
    document.body.classList.remove('has-actionbar');
  }
  function ensureBar(){
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'actionbar';
      document.body.appendChild(bar);
      document.body.classList.add('has-actionbar');
    }
    return bar;
  }

  function renderClosed(){
    unmount();
    var s = KY.settings, d = KY.deadlineDate();
    var past = s.ordersOpen && d && Date.now() >= d.getTime();
    view.innerHTML =
      '<h1>Order outfits</h1>' +
      '<div class="card"><p class="notice ' + (past ? 'warn' : 'info') + '">' +
      (past ? 'Ordering closed on ' + esc(KY.fmtDate(d)) + '.' : 'Ordering opens soon. Please check back, or watch for the announcement on WhatsApp.') +
      '</p><p>Already ordered? Check your payment and delivery status.</p>' +
      '<a class="btn ghost block" href="#/status">Check my order</a></div>' +
      '<div class="card flat"><h3>What we’re wearing</h3><p>See the dress code for ladies, men, teens and children.</p>' +
      '<a class="btn block" href="#/dress-code">View the Dress Code</a></div>';
  }

  // ---------- steps ----------
  function render(){
    var html = '<div class="steps" aria-hidden="true">';
    var shown = st.ordering === false ? 1 : STEPS.length;
    for (var i = 0; i < shown; i++) html += '<i class="' + (i < st.step ? 'done' : i === st.step ? 'now' : '') + '"></i>';
    html += '</div><div class="step-label">Step ' + (st.step + 1) + ' of ' + shown + ' · ' + STEPS[st.step] + '</div>';
    html += [stepYou, stepContact, stepItems, stepDelivery, stepReview][st.step]();
    view.innerHTML = html;
    wire();
    renderBar();
  }

  function field(id, label, value, attrs, hint){
    return '<label class="field" id="f-' + id + '"><span>' + label + '</span>' +
      '<input id="' + id + '" value="' + esc(value) + '" ' + (attrs || 'type="text"') + '>' +
      (hint ? '<small class="muted">' + hint + '</small>' : '') + '<div class="err"></div></label>';
  }
  function choice(name, value, checked, title, sub){
    return '<label class="choice"><input type="radio" name="' + name + '" value="' + value + '"' + (checked ? ' checked' : '') + '>' +
      '<span class="face">' + title + (sub ? '<small>' + sub + '</small>' : '') + '</span></label>';
  }

  function stepYou(){
    var d = KY.deadlineDate();
    return '<h1>Perunnal procession outfits</h1>' +
      (d ? '<p class="notice info">Please order by <b>' + esc(KY.fmtDate(d)) + '</b>.</p>' : '') +
      '<div class="card">' +
      field('fullName', 'Full name', st.fullName, 'type="text" autocomplete="name" maxlength="80"') +
      field('familyName', 'Family name (Veetuperu)', st.familyName, 'type="text" maxlength="80"') +
      '<fieldset style="border:0;padding:0;margin:0" id="f-ordering"><legend style="font-weight:600;margin-bottom:8px">Will you be ordering Perunnal procession outfits?</legend>' +
      '<div class="choices">' +
      choice('ordering', 'yes', st.ordering === true, 'Yes, I would like to order') +
      choice('ordering', 'no', st.ordering === false, 'No, I will not be ordering') +
      '</div><div class="err" id="err-ordering"></div></fieldset></div>';
  }

  function stepItems(){
    var html = '<h1>Choose your outfits</h1><p class="muted">Pick Yes for each outfit you want, then how many.</p>';
    activeItems().forEach(function(it){
      var s = selFor(it);
      var priceHtml = typeof it.price === 'number'
        ? '<span class="price">' + KY.money(it.price) + ' each</span>'
        : '<span class="price tbd">Price to be confirmed</span>';
      html += '<div class="item' + (s.on ? ' on' : '') + '" data-item="' + it.id + '">' +
        '<div class="item-head"><div><h3>' + esc(it.name) + '</h3>' +
        (it.who ? '<div class="muted" style="font-size:14px;font-weight:600">' + esc(it.who) + '</div>' : '') +
        '</div>' + priceHtml + '</div>' +
        (it.desc ? '<p class="desc">' + esc(it.desc) + '</p>' : '') +
        '<div class="yn">' +
        choice('yn-' + it.id, 'yes', s.on === true, 'Yes') +
        choice('yn-' + it.id, 'no', s.on === false, 'No') + '</div>';
      if (s.on) {
        html += '<div class="qty-rows">';
        if (it.sizes && it.sizes.length) {
          it.sizes.forEach(function(z){
            html += qtyRow(it, z.id, esc(z.label), s.sizes[z.id] || 0, 0);
          });
        } else {
          html += qtyRow(it, '', 'How many?', s.qty || 1, 1);
        }
        html += '</div>';
      }
      if (it.note) html += '<p class="note">' + esc(it.note) + '</p>';
      html += '</div>';
    });
    html += '<div class="err" id="err-items" style="display:block"></div>' +
      '<div class="card flat"><b>Children & teen boys</b><p class="muted" style="margin:4px 0 8px">Wear a cream and brown outfit of your own choice.</p>' +
      '<a href="#/dress-code">See the Dress Code</a></div>';
    return html;
  }
  function qtyRow(it, size, label, val, min){
    var max = it.maxQty || 5;
    return '<div class="qty-row"><span>' + label + '</span>' +
      '<span class="stepper" data-item="' + it.id + '" data-size="' + size + '" data-min="' + min + '" data-max="' + max + '">' +
      '<button type="button" data-d="-1" aria-label="Fewer ' + esc(it.name) + ' ' + label + '"' + (val <= min ? ' disabled' : '') + '>−</button>' +
      '<output aria-live="polite">' + val + '</output>' +
      '<button type="button" data-d="1" aria-label="More ' + esc(it.name) + ' ' + label + '"' + (val >= max ? ' disabled' : '') + '>+</button></span></div>';
  }

  function stepContact(){
    return '<h1>How can we reach you?</h1><div class="card">' +
      field('phone', 'Phone Number', st.phone, 'type="tel" inputmode="tel" autocomplete="tel" maxlength="25"') +
      field('email', 'Email Address', st.email, 'type="email" inputmode="email" autocomplete="email" autocapitalize="off" maxlength="120"',
        'We’ll email you a copy of your order.') +
      '</div>';
  }

  function stepDelivery(){
    var s = KY.settings, k = st.kerala;
    var html = '<h1>Delivery</h1>' +
      (s.shippingNote ? '<p class="notice info">' + esc(s.shippingNote) + '</p>' : '') +
      '<div id="f-shipping" class="choices">' +
      choice('shipping', 'USA', st.shipping === 'USA', 'Ship to USA', 'Distributed here in Chicagoland') +
      choice('shipping', 'Kerala', st.shipping === 'Kerala', 'Ship to Kerala', 'Sent to an address in Kerala') +
      '</div><div class="err" id="err-shipping"></div>';
    if (st.shipping === 'Kerala') {
      html += '<p class="notice warn">' + esc(s.keralaDisclaimer) + '</p><div class="card"><h3>Kerala shipping address</h3>' +
        '<div class="grid2">' +
        field('k-firstName', 'First Name', k.firstName, 'type="text" maxlength="60"') +
        field('k-lastName', 'Last Name', k.lastName, 'type="text" maxlength="60"') + '</div>' +
        field('k-address', 'Address (House Name / Number, Street, P.O.)', k.address, 'type="text" maxlength="200"') +
        field('k-apt', 'Apartment, suite, etc. (optional)', k.apt, 'type="text" maxlength="100"') +
        '<div class="grid2">' +
        field('k-city', 'City', k.city, 'type="text" maxlength="60"') +
        field('k-state', 'State', k.state, 'type="text" maxlength="40"') + '</div>' +
        field('k-pin', 'PIN code', k.pin, 'type="text" inputmode="numeric" maxlength="6" pattern="[0-9]*"', '6 digits') +
        field('k-phone', 'Phone (Kerala recipient, with +91)', k.phone, 'type="tel" inputmode="tel" maxlength="20"') +
        '</div>';
    }
    return html;
  }

  function stepReview(){
    var lines = buildLines(), t = KY.orderTotal(lines);
    var rows = lines.map(function(l){
      var p = KY.linePrice(l);
      return '<tr><td>' + esc(KY.lineText(l)) + '</td><td>' + (p == null ? 'TBD' : KY.money(p * l.qty)) + '</td></tr>';
    }).join('');
    var k = st.kerala;
    return '<h1>Review your order</h1>' +
      '<div class="card"><table class="summary">' + rows +
      '<tr class="totalrow"><td>Total</td><td>' + totalText(t) + '</td></tr></table>' +
      (t.unpricedQty ? '<p class="notice warn" style="margin-top:10px">' + tbdNote(t) + '. We’ll tell you the amount once the vendor confirms it.</p>' : '') +
      '<button class="linkbtn" type="button" data-goto="2">Change outfits</button></div>' +
      '<div class="card"><dl class="kv">' +
      '<dt>Name</dt><dd>' + esc(st.fullName) + '</dd>' +
      '<dt>Veetuperu</dt><dd>' + esc(st.familyName) + '</dd>' +
      '<dt>Phone</dt><dd>' + esc(st.phone) + '</dd>' +
      '<dt>Email</dt><dd>' + esc(st.email) + '</dd>' +
      '<dt>Delivery</dt><dd>' + (st.shipping === 'Kerala'
        ? 'Kerala: ' + esc([k.firstName + ' ' + k.lastName, k.address, k.apt, k.city, k.state, k.pin, k.phone].filter(Boolean).join(', '))
        : 'USA') + '</dd></dl>' +
      '<div class="row wrap" style="margin-top:8px"><button class="linkbtn" type="button" data-goto="0">Edit name</button>' +
      '<button class="linkbtn" type="button" data-goto="1">Edit contact</button>' +
      '<button class="linkbtn" type="button" data-goto="3">Edit delivery</button></div></div>' +
      KY.recaptchaNote();
  }

  // ---------- action bar ----------
  function renderBar(){
    var b = ensureBar();
    var lines = buildLines(), t = KY.orderTotal(lines);
    var last = st.step === 4 || (st.step === 0 && st.ordering === false);
    var showTotal = st.step >= 2 && st.ordering !== false;
    b.innerHTML = '<div class="inner">' +
      (st.step > 0 ? '<button class="btn ghost small" type="button" id="backBtn" aria-label="Back">‹ Back</button>' : '') +
      '<div class="total">' + (showTotal ? '<small class="muted">Total</small><b>' + totalText(t) + '</b>' +
        (t.unpricedQty ? '<small class="muted">+' + t.unpricedQty + ' price TBD</small>' : '') : '') + '</div>' +
      '<button class="btn" type="button" id="nextBtn">' + (last ? 'Submit' : 'Next ›') + '</button></div>';
    var back = document.getElementById('backBtn');
    if (back) back.onclick = function(){ go(st.step - 1); };
    document.getElementById('nextBtn').onclick = next;
  }

  // ---------- events ----------
  function wire(){
    view.querySelectorAll('input[type=text], input[type=tel], input[type=email]').forEach(function(inp){
      inp.addEventListener('input', function(){
        var id = inp.id;
        if (id.indexOf('k-') === 0) st.kerala[id.slice(2)] = inp.value; else st[id] = inp.value;
        var f = inp.closest('.field'); if (f) f.classList.remove('invalid');
        saveDraft();
      });
    });
    view.querySelectorAll('input[type=radio]').forEach(function(r){
      r.addEventListener('change', function(){
        if (r.name === 'ordering') { st.ordering = r.value === 'yes'; saveDraft(); renderBar(); render(); return; }
        if (r.name === 'shipping') { st.shipping = r.value; saveDraft(); render(); return; }
        if (r.name.indexOf('yn-') === 0) {
          var it = KY.itemById(r.name.slice(3)), s = selFor(it);
          s.on = r.value === 'yes';
          if (s.on && it.sizes && it.sizes.length === 0 && !s.qty) s.qty = 1;
          saveDraft(); render();
        }
      });
    });
    view.querySelectorAll('.stepper button').forEach(function(btn){
      btn.addEventListener('click', function(){
        var sp = btn.closest('.stepper'), it = KY.itemById(sp.dataset.item), s = selFor(it);
        var min = +sp.dataset.min, max = +sp.dataset.max, size = sp.dataset.size;
        var cur = size ? (s.sizes[size] || 0) : (s.qty || 1);
        var v = Math.max(min, Math.min(max, cur + (+btn.dataset.d)));
        if (size) s.sizes[size] = v; else s.qty = v;
        sp.querySelector('output').textContent = v;
        sp.querySelector('[data-d="-1"]').disabled = v <= min;
        sp.querySelector('[data-d="1"]').disabled = v >= max;
        var e = document.getElementById('err-items'); if (e) e.textContent = '';
        saveDraft(); renderBar();
      });
    });
    view.querySelectorAll('[data-goto]').forEach(function(b){ b.onclick = function(){ go(+b.dataset.goto); }; });
  }
  function go(step){
    st.step = Math.max(0, Math.min(4, step));
    saveDraft(); render();
    window.scrollTo(0, 0);
    var h = view.querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }
  function bad(id, msg){
    var f = document.getElementById('f-' + id);
    if (f) { f.classList.add('invalid'); var e = f.querySelector('.err'); if (e) e.textContent = msg; }
    return false;
  }
  function errText(id, msg){ var e = document.getElementById('err-' + id); if (e) { e.textContent = msg; e.style.display = 'block'; } return false; }

  function validate(){
    var ok = true;
    if (st.step === 0) {
      st.fullName = st.fullName.trim(); st.familyName = st.familyName.trim();
      if (!st.fullName) ok = bad('fullName', 'Please enter your full name.');
      if (!st.familyName) ok = bad('familyName', 'Please enter your family name (Veetuperu).');
      if (st.ordering === null) ok = errText('ordering', 'Please choose Yes or No.');
    }
    if (st.step === 2) {
      var unanswered = activeItems().filter(function(it){ return selFor(it).on === null; });
      var lines = buildLines();
      var sizedEmpty = activeItems().filter(function(it){
        var s = selFor(it);
        return s.on && it.sizes && it.sizes.length && !it.sizes.some(function(z){ return (s.sizes[z.id] || 0) > 0; });
      });
      if (sizedEmpty.length) ok = errText('items', 'Choose how many ' + sizedEmpty[0].name + 's in at least one size, or pick No.');
      else if (unanswered.length) ok = errText('items', 'Please answer Yes or No for ' + unanswered.map(function(i){ return i.name; }).join(', ') + '.');
      else if (!lines.length) ok = errText('items', 'Please choose at least one outfit. (Not ordering? Go back and pick No.)');
    }
    if (st.step === 1) {
      st.phone = st.phone.trim(); st.email = st.email.trim();
      if (st.phone.replace(/\D/g, '').length < 7) ok = bad('phone', 'Please enter a phone number.');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(st.email)) ok = bad('email', 'Please enter a valid email address.');
    }
    if (st.step === 3) {
      if (!st.shipping) ok = errText('shipping', 'Please choose USA or Kerala.');
      if (st.shipping === 'Kerala') {
        var k = st.kerala;
        ['firstName', 'lastName', 'address', 'city', 'state'].forEach(function(f){
          k[f] = (k[f] || '').trim();
          if (!k[f]) ok = bad('k-' + f, 'Required');
        });
        if (!/^\d{6}$/.test((k.pin || '').trim())) ok = bad('k-pin', 'Enter the 6-digit PIN code.');
        if (k.phone.replace(/\D/g, '').length < 10) ok = bad('k-phone', 'Enter the recipient’s phone with +91.');
      }
    }
    if (!ok) {
      var first = view.querySelector('.invalid input') || view.querySelector('.err:not(:empty)');
      if (first) { first.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (first.focus) first.focus({ preventScroll: true }); }
    }
    return ok;
  }

  function next(){
    if (!validate()) return;
    if (st.step === 0 && st.ordering === false) return submit();
    if (st.step === 4) return submit();
    go(st.step + 1);
  }

  // ---------- submit ----------
  var submitting = false;
  function submit(){
    if (submitting) return;
    if (!KY.ordersAreOpen()) { KY.toast('Sorry, ordering has closed.', 'bad'); return; }
    submitting = true;
    var btn = document.getElementById('nextBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
    var signIn = KY.auth.currentUser ? Promise.resolve(KY.auth.currentUser) : KY.auth.signInAnonymously().then(function(c){ return c.user; });
    signIn.then(function(user){
      var ts = firebase.firestore.FieldValue.serverTimestamp();
      var orders = KY.envRef.collection('orders');
      var ref = orders.doc();
      var doc = {
        fullName: st.fullName, familyName: st.familyName, ordering: !!st.ordering, uid: user.uid,
        createdAt: ts, amountPaid: 0
      };
      var batch = KY.db.batch();
      if (!st.ordering) {
        doc.paymentStatus = 'N/A'; doc.distributionStatus = 'N/A'; doc.emailStatus = 'none';
        batch.set(ref, doc);
        return batch.commit().then(function(){ return { ordering: false }; });
      }
      var lines = buildLines(), t = KY.orderTotal(lines), code = KY.newStatusCode();
      doc.phone = st.phone; doc.email = st.email; doc.lines = lines; doc.shipping = st.shipping;
      if (st.shipping === 'Kerala') {
        var k = st.kerala;
        doc.kerala = { firstName: k.firstName, lastName: k.lastName, address: k.address, apt: (k.apt || '').trim(),
          city: k.city, state: k.state, pin: k.pin.trim(), phone: k.phone.trim() };
      }
      doc.total = t.total; doc.unpricedQty = t.unpricedQty; doc.statusCode = code;
      doc.paymentStatus = 'Pending'; doc.distributionStatus = 'Ordered'; doc.emailStatus = 'pending';
      batch.set(ref, doc);
      batch.set(KY.envRef.collection('status').doc(code), {
        orderId: ref.id, fullName: doc.fullName, familyName: doc.familyName, lines: lines, shipping: doc.shipping,
        total: doc.total, unpricedQty: doc.unpricedQty, paymentStatus: 'Pending', amountPaid: 0,
        distributionStatus: 'Ordered', createdAt: ts, updatedAt: ts
      });
      return batch.commit().then(function(){
        return { ordering: true, code: code, lines: lines, total: t, name: doc.fullName, family: doc.familyName, email: doc.email };
      });
    }).then(function(result){
      submitting = false;
      try { sessionStorage.removeItem(DRAFT_KEY); } catch (e) {}
      if (result.ordering) rememberOrder(result.code, result.name);
      st = fresh();
      showConfirmation(result);
    }).catch(function(err){
      submitting = false;
      console.error(err);
      if (btn) { btn.disabled = false; btn.textContent = 'Submit'; }
      KY.toast(err && err.code === 'permission-denied'
        ? 'Ordering may have just closed. Please contact the committee.'
        : 'Couldn’t send. Check your connection and try again.', 'bad');
    });
  }

  function rememberOrder(code, name){
    try {
      var list = JSON.parse(localStorage.getItem(MINE_KEY) || '[]');
      list.unshift({ code: code, name: name, at: Date.now() });
      localStorage.setItem(MINE_KEY, JSON.stringify(list.slice(0, 10)));
    } catch (e) {}
  }
  function myOrders(){ try { return JSON.parse(localStorage.getItem(MINE_KEY) || '[]'); } catch (e) { return []; } }

  // ---------- confirmation ----------
  function payeeNames(){ return (KY.settings.payees || []).map(function(p){ return p.name; }).filter(Boolean); }
  function paymentBlock(amountText, memo){
    var payees = (KY.settings.payees || []).filter(function(p){ return p.name; });
    var html = '<h3>How to pay</h3>';
    if (!payees.length) return html + '<p>Payment details will be shared by the committee.</p>';
    var zelleCount = payees.filter(function(p){ return p.zelle; }).length;
    html += '<p>Send <b>' + amountText + '</b> by Zelle to' + (zelleCount > 1 ? ' one of' : '') + ':</p>';
    payees.forEach(function(p){
      if (!p.zelle) return;
      html += '<div class="pay"><div><b>' + esc(p.zelle) + '</b><br><small>' + esc(p.name) + ' · Committee Member</small></div>' +
        '<button class="btn small ghost" type="button" data-copy="' + esc(p.zelle.replace(/[^\d+]/g, '')) + '" data-label="Zelle number copied">Copy</button></div>';
    });
    html += '<p>Or pay by <b>cash</b>, or by <b>check</b> payable to ' + esc(payeeNames().join(' or ')) + '.</p>';
    if (memo) {
      html += '<p style="margin-bottom:6px"><b>Memo:</b> your full name and family name (Veetuperu), so we can match your payment.</p>' +
        '<div class="pay"><span>' + esc(memo) + '</span><button class="btn small ghost" type="button" data-copy="' + esc(memo) + '" data-label="Memo copied">Copy</button></div>';
    }
    return html;
  }
  function showConfirmation(r){
    unmount();
    window.__kyJustOrdered = true;   // tells the router to keep this screen
    location.hash = '#/order/done';
    if (!r.ordering) {
      view.innerHTML = '<div class="hero"><div class="eyebrow">Thank you</div><h1>Response received</h1>' +
        '<p>No further action or payment is needed. Thank you for letting us know.</p></div>' +
        '<a class="btn block" href="#/">Back to Home</a>';
      return;
    }
    var url = KY.statusUrl(r.code);
    var amt = KY.money(r.total.total);
    var memo = r.name + ' – ' + r.family;
    var wa = 'https://wa.me/?text=' + encodeURIComponent('My Perunnal 2027 outfit order (St. Anthony Koodarayogam). Order code ' + KY.prettyCode(r.code) + ': ' + url);
    view.innerHTML =
      '<div class="hero"><div class="eyebrow">Order received</div><h1>Thank you, ' + esc(r.name.split(' ')[0]) + '</h1>' +
      '<p style="margin:0">Total: <b style="font-size:24px;color:var(--brown)">' + amt + '</b></p>' +
      (r.total.unpricedQty ? '<p class="muted" style="margin:4px 0 0">' + tbdNote(r.total) + '. We’ll let you know the amount.</p>' : '') + '</div>' +
      '<div class="card">' + paymentBlock(amt, memo) + '</div>' +
      '<div class="card"><h3>Save your order code</h3><p>Use it any time to see your payment and delivery status.</p>' +
      '<div class="codebox">' + KY.prettyCode(r.code) + '</div>' +
      '<div class="grid2" style="margin-top:10px"><a class="btn" href="' + wa + '" target="_blank" rel="noopener">Save to WhatsApp</a>' +
      '<button class="btn ghost" type="button" data-copy="' + esc(url) + '" data-label="Link copied">Copy link</button></div>' +
      '<p class="muted" style="margin-top:10px">A copy is being emailed to <b>' + esc(r.email) + '</b>. It should arrive within about 10 minutes.</p>' +
      '<p class="notice info"><b>Don’t see it?</b> Check your <b>Junk</b> or <b>Spam</b> folder (and Gmail’s Promotions tab). If it’s there, mark it <b>Not junk</b> so future emails from us reach your inbox.</p>' +
      '<a class="btn ghost block" href="#/status/' + r.code + '">View my order status</a></div>' +
      '<div class="card flat" data-install-wrap><h3>Keep this site handy</h3><p>Add it to your Home Screen to check your order and the Perunnal schedule in one tap.</p>' +
      '<button class="btn block" type="button" data-install>Add to Home Screen</button></div>';
    KY.install.refresh();
  }

  document.addEventListener('click', function(e){
    var c = e.target.closest('[data-copy]');
    if (c) KY.copyText(c.dataset.copy, c.dataset.label);
  });

  // ---------- status page ----------
  function payPill(s){ return s === 'Paid' ? 'ok' : s === 'Partially paid' ? 'warn' : s === 'Pending' ? 'bad' : ''; }
  function mountStatus(el, code){
    unmount();
    code = KY.cleanCode(code);
    if (!code) {
      var mine = myOrders(), open = KY.ordersAreOpen();
      el.innerHTML = '<h1>My order</h1>' +
        (mine.length
          ? '<div class="card"><h3>Orders from this phone</h3><ul class="list">' + mine.map(function(o){
              return '<li><span>' + esc(o.name) + '<br><small class="muted">' + esc(KY.prettyCode(o.code)) + '</small></span><a class="btn small" href="#/status/' + encodeURIComponent(KY.cleanCode(o.code)) + '">Open</a></li>';
            }).join('') + '</ul>' + (open ? '<a class="btn ghost block" href="#/order" style="margin-top:12px">Place another order</a>' : '') + '</div>'
          : '<div class="card"><h3>No orders from this phone yet</h3>' +
            (open
              ? '<p>Place your order first. When you submit, you get your order link right away, and a copy is emailed to you.</p><a class="btn block" href="#/order">Order now</a>'
              : '<p>Ordering opens soon. Watch for the announcement on WhatsApp.</p>') +
            '</div>') +
        '<div class="card flat"><h3>Ordered on another phone?</h3>' +
        '<p class="muted">Open the link in your confirmation email, or type the order code from it.</p>' +
        '<label class="field" id="f-code"><span>Order code</span><input id="code" type="text" autocapitalize="characters" autocomplete="off" placeholder="e.g. ABCD-EFGH-JKMN"><div class="err"></div></label>' +
        '<button class="btn ghost block" type="button" id="lookBtn">Show my order</button></div>' +
        '<p class="muted">Can’t find it? Contact the committee (see More → Contacts).</p>';
      var go2 = function(){
        var c = KY.cleanCode(document.getElementById('code').value);
        if (c.length < 10) { document.getElementById('f-code').classList.add('invalid'); document.querySelector('#f-code .err').textContent = 'Please enter the full code.'; return; }
        location.hash = '#/status/' + c;
      };
      document.getElementById('lookBtn').onclick = go2;
      document.getElementById('code').addEventListener('keydown', function(e){ if (e.key === 'Enter') go2(); });
      return;
    }
    el.innerHTML = '<h1>My order</h1><div class="card"><p class="muted">Loading…</p></div>';
    KY.envRef.collection('status').doc(code).get().then(function(snap){
      if (!snap.exists) {
        el.innerHTML = '<h1>My order</h1><div class="card"><p class="notice bad">We couldn’t find order code <b>' + KY.prettyCode(code) + '</b>.</p>' +
          '<a class="btn ghost block" href="#/status">Try another code</a></div>';
        return;
      }
      var s = snap.data(), t = KY.orderTotal(s.lines);
      var paid = Number(s.amountPaid) || 0, due = Math.max(0, t.total - paid);
      var rows = (s.lines || []).map(function(l){
        var p = KY.linePrice(l);
        return '<tr><td>' + esc(KY.lineText(l)) + '</td><td>' + (p == null ? 'TBD' : KY.money(p * l.qty)) + '</td></tr>';
      }).join('');
      el.innerHTML = '<h1>My order</h1>' +
        '<div class="card"><div class="spread"><div><b style="font-size:20px">' + esc(s.fullName) + '</b><br><span class="muted">' + esc(s.familyName) + '</span></div>' +
        '<span class="pill">' + KY.prettyCode(code) + '</span></div></div>' +
        '<div class="card"><div class="spread" style="margin-bottom:6px"><h3 style="margin:0">Payment</h3><span class="pill ' + payPill(s.paymentStatus) + '">' + esc(s.paymentStatus) + '</span></div>' +
        '<table class="summary">' + rows +
        '<tr class="totalrow"><td>Total</td><td>' + KY.money(t.total) + '</td></tr>' +
        '<tr><td>Paid so far</td><td>' + KY.money(paid) + '</td></tr>' +
        '<tr><td><b>Balance due</b></td><td><b>' + KY.money(due) + '</b></td></tr></table>' +
        (t.unpricedQty ? '<p class="notice warn" style="margin-top:10px">' + tbdNote(t) + '.</p>' : '') + '</div>' +
        '<div class="card"><div class="spread"><h3 style="margin:0">Delivery</h3><span class="pill">' + esc(s.distributionStatus) + '</span></div>' +
        '<p class="muted" style="margin:6px 0 0">Ship to ' + esc(s.shipping) + '</p></div>' +
        (due > 0 && s.paymentStatus !== 'N/A' ? '<div class="card">' + paymentBlock(KY.money(due), s.fullName + ' – ' + s.familyName) + '</div>' : '') +
        '<p class="muted">Updated ' + esc(KY.fmtDateTime(s.updatedAt)) + '. Questions? See More → Contacts.</p>';
    }).catch(function(err){
      console.error(err);
      el.innerHTML = '<h1>My order</h1><div class="card"><p class="notice bad">Couldn’t load your order. Check your connection and try again.</p></div>';
    });
  }

  KY.order = { mount: mount, unmount: unmount, mountStatus: mountStatus, myOrders: myOrders };
})();
