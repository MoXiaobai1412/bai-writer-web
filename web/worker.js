const cache='xiaobai-4.1.3'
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
 e.respondWith((async()=>{
  const local=await caches.open(cache)
  const exact=await local.match(e.request)
  if(exact&&url.search==='?v=4.1.3')return exact
  try{
   const response=await fetch(e.request)
   if(response.ok||response.status<429)return response
   return exact||response
  }catch{return exact||await local.match(e.request,{ignoreSearch:true})||Response.error()}
 })())
}
