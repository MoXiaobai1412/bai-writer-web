const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
module.exports=function(db,dir,encrypt,decrypt){
 db.exec('CREATE TABLE IF NOT EXISTS checkpoints(uid text,book text,label text,stamp INTEGER,seq INTEGER); CREATE TABLE IF NOT EXISTS dav(uid text primary key,url text,secret blob)')
 const cloud=require('./cloud-backup.cjs')(db,encrypt,decrypt)
 db.exec('CREATE TABLE IF NOT EXISTS backup_index(uid TEXT,kind TEXT,day TEXT,verified INTEGER,PRIMARY KEY(uid,kind,day));CREATE TABLE IF NOT EXISTS backup_settings(uid TEXT PRIMARY KEY,sealed INTEGER,keep INTEGER)')
 const prefs=uid=>db.prepare('select sealed,keep from backup_settings where uid=?').get(uid)||{sealed:0,keep:0}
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
 async function retrieve(uid,kind,date){
  let copy=JSON.parse(await cloud.access(uid,kind,date))
  if(copy.sealed)copy=JSON.parse(decrypt(uid,'cloud:'+date,Buffer.from(copy.sealed,'base64')))
  if(copy.date!==date||!Array.isArray(copy.items)||!copy.items.every(x=>typeof x.id==='string'&&/^[\w-]{1,80}$/.test(x.id)&&typeof x.title==='string'&&typeof x.text==='string'&&x.meta&&typeof x.meta==='object')||crypto.createHash('sha256').update(JSON.stringify(copy.items)).digest('hex')!==copy.digest)throw Error('备份内容校验失败')
  db.prepare('insert or replace into backup_index values(?,?,?,?)').run(uid,kind,date,Date.now())
  return copy
 }
 async function deliver(uid,date,payload,retry=false){
  const config=prefs(uid)
  const body=config.sealed?JSON.stringify({sealed:Buffer.from(encrypt(uid,'cloud:'+date,payload)).toString('base64')}):payload
  const results=await cloud.sendAll(uid,date,body,retry)
  for(const {kind,error} of results)if(!error){
   db.prepare('insert or replace into backup_index values(?,?,?,null)').run(uid,kind,date)
   if(config.keep){
    try{
     await retrieve(uid,kind,date)
     const older=db.prepare('select day from backup_index where uid=? and kind=? order by day desc limit -1 offset ?').all(uid,kind,config.keep)
     for(const r of older){
      await cloud.access(uid,kind,r.day,'DELETE')
      db.prepare('delete from backup_index where uid=? and kind=? and day=?').run(uid,kind,r.day)
     }
    }catch{console.warn('云端校验或过期清理未完成')}
   }
  }
  return results
 }
 async function backup(uid,force=false){
  const date=day(),file=path.join(root,uid+'-'+date+'.json')
  if(!force&&fs.existsSync(file)){
   verify(file)
   for(const row of db.prepare('select kind,day from backup_index where uid=? and (verified is null or verified<?) order by day desc limit 3').all(uid,Date.now()-604800000)){
    try{await retrieve(uid,row.kind,row.day)}catch{console.warn('定期云备份校验未通过')}
   }
   if(cloud.list(uid).some(x=>x.enabled&&x.lastError))await deliver(uid,date,fs.readFileSync(file,'utf8'),true)
   return
  }
  const list=items(uid)
  const payload=JSON.stringify({date:day(),items:list,digest:crypto.createHash('sha256').update(JSON.stringify(list)).digest('hex')})
  fs.writeFileSync(file+'.tmp',payload,{mode:0o600})
  const total=verify(file+'.tmp')
  fs.renameSync(file+'.tmp',file)
  for(const f of fs.readdirSync(root).filter(f=>f.startsWith(uid+'-')&&f.endsWith('.json')).sort().slice(0,-30))fs.unlinkSync(path.join(root,f))
  const results=await deliver(uid,date,payload)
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
  if(b.action==='remoteList')return send(200,{...prefs(uid),files:db.prepare('select kind,day,verified from backup_index where uid=? order by day desc').all(uid)})
  if(b.action==='remoteConfig'){
   if(![0,7,30,90].includes(b.keep))throw Error('无效保留数量')
   db.prepare('insert or replace into backup_settings values(?,?,?)').run(uid,+!!b.sealed,b.keep)
   return send(200,{ok:true})
  }
  if(b.action==='remoteGet'||b.action==='remoteRestore'){
   const copy=await retrieve(uid,b.kind,b.date)
   if(b.action==='remoteGet')return send(200,{...copy,version:seq(uid)})
   if(b.version!==seq(uid)||b.digest!==copy.digest)throw Error('备份或当前数据已变化，请重新预览')
   const selected=copy.items.filter(x=>b.scope==='all'||b.scope==='book'&&pick(x)||b.scope==='chapter'&&x.book===book&&x.type==='章节'&&x.id===b.chapter)
   if(!selected.length)throw Error('未找到可恢复的内容')
   db.exec('BEGIN IMMEDIATE')
   try{
    mark(uid,book,'云端恢复前')
    for(const x of selected.sort((a,b)=>Number(b.type==='作品')-Number(a.type==='作品'))){
     const now=get(x.id)
     if(now&&(now.type!==x.type||now.book!==x.book)||!save({...x,rev:now?.rev||0}))throw Error('资源冲突，恢复已回滚')
    }
    db.exec('COMMIT')
   }catch(e){db.exec('ROLLBACK');throw e}
   return send(200,{count:selected.length})
  }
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
