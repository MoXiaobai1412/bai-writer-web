// Account-scoped destinations for the existing daily JSON snapshot.
const {AwsClient}=require('./aws4fetch.cjs')
const {randomUUID}=require('node:crypto')
const channels=['dav','r2','onedrive']
const ms='https://login.microsoftonline.com/consumers/oauth2/v2.0/'
const graph='https://graph.microsoft.com/v1.0/me/drive/'
const scope='https://graph.microsoft.com/Files.ReadWrite.AppFolder offline_access'
const value=x=>typeof x==='string'?x.trim():''
function check(ok,msg){if(!ok)throw Error(msg)}
function davURL(raw){
 let url
 try{url=new URL(raw)}catch{throw Error('请填写已有的 HTTPS 文件夹地址')}
 check(url.protocol==='https:'&&['dav.jianguoyun.com',process.env.WRITER_DAV_HOST].includes(url.host)&&!url.username&&!url.password&&!url.search&&!url.hash,'请使用坚果云或管理员允许的 HTTPS 目录')
 return url.href.replace(/\/?$/,'/')
}
async function request(url,options,signal){
 let r
 try{r=await fetch(url,{...options,redirect:'error',signal})}
 catch{throw Error(signal.aborted?'连接超时，请稍后重试':'无法连接存储服务，请检查网络与地址')}
 return r
}
async function microsoft(path,fields,signal){
 const res=await request(ms+path,{method:'POST',body:new URLSearchParams(fields)},signal)
 const data=await res.json().catch(()=>({}))
 if(!res.ok&&!['authorization_pending','slow_down'].includes(data.error))throw Error('微软授权失败，请检查应用 ID、公共客户端设置并重新授权')
 return data
}
function statusError(status){
 return '上传失败 · HTTP '+status+' · '+([401,403].includes(status)?'请检查授权和写入权限':[404,409].includes(status)?'请检查文件夹或存储桶是否存在':status===429?'请求过多，请稍后重试':status===507?'空间不足':'请检查配置和剩余额度')
}
module.exports=function destinations(db,encrypt,decrypt){
 db.exec(`CREATE TABLE IF NOT EXISTS cloud_backups(
 uid text,kind text,location text,credential blob,enabled integer default 0,
 lastOk integer,lastError text,attempt integer,retryDay text,tries integer default 0,
 primary key(uid,kind));
 INSERT OR IGNORE INTO cloud_backups(uid,kind,location,credential,enabled) SELECT uid,'dav',url,secret,1 FROM dav;`)
 const sessions=new Map(),busy=new Set()
 const get=(uid,kind)=>db.prepare('select * from cloud_backups where uid=? and kind=?').get(uid,kind)
 const list=uid=>db.prepare('select kind,location,enabled,lastOk,lastError,attempt from cloud_backups where uid=?').all(uid)
 function save(uid,kind,location,credentials,enabled=false){
  const sealed=encrypt(uid,kind,kind==='dav'?credentials:JSON.stringify(credentials))
  db.prepare('insert or replace into cloud_backups(uid,kind,location,credential,enabled) values(?,?,?,?,?)').run(uid,kind,location,sealed,+enabled)
  if(kind==='dav')db.prepare('delete from dav where uid=?').run(uid)
 }
 async function upload(row,name,body,method='PUT'){
  const {kind,uid,location}=row,signal=AbortSignal.timeout(45000)
  const raw=decrypt(uid,kind,row.credential)
  const cfg=kind==='dav'?null:JSON.parse(raw)
  const headers={'Content-Type':'application/json'}
  const options={method,headers,body}
  let res
  if(kind==='dav'){
   headers.Authorization='Basic '+raw
   res=await request(davURL(location)+name,options,signal)
  }else if(kind==='r2'){
   const client=new AwsClient({...cfg,service:'s3',region:'auto'})
   const signed=await client.sign('https://'+cfg.account+'.r2.cloudflarestorage.com/'+location+'/'+name,options)
   res=await request(signed,{},signal)
  }else{
   check(Buffer.byteLength(body||'')<=250000000,'超过 OneDrive 单次上传限制')
   const token=await microsoft('token',{client_id:cfg.clientId,grant_type:'refresh_token',refresh_token:cfg.refresh,scope},signal)
   check(token.access_token,'请重新授权 OneDrive')
   if(token.refresh_token){
    cfg.refresh=token.refresh_token
    db.prepare('update cloud_backups set credential=? where uid=? and kind=?').run(encrypt(uid,kind,JSON.stringify(cfg)),uid,kind)
   }
   headers.Authorization='Bearer '+token.access_token
   const folder=await request(graph+'special/approot',{headers},signal)
   check(folder.ok,statusError(folder.status))
   const {id}=await folder.json()
   check(id,'无法访问 OneDrive 应用文件夹')
   const path=graph+'items/'+encodeURIComponent(id)+':/'+name+':'
   if(method==='GET'){
    const meta=await request(path,{headers},signal)
    check(meta.ok,'无法读取 OneDrive 备份')
    const link=new URL((await meta.json())['@microsoft.graph.downloadUrl'])
    check(link.protocol==='https:'&&/\.(sharepoint\.com|1drv\.com|onedrive\.com|live\.com)$/i.test(link.hostname),'无效下载地址')
    res=await request(link.href,{},signal)
   }else res=await request(path+(method==='PUT'?'/content':''),options,signal)
  }
  if(method==='GET'){
   check(res.ok,'无法下载备份 HTTP '+res.status)
   const chunks=[];let size=0
   for await(const chunk of res.body){
    size+=chunk.length;check(size<=200*1024*1024,'云备份超过 200 MiB')
    chunks.push(chunk)
   }
   return Buffer.concat(chunks).toString()
  }
  if(method==='DELETE'&&res.status===404)return
  await res.body?.cancel()
  check(res.ok,statusError(res.status))
 }
 async function sendAll(uid,date,payload,retry=false){
  const targets=list(uid).filter(x=>x.enabled).map(x=>get(uid,x.kind))
   .filter(x=>!retry||x.lastError&&x.retryDay===date&&x.tries<4)
  return Promise.all(targets.map(async row=>{
   const {kind}=row,key=uid+':'+kind
   if(busy.has(key))return {kind,error:'正在上传，请稍后查看'}
   busy.add(key)
   let error=null
   try{await upload(row,'xiaobai-'+uid+'-'+date+'.json',payload)}
   catch(e){error=e.message.startsWith('上传失败')||/^(微软|请重新|连接超时|无法连接|超过 OneDrive)/.test(e.message)?e.message:'上传异常，请重新检查配置'}
   finally{busy.delete(key)}
   const now=Date.now()
   db.prepare('update cloud_backups set attempt=?,lastOk=coalesce(?,lastOk),lastError=?,tries=?,retryDay=? where uid=? and kind=?').run(now,error?null:now,error,retry?row.tries+1:1,date,uid,kind)
   return {kind,error}
  }))
 }
 async function configure(uid,b){
  const kind=b.action==='dav'?'dav':b.kind
  check(channels.includes(kind),'请选择备份方式')
  const key=uid+':'+kind
  check(!busy.has(key),'当前渠道正在处理，请稍后重试')
  busy.add(key)
  try{
   const row=get(uid,kind),signal=AbortSignal.timeout(20000)
   if(b.action==='cloudRemove'||b.action==='dav'&&!b.url){
    if(kind==='dav')db.prepare('delete from dav where uid=?').run(uid)
    if(kind==='onedrive')sessions.delete(uid)
    db.prepare('delete from cloud_backups where uid=? and kind=?').run(uid,kind)
   }else if(b.action==='cloudToggle'){
    check(row&&typeof b.enabled==='boolean','请先配置该渠道')
    db.prepare('update cloud_backups set enabled=? where uid=? and kind=?').run(+b.enabled,uid,kind)
   }else if(b.action==='cloudTest'){
    check(row,'请先配置该渠道')
    await upload(row,'xiaobai-'+uid+'-test.json','{"test":true}')
   }else if(kind==='onedrive'&&b.action==='cloudAuthorize'){
    const clientId=value(b.clientId)||process.env.WRITER_ONEDRIVE_CLIENT_ID
    check(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(clientId),'请填写 Microsoft 应用程序（客户端）ID')
    const x=await microsoft('devicecode',{client_id:clientId,scope},signal)
    check(x.user_code&&x.device_code,'微软未返回授权码')
    const ticket=randomUUID(),interval=Math.max(5,+x.interval||5)
    for(const [u,s] of sessions)if(s.until<Date.now())sessions.delete(u)
    sessions.set(uid,{clientId,code:x.device_code,until:Date.now()+Math.min(900,+x.expires_in||900)*1000,ticket,interval,next:Date.now()+interval*1000})
    return {ticket,interval,code:x.user_code}
   }else if(kind==='onedrive'&&b.action==='cloudPoll'){
    const s=sessions.get(uid)
    check(s&&s.ticket===b.ticket&&s.until>Date.now(),'授权已过期，请重新连接')
    if(s.next>Date.now())return {pending:true,interval:s.interval}
    const x=await microsoft('token',{client_id:s.clientId,grant_type:'urn:ietf:params:oauth:grant-type:device_code',device_code:s.code},signal)
    if(x.error==='slow_down')s.interval+=5
    if(x.error){s.next=Date.now()+s.interval*1000;return {pending:true,interval:s.interval}}
    check(x.refresh_token,'未获得离线权限，请重新授权')
    sessions.delete(uid)
    save(uid,kind,'OneDrive · 应用文件夹',{clientId:s.clientId,refresh:x.refresh_token},b.enable===true)
   }else if(kind==='dav'&&['cloudSave','dav'].includes(b.action)){
    check(value(b.user)&&value(b.pass)&&!b.user.includes(':'),'请填写账号和应用密码')
    save(uid,kind,davURL(b.url),Buffer.from(value(b.user)+':'+value(b.pass)).toString('base64'),b.action==='dav'||b.enable===true)
   }else if(kind==='r2'&&b.action==='cloudSave'){
    const account=value(b.account).toLowerCase(),bucket=value(b.bucket)
    check(/^[a-f\d]{32}$/.test(account),'请填写 32 位 Cloudflare 账户 ID')
    check(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket),'请检查 R2 存储桶名称')
    check(value(b.access)&&value(b.secret),'请填写 S3 访问密钥 ID 和机密访问密钥')
    save(uid,kind,bucket,{account,accessKeyId:value(b.access),secretAccessKey:value(b.secret)},b.enable===true)
   }else throw Error('不支持的配置操作')
   return {ok:true,targets:list(uid)}
  }finally{busy.delete(key)}
 }
 async function access(uid,kind,date,method='GET'){
  check(channels.includes(kind)&&/^\d{4}-\d\d-\d\d$/.test(date),'无效备份日期')
  const row=get(uid,kind)
  check(row,'请先配置此存储')
  return upload(row,'xiaobai-'+uid+'-'+date+'.json',undefined,method)
 }
 return {list,configure,sendAll,access}
}

