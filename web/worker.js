const cache='xiaobai-3.31.0'
self.oninstall=e=>e.waitUntil((async()=>{
 const c=await caches.open(cache)
 const r=await fetch('/',{cache:'reload'})
 const html=await r.clone().text()
 await c.addAll([...new Set([...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m=>m[1]).concat(['mountain.svg']))])
 await c.put('/',r)
 await self.skipWaiting()
})())
self.onactivate=e=>e.waitUntil(self.clients.claim())
self.onfetch=e=>{
 const url=new URL(e.request.url)
 if(url.origin!==location.origin||url.pathname.startsWith('/api/')||e.request.method!=='GET')return
 e.respondWith(fetch(e.request).catch(async()=>await (await caches.open(cache)).match(e.request,{ignoreSearch:true})||Response.error()))
}
