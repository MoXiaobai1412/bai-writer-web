const {randomUUID}=require('node:crypto')
const chapter=x=>x?.type==='章节'&&!x.deleted&&!x.meta.parent&&!x.meta.conflictOf
module.exports=function(db){
 db.exec('CREATE TABLE IF NOT EXISTS state_history(id TEXT PRIMARY KEY,uid TEXT,book TEXT,chapter TEXT,revision INTEGER,stamp INTEGER,reason TEXT,total INTEGER,body TEXT); CREATE INDEX IF NOT EXISTS state_lookup ON state_history(uid,book,stamp)')
 function capture(uid,ws,doc,reason){
  const book=ws.get(doc.book)
  if(!book||book.deleted||!chapter(doc))return
  const docs=ws.all(0).filter(x=>x.book===book.id&&!x.deleted)
  const cs=docs.filter(chapter).sort((a,b)=>(+a.meta.order||0)-(+b.meta.order||0))
  const order=new Map(cs.slice(0,cs.findIndex(x=>x.id===doc.id)+1).map((x,i)=>[x.id,i]))
  const people=new Map(docs.filter(x=>x.type==='人物').map(x=>[x.id,x.title]))
  const states=new Map()
  for(const r of (Array.isArray(book.meta.plot)?book.meta.plot:[]).filter(r=>r?.kind===3&&(!r.chapter||order.has(r.chapter))).sort((a,b)=>(order.get(a.chapter)??-1)-(order.get(b.chapter)??-1))){
   if(r.auto&&!cs[order.get(r.chapter)]?.text.includes(r.quote))continue
   states.set(JSON.stringify([r.person,r.title]),{person:r.person,name:people.get(r.person)||'已移除人物',title:r.title,text:r.text,from:r.chapter})
  }
  const id=randomUUID()
  db.prepare('insert into state_history values(?,?,?,?,?,?,?,?,?)').run(id,uid,doc.book,doc.id,doc.rev,Date.now(),reason,states.size,JSON.stringify([...states.values()]))
  return id
 }
 function route(uid,ws,b,send){
  const book=ws.get(b.book)
  if(book?.type!=='作品'||book.deleted)return send(404,{error:'未找到作品'})
  if(b.action==='list')return send(200,db.prepare('select id,chapter,revision,stamp,reason,total from state_history where uid=? and book=? order by stamp desc,rowid desc').all(uid,book.id))
  const row=db.prepare('select * from state_history where uid=? and book=? and id=?').get(uid,book.id,b.id)
  if(!row)return send(404,{error:'未找到回档'})
  const items=JSON.parse(row.body)
  if(b.action==='view')return send(200,{items,rev:book.rev})
  const doc=ws.get(row.chapter)
  if(b.action!=='restore'||!chapter(doc)||doc.book!==book.id||!items.length)return send(400,{error:'请检查章节和回档内容'})
  if(book.rev!==b.rev)return send(409,{error:'作品已更改，请重新查看回档'})
  const plot=[...(book.meta.plot||[])]
  let restored=0
  for(const r of items){
   const p=ws.get(r.person)
   if(p?.type!=='人物'||p.deleted||p.book!==book.id)continue
   const i=plot.findLastIndex(x=>x.kind===3&&x.person===r.person&&x.title===r.title&&x.chapter===doc.id)
   const state={id:plot[i]?.id||randomUUID(),kind:3,chapter:doc.id,title:r.title,text:r.text,person:r.person,restored:row.id}
   if(i>=0)plot[i]=state;else plot.push(state)
   restored++
  }
  if(!restored)return send(400,{error:'请先从回收站恢复对应人物'})
  const next={...book,meta:{...book.meta,plot}}
  if(Buffer.byteLength(JSON.stringify(next))>8300000)return send(413,{error:'作品容量不足'})
  db.exec('BEGIN IMMEDIATE')
  try{
   capture(uid,ws,doc,'恢复前')
   const saved=ws.save(next)
   if(!saved)throw Error('恢复失败')
   db.exec('COMMIT')
   return send(200,{saved,restored})
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 return {route,capture,chapter}
}
