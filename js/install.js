// "Add to Home Screen" for iPhone and Android, plus the bottom-sheet helper.
//  - Android Chrome/Samsung/Edge: one tap opens the phone's own Install prompt.
//  - iPhone/iPad: Apple doesn't let a site install itself, so we show a
//    3-step picture guide (Share → Add to Home Screen → Add).
//  - Inside WhatsApp/Facebook/Instagram browsers install is impossible, so we
//    first ask people to open the page in Safari or Chrome.
(function(){
  'use strict';
  var KY = window.KY;
  var deferredPrompt = null;
  var ua = navigator.userAgent || '';

  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/i.test(ua);
  var inApp = /FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|; wv\)/i.test(ua);
  var iosNonSafari = isIOS && /CriOS|FxiOS|EdgiOS/.test(ua);
  function isInstalled(){
    return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  }

  window.addEventListener('beforeinstallprompt', function(e){
    e.preventDefault();
    deferredPrompt = e;
    refreshButtons();
  });
  window.addEventListener('appinstalled', function(){
    deferredPrompt = null;
    try { localStorage.setItem('ky-installed', '1'); } catch (e) {}
    KY.toast('Added to your Home Screen ✓');
    closeSheet();
    refreshButtons();
  });

  // ---------- bottom sheet ----------
  var lastFocus = null;
  function openSheet(html){
    var sheet = document.getElementById('sheet');
    document.getElementById('sheetBody').innerHTML = html;
    lastFocus = document.activeElement;
    sheet.hidden = false;
    document.body.style.overflow = 'hidden';
    var first = sheet.querySelector('h2, button, a');
    if (first) { if (first.tagName === 'H2') first.setAttribute('tabindex', '-1'); first.focus(); }
  }
  function closeSheet(){
    var sheet = document.getElementById('sheet');
    if (!sheet || sheet.hidden) return;
    sheet.hidden = true;
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  document.addEventListener('click', function(e){
    if (e.target.closest('[data-close]')) closeSheet();
    var b = e.target.closest('[data-install]');
    if (b) { e.preventDefault(); startInstall(); }
  });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape') closeSheet(); });

  // ---------- install flow ----------
  var SHARE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style="vertical-align:-3px"><path d="M12 3v12M7 8l5-5 5 5M5 12v8h14v-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function startInstall(){
    if (isInstalled()) { KY.toast('It’s already on your Home Screen ✓'); return; }
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.finally(function(){ deferredPrompt = null; refreshButtons(); });
      return;
    }
    var url = KY.siteUrl();
    if (inApp) {
      openSheet(
        '<h2 id="sheetTitle">Open in ' + (isIOS ? 'Safari' : 'Chrome') + ' first</h2>' +
        '<p>This page opened inside another app (like WhatsApp), which can’t add it to your Home Screen.</p>' +
        '<ol class="howto">' +
        (isIOS
          ? '<li><span>Tap <span class="kbd">•••</span> or the <span class="kbd">' + SHARE_ICON + '</span> button in this screen.</span></li><li><span>Choose <b>Open in Safari</b>.</span></li>'
          : '<li><span>Tap <span class="kbd">⋮</span> at the top right.</span></li><li><span>Choose <b>Open in Chrome</b> (or “Open in browser”).</span></li>') +
        '<li><span>Then tap <b>Add to Home Screen</b> again on this site.</span></li></ol>' +
        '<button class="btn ghost block" type="button" id="copySite">Copy the website link</button>'
      );
      document.getElementById('copySite').onclick = function(){ KY.copyText(url, 'Link copied'); };
      return;
    }
    if (isIOS) {
      openSheet(
        '<h2 id="sheetTitle">Add to your iPhone Home Screen</h2>' +
        (iosNonSafari ? '<p class="notice info">Works in Safari (best) and in Chrome on newer iPhones.</p>' : '') +
        '<ol class="howto">' +
        '<li><span>Tap the <span class="kbd">' + SHARE_ICON + ' Share</span> button. In Safari it’s at the bottom of the screen; on newer iPhones it may be inside the <span class="kbd">•••</span> menu next to the address.</span></li>' +
        '<li><span>Scroll down and tap <b>Add to Home Screen</b>.</span></li>' +
        '<li><span>Tap <b>Add</b> (top right). The cream & brown cross icon appears on your Home Screen.</span></li>' +
        '</ol><button class="btn block" type="button" data-close>Got it</button>'
      );
      return;
    }
    openSheet(
      '<h2 id="sheetTitle">Add to your Home Screen</h2>' +
      '<ol class="howto">' +
      (isAndroid
        ? '<li><span>Tap <span class="kbd">⋮</span> at the top right of Chrome.</span></li><li><span>Tap <b>Add to Home screen</b> or <b>Install app</b>.</span></li><li><span>Tap <b>Install</b> / <b>Add</b>.</span></li>'
        : '<li><span>On a computer, use the install icon in the address bar, or the browser menu → <b>Install</b>.</span></li><li><span>On a phone, open this site in Safari (iPhone) or Chrome (Android) and tap <b>Add to Home Screen</b>.</span></li>') +
      '</ol><button class="btn block" type="button" data-close>Got it</button>'
    );
  }

  // Any element with [data-install-wrap] hides itself once installed.
  function refreshButtons(){
    var installed = isInstalled();
    document.querySelectorAll('[data-install-wrap]').forEach(function(el){ el.hidden = installed; });
  }

  // Service worker: keeps the app shell working on weak church Wi-Fi.
  // Skipped on localhost so a cached copy never hides code being tested.
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !KY.IS_LOCAL) {
    window.addEventListener('load', function(){
      navigator.serviceWorker.register('sw.js').catch(function(err){ console.warn('SW not registered', err); });
    });
  }

  KY.openSheet = openSheet;
  KY.closeSheet = closeSheet;
  KY.install = { start: startInstall, refresh: refreshButtons, isInstalled: isInstalled, isIOS: isIOS };
})();
