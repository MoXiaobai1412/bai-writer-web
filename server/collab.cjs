const {randomUUID,randomBytes,createHash}=require('node:crypto')
const hash=s=>createHash('sha256').update(s).digest('hex')
const chapter=x=>x?.type==='章节'&&!x.meta.parent&&!x.meta.conflictOf
const ref=x=>x&&!['章节','作品','偏好'].includes(x.type)
const title=x=>({id:x.id,title:x.title,type:x.type})
module.exports=function(db,workspace,lowSpace){
 db.exec(`
 CREATE TABLE IF NOT EXISTS native_sessions(digest TEXT PRIMARY KEY);
 CREATE TRIGGER IF NOT EXISTS clear_native AFTER DELETE ON keys BEGIN DELETE FROM native_sessions WHERE digest=old.digest; END;
 CREATE TABLE IF NOT EXISTS shares(id TEXT PRIMARY KEY,owner TEXT,book TEXT,recipient TEXT,secret TEXT UNIQUE,role TEXT,allowed TEXT,expires INTEGER,revoked INTEGER DEFAULT 0,label TEXT,created INTEGER);
 CREATE INDEX IF NOT EXISTS share_book ON shares(owner,book);
 CREATE INDEX IF NOT EXISTS share_user ON shares(recipient);
 CREATE TABLE IF NOT EXISTS share_events(id INTEGER PRIMARY KEY,share TEXT,doc TEXT,title TEXT,actor TEXT,kind TEXT,stamp INTEGER,quote TEXT,note TEXT,beforeSeq INTEGER,afterSeq INTEGER,done INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS share_notes(event INTEGER PRIMARY KEY, author TEXT NOT NULL, pos INTEGER, version TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS share_log ON share_events(share,id);
 `)
 const lookup=(uid,id)=>JSON.parse(db.prepare('select doc from versions where uid=? and id=? order by seq desc limit 1').get(uid,id)?.doc||'null')
 const username=uid=>db.prepare('select name from users where uid=?').get(uid)?.name
 const member=(account,digest)=>account&&(account.scope==='owner'||account.scope==='full'&&db.prepare('select 1 from native_sessions where digest=?').get(digest))
 const valid=(x,g)=>x&&!x.deleted&&x.book===g.book&&(chapter(x)||ref(x))
 const active=g=>g&&!g.revoked&&g.expires>Date.now()
 const published=g=>{
  const x=lookup(g.owner,g.book)
  return x&&!x.deleted&&x.type==='作品'?x.title:null
 }
 return function({account,digest,guest,b,send}){
  const ok=x=>send(200,x),fail=(error,code=400)=>send(code,{error})
  const denied=()=>fail('无访问权限，邀请已失效或已撤销',403)
  if(!guest&&!member(account,digest))return fail('请使用网页账号登录，或在新版客户端退出后重新登录',403)
  const uid=guest?null:account.uid,action=b.action
  if(!guest&&action==='inbox'){
   const list=db.prepare('select * from shares where recipient=? and revoked=0 and expires>? order by created desc').all(uid,Date.now())
   return ok(list.map(g=>({id:g.id,role:g.role,expires:g.expires,title:published(g),from:username(g.owner)||'站点作者'})).filter(x=>x.title))
  }
  if(!guest&&['list','create','revoke','role','events','resolve','diff'].includes(action)){
   const book=lookup(uid,b.book)
   if(!book||book.deleted||book.type!=='作品')return denied()
   if(action==='create'){
    const name=String(b.name||'').trim().toLowerCase()
    const target=name?db.prepare('select uid from users where name=?').get(name)?.uid:null
    if(name&&!target)return fail('未找到该站点账号，请核对名称')
    if(target===uid)return fail('请填写协作者的账号')
    if(!['read','comment','edit'].includes(b.role)||!target&&b.role==='edit')return fail('编辑权限仅限指定账号')
    if(!Number.isInteger(b.hours)||b.hours<1||b.hours>2160)return fail('有效期为 1 小时至 90 天')
    if(!Array.isArray(b.ids)||!b.ids.length||b.ids.length>10000)return fail('请勾选分享内容')
    const ids=[...new Set(b.ids)],items=ids.map(id=>lookup(uid,id))
    if(!items.every(x=>valid(x,b))||!items.some(chapter))return fail('请至少选择一个有效章节，不能分享草稿分支')
    const id=randomUUID(),secret=target?null:randomBytes(32).toString('hex')
    db.prepare('insert into shares(id,owner,book,recipient,secret,role,allowed,expires,label,created) values(?,?,?,?,?,?,?,?,?,?)')
      .run(id,uid,b.book,target,secret?hash(secret):null,b.role,JSON.stringify(ids),Date.now()+b.hours*3600000,String(b.label||'试读链接').trim().slice(0,50),Date.now())
    return ok({id,secret})
   }
   if(action==='list'){
    const list=db.prepare('select id,recipient,label,role,allowed,expires,revoked from shares where owner=? and book=? order by created desc').all(uid,b.book)
    return ok(list.map(({recipient,allowed,...g})=>({...g,name:recipient?username(recipient):null,ids:JSON.parse(allowed)})))
   }
   if(action==='revoke'||action==='role'){
    const g=db.prepare('select * from shares where id=? and owner=? and book=?').get(b.id,uid,b.book)
    if(!g)return denied()
    if(action==='revoke')db.prepare('update shares set revoked=1 where id=?').run(g.id)
    else{
     if(!active(g)||!['read','comment','edit'].includes(b.role)||b.role==='edit'&&!g.recipient)return denied()
     db.prepare('update shares set role=? where id=?').run(b.role,g.id)
    }
    return ok({ok:true})
   }
   const source=' from share_events e join shares s on s.id=e.share where s.owner=? and s.book=?'
   if(action==='events')return ok(db.prepare('select e.*,s.label,s.recipient is null as guest,(select pos from share_notes where event=e.id) pos,(select version from share_notes where event=e.id) version'+source+' and e.id<? order by e.id desc limit 60').all(uid,b.book,Number(b.before)||Number.MAX_SAFE_INTEGER))
   const event=db.prepare('select e.*'+source+' and e.id=?').get(uid,b.book,b.event)
   if(!event)return denied()
   if(action==='resolve'){
    db.prepare('update share_events set done=? where id=?').run(b.done?1:0,event.id)
    return ok({ok:true})
   }
   if(event.kind!=='edit')return denied()
   const text=seq=>JSON.parse(db.prepare('select doc from versions where uid=? and id=? and seq=?').get(uid,event.doc,seq)?.doc||'null')?.text
   const before=text(event.beforeSeq),after=text(event.afterSeq)
   if(before==null||after==null)return fail('历史版本已被清理')
   return ok({before,after,title:event.title,actor:event.actor})
  }
  // Only the dedicated guest route can redeem a public link. Never accept an owner ID from the reader.
  const g=guest?db.prepare('select * from shares where secret=? and recipient is null').get(hash(String(b.token||''))):
   db.prepare('select * from shares where id=? and recipient=?').get(b.id,uid)
  if(!active(g))return denied()
  const name=published(g)
  if(!name)return denied()
  const allowed=JSON.parse(g.allowed)
  if(action==='open'){
   const list=allowed.map(id=>lookup(g.owner,id)).filter(x=>valid(x,g)).map(title)
   return ok({title:name,role:g.role,expires:g.expires,list})
  }
  if(!allowed.includes(b.doc))return denied()
  const x=lookup(g.owner,b.doc)
  if(!valid(x,g))return denied()
  if(action==='read')return ok({...title(x),text:x.text,rev:x.rev,role:g.role})
  // The link grants access to the work. It never grants access to another visitor's notes.
  const author=guest?(/^[a-f0-9]{64}$/.test(b.reader||'')?hash(g.id+':'+b.reader):null):uid
  if(action==='notes'||action==='removeNote'||action==='updateNote'){
   if(!author||g.role==='read')return denied()
   const where=" from share_events e left join share_notes n on n.event=e.id where e.share=? and e.doc=? and e.kind='comment' and (n.author=? or (?=1 and n.author is null))"
   const args=[g.id,x.id,author,+!guest]
   if(action==='notes'){
    const rows=db.prepare('select e.id,e.note,e.quote,e.actor,e.done,e.stamp,n.pos,n.version'+where+' order by e.id desc limit 201').all(...args)
    return ok({items:rows.slice(0,200),more:rows.length>200,rev:x.rev})
   }
   const row=db.prepare('select e.id,n.version'+where+' and e.id=?').get(...args,b.event)
   if(!row)return denied()
   if(row.version!==b.version)return fail('批注已修改，请稍后重试',409)
   if(action==='updateNote'){
    const note=String(b.note||'').trim()
    if(!note||note.length>2000)return fail('请输入 1–2000 字批注')
    db.prepare('update share_events set note=?,done=0 where id=?').run(note,row.id)
    db.prepare('insert or replace into share_notes values(?,?,(select pos from share_notes where event=?),?)').run(row.id,author,row.id,randomUUID())
   }else{
    db.exec('BEGIN IMMEDIATE')
    try{
     db.prepare('delete from share_notes where event=?').run(row.id)
     db.prepare('delete from share_events where id=?').run(row.id)
     db.exec('COMMIT')
    }catch{db.exec('ROLLBACK');throw Error('删除失败')}
   }
   return ok({ok:true})
  }
  if(g.role==='read'||!['edit','comment'].includes(action)||action==='edit'&&(guest||g.role!=='edit'||!chapter(x)))return denied()
  if(lowSpace())return fail('存储空间不足',507)
  if(b.rev!==x.rev)return fail('作者或另一位编辑已更新此文稿。请复制未保存的内容，再重新加载。',409)
  const actor=guest?String(b.nickname||'匿名读者').trim().slice(0,24)||'匿名读者':username(uid)
  const log=db.prepare('insert into share_events(share,doc,title,actor,kind,stamp,quote,note,beforeSeq,afterSeq) values(?,?,?,?,?,?,?,?,?,?)')
  if(action==='comment'){
   const quote=String(b.quote||''),note=String(b.note||'').trim()
   if(!note||note.length>2000||quote.length>600||!x.text.includes(quote))return fail('反馈限 1–2000 字，引用原文最多 600 字')
   if(db.prepare('select count(*) n from share_events where share=? and stamp>?').get(g.id,Date.now()-60000).n>=30)return fail('提交过于频繁，请稍后再试',429)
   const pos=quote?(b.pos??x.text.indexOf(quote)):null
   if(quote&&(!Number.isSafeInteger(pos)||pos<0||!x.text.startsWith(quote,pos)))return fail('选段已变化，请重新选择')
   db.exec('BEGIN IMMEDIATE')
   try{
    const event=log.run(g.id,x.id,x.title,actor,action,Date.now(),quote,note,null,null).lastInsertRowid
    if(author)db.prepare('insert into share_notes values(?,?,?,?)').run(event,author,pos,randomUUID())
    db.exec('COMMIT')
   }catch{db.exec('ROLLBACK');return fail('批注保存失败')}
   return ok({ok:true})
  }
  if(typeof b.text!=='string'||!b.text.trim()||Buffer.byteLength(b.text)>4000000||b.text===x.text)return fail('正文未变化、为空或超出 4 MB')
  const latest=()=>db.prepare('select max(seq) seq from versions where uid=? and id=?').get(g.owner,x.id).seq
  db.exec('BEGIN IMMEDIATE')
  try{
   const prev=latest(),meta={...x.meta}
   if(meta.status==='定稿')meta.status='待修订'
   if(Array.isArray(meta.marks))meta.marks=meta.marks.map(m=>{
    if(!m.quote||m.detached||b.text.startsWith(m.quote,m.pos))return m
    const pos=b.text.indexOf(m.quote)
    return pos>=0&&pos===b.text.lastIndexOf(m.quote)?{...m,pos}:{...m,detached:true}
   })
   const saved=workspace(g.owner).save({...x,text:b.text,meta})
   if(!saved)throw Error()
   log.run(g.id,x.id,x.title,actor,action,Date.now(),'','',prev,latest())
   db.exec('COMMIT')
   return ok({rev:saved.rev})
  }catch{db.exec('ROLLBACK');return fail('保存失败，未变更原文')}
 }
}
