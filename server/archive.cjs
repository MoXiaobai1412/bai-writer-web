const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
module.exports=function(db,dir,encrypt,decrypt){
 db.exec('CREATE TABLE IF NOT EXISTS checkpoints(uid text,book text,label text,stamp INTEGER,seq INTEGER); CREATE TABLE IF NOT EXISTS dav(uid text primary key,url text,secret blob)')
 const cloud=require('./cloud-backup.cjs')(db,encrypt,decrypt)
 const root=path.join(dir,'backups')
 fs.mkdirSync(root,{recursive:true})
 const items=(uid,n=Number.MAX_SAFE_INTEGER)=>db.prepare('SELECT doc FROM versions WHERE seq IN (SELECT max(seq) FROM versions WHERE uid=? AND seq<=? GROUP BY id)').all(uid,n).map(r=>JSON.parse(r.doc))
 const seq=uid=>db.prepare('select max(seq) n from versions where uid=?').get(uid).n
 const mark=(u,id,name)=>db.prepare('insert into checkpoints values(?,?,?,?,?)').run(u,id,name,Date.now(),seq(u))
 const day=()=>new Date(Date.now()+28800000).toISOString().slice(0,10)
 const verify=file=>{
  const {items,digest}=JSON.parse(fs.readFileSync(file,'utf8'))
  if(!Array.isArray(items)||crypto.createHash('sha256').update(JSON.stringify(items)).digest('hex')!==digest)throw Error('校验失败')
  return items.length
 }
 async function backup(uid,force=false){
  const date=day(),file=path.join(root,uid+'-'+date+'.json')
  if(!force&&fs.existsSync(file)){
   verify(file)
   if(cloud.list(uid).some(x=>x.enabled&&x.lastError))await cloud.sendAll(uid,date,fs.readFileSync(file,'utf8'),true)
   return
  }
  const list=items(uid)
  const payload=JSON.stringify({date:day(),items:list,digest:crypto.createHash('sha256').update(JSON.stringify(list)).digest('hex')})
  fs.writeFileSync(file+'.tmp',payload,{mode:0o600})
  const total=verify(file+'.tmp')
  fs.renameSync(file+'.tmp',file)
  for(const f of fs.readdirSync(root).filter(f=>f.startsWith(uid+'-')&&f.endsWith('.json')).sort().slice(0,-30))fs.unlinkSync(path.join(root,f))
  const results=await cloud.sendAll(uid,date,payload)
  return {total,results,cloud:results.some(x=>!x.error)}
 }
 async function daily(){
  for(const {uid} of db.prepare('select distinct uid from versions').all())try{await backup(uid)}catch{console.error('备份校验或上传失败')}
 }
 const timer=setInterval(daily,3600000);timer.unref()
 return function start(){daily();return {timer,route:async({uid,b,get,save,send})=>{
  const book=b.book
  const pick=x=>x.id===book||x.book===book
  if(get(book)?.type!=='作品')throw Error('请先选择作品')
  if(b.action==='list'){
   const marks=db.prepare('select rowid id,* from checkpoints where uid=? and book=? order by rowid desc').all(uid,book)
   return send(200,{marks,targets:cloud.list(uid),msReady:!!process.env.WRITER_ONEDRIVE_CLIENT_ID,dav:cloud.list(uid).find(x=>x.kind==='dav'&&x.enabled)?.location,files:fs.readdirSync(root).filter(f=>f.startsWith(uid+'-')&&f.endsWith('.json')).sort().reverse().map(f=>f.slice(uid.length+1,-5))})
  }
  if(b.action==='dav'||String(b.action).startsWith('cloud'))return send(200,await cloud.configure(uid,b))
  if(b.action==='backup')return send(200,await backup(uid,true))
  if(b.action==='verify'){
   if(!/^\d{4}-\d\d-\d\d$/.test(b.date))throw Error('日期无效')
   return send(200,{total:verify(path.join(root,uid+'-'+b.date+'.json'))})
  }
  if(b.action==='mark'){mark(uid,book,String(b.label||'未命名').slice(0,100));return send(200,{ok:true})}
  const live=items(uid).filter(pick)
  let target
  if(b.action==='batch'){
   if(!Array.isArray(b.edits)||!b.edits.length)throw Error('未选择目标')
   target=b.edits.map(e=>{
    const x=live.find(x=>x.id===e.id)
    if(!x||x.rev!==e.rev||typeof e.text!=='string')throw Error('版本冲突，请重新预览')
    return {...x,text:e.text}
   })
  }else{
   if(b.file){
    if(!/^\d{4}-\d\d-\d\d$/.test(b.file))throw Error('日期无效')
    const file=path.join(root,uid+'-'+b.file+'.json')
    verify(file)
    const copy=JSON.parse(fs.readFileSync(file,'utf8'))
    if(b.action==='restore'&&b.digest!==copy.digest)throw Error('备份已更新，请重新预览')
    target=copy.items.filter(pick)
    b.digest=copy.digest
   }else{
   const n=b.id?db.prepare('select seq from checkpoints where uid=? and book=? and rowid=?').get(uid,book,b.id)?.seq:db.prepare("select max(seq) n from versions where uid=? and json_extract(doc,'$.updated')<=?").get(uid,b.time)?.n
   if(!n)throw Error('找不到该时刻的记录')
   target=items(uid,n).filter(pick)
   }
   if(!target.find(x=>x.id===book&&!x.deleted))throw Error('当时没有此作品')
   if(b.action==='preview')return send(200,{items:target,version:seq(uid),digest:b.digest})
   if(b.action!=='restore'||b.version!==seq(uid))throw Error('工作区已变化，请重新预览')
   for(const x of live)if(!target.some(t=>t.id===x.id))target.push({...x,deleted:true})
  }
  db.exec('BEGIN IMMEDIATE')
  try{
   const previous=Number(mark(uid,book,b.action==='batch'?'批量替换前':'恢复前').lastInsertRowid)
   for(const x of target.sort((a,b)=>Number(b.id===book)-Number(a.id===book))){
    const now=get(x.id)
    if(!now||!save({...x,rev:now.rev}))throw Error('恢复失败，已回滚')
   }
   db.exec('COMMIT');return send(200,{previous})
  }catch(e){db.exec('ROLLBACK');throw e}
 }}}
}
