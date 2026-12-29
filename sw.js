const C='pocketflow-v61a';
const CORE=['./','index.html','app.webmanifest','pocketflow-192.png'];
self.addEventListener('install',e=>{
  e.waitUntil(
    caches.open(C)
      .then(c=>c.addAll(CORE.map(url=>new Request(url,{cache:'reload'}))))
      .then(()=>self.skipWaiting())
  );
});
self.addEventListener('activate',e=>{
  e.waitUntil(
    caches.keys()
      .then(keys=>Promise.all(keys.filter(k=>k!==C).map(k=>caches.delete(k))))
      .then(()=>self.clients.claim())
  );
});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const url=new URL(e.request.url);
  if(url.origin!==self.location.origin)return;
  const isIndex=e.request.mode==='navigate'||url.pathname.endsWith('/')||url.pathname.endsWith('/index.html');
  // Network-first (bypassing HTTP cache) for the app shell so a plain URL
  // never serves a stale version; network-first for assets too, cache as
  // offline fallback only.
  e.respondWith(
    fetch(e.request,{cache:isIndex?'no-store':'no-cache'})
      .then(response=>{
        if(response&&response.ok){
          const copy=response.clone();
          caches.open(C).then(c=>c.put(e.request,copy));
        }
        return response;
      })
      .catch(async()=>{
        const cached=await caches.match(e.request,{ignoreSearch:isIndex});
        if(cached)return cached;
        if(isIndex)return caches.match('index.html');
        throw new Error('Offline and not cached');
      })
  );
});
