const {diffChars}=require('../web/diff.js')
const strip=text=>text.replace(/\s/g,'')
const len=s=>Array.from(s).length
module.exports=db=>{
 db.exec('CREATE TABLE IF NOT EXISTS word_origin(uid TEXT,id TEXT,runs TEXT,PRIMARY KEY(uid,id))')
 const read=db.prepare('select runs from word_origin where uid=? and id=?')
 const store=db.prepare('insert or replace into word_origin values(?,?,?)')
 function runs(uid,id,n){
  const rec=read.get(uid,id)
  if(rec){
   const parts=JSON.parse(rec.runs)
   if(parts.reduce((a,x)=>a+x[1],0)===n)return parts
  }
  return n?[['unknown',n]]:[]
 }
 function update(uid,x,prev,origin){
  const before=strip(prev?.text||''),after=strip(x.text)
  if(before===after)return
  const a=Array.from(before),b=Array.from(after)
  let start=0,end=0
  while(start<a.length&&start<b.length&&a[start]===b[start])start++
  while(end<a.length-start&&end<b.length-start&&a[a.length-1-end]===b[b.length-1-end])end++
  const old=runs(uid,x.id,a.length),next=[]
  const add=(kind,n)=>{
   if(!n)return
   if(next.at(-1)?.[0]===kind)next.at(-1)[1]+=n
   else next.push([kind,n])
  }
  let i=0
  function consume(n,keep){
   while(n>0){
    const run=old[i],part=Math.min(run[1],n)
    if(keep)add(run[0],part)
    n-=part;run[1]-=part
    if(!run[1])i++
   }
  }
  consume(start,true)
  const removed=a.length-start-end,added=b.length-start-end
  const changes=removed&&added&&removed+added<80000&&diffChars(a.slice(start,a.length-end).join(''),b.slice(start,b.length-end).join(''),{timeout:30,maxEditLength:600})
  if(changes){
   for(const c of changes)if(c.added)add(origin,len(c.value));else consume(len(c.value),!c.removed)
  }else{consume(removed,false);add(origin,added)}
  consume(end,true)
  store.run(uid,x.id,JSON.stringify(next))
 }
 function totals(uid,docs){
  const out={human:0,ai:0,api:0,unknown:0}
  for(const x of docs)for(const [kind,n] of runs(uid,x.id,len(strip(x.text))))out[kind]+=n
  return out
 }
 return {update,totals}
}
