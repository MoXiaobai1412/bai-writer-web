// Only human-readable fields are eligible. Stable IDs, files and object keys stay intact.
function renameMatches(doc,from,to,skip=new Set(),keep=false){
 const result=structuredClone(doc),hits=[]
 function replace(row,k,label){
  const text=row[k]
  if(typeof text!=='string'||!from||!text.includes(from))return
  const edits=[]
  let out='',p=0
  for(let i=text.indexOf(from);i>=0;i=text.indexOf(from,p)){
   const n=hits.length
   hits.push({label,before:text.slice(Math.max(0,i-20),i),after:text.slice(i+from.length,i+from.length+20)})
   if(!skip.has(n))edits.push(i)
   out+=text.slice(p,i)+(skip.has(n)?from:to);p=i+from.length
  }
  row[k]=out+text.slice(p)
  if(row===result&&k==='text'&&Array.isArray(result.meta.marks)){
   const delta=to.length-from.length
   for(const m of result.meta.marks){
    if(m.detached||!Number.isInteger(m.pos)||!text.startsWith(m.quote,m.pos))continue
    const adjust=i=>i+edits.filter(p=>p+from.length<=i).length*delta
    const start=adjust(m.pos),end=adjust(m.pos+m.quote.length)
    m.pos=start;m.quote=row[k].slice(start,end)
   }
  }
 }
 replace(result,'title',doc.type+'标题')
 replace(result,'text',doc.type)
 const meta=result.meta
 for(const k of ['summary','aliases','writingStyle','intro','outline','description','note'])replace(meta,k,k==='aliases'?'副链接':'摘要与说明')
 for(const r of meta.plot||[])for(const k of ['title','text','stage','line','faction','quote'])replace(r,k,['时间线','人物关系','伏笔','人物状态'][r.kind]||'剧情')
 for(const a of meta.atlases||[]){
  replace(a,'name','地图')
  for(const pt of a.points||[])for(const k of ['name','route','note','text'])replace(pt,k,'地图标记')
 }
 if(keep&&doc.title===from&&result.title!==from&&!['章节','作品'].includes(doc.type)){
  meta.aliases=[...new Set([...(meta.aliases||'').split(/[，,、]/),from].filter(Boolean))].join('，')
 }
 return {result,hits}
}
if(typeof module!=='undefined')module.exports=renameMatches
