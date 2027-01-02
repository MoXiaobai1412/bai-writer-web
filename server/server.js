const ai=require('./ai.cjs')
const http=require('node:http'), fs=require('node:fs'), crypto=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const prompts=require('./prompts.json')
const hash=s=>crypto.createHash('sha256').update(s).digest('hex')
const token=()=>'bai-writer_'+crypto.randomBytes(32).toString('hex')
const types=['作品','章节','大纲','细纲','人物','任务','章节记忆','地点','世界观','伏笔','时间线','笔记','素材','提示词','偏好']
function start(dir='data'){
 const lowSpace=()=>{const st=fs.statfsSync(dir);return st.bavail*st.bsize<512*1024*1024}
 fs.mkdirSync(dir,{recursive:true})
 const master=dir+'/owner.key'
 if(!fs.existsSync(master))fs.writeFileSync(master,token(),{mode:0o600,flag:'wx'})
 const owner=hash(fs.readFileSync(master,'utf8').trim())
 const db=new DatabaseSync(dir+'/ink.db')
 db.exec(`pragma journal_mode=WAL;
 create table if not exists versions(seq integer primary key autoincrement,id text,doc text);
 create index if not exists idx on versions(id,seq);
 create table if not exists keys(id text primary key,name text,scope text,digest text unique);`)
 db.exec(`create table if not exists users(uid text primary key,name text unique,salt text,pw text);
 create table if not exists codes(digest text primary key,uid text,expires integer,uses integer);`)
 for(const table of ['versions','keys']){
  if(!db.prepare('pragma table_info('+table+')').all().some(x=>x.name==='uid'))db.exec("alter table "+table+" add column uid text not null default 'local'")
 }
 db.exec('create index if not exists by_user on versions(uid,id,seq)')
 const derive=require('node:util').promisify(crypto.scrypt)
 function session(uid,name,scope='owner'){
  const key=token()
  db.prepare('insert into keys values(?,?,?,?,?)').run(crypto.randomUUID(),name+' · '+new Date().toISOString().slice(0,16).replace('T',' ')+' UTC',scope,hash(key),uid)
  if(scope==='full'&&['Android 设备','桌面设备'].includes(name))db.prepare('insert into native_sessions values(?)').run(hash(key))
  if(scope==='owner'||['Android 设备','桌面设备'].includes(name))activity.write(uid,'human','登录',scope==='owner'?'网页':name)
  return key
 }
 function issue(uid,name){
  const secret=crypto.randomBytes(24).toString('base64url')
  db.prepare('delete from codes where expires<? or uid=?').run(Date.now(),uid)
  db.prepare('insert into codes values(?,?,?,2)').run(hash(secret),uid,Date.now()+600000)
  return 'bai-writer.'+Buffer.from(JSON.stringify([process.env.PUBLIC_URL||'http://127.0.0.1:8787',name,secret])).toString('base64url')
 }
 // Only the initiating process knows the proof. Browser approval never returns a key.
 const grants=new Map()
 const accounts=require('./account.cjs')(db,derive,hash,grants,lowSpace)
 async function auth(p,b,send){
  if(p==='/api/reset')return accounts.change(b,send)
  if(p.startsWith('/api/agent/bind/')){
   for(const [id,g] of grants)if(g.until<=Date.now())grants.delete(id)
   if(p.endsWith('/start')){
    if(grants.size>=1000)return send(429,{error:'授权请求过多，请稍后再试'})
    const code=crypto.randomBytes(20).toString('hex'),proof=crypto.randomBytes(32).toString('hex')
    grants.set(code,{digest:hash(proof),until:Date.now()+300000})
    return send(200,{code,proof})
   }
   const g=grants.get(b.code)
   if(!g||typeof b.proof!=='string'||hash(b.proof)!==g.digest)return send(410,{error:'绑定请求已失效，请重新发起'})
   if(!g.uid)return send(202,{pending:true})
   grants.delete(b.code)
   return send(200,{key:session(g.uid,'bai-writer Skill · '+b.code.slice(-8),g.scope)})
  }
  const name=typeof b.name==='string'?b.name.trim().toLowerCase():''
  if(!/^[a-z0-9_\u4e00-\u9fa5]{3,32}$/.test(name))return send(400,{error:'账号需为 3–32 位中文、字母、数字或下划线'})
  const u=db.prepare('select * from users where name=?').get(name)
  if(p==='/api/redeem'){
   if(!u||typeof b.secret!=='string'||!db.prepare('update codes set uses=uses-1 where uid=? and digest=? and expires>? and uses>0').run(u.uid,hash(b.secret),Date.now()).changes)return send(401,{error:'连接码无效、过期或已用完'})
   return send(200,{key:session(u.uid,b.mobile?'Android 设备':'桌面设备','full')})
  }
  if(typeof b.password!=='string'||b.password.length<10||b.password.length>128)return send(400,{error:'密码需为 10–128 位'})
  const salt=u?.salt||crypto.randomBytes(16).toString('hex')
  const pw=await derive(b.password,salt,64)
  if(p==='/api/register'){
   const uid=crypto.randomUUID()
   if(!db.prepare('insert or ignore into users values(?,?,?,?)').run(uid,name,salt,pw.toString('hex')).changes)return send(409,{error:'账号已存在'})
   return send(201,{key:session(uid,'网页会话'),code:issue(uid,name)})
  }
  if(!u||!db.prepare('select 1 from users where uid=? and pw=? and name=?').get(u.uid,u.pw,name)||!crypto.timingSafeEqual(pw,Buffer.from(u.pw,'hex')))return send(401,{error:'账号或密码错误'})
  if('skillCode' in b){
   const g=grants.get(b.skillCode)
   if(!g||g.uid||g.until<=Date.now())return send(410,{error:'链接已过期或已使用，请重新发起绑定'})
   if(!['read','write','full'].includes(b.scope))return send(400,{error:'请选择有效权限'})
   Object.assign(g,{uid:u.uid,scope:b.scope})
   activity.write(u.uid,'human','授权 Skill','网页')
   return send(200,{approved:true})
  }
  if(b.device)return send(200,{key:session(u.uid,b.mobile?'Android 设备':'桌面设备','full')})
  return send(200,{key:session(u.uid,'网页会话')})
 }
 const providers={
  '蚂蚁数科':'https://maas-api.antdigital.com/v1',
  DeepSeek:'https://api.deepseek.com',OpenAI:'https://api.openai.com/v1',
  通义千问:'https://dashscope.aliyuncs.com/compatible-mode/v1',
  硅基流动:'https://api.siliconflow.cn/v1',智谱:'https://open.bigmodel.cn/api/paas/v4',
  Kimi:'https://api.moonshot.cn/v1',火山方舟:'https://ark.cn-beijing.volces.com/api/v3'
 }
 db.exec('create table if not exists models(uid text primary key,provider text,model text,secret blob)')
 db.exec("create table if not exists model_options(uid text primary key,reasoning text not null)")
 const vault=dir+'/models.key'
 if(!fs.existsSync(vault))fs.writeFileSync(vault,crypto.randomBytes(32),{mode:0o600,flag:'wx'})
 const encryptionKey=fs.readFileSync(vault)
 function encrypt(uid,provider,key){
  const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',encryptionKey,iv)
  c.setAAD(Buffer.from(uid+':'+provider))
  const bytes=Buffer.concat([c.update(key,'utf8'),c.final()])
  return Buffer.concat([iv,c.getAuthTag(),bytes])
 }
 function decrypt(uid,provider,blob){
  const c=crypto.createDecipheriv('aes-256-gcm',encryptionKey,blob.slice(0,12))
  c.setAAD(Buffer.from(uid+':'+provider))
  c.setAuthTag(blob.slice(12,28))
  return Buffer.concat([c.update(blob.slice(28)),c.final()]).toString()
 }
 const profiles=require('./modelhub.cjs').hub(db,providers,encrypt,decrypt)
 const archive=require('./archive.cjs')(db,dir,encrypt,decrypt)()
 const states=require('./states.cjs')(db)
 const schedule=require('./chronicle.cjs').scheduler()
 const workflow=require('./workflow.cjs')(db,lowSpace)
 function workspace(uid){
 const latest=id=>db.prepare('select doc from versions where uid=? and id=? order by seq desc limit 1').get(uid,id)
 const get=id=>JSON.parse(latest(id)?.doc||'null')
 const all=since=>db.prepare('select doc from versions v where seq in (select max(seq) from versions where uid=? and seq>? group by id) order by (select min(seq) from versions where uid=v.uid and id=v.id)').all(uid,since).map(r=>JSON.parse(r.doc))
 function save(b){
  const x={id:b.id,book:b.book||'',type:b.type,title:b.title,text:b.text??'',meta:b.meta??{},deleted:!!b.deleted,rev:b.rev+1,updated:Date.now()}
  if(typeof x.type!=='string'||(!types.includes(x.type)&&!(Array.isArray(get(x.book)?.meta.libraries)&&get(x.book).meta.libraries.includes(x.type)))||typeof x.title!='string'||!x.title.trim()||x.title.length>300||typeof x.text!='string'||typeof x.book!='string'||typeof x.meta!='object'||Array.isArray(x.meta))return
  if(!['作品','偏好'].includes(x.type)&&get(x.book)?.type!=='作品')return
  const ctx=audit.context.getStore()
  const chapter=x.type==='章节'
  if(chapter)db.exec('SAVEPOINT words')
  try{
   if(chapter)origins.update(uid,x,get(x.id),b._seed?'unknown':ctx?.external||b._approvedApi?'api':b._ai||ctx?.generating?'ai':ctx?.importing?'unknown':'human')
   db.prepare('insert into versions(uid,id,doc) values (?,?,?)').run(uid,x.id,JSON.stringify(x))
   if(chapter)db.exec('RELEASE words')
  }catch(e){if(chapter)db.exec('ROLLBACK TO words; RELEASE words');throw e}
  return x
 }
 if(!latest('sample'))for(const [id,type,title,text,meta] of require('./sample.json'))save({id,type,title,text,meta,rev:0,_seed:true,book:id==='sample'?'':'sample'})
 return {save,get,all}
 }
 db.exec('create table if not exists ref_books(uid text,id text primary key,title text,body text)')
 db.exec('CREATE TABLE IF NOT EXISTS ref_upload(uid TEXT,id TEXT,part INTEGER,total INTEGER,bytes BLOB,stamp INTEGER,PRIMARY KEY(uid,part))')
 const collaborate=require('./collab.cjs')(db,workspace,lowSpace)
 const audit=require('./audit.cjs')(db)
 const origins=require('./word-origin.cjs')(db)
 const activity=require('./activity.cjs')(db)
 const server=http.createServer((req,res)=>audit.context.run({},async()=>{
  const send=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json;charset=utf-8'});res.end(JSON.stringify(data))}
  try{
   const url=new URL(req.url,'http://localhost'),p=url.pathname,m=req.method
   res.setHeader('Cache-Control','no-store')
   res.setHeader('X-Content-Type-Options','nosniff')
   if(!p.startsWith('/api/')){
    const file=p==='/'?'index.html':p.slice(1)
    if(!['index.html','read.html','collab.js','collab.css','maker.js','lab.js','forge.js','forge.css','rename.js','presets.js','special.js','shelfplot.js','chronicle.js','extra.js','publish.js','zip.js','extra.css','suite.js','suite.css','worker.js','diff.js','app.js','icons.js','links.js','desk.js','desk.css','inline.js','layout.css','layout.js','ideas.js','review.js','review.css','branches.js','branches.css','assistant.css','markdown.js','style.css','mountain.svg','mark.svg','studio.js','studio.css','workshop.js','workshop.css'].includes(file))return send(404,{error:'无此文件'})
    res.setHeader('Content-Security-Policy',"default-src 'self'; media-src 'self' blob: data:; img-src 'self' data: blob:; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
    res.setHeader('Content-Type',({html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml'})[file.split('.').pop()]+';charset=utf-8')
    return res.end(fs.readFileSync(__dirname+'/../web/'+file))
   }
   const origin=req.headers.origin
   if(['https://localhost','capacitor://localhost','null',process.env.WEB_ORIGIN].includes(origin)&&origin){
    res.setHeader('Access-Control-Allow-Origin',origin)
    res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type')
    res.setHeader('Access-Control-Allow-Methods','GET,PUT,POST,DELETE')
   }
   if(m==='OPTIONS')return res.end()
   if(p==='/api/skills/bai-writer/client.py'&&(m==='GET'||m==='HEAD')){
    res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="client.py"'})
    return res.end(m==='HEAD'?undefined:fs.readFileSync(__dirname+'/../skills/bai-writer/client.py'))
   }
   if(['/api/skills/bai-writer/SKILL.md','/api/skills/yanzhou/SKILL.md'].includes(p)&&(m==='GET'||m==='HEAD')){
    const doc=fs.readFileSync(__dirname+'/../skills/bai-writer/SKILL.md')
    res.writeHead(200,{'Content-Type':'text/markdown; charset=utf-8','Content-Disposition':'attachment; filename="SKILL.md"','Content-Length':doc.length})
    return res.end(m==='HEAD'?undefined:doc)
   }
   const digest=hash((req.headers.authorization||'').replace(/^Bearer /,''))
   const authRoute=m==='POST'&&['/api/reset','/api/register','/api/login','/api/redeem','/api/agent/bind/start','/api/agent/bind/poll'].includes(p)
   const account=digest===owner?{scope:'owner',uid:'local'}:db.prepare('select scope,uid from keys where digest=?').get(digest)
   const guest=m==='POST'&&p==='/api/trial'
   if(!account&&!authRoute&&!guest)return send(401,{error:'登录已失效，请重新登录'})
   const denied=()=>send(403,{error:'密钥权限不足'})
   let size=0,chunks=[]
   for await(const c of req){if((size+=c.length)>(authRoute?4096:guest?32000:8*1024*1024))return send(413,{error:'单条资源上限 8 MiB'});chunks.push(c)}
   const b=JSON.parse(Buffer.concat(chunks).toString()||'{}')
   if((m==='PUT'||p==='/api/register')&&lowSpace())return send(507,{error:'服务器空间不足，请联系管理员'})
   const identity=db.prepare('select id,name from keys where digest=?').get(digest)
   const who=identity?.name||'本机'
   const source=who.split(' · ')[0]
   audit.context.getStore().source=(['/api/jobs','/api/library-chat','/api/ideas'].includes(p)?'AI · ':p==='/api/collab'?'协作 · '+(db.prepare('select name from users where uid=?').get(account?.uid||'')?.name||'')+' · ':'')+source
   const native=account?.scope==='full'&&db.prepare('select 1 from native_sessions where digest=?').get(digest)
   const internal=account?.scope==='owner'||!!native
   const actor=internal?(native?(who.startsWith('Android')?'Android':'Windows'):identity?'网页':'本机管理员'):'密钥 '+(identity?.id||'').slice(0,8)
   Object.assign(audit.context.getStore(),{external:!!account&&!internal,generating:p==='/api/jobs',importing:p==='/api/transfer'})
   const tracked=account&&!authRoute&&!guest?activity.track(account.uid,actor,!internal,res,p,m,b,audit.context.getStore()):null
   if(guest||m==='POST'&&p==='/api/collab'){
    const session=guest?null:db.prepare('select scope,uid from keys where digest=?').get(digest)
    return collaborate({account:digest===owner?account:session,digest,b,guest,send})
   }
   if(authRoute)return await auth(p,b,send)
   const {uid,scope}=account
   if(p==='/api/agent/status'&&m==='GET'){
    return send(200,{service:'小白写作',skill:'bai-writer',scope,canWrite:['owner','write','full'].includes(scope),clientSha256:hash(fs.readFileSync(__dirname+'/../skills/bai-writer/client.py')),skillSha256:hash(fs.readFileSync(__dirname+'/../skills/bai-writer/SKILL.md'))})
   }
   const name=db.prepare('select name from users where uid=?').get(uid)?.name
   const memberAccess=()=>internal
   if(p==='/api/logs'&&m==='POST')return internal?activity.api(uid,b,send):denied()
   if(p==='/api/reference'&&m==='POST'){
    if(!memberAccess())return send(403,{code:'REFERENCE_LOGIN_REQUIRED',error:'参考书仅限网页或已验证的设备登录。请等待同步完成，退出后用站点、账号和密码重新登录，或使用网页新生成的连接码。API 密钥不能访问参考书。'})
    if(b.action==='list')return send(200,db.prepare('SELECT id,title,length(body) size FROM ref_books WHERE uid=? order by rowid desc').all(uid))
    if(b.action==='upload'){
     // Sequential one-MiB parts keep ordinary API and reverse proxy limits unchanged.
     const size=1024*1024,limit=64*size
     if(!Number.isSafeInteger(b.bytes)||b.bytes<1||b.bytes>limit||!Number.isSafeInteger(b.part)||b.part<0||b.part*size>=b.bytes||
        typeof b.title!=='string'||!b.title.trim()||b.title.length>180||typeof b.chunk!=='string'||b.chunk.length>1398104||
        typeof b.id!=='string'||!/^[a-f0-9-]{36}$/.test(b.id))return send(400,{error:'请上传有效的 UTF-8 文件，单本最大 64 MiB'})
     if(lowSpace())return send(507,{error:'服务器空间不足'})
     const bytes=Buffer.from(b.chunk,'base64')
     if(bytes.length!==Math.min(size,b.bytes-b.part*size))return send(400,{error:'文件分块不完整'})
     db.prepare('delete from ref_upload where stamp<?').run(Date.now()-3600000)
     if(b.part===0)db.prepare('delete from ref_upload where uid=?').run(uid)
     const n=db.prepare('select count(*) n from ref_upload where uid=? and id=? and total=?').get(uid,b.id,b.bytes).n
     if(n!==b.part)return send(409,{error:'上传已中断或有其他文件正在导入，请重新选择文件'})
     db.prepare('insert into ref_upload values(?,?,?,?,?,?)').run(uid,b.id,b.part,b.bytes,bytes,Date.now())
     if((b.part+1)*size<b.bytes)return send(200,{next:b.part+1})
     try{
      const raw=Buffer.allocUnsafe(b.bytes)
      for(const row of db.prepare('select part,bytes from ref_upload where uid=? order by part').iterate(uid))raw.set(row.bytes,row.part*size)
      let text
      try{text=new TextDecoder('utf-8',{fatal:true}).decode(raw)}catch{return send(400,{error:'请先将文件另存为 UTF-8 编码'})}
      if(!text.trim()||text.includes('\0'))return send(400,{error:'文件为空或包含非文本数据'})
      const id=crypto.randomUUID()
      db.prepare('insert into ref_books values(?,?,?,?)').run(uid,id,b.title.trim(),text.replace(/\r\n?/g,'\n'))
      return send(200,{id})
     }finally{db.prepare('delete from ref_upload where uid=?').run(uid)}
    }
    if(b.action==='page'){
     const page=Number(b.page),size=30000
     if(!Number.isSafeInteger(page)||page<0||page>2500)return denied()
     const item=db.prepare('select title,length(body) total,substr(body,?,?) body from ref_books where uid=? and id=?').get(page*size+1,size+4000,uid,b.id)
     if(!item||page*size>=item.total)return denied()
     return send(200,{...item,page,pages:Math.ceil(item.total/size)})
    }
    if(b.action==='add'){
     if(typeof b.title!=='string'||!b.title.trim()||b.title.length>180||typeof b.text!=='string'||!b.text.trim()||lowSpace())return send(400,{error:'请检查文件和书名'})
     const id=crypto.randomUUID()
     db.prepare('insert into ref_books values(?,?,?,?)').run(uid,id,b.title.trim(),b.text)
     return send(200,{id})
    }
    if(b.action==='delete'){
     const ids=b.ids||[b.id]
     if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'))return denied()
     db.prepare('delete from ref_books where uid=? and id in (select value from json_each(?))').run(uid,JSON.stringify(ids))
     return send(200,{ok:true})
    }
    if(b.action==='read'){
     const item=db.prepare('select title,body from ref_books where uid=? and id=?').get(uid,b.id)
     if(item)return send(200,item)
    }
    return denied()
   }
   if(p==='/api/account'&&m==='POST')return name&&memberAccess()?await accounts.change(b,send,uid,digest):denied()
   if(p==='/api/transfer'&&m==='POST')return memberAccess()?accounts.transfer(uid,digest,b,send):denied()
   if(p==='/api/logout'&&m==='POST'){
    db.prepare('delete from keys where digest=?').run(digest)
    return send(200,{ok:true})
   }
   if(p==='/api/code'&&m==='POST')return name&&scope==='owner'?send(200,{code:issue(uid,name)}):denied()
   const {get,all,save}=workspace(uid)
   if(p==='/api/audit'&&m==='POST')return memberAccess()?audit.manage({uid,b,get,save,send}):denied()
   const moderated=!memberAccess()&&audit.enabled(uid)
   if(moderated&&m!=='GET'&&!p.startsWith('/api/items/')&&!['/api/ai','/api/logout'].includes(p))return denied()
   if(p==='/api/organize'&&m==='POST'){
    if(!['owner','write','full'].includes(scope))return denied()
    if(lowSpace())return send(507,{error:'存储空间不足'})
    const stale=()=>send(409,{error:'列表已变化，请刷新后重试'})
    if(!Array.isArray(b.versions)||!Array.isArray(b.names)||!b.names.length)return stale()
    const allDocs=all(0),updates=[],versions=new Map(b.versions),names=new Set(b.names)
    if(b.kind==='clips'){
     for(const id of names){
      const x=get(id)
      if(x?.type!=='偏好'||!x.meta.inbox||x.deleted||x.rev!==versions.get(id))return stale()
      updates.push({...x,deleted:true})
     }
    }else if(b.kind==='books'){
     for(const id of names){
      const root=get(id)
      if(root?.type!=='作品'||!!root.deleted!==!!b.restore||root.rev!==versions.get(id))return stale()
      const token=b.restore?root.meta.workBin:crypto.randomUUID()
      if(!token)return stale()
      const meta={...root.meta}
      if(b.restore)delete meta.workBin;else meta.workBin=token
      updates.push({...root,meta,deleted:!b.restore})
      for(const x of allDocs.filter(x=>x.book===id&&(b.restore?x.deleted&&x.meta.binId===token:!x.deleted))){
       const meta={...x.meta}
       if(b.restore)delete meta.binId;else meta.binId=token
       updates.push({...x,meta,deleted:!b.restore})
      }
     }
    }else{
     const root=get(b.book),volume=b.kind==='volumes'
     if(root?.type!=='作品'||root.deleted||root.rev!==b.rev||(!volume&&b.kind!=='types'))return stale()
     const meta={...root.meta},bins=[...(meta.trashedLibraries||[])]
     for(const name of names){
      if(b.restore){
       const idx=bins.findIndex(x=>x.id===name&&x.volume)
       if(idx<0)return stale()
       const [bin]=bins.splice(idx,1)
       meta.volumes=[...new Set([...(meta.volumes||[]),bin.type])]
       for(const x of allDocs.filter(x=>x.book===root.id&&x.deleted&&x.meta.binId===bin.id)){
        const m={...x.meta};delete m.binId
        updates.push({...x,deleted:false,meta:m})
       }
       continue
      }
      if(!name||typeof name!=='string'||(!volume&&(![...types.slice(2,-1),...(meta.libraries||[])].includes(name)||['章节','作品','偏好'].includes(name))))return stale()
      const rows=allDocs.filter(x=>x.book===root.id&&!x.deleted&&(volume?x.type==='章节'&&x.meta.volume===name:x.type===name))
      if(rows.some(x=>versions.get(x.id)!==x.rev))return stale()
      if(volume)meta.volumes=(meta.volumes||[]).filter(t=>t!==name)
      const id=crypto.randomUUID()
      bins.push({id,type:name,count:rows.length,volume})
      for(const x of rows)updates.push({...x,deleted:true,meta:{...x.meta,binId:id}})
     }
     updates.push({...root,meta:{...meta,trashedLibraries:bins}})
    }
    db.exec('BEGIN IMMEDIATE')
    try{
     const items=updates.map(x=>save(x))
     if(items.some(x=>!x))throw Error()
     db.exec('COMMIT')
     return send(200,{items})
    }catch{db.exec('ROLLBACK');return stale()}
   }
   if(p==='/api/ref-batch'&&m==='POST'){
    if(!['owner','write','full'].includes(scope))return denied()
    if(lowSpace())return send(507,{error:'存储空间不足'})
    const root=get(b.book),stale=()=>send(409,{error:'资料已变更，请同步后重新选择'})
    if(root?.type!=='作品'||root.deleted||root.rev!==b.rev||!Array.isArray(b.versions))return stale()
    const allowed=new Set([...types.slice(2,-1),...(root.meta.libraries||[])].filter(t=>!['章节','偏好','作品'].includes(t)))
    const refs=all(0).filter(x=>x.book===root.id&&allowed.has(x.type)),versions=new Map(b.versions)
    const bins=root.meta.trashedLibraries||[],updates=[]
    let selected=refs.filter(x=>!x.deleted&&versions.has(x.id))
    if(b.restore){
     const bin=bins.find(t=>t.id===b.restore)
     if(!bin)return stale()
     for(const x of refs.filter(x=>x.deleted&&x.meta.binId===bin.id)){
      const meta={...x.meta};delete meta.binId
      updates.push({...x,meta,deleted:false})
     }
     updates.push({...root,meta:{...root.meta,trashedLibraries:bins.filter(t=>t.id!==bin.id)}})
    }else{
     if(selected.length!==versions.size||selected.some(x=>versions.get(x.id)!==x.rev))return stale()
     if(b.group){
      if(!allowed.has(b.group)||selected.some(x=>x.type!==b.group)||refs.some(x=>x.type===b.group&&!x.deleted&&!versions.has(x.id)))return stale()
      const id=crypto.randomUUID()
      updates.push({...root,meta:{...root.meta,trashedLibraries:[...bins,{id,type:b.group,count:selected.length}]}})
      for(const x of selected)updates.push({...x,deleted:true,meta:{...x.meta,binId:id}})
     }else{
      if(!selected.length||(!b.trash&&!allowed.has(b.type)))return stale()
      for(const x of selected)if(b.trash||x.type!==b.type)updates.push(b.trash?{...x,deleted:true}:{...x,type:b.type})
     }
    }
    db.exec('BEGIN IMMEDIATE')
    try{
     const items=updates.map(x=>save(x))
     if(items.some(x=>!x))throw Error()
     db.exec('COMMIT')
     return send(200,{items})
    }catch{db.exec('ROLLBACK');return stale()}
   }
   if(p==='/api/ref-move'&&m==='POST'){
    if(!['owner','write','full'].includes(scope))return denied()
    const x=get(b.id),root=x&&get(x.book)
    const allowed=t=>typeof t==='string'&&!['章节','偏好','作品'].includes(t)&&(types.includes(t)||Array.isArray(root?.meta.libraries)&&root.meta.libraries.includes(t))
    if(!x||x.deleted||root?.type!=='作品'||root.deleted||!allowed(x.type)||!allowed(b.type))return denied()
    if(x.rev!==b.rev)return send(409,{error:'资料已更新，请同步后重试'})
    if(lowSpace())return send(507,{error:'存储空间不足'})
    return send(200,save({...x,type:b.type}))
   }
   if(p==='/api/rename'&&m==='POST'){
    if(!['owner','write','full'].includes(scope))return denied()
    const root=get(b.book)
    if(!root||root.type!=='作品'||root.deleted)return send(400,{error:'请选择作品'})
    db.exec('CREATE TABLE IF NOT EXISTS rename_undo(uid TEXT,book TEXT,records TEXT,PRIMARY KEY(uid,book))')
    const last=()=>JSON.parse(db.prepare('SELECT records FROM rename_undo WHERE uid=? AND book=?').get(uid,b.book)?.records||'[]')
    if(b.action==='status')return send(200,{count:last().length})
    if(lowSpace())return send(507,{error:'存储空间不足'})
    const undo=b.action==='undo',rows=undo?last():b.rows
    if(!Array.isArray(rows)||!rows.length||(!undo&&[b.from,b.to].some(x=>typeof x!=='string'||!x.trim()||x.length>100)))return send(400,{error:'请检查名称和勾选的修改'})
    const records=[],rename=require('../web/rename.js')
    db.exec('BEGIN IMMEDIATE')
    try{
     for(const row of rows){
      const x=get(row.id)
      if(!x||x.deleted||x.rev!==row.rev||!(x.id===root.id||x.book===root.id)||x.type==='偏好')throw Error('文稿已变化，请刷新预览；为保护新内容未执行修改')
      let doc
      if(undo){
       const prior=db.prepare('SELECT doc FROM versions WHERE uid=? AND id=? ORDER BY seq DESC LIMIT 1 OFFSET 1').get(uid,x.id)
       if(!prior)throw Error('版本已清理，无法撤销')
       doc={...JSON.parse(prior.doc),rev:x.rev}
      }else{
       doc=rename(x,b.from,b.to,new Set(row.skip),b.keep).result
       if(JSON.stringify(x)===JSON.stringify(doc))continue
      }
      if(Buffer.byteLength(JSON.stringify(doc))>8388608||!save(doc))throw Error('改名后标题或资料无效，请检查长度和分类')
      records.push({id:x.id,rev:x.rev+1})
     }
     if(!records.length)throw Error('没有选中可修改的内容')
     db.prepare('INSERT OR REPLACE INTO rename_undo VALUES(?,?,?)').run(uid,root.id,JSON.stringify(undo?[]:records))
     db.exec('COMMIT')
     return send(200,{count:records.length})
    }catch(e){db.exec('ROLLBACK');return send(409,{error:e.message.slice(0,120)})}
   }
   if(['/api/chapter-move','/api/chapter-trash'].includes(p)&&m==='POST'){
    if(!['owner','full','write'].includes(scope))return denied()
    if(lowSpace())return send(507,{error:'存储空间不足'})
    const trash=p==='/api/chapter-trash',batch=Array.isArray(b.sources)
    const stale=()=>send(409,{error:'目录或章节已在另一端更新，请同步后重新选择'})
    if(typeof b.book!=='string'||(!trash&&typeof b.volume!=='string')||!Array.isArray(b.versions))return send(400,{error:'请选择章节和目标位置'})
    const work=get(b.book)
    if(!work||work.deleted||work.type!=='作品'||work.rev!==b.rev)return stale()
    const rows=all(0).filter(x=>x.book===work.id&&x.type==='章节'&&!x.deleted&&(batch||!x.meta.parent&&!x.meta.conflictOf))
    const revisions=new Map(b.versions),ids=new Set(batch?b.sources:[b.source])
    if(!ids.size||revisions.size!==rows.length||rows.some(x=>revisions.get(x.id)!==x.rev))return stale()
    const order=x=>Number(x.meta.order)||0
    rows.sort((a,b)=>order(a)-order(b))
    const groups=new Map()
    for(const x of rows){
     const v=x.meta.volume||''
     if(!groups.has(v))groups.set(v,[])
     groups.get(v).push(x)
    }
    const moved=[...groups.values()].flat().filter(x=>ids.has(x.id))
    if(moved.length!==ids.size)return stale()
    for(const [v,docs] of groups)groups.set(v,docs.filter(x=>!ids.has(x.id)))
    for(const v of work.meta.volumes||[])if(!groups.has(v))groups.set(v,[])
    if(!groups.has(''))groups.set('',[])
    const updates=[]
    if(trash){
     for(const x of moved)updates.push({...x,deleted:true})
    }else{
     const group=groups.get(b.volume)
     if(!group)return stale()
     const at=b.anchor?group.findIndex(x=>x.id===b.anchor):group.length
     if(at<0)return stale()
     const index=at+(b.anchor&&b.after?1:0)
     groups.set(b.volume,[...group.slice(0,index),...moved,...group.slice(index)])
     const sorted=[...groups.values()].flat(),i=sorted.indexOf(moved[0]),n=moved.length
     if(moved.every(x=>(x.meta.volume||'')===b.volume)&&rows.every((x,j)=>sorted[j]===x))return send(200,{items:[]})
     const right=i+n<sorted.length?order(sorted[i+n]):null
     const left=i?order(sorted[i-1]):(right??n+1)-n-1
     const step=right===null?1:(right-left)/(n+1)
     const ranks=sorted.map((x,j)=>ids.has(x.id)?left+step*(j-i+1):order(x))
     const reindex=ranks.some((v,j)=>!Number.isFinite(v)||j&&v<=ranks[j-1])
     sorted.forEach((x,j)=>{
      const next=reindex?j+1:ranks[j]
      if(order(x)===next&&(!ids.has(x.id)||(x.meta.volume||'')===b.volume))return
      const meta={...x.meta,order:next}
      if(ids.has(x.id))meta.volume=b.volume
      updates.push({...x,meta})
     })
    }
    const empty=[...new Set(moved.map(x=>x.meta.volume))].filter(v=>v&&!groups.get(v).length&&!work.meta.volumes?.includes(v))
    if(empty.length)updates.push({...work,meta:{...work.meta,volumes:[...(work.meta.volumes||[]),...empty]}})
    db.exec('SAVEPOINT chapter_move')
    try{
     const items=updates.map(save)
     if(items.some(x=>!x))throw Error('批量更新失败')
     db.exec('RELEASE chapter_move')
     return send(200,{items})
    }catch(e){db.exec('ROLLBACK TO chapter_move; RELEASE chapter_move');throw e}
   }
   if(p==='/api/volume-rename'&&m==='POST'){
    if(!['owner','full','write'].includes(scope))return denied()
    if(lowSpace())return send(507,{error:'存储空间不足'})
    const from=b.from,to=typeof b.to==='string'?b.to.trim():''
    if(typeof from!=='string'||!from||!to||to.length>100||to==='未分卷'||to===from)return send(400,{error:'请填写不同的新卷名（最多 100 字）'})
    const work=get(b.book)
    if(!work||work.type!=='作品'||work.deleted||work.rev!==b.rev)return send(409,{error:'作品已更新，请同步后重试'})
    const rows=all(0).filter(x=>x.book===work.id&&x.type==='章节'&&!x.deleted)
    const volumes=work.meta.volumes||[],names=new Set([...volumes,...rows.map(x=>x.meta.volume)])
    if(!names.has(from)||names.has(to))return send(409,{error:'原分卷不存在或新卷名已被使用'})
    const targets=rows.filter(x=>x.meta.volume===from)
    db.exec('SAVEPOINT volume_rename')
    let items
    try{
     const next=volumes.includes(from)?volumes.map(v=>v===from?to:v):[...volumes,to]
     items=[save({...work,meta:{...work.meta,volumes:next}}),...targets.map(x=>save({...x,meta:{...x.meta,volume:to}}))]
     if(items.some(x=>!x))throw Error('卷名更新失败')
     db.exec('RELEASE volume_rename')
    }catch(e){db.exec('ROLLBACK TO volume_rename; RELEASE volume_rename');throw e}
    return send(200,{items})
   }
   if(p==='/api/state-history'&&m==='POST'){
    if(!['owner','full'].includes(scope))return denied()
    if(b.action==='restore'&&lowSpace())return send(507,{error:'存储空间不足'})
    return states.route(uid,{get,all,save},b,send)
   }
   if(p==='/api/archive'&&m==='POST'){
    if(lowSpace())return send(507,{error:'存储空间不足'})
    if(!['owner','full'].includes(scope))return denied()
    try{return await archive.route({uid,b,get,save,send})}catch(e){return send(400,{error:e.message})}
   }
   const cfg=profiles.active(uid)
   if(['/api/model','/api/model/preview'].includes(p)&&b.reasoning!==undefined&&!['auto','default','deep'].includes(b.reasoning))return send(400,{error:'请选择有效的思考模式'})
   function saveWithStates(value){
    const old=value.type==='章节'?get(value.id):null
    const final=states.chapter(value)&&value.meta.status==='定稿'&&(old?.meta.status!=='定稿'||old.meta.finishToken!==value.meta.finishToken)
    let x
    if(final)db.exec('SAVEPOINT chapter_final')
    try{
     x=save(value)
     if(final&&x)states.capture(uid,{get,all},x,'定稿')
     if(final)db.exec('RELEASE chapter_final')
    }catch(e){if(final)db.exec('ROLLBACK TO chapter_final; RELEASE chapter_final');throw e}
    if(x?.type==='章节'&&['owner','full'].includes(scope)&&(final||old?.text!==x.text||x.deleted||old?.meta.status==='定稿'&&x.meta.status!=='定稿')){
     schedule({uid,doc:x,ws:{get,all,save},lowSpace,final,commit:(next,doc)=>{
       db.exec('SAVEPOINT chapter_update')
       try{
        if(!save(next))throw Error('保存失败')
        if(final)states.capture(uid,{get,all},doc,'AI 更新后')
        db.exec('RELEASE chapter_update')
       }catch(e){db.exec('ROLLBACK TO chapter_update; RELEASE chapter_update');throw e}
      },getConfig:()=>tracked(profiles.config(profiles.active(uid)))})
    }
    return x
   }
   if(['/api/guide','/api/jobs','/api/library-chat','/api/extract','/api/scene','/api/ideas'].includes(p)){
    if(!['owner','full'].includes(scope))return denied()
    const config=tracked(profiles.config(cfg))
    const cancel=new AbortController()
    res.on('close',()=>{if(!res.writableEnded)cancel.abort()})
    return await workflow({uid,signal:cancel.signal,ws:{get,all,save:saveWithStates},types,config,m,url,b,send})
   }
   if(p==='/api/model'||p==='/api/model/preview'){
    if(!['owner','full'].includes(scope))return denied()
    try{
     if(p==='/api/model/preview'&&m==='POST'){
      const config=tracked(profiles.prepare(uid,b,true))
      return await ai.run({res,send,...config,b:{action:'连接测试'},get,mode:b.mode==='list'?'list':'test'})
     }
     if(p==='/api/model'){
      if(m==='GET')return send(200,profiles.list(uid))
      if(['PUT','POST','DELETE'].includes(m))return send(200,profiles.change(uid,m,b))
     }
    }catch(e){return send(400,{error:e.message})}
   }
   if(p==='/api/keys'){
    if(scope!=='owner')return denied()
    if(m==='GET')return send(200,db.prepare('select id,name,scope from keys where uid=? and digest<>?').all(uid,digest))
    if(m==='DELETE'){db.prepare('delete from keys where uid=? and id=?').run(uid,b.id);return send(200,{ok:true})}
    if(m==='POST'&&['read','write','ai','full'].includes(b.scope)&&typeof b.name==='string'){
     const key=token(),id=crypto.randomUUID()
     db.prepare('insert into keys values(?,?,?,?,?)').run(id,b.name,b.scope,hash(key),uid)
     return send(201,{id,key})
    }
   }
   if(p==='/api/stats'&&m==='GET'){
    const book=url.searchParams.get('book')
    if(get(book)?.type!=='作品')return send(404,{error:'没有找到作品'})
    const today=Date.now()+8*3600000
    const span=url.searchParams.has('year')?365:30
    const days=Array.from({length:span},(_,i)=>({date:new Date(today-(span-1-i)*86400000).toISOString().slice(0,10),delta:0}))
    const calendar=new Map(days.map(x=>[x.date,x]))
    const from=Date.parse(days[0].date+'T00:00:00+08:00')
    const history=db.prepare('select doc from versions where uid=? and id=? order by seq desc')
    const corpus=all(0)
    for(const c of corpus){
     if(c.type!=='章节'||c.meta.parent||c.meta.conflictOf||c.book!==book||c.updated<from)continue
     let later
     for(const row of history.iterate(uid,c.id)){
      const x=JSON.parse(row.doc),n=Array.from(x.text.replace(/\s/g,'')).length
      if(later)later.day.delta+=later.n-n
      if(x.updated<from){later=null;break}
      const day=calendar.get(new Date(x.updated+28800000).toISOString().slice(0,10))
      later=day?{n,day}:null
      if(x.rev===1&&book==='sample'&&require('./sample.json').some(r=>r[0]===x.id))later=null
     }
     if(later)later.day.delta+=later.n
    }
    return send(200,{days,origins:origins.totals(uid,corpus.filter(c=>c.book===book&&c.type==='章节'&&!c.deleted&&!c.meta.parent&&!c.meta.conflictOf))})
   }
   if(p==='/api/items'&&m==='GET'){
    const items=all(Number(url.searchParams.get('since')||0))
    return send(200,{items,cursor:db.prepare('select max(seq) n from versions where uid=?').get(uid).n,uid,name,scope,types,actions:Object.keys(prompts).filter(a=>a!=='连接测试'),activeModel:['owner','full'].includes(scope)?cfg?.label:undefined,ai:!!cfg||!!process.env.AI_KEY})
   }
   const match=p.match(/^\/api\/items\/([\w-]{1,80})(\/history)?$/)
   if(match){
    const id=match[1],old=get(id)
    if(m==='GET'&&old)return send(200,match[2]?db.prepare('select doc from versions where uid=? and id=? order by seq desc').all(uid,id).map(r=>JSON.parse(r.doc)):old)
    if(!match[2]&&m==='PUT'){
     if(!['owner','write','full'].includes(scope))return denied()
     if(b.rev!==(old?.rev||0))return send(409,{error:'版本冲突',current:old})
     if(old&&(old.type!==b.type||old.book!==(b.book||'')))return send(400,{error:'不能变更资源类别或所属作品'})
     if(old?.deleted&&!b.deleted)audit.context.getStore().operation='从回收站恢复'
     if(scope==='write'&&b.type==='作品'&&!!b.meta?.autoStates!==!!old?.meta.autoStates)return denied()
     if(moderated){
      const root=get(b.type==='作品'?id:b.book)
      if(!root||root.deleted||root.type!=='作品'||b.type==='偏好')return denied()
      return send(202,audit.queue(uid,'API · '+source,{...b,id}))
     }
     const x=saveWithStates({...b,id})
     return x?send(200,x):send(400,{error:'请检查标题、类别和所属作品'})
    }
   }
   if(p==='/api/ai'&&m==='POST'){
    if(!['owner','ai','full'].includes(scope))return denied()
    const config=tracked(profiles.config(cfg))
    if(!config.key)return send(503,{error:'请在设置 → 云端 AI 配置中填写 API Key'})
    if(b.reference){
     if(!memberAccess())return denied()
     const r=b.reference
     if(!Number.isInteger(r.start)||r.start<0||!Number.isInteger(r.length)||r.length<1||r.length>4000)return denied()
     if(r.page!==undefined&&(!Number.isInteger(r.page)||r.page<0||r.page>2500))return denied()
     const ref=r.page===undefined?db.prepare('select title,body from ref_books where uid=? and id=?').get(uid,r.id):
      db.prepare('select title,substr(body,?,34000) body from ref_books where uid=? and id=?').get(r.page*30000+1,uid,r.id)
     if(!ref)return denied()
     b.referenceText=ref.title+'\n'+ref.body.slice(r.start,r.start+r.length)
    }else delete b.referenceText
    return await ai.run({res,send,...config,b,get})
   }
   send(404,{error:'资源不存在'})
  }catch(e){send(e instanceof SyntaxError||e instanceof TypeError?400:500,{error:'请求失败，请检查输入或服务端连接'})}
 }))
 server.on('close',()=>{schedule.close();clearInterval(archive.timer);clearInterval(activity.timer);db.close()})
 return server
}
module.exports=start
if(require.main===module)start().listen(Number(process.env.PORT||8787),process.env.HOST||'127.0.0.1',()=>console.log('小白写作 http://'+(process.env.HOST||'127.0.0.1')+':'+(process.env.PORT||8787)+'  主密钥见 data/owner.key'))
