/* Change VERSION each time you change any file, so phones pick up the update. */
const VERSION='16',NAME='giftwallet-'+VERSION;
const SHELL=['./','index.html','style.css','app.js','look.js','add.html','add.js','manifest.webmanifest','icons/icon-192.png','icons/icon-180.png','fonts/gabarito-latin-800-normal.woff2','fonts/figtree-latin-400-normal.woff2','fonts/figtree-latin-600-normal.woff2','vendor/zxing.js','vendor/zxing_full.wasm'];
const ROOT=new URL('./',self.location).href;
self.addEventListener('install',e=>e.waitUntil(caches.open(NAME).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('giftwallet-')&&n!==NAME).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
/* Saved copy first. The larger text reader is saved the first time it is used. */
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||!e.request.url.startsWith(ROOT))return;
  e.respondWith(caches.open(NAME).then(async c=>{const hit=await c.match(e.request,{ignoreSearch:true});if(hit)return hit;const r=await fetch(e.request);if(r.ok&&r.status===200)c.put(e.request,r.clone()).catch(()=>{});return r}))});
