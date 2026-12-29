// Page router and the simple public pages (Home, Dress Code, Perunnal,
// Prasudenthis, More). The order form lives in order.js, admin in admin.js.
(function(){
  'use strict';
  var KY = window.KY, esc = KY.esc, F = KY.FEAST;
  var view = document.getElementById('view');

  function daysUntil(iso){
    var target = new Date(iso + 'T12:00:00'), now = new Date();
    now.setHours(12, 0, 0, 0);
    return Math.round((target - now) / 86400000);
  }
  function feastRange(){ return 'Friday – Sunday, August 13 – 15, 2027'; }

  // ---------- pages ----------
  function home(){
    var s = KY.settings, open = KY.ordersAreOpen(), d = KY.deadlineDate();
    var n = daysUntil(F.days[0]);
    var html = '<section class="hero">' +
      '<div class="eyebrow">' + esc(F.church) + '</div>' +
      '<h1>Perunnal 2027</h1>' +
      '<div>' + esc(F.title) + '</div>' +
      '<div class="divider">✦</div>' +
      '<div class="dates">August 13 – 15, 2027</div>' +
      '<div class="where">Kodiyettu: Sunday, August 8 · Morton Grove, IL</div>' +
      (n > 0 ? '<div class="countdown">' + n + ' day' + (n === 1 ? '' : 's') + ' to go</div>' : '') +
      '</section>';
    if (s.announcement) html += '<div class="notice info">' + esc(s.announcement) + '</div>';
    html += '<div class="card"><h2>Procession outfits</h2>' +
      (open
        ? '<p>Order your matching saree, kurta or shawl/dhawani for the Perunnal procession.' +
          (d ? ' Please order by <b>' + esc(KY.fmtDate(d)) + '</b>.' : '') + '</p>' +
          '<a class="btn block" href="#/order">Order now</a>'
        : '<p>Saree and kurta ordering opens soon. Watch for the announcement on WhatsApp.</p>' +
          '<a class="btn ghost block" href="#/dress-code">See the Dress Code</a>') +
      '</div>';
    html += '<div class="grid2">' +
      '<a class="card flat" style="text-decoration:none;color:inherit;margin:0" href="#/dress-code"><b>Dress Code</b><br><small class="muted">Cream & brown for everyone</small></a>' +
      '<a class="card flat" style="text-decoration:none;color:inherit;margin:0" href="#/status"><b>My order</b><br><small class="muted">Payment & delivery status</small></a>' +
      '</div><div style="height:14px"></div>';
    html += '<div class="card" data-install-wrap><h3>Add to your Home Screen</h3>' +
      '<p>Keep the Perunnal schedule and your order one tap away, like an app.</p>' +
      '<button class="btn ghost block" type="button" data-install>Add to Home Screen</button></div>';
    view.innerHTML = html;
  }

  function dressCode(){
    var groups = [
      { who: 'Ladies', title: 'Saree', text: 'Matching procession saree with unstitched blouse piece. Order it through the Koodarayogam.', order: true },
      { who: 'Men', title: 'Kurta', text: 'Matching procession kurta (sizes Small 36 – 3XL 46). Order it through the Koodarayogam.', order: true },
      { who: 'Teen girls (13 and above)', title: 'Brown Shawl / Dhawani', text: 'Buy only the brown shawl / dhawani from the Koodarayogam dress coordinators, and wear it with your own cream skirt and blouse.', order: true },
      { who: 'Teen boys (13 and above)', title: 'Cream & brown', text: 'Cream and brown combination: any outfit of your choice.' },
      { who: 'Girls & boys (12 and under)', title: 'Cream & brown', text: 'Cream and brown combination: any outfit of your choice.' }
    ];
    var html = '<h1>Dress Code</h1>' +
      '<p><span class="swatch" style="background:#F3E6CC"></span> Cream &nbsp; <span class="swatch" style="background:#6B3A1E"></span> Brown</p>' +
      '<p class="muted">For children and teen boys: wear what you already have, or find and buy it on your own.</p>';
    groups.forEach(function(g){
      html += '<div class="card dress"><div class="who">' + esc(g.who) + '</div><h3>' + esc(g.title) + '</h3><p>' + esc(g.text) + '</p>' +
        (g.order && KY.ordersAreOpen() ? '<a class="btn small" href="#/order">Order</a>' : '') + '</div>';
    });
    html += '<div class="card flat"><p class="muted" style="margin-bottom:8px">Dress code poster (draft, subject to change)</p>' +
      '<a href="assets/dress-code.jpg" target="_blank" rel="noopener"><img src="assets/dress-code.jpg" alt="Dress Code poster: girls and boys 12 and under wear a cream and brown combination; teen girls 13 and above wear a brown shawl or dhawani from the Koodarayogam dress coordinators with their own cream skirt and blouse; teen boys 13 and above wear a cream and brown combination." loading="lazy" width="1135" height="1600" style="border-radius:12px"></a></div>';
    view.innerHTML = html;
  }

  function perunnal(){
    var map = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(F.church + ', ' + F.address);
    view.innerHTML = '<h1>Perunnal 2027</h1>' +
      '<div class="card"><div class="who">' + esc(F.church) + '</div>' +
      '<h2 style="margin-top:4px">' + esc(F.title) + '</h2>' +
      '<p>Hosted by <b>' + esc(F.host) + '</b>.</p>' +
      '<ul class="list">' +
      '<li><span><b>Kodiyettu</b> (flag hoisting)</span><span class="date">Sun, Aug 8</span></li>' +
      '<li><span><b>Perunnal</b></span><span class="date">Fri, Aug 13</span></li>' +
      '<li><span><b>Perunnal</b></span><span class="date">Sat, Aug 14</span></li>' +
      '<li><span><b>Main Feast</b> · Assumption of the Blessed Virgin Mary</span><span class="date">Sun, Aug 15</span></li>' +
      '</ul></div>' +
      '<div class="card"><h3>Full schedule</h3><p class="muted">Holy Qurbana times, celebrants, procession and cultural programs will be published here soon.</p></div>' +
      '<a class="card flat" style="display:block;text-decoration:none;color:inherit" href="#/prasudenthis"><b>Prasudenthis 2027</b><br><small class="muted">The families sponsoring this year’s feast ›</small></a>' +
      '<a class="card flat" style="display:block;text-decoration:none;color:inherit" href="#/committees"><b>Committees</b><br><small class="muted">The teams organizing Perunnal 2027 ›</small></a>' +
      '<div class="card"><h3>Location</h3><p>' + esc(F.church) + '<br>' + esc(F.address) + '<br>' +
      '<a href="tel:' + F.parishPhone.replace(/\D/g, '') + '">' + esc(F.parishPhone) + '</a></p>' +
      '<a class="btn ghost block" href="' + map + '" target="_blank" rel="noopener">Open in Maps</a></div>';
  }

  // The list lives in the database (envs/{env}/prasudenthis/2027), not in the code.
  function prasudenthis(){
    var back = '<a class="btn ghost block" href="#/perunnal">Back to Perunnal</a>';
    var soon = '<h1>Prasudenthis 2027</h1>' +
      '<div class="card" style="text-align:center"><div class="divider">✦</div>' +
      '<p style="font-size:19px">The list of Prasudenthis for the 2027 Perunnal<br>will be published soon.</p>' +
      '<div class="divider">✦</div></div>' + back;
    view.innerHTML = '<h1>Prasudenthis 2027</h1><p class="muted">Loading…</p>';
    KY.envRef.collection('prasudenthis').doc('2027').get().then(function(snap){
      if (location.hash.split('/')[1] !== 'prasudenthis') return;
      var people = (snap.exists && snap.data().people) || [];
      if (!people.length) { view.innerHTML = soon; return; }
      var paid = people.filter(function(p){ return p.status === 'paid'; }).length;
      var filters = [['all', 'All', people.length], ['pledged', 'Pledged', people.length - paid], ['paid', 'Paid', paid]];
      view.innerHTML = '<h1>Prasudenthis 2027</h1>' +
        '<p class="muted">The ' + people.length + ' families sponsoring the Solemn Feast of the Assumption, August 15, 2027. Thank you for your support.</p>' +
        '<div class="card">' +
        '<label class="field" style="margin-bottom:10px"><input type="search" id="prsQ" placeholder="Search names" autocomplete="off" aria-label="Search names"></label>' +
        '<div class="pras-filters" role="group" aria-label="Show">' + filters.map(function(f, i){
          return '<button type="button" data-f="' + f[0] + '" aria-pressed="' + (i === 0) + '">' + f[1] + '<small>' + f[2] + '</small></button>';
        }).join('') + '</div>' +
        '<div class="pras-sort" role="group" aria-label="Sort by"><span>Sort by</span>' +
        '<button type="button" data-sort="first" aria-pressed="false">First name</button>' +
        '<button type="button" data-sort="last" aria-pressed="true">Last name</button></div>' +
        '<p class="muted" id="prsCount" style="margin:12px 0 0;font-size:14px"></p>' +
        '<ul class="list pras-list">' + people.map(function(p){
          return '<li data-s="' + (p.status === 'paid' ? 'paid' : 'pledged') + '" data-n="' + esc(p.name.toLowerCase()) + '"><span>' + esc(p.name) + ' &amp; Family</span>' +
            (p.status === 'paid' ? '<span class="pill ok">Paid ✓</span>' : '<span class="pill">Pledged</span>') + '</li>';
        }).join('') + '</ul><p class="muted" id="prsNone" hidden style="text-align:center">No names match.</p></div>' + back;
      var q = document.getElementById('prsQ'), show = 'all';
      function apply(){
        var t = q.value.trim().toLowerCase(), n = 0;
        view.querySelectorAll('.pras-list li').forEach(function(li){
          var on = (show === 'all' || li.dataset.s === show) && (!t || li.dataset.n.indexOf(t) >= 0);
          li.hidden = !on; if (on) n++;
        });
        document.getElementById('prsNone').hidden = n > 0;
        document.getElementById('prsCount').textContent = 'Showing ' + n + ' of ' + people.length;
      }
      q.oninput = apply;
      // Sort by first word (first name) or last word (family name); ties use the other part.
      function sortBy(mode){
        var ul = view.querySelector('.pras-list');
        var key = function(li){
          var w = li.dataset.n.split(' ');
          var first = w[0], last = w[w.length - 1];
          return mode === 'first' ? first + ' ' + last : last + ' ' + first;
        };
        Array.prototype.slice.call(ul.children).sort(function(a, b){ return key(a).localeCompare(key(b)); })
          .forEach(function(li){ ul.appendChild(li); });
        view.querySelectorAll('.pras-sort button').forEach(function(x){ x.setAttribute('aria-pressed', x.dataset.sort === mode); });
      }
      view.querySelectorAll('.pras-sort button').forEach(function(b){ b.onclick = function(){ sortBy(b.dataset.sort); }; });
      sortBy('last');
      view.querySelectorAll('.pras-filters button').forEach(function(b){
        b.onclick = function(){
          show = b.dataset.f;
          view.querySelectorAll('.pras-filters button').forEach(function(x){ x.setAttribute('aria-pressed', x === b); });
          apply();
        };
      });
      apply();
    }).catch(function(err){ console.error(err); view.innerHTML = soon; });
  }

  function committees(){
    view.innerHTML = '<h1>Committees</h1>' +
      '<div class="card" style="text-align:center"><div class="divider">✦</div>' +
      '<p style="font-size:19px">The Perunnal 2027 committees are being formed.<br>Coming soon.</p>' +
      '<p class="muted">Check back here for each committee and its members.</p>' +
      '<div class="divider">✦</div></div>' +
      '<a class="btn ghost block" href="#/perunnal">Back to Perunnal</a>';
  }

  function more(){
    var contacts = (KY.settings.contacts || []).filter(function(c){ return c.name; });
    var mine = KY.order.myOrders();
    view.innerHTML = '<h1>More</h1>' +
      '<div class="card"><ul class="list">' +
      '<li><span><b>Check my order</b><br><small class="muted">Payment & delivery status</small></span><a class="btn small ghost" href="#/status">Open</a></li>' +
      (mine.length ? '<li><span><b>Orders from this phone</b><br><small class="muted">' + mine.length + ' saved</small></span><a class="btn small ghost" href="#/status">View</a></li>' : '') +
      '<li data-install-wrap><span><b>Add to Home Screen</b><br><small class="muted">iPhone & Android</small></span><button class="btn small" type="button" data-install>Add</button></li>' +
      '</ul></div>' +
      '<div class="card"><h3>Contacts</h3>' +
      (contacts.length
        ? '<ul class="list">' + contacts.map(function(c){
            var tel = String(c.phone || '').replace(/[^\d+]/g, '');
            var mail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email || '') ? c.email : '';
            return '<li><span><b>' + esc(c.name) + '</b>' + (c.role ? '<br><small class="muted">' + esc(c.role) + '</small>' : '') +
              (mail ? '<br><a class="contact-mail" href="mailto:' + esc(mail) + '">' + esc(mail) + '</a>' : '') + '</span>' +
              (tel ? '<a class="btn small ghost" href="tel:' + esc(tel) + '">' + esc(c.phone) + '</a>' : '') + '</li>';
          }).join('') + '</ul>'
        : '<p class="muted">Committee contacts will be listed here soon.</p>') +
      '</div>' +
      '<div class="card"><h3>About</h3><p><b>St. Anthony Koodarayogam</b> is a family unit of St. Mary’s Knanaya Catholic Parish, Morton Grove, covering Mount Prospect, Wheeling, Prospect Heights, Arlington Heights, Vernon Hills, Palatine, Gurnee, Deerfield, Barrington, Long Grove, Round Lake and Grayslake.</p>' +
      '<p class="muted" style="margin:0">We are honored to host the 2027 Perunnal.</p></div>' +
      '<p style="text-align:center"><a href="#/admin" class="muted">Committee login</a></p>' +
      KY.recaptchaNote();
  }

  // ---------- router ----------
  var current = null;
  function route(){
    var h = (location.hash || '#/').replace(/^#\/?/, '');
    var parts = h.split('/'), page = parts[0] || 'home';
    if (page === 'order' && parts[1] === 'done' && window.__kyJustOrdered) { window.__kyJustOrdered = false; setNav('order'); return; }
    if (current === 'order' && page !== 'order') KY.order.unmount();
    if (current === 'admin' && page !== 'admin') KY.admin.unmount();
    current = page;
    document.body.classList.toggle('admin-mode', page === 'admin');
    switch (page) {
      case 'order': KY.order.mount(view); break;
      case 'status': KY.order.mountStatus(view, parts[1]); break;
      case 'dress-code': dressCode(); break;
      case 'perunnal': perunnal(); break;
      case 'prasudenthis': prasudenthis(); break;
      case 'committees': committees(); break;
      case 'more': more(); break;
      case 'admin': KY.admin.mount(view); break;
      default: home();
    }
    setNav(page === 'status' ? 'more' : (page === 'prasudenthis' || page === 'committees') ? 'perunnal' : page);
    if (page !== 'admin') countVisit('/' + page);
    KY.install.refresh();
    window.scrollTo(0, 0);
  }
  // Visitor counter (GoatCounter, no cookies). Counts the page name only:
  // never the order code from #/status/<code>. Committee pages are not counted.
  function countVisit(path){
    window.__kyPath = path;
    try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: path, title: path }); } catch (e) {}
  }
  function setNav(page){
    document.querySelectorAll('.tabbar a').forEach(function(a){
      var on = a.dataset.nav === page || (page === 'home' && a.dataset.nav === 'home');
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  window.addEventListener('hashchange', route);
  view.innerHTML = '<p class="muted" style="text-align:center;margin-top:40px">Loading…</p>';
  KY.loadSettings().then(route);
})();
