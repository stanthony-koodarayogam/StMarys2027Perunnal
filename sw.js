// Small service worker: network first (so updates show right away), with a
// cached copy of the app shell for when the signal drops. Firebase/Google
// requests are never cached.
var CACHE = 'ky-2027-v13';
var SHELL = [
  './', 'index.html', 'css/app.css',
  'js/config.js', 'js/install.js', 'js/order.js', 'js/admin.js', 'js/app.js',
  'icons/icon.svg', 'assets/dress-code.jpg', 'manifest.webmanifest'
];

self.addEventListener('install', function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(SHELL); }).then(function(){ return self.skipWaiting(); }));
});
self.addEventListener('activate', function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});
self.addEventListener('fetch', function(e){
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then(function(res){
      if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function(c){ c.put(req, copy); }); }
      return res;
    }).catch(function(){
      return caches.match(req).then(function(hit){ return hit || caches.match('index.html'); });
    })
  );
});
