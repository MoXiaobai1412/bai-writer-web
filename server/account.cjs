const crypto=require('node:crypto')
module.exports=function(db,derive,hash,grants,lowSpace){
 db.exec('CREATE TABLE IF NOT EXISTS recovery(uid TEXT PRIMARY KEY,digest TEXT UNIQUE,expires INTEGER);CREATE TEMP TABLE uploads(uid TEXT,session TEXT,n INTEGER,part TEXT,stamp INTEGER,PRIMARY KEY(uid,n))')
 function revoke(uid,keep=''){
  db.prepare('delete from keys where uid=? and digest<>?').run(uid,keep)
  for(const t of ['codes','recovery','uploads'])db.prepare('delete from '+t+' where uid=?').run(uid)
  for(const [id,g] of grants)if(g.uid===uid)grants.delete(id)
 }
 function atomic(fn){
  db.exec('BEGIN IMMEDIATE')
  try{const out=fn();db.exec('COMMIT');return out}
  catch(e){db.exec('ROLLBACK');throw e}
 }
 async function change(b,send,uid,digest){
  const reset=!uid
  if(reset)uid=db.prepare('select uid from recovery where digest=? and expires>?').get(hash(String(b.secret)),Date.now())?.uid
  const user=uid&&db.prepare('select * from users where uid=?').get(uid)
  if(!user)return send(400,{error:'恢复脚本无效、已使用或过期'})
  if(!reset&&(typeof b.password!=='string'||b.password.length>128||!crypto.timingSafeEqual(await derive(b.password,user.salt,64),Buffer.from(user.pw,'hex'))))return send(400,{error:'当前密码错误'})
  const name=reset?user.name:(b.name??user.name).trim().toLowerCase()
  if(!/^[a-z0-9_\u4e00-\u9fa5]{3,32}$/.test(name))return send(400,{error:'账号需为 3–32 位中文、字母、数字或下划线'})
  const update=reset||!!b.next
  if(update&&(typeof b.next!=='string'||b.next.length<10||b.next.length>128))return send(400,{error:'新密码需为 10–128 位'})
  const salt=update?crypto.randomBytes(16).toString('hex'):user.salt
  const pw=update?(await derive(b.next,salt,64)).toString('hex'):user.pw
  if(reset?!db.prepare('select 1 from recovery where uid=? and digest=? and expires>?').get(uid,hash(String(b.secret)),Date.now()):
   !db.prepare('select 1 from keys where uid=? and digest=?').get(uid,digest))return send(410,{error:'凭证已失效'})
  if(!reset&&['create','revoke'].includes(b.action)){
   db.prepare('delete from recovery where uid=?').run(uid)
   if(b.action==='revoke')return send(200,{ok:true})
   const secret=crypto.randomBytes(32).toString('hex')
   db.prepare('insert into recovery values(?,?,?)').run(uid,hash(secret),Date.now()+365*86400000)
   return send(200,{secret})
  }
  const ok=atomic(()=>{
   if(!db.prepare('update or ignore users set name=?,salt=?,pw=? where uid=? and pw=? and name=?').run(name,salt,pw,uid,user.pw,user.name).changes)return false
   if(update)revoke(uid,reset?'':digest)
   else db.prepare('delete from codes where uid=?').run(uid)
   return true
  })
  return ok?send(200,{name}):send(409,{error:'账号已被占用或登录信息已变更'})
 }
 const tables=['projects_ai','dialogue_ai']
 function transfer(uid,digest,b,send){
  if(b.action==='export'){
   const versions=db.prepare('select seq,doc from versions where uid=? order by seq').all(uid).map(r=>[r.seq,JSON.parse(r.doc)])
   const read=(t,cols)=>db.prepare('select '+cols+' from '+t+' where uid=?').all(uid)
   return send(200,{format:'bai-writer-1',versions,states:read('state_history','book,chapter,revision,stamp,reason,total,body'),points:read('checkpoints','book,label,stamp,seq'),...Object.fromEntries(tables.map(t=>[t,read(t,'book,state')]))})
  }
  if(lowSpace())return send(507,{error:'服务器空间不足'})
  db.prepare('delete from uploads where stamp<?').run(Date.now()-1800000)
  if(b.action==='chunk'){
   if(!Number.isInteger(b.n)||b.n<0||b.n>=64||typeof b.part!=='string'||b.part.length>3000000)return send(400,{error:'分片无效'})
   if(!b.n)db.prepare('delete from uploads where uid=?').run(uid)
   db.prepare('insert or replace into uploads values(?,?,?,?,?)').run(uid,digest,b.n,b.part,Date.now())
   return send(200,{ok:true})
  }
  if(b.action!=='import')return send(400,{error:'未知操作'})
  const chunks=db.prepare('select part from uploads where uid=? and session=? order by n').all(uid,digest)
  db.prepare('delete from uploads where uid=?').run(uid)
  try{
   const raw=chunks.map(x=>x.part).join('')
   if(hash(raw)!==b.hash)throw Error()
   const data=JSON.parse(raw)
   if(data.format!=='bai-writer-1'||!Array.isArray(data.versions))throw Error()
   return send(200,atomic(()=>restore(uid,data)))
  }catch{return send(400,{error:'迁移包不完整、数据不合法或版本不兼容，未写入任何内容'})}
 }
 function restore(uid,data){
  const ids=new Map(),books=new Set(),seqs=new Map(),offsets=new Map(),last=new Map()
  const old=db.prepare('select doc from versions where uid=? and id=? order by seq desc limit 1')
  for(const [,d] of data.versions){
   if(typeof d.id!=='string'||!/^[\w-]{1,80}$/.test(d.id)||typeof d.title!=='string'||!d.title.trim()||typeof d.text!=='string'||!d.meta||typeof d.meta!=='object'||Array.isArray(d.meta)||typeof d.type!=='string'||typeof d.book!=='string'||!Number.isSafeInteger(d.rev)||d.rev<1||!Number.isFinite(d.updated)||Buffer.byteLength(JSON.stringify(d))>8388608)throw Error()
   if(d.type==='作品')books.add(d.id)
   if(ids.has(d.id))continue
   const found=old.get(uid,d.id)
   if(d.id==='xiaobai-preferences'){
    if(d.type!=='偏好')throw Error()
    offsets.set(d.id,found?JSON.parse(found.doc).rev:0)
   }
   ids.set(d.id,found&&!offsets.has(d.id)?crypto.randomUUID():d.id)
  }
  const map=id=>ids.get(id)??id
  const fix=x=>typeof x==='string'?map(x):Array.isArray(x)?x.map(fix):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[map(k),fix(v)])):x
  const insert=db.prepare('insert into versions(uid,id,doc) values(?,?,?)')
  for(const [seq,d] of data.versions){
   const prev=last.get(d.id)
   if((d.book&&!books.has(d.book))||(!d.book&&!['作品','偏好'].includes(d.type))||prev&&(prev.rev>=d.rev||prev.type!==d.type||prev.book!==d.book))throw Error()
   last.set(d.id,d)
   const x={...d,id:map(d.id),book:map(d.book),meta:fix(d.meta),rev:d.rev+(offsets.get(d.id)||0)}
   seqs.set(seq,Number(insert.run(uid,x.id,JSON.stringify(x)).lastInsertRowid))
  }
  const book=id=>{if(!books.has(id))throw Error();return map(id)}
  for(const r of data.states)db.prepare('insert into state_history values(?,?,?,?,?,?,?,?,?)').run(crypto.randomUUID(),uid,book(r.book),map(r.chapter),r.revision,r.stamp,r.reason,r.total,JSON.stringify(fix(JSON.parse(r.body))))
  for(const r of data.points){
   const seq=seqs.get(r.seq)??[...seqs].reverse().find(([n])=>n<=r.seq)?.[1]
   if(seq)db.prepare('insert into checkpoints values(?,?,?,?,?)').run(uid,book(r.book),r.label,r.stamp,seq)
  }
  for(const t of tables)for(const r of data[t])db.prepare('insert into '+t+' values(?,?,?)').run(uid,book(r.book),JSON.stringify(fix(JSON.parse(r.state))))
  return {books:books.size,items:ids.size}
 }
 return {change,transfer}
}
