const {AsyncLocalStorage}=require('node:async_hooks')
module.exports=db=>{
 const context=new AsyncLocalStorage()
 db.function('writer_source',()=>context.getStore()?.source||'系统')
 db.exec(`
 CREATE TABLE IF NOT EXISTS author_audit(seq INTEGER PRIMARY KEY,source TEXT,stamp INTEGER);
 DROP TRIGGER IF EXISTS main.author_log; CREATE TEMP TRIGGER IF NOT EXISTS author_log AFTER INSERT ON versions BEGIN
 INSERT OR REPLACE INTO author_audit VALUES(new.seq,writer_source(),unixepoch()*1000); END;
 CREATE TABLE IF NOT EXISTS pending_changes(id INTEGER PRIMARY KEY,uid TEXT,book TEXT,source TEXT,stamp INTEGER,doc TEXT,status TEXT);
 CREATE TABLE IF NOT EXISTS approval_options(uid TEXT PRIMARY KEY,enabled INTEGER);
 CREATE INDEX IF NOT EXISTS pending_by_book ON pending_changes(uid,book,id);
 `)
 const enabled=uid=>!!db.prepare('select enabled from approval_options where uid=?').get(uid)?.enabled
 const queue=(uid,source,x)=>{
  const id=db.prepare("insert into pending_changes(uid,book,source,stamp,doc,status) values(?,?,?,?,?,'待审批')").run(uid,x.type==='作品'?x.id:x.book,source,Date.now(),JSON.stringify(x)).lastInsertRowid
  return {pending:true,id:Number(id)}
 }
 function manage({uid,b,get,save,send}){
  const bad=error=>send(409,{error}),ok=value=>send(200,value)
  if(b.action==='toggle'){
   db.prepare('insert or replace into approval_options values(?,?)').run(uid,b.enabled?1:0)
   return ok({enabled:enabled(uid)})
  }
  const book=get(b.book)
  if(!book||book.type!=='作品'||book.deleted)return bad('作品不存在')
  const same=x=>x&&(x.id===book.id||x.book===book.id)
  const change=id=>db.prepare('select * from pending_changes where uid=? and book=? and id=?').get(uid,b.book,id)
  function pair(seq){
   const latest=db.prepare('select id,doc from versions where seq=? and uid=?').get(seq,uid)
   if(!latest)return {}
   const after=JSON.parse(latest.doc)
   if(!same(after))return {}
   const prev=db.prepare('select doc from versions where uid=? and id=? and seq<? order by seq desc limit 1').get(uid,latest.id,seq)
   return {before:prev?JSON.parse(prev.doc):null,after}
  }
  if(b.action==='log'){
   const log=db.prepare(`select v.seq,json_extract(doc,'$.title') title,json_extract(doc,'$.type') type,coalesce(a.source,'旧版本') source,coalesce(a.stamp,json_extract(doc,'$.updated')) stamp
    from versions v left join author_audit a on a.seq=v.seq where uid=? and (id=? or json_extract(doc,'$.book')=?) and v.seq<? order by v.seq desc limit 50`).all(uid,b.book,b.book,+b.before||Number.MAX_SAFE_INTEGER)
   const rows=db.prepare("select id,source,status,stamp,json_extract(doc,'$.title') title,json_extract(doc,'$.deleted') deleted,json_extract(doc,'$.rev') rev from pending_changes where uid=? and book=? order by status='待审批' desc,id desc limit 200").all(uid,b.book)
   return ok({log,rows,enabled:enabled(uid)})
  }
  if(b.action==='diff'){
   if(b.seq)return ok(pair(b.seq))
   const r=change(b.id)
   if(!r)return bad('找不到提案')
   const after=JSON.parse(r.doc)
   return ok({before:get(after.id),after})
  }
  if(b.action==='undo'){
   const {before,after}=pair(b.seq)
   if(!after||get(after.id)?.rev!==after.rev||!before&&after.type==='作品')return bad('只允许撤销该文稿最近一次操作，请先核对后续版本')
   const x=save({...before||after,deleted:before?before.deleted:true,rev:after.rev})
   return x?ok({ok:true}):bad('无法恢复')
  }
  if(b.action==='suggest'){
   const x=get(b.id)
   if(!same(x)||x.rev!==b.rev||typeof b.text!=='string'||x.deleted)return bad('原文已变化')
   return ok(queue(uid,'创作中心 · '+String(b.label||'AI').slice(0,40),{...x,text:b.text}))
  }
  if(['accept','reject'].includes(b.action)&&Array.isArray(b.ids)&&b.ids.length){
   db.exec('BEGIN IMMEDIATE')
   try{
    for(const id of b.ids){
     const row=change(id)
     if(row?.status!=='待审批')throw Error()
     if(b.action==='accept'){
      const x=JSON.parse(row.doc),old=get(x.id)
      if(!same(x)||(old?.rev||0)!==x.rev||old&&(old.type!==x.type||old.book!==x.book)||!save({...x,_approvedApi:String(row.source).startsWith('API ·')}))throw Error()
     }
     db.prepare('update pending_changes set status=? where id=?').run(b.action==='accept'?'已通过':'已拒绝',id)
    }
    db.exec('COMMIT')
    return ok({ok:true})
   }catch{db.exec('ROLLBACK');return bad('提案已变化、冲突或无效，整批未执行，请逐项核对')}
  }
  return bad('未知审批操作')
 }
 return {context,enabled,queue,manage}
}
