const crypto=require('node:crypto')
const net=require('node:net')
const https=require('node:https')
const dns=require('node:dns/promises')
const {Readable}=require('node:stream')
const blocked=new net.BlockList()
for(const subnet of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3','168.63.129.16/32','2001::/23','2001:db8::/32','2002::/16','3fff::/20']){
 const [ip,n]=subnet.split('/')
 blocked.addSubnet(ip,+n,net.isIP(ip)===6?'ipv6':'ipv4')
}
function allowed(ip){
 const v=net.isIP(ip)
 return v===4?!blocked.check(ip):v===6&&/^[23]/.test(ip)&&!blocked.check(ip,'ipv6')
}
const hostName=u=>u.hostname.replace(/^\[|\]$/g,'')
function endpoint(raw){
 if(typeof raw!=='string'||raw.length>1000||!/^https:\/\/[^/?#\\\s]+/i.test(raw)||/[?#\\\s]/.test(raw))throw Error('请填写公网 HTTPS Base URL，不能包含查询参数、空格或片段')
 let u
 try{u=new URL(raw)}catch{throw Error('Base URL 格式错误')}
 const host=hostName(u)
 if(u.username||u.password||!host||host.endsWith('.')||(net.isIP(host)?!allowed(host):(!host.includes('.')||/\.(localhost|local|internal|home|lan)$/i.test(host))))throw Error('请使用公网 HTTPS 地址，不支持内网、本机或带账号的地址')
 return u.href.replace(/\/+$/,'').replace(/\/(?:chat\/completions|models)$/i,'').replace(/\/+$/,'')
}
// Resolve once and pin this request to a validated address. Keep the original host for TLS.
async function request(url,options){
 const u=new URL(url),host=hostName(u)
 endpoint(url)
 const addresses=await dns.lookup(host,{all:true,verbatim:false})
 if(!addresses.length||!addresses.every(a=>allowed(a.address)))throw Error('模型地址未解析到公网，请检查 Base URL')
 const ip=addresses[0]
 return new Promise((resolve,reject)=>{
  const req=https.request(u,{method:options.method,headers:options.headers,signal:options.signal,agent:false,
   lookup:(name,opts,done)=>opts.all?done(null,[ip]):done(null,ip.address,ip.family)
  },res=>{
   if(res.statusCode>=300&&res.statusCode<400){res.destroy();return reject(Error('模型地址发生跳转，请填写最终 Base URL'))}
   if(!res.statusCode||res.statusCode<200||res.statusCode===204||res.statusCode===205){res.destroy();return reject(Error('模型没有返回可用内容'))}
   resolve(new Response(Readable.toWeb(res),{status:res.statusCode,headers:{'content-type':res.headers['content-type']||''}}))
  })
  req.on('error',()=>reject(Error('自定义模型连接失败，请检查域名、端口与 HTTPS 证书')))
  req.end(options.body)
 })
}
function hub(db,providers,encrypt,decrypt){
 db.exec(`CREATE TABLE IF NOT EXISTS ai_profiles(
 id TEXT PRIMARY KEY,uid TEXT NOT NULL,label TEXT NOT NULL,provider TEXT NOT NULL,base TEXT NOT NULL,
 model TEXT NOT NULL,reasoning TEXT NOT NULL,secret BLOB NOT NULL,active INTEGER NOT NULL,rev INTEGER NOT NULL);
 CREATE UNIQUE INDEX IF NOT EXISTS ai_active ON ai_profiles(uid) WHERE active=1;
 CREATE INDEX IF NOT EXISTS ai_accounts ON ai_profiles(uid)`)
 function tx(f){
  db.exec('BEGIN IMMEDIATE')
  try{const result=f();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}
 }
 const read=(uid,id)=>db.prepare('select * from ai_profiles where uid=? and id=?').get(uid,id)
 const active=uid=>db.prepare('select * from ai_profiles where uid=? and active=1').get(uid)
 const aad=x=>JSON.stringify([x.id,x.base])
 const secret=x=>decrypt(x.uid,aad(x),x.secret)
 const insert=db.prepare('insert into ai_profiles values(?,?,?,?,?,?,?,?,?,1)')
 tx(()=>{
  for(const x of db.prepare('select * from models left join model_options using(uid)').all()){
   const base=providers[x.provider],id=crypto.randomUUID()
   if(!base)throw Error('旧配置缺少服务地址')
   const key=decrypt(x.uid,x.provider,x.secret)
   insert.run(id,x.uid,x.model,x.provider,base,x.model,x.reasoning||'auto',encrypt(x.uid,aad({id,base}),key),active(x.uid)?0:1)
   db.prepare('delete from models where uid=?').run(x.uid)
   db.prepare('delete from model_options where uid=?').run(x.uid)
  }
 })
 function config(x){
  return x?{base:x.base,custom:x.provider==='自定义',model:x.model,reasoning:x.reasoning,key:secret(x)}:
   {base:process.env.AI_BASE||'https://api.openai.com/v1',model:process.env.AI_MODEL||'gpt-4o-mini',reasoning:'auto',key:process.env.AI_KEY}
 }
 function list(uid){
  const rows=db.prepare('select id,label,provider,base,model,reasoning,active,rev from ai_profiles where uid=? order by active desc,rowid').all(uid)
  const x=rows[0]
  return {providers,profiles:rows,activeId:x?.id||'',provider:x?.provider,model:x?.model,reasoning:x?.reasoning||'auto',configured:!!x,available:!!x||!!process.env.AI_KEY}
 }
 function prepare(uid,b,preview){
  const old=b.id===undefined?active(uid):b.id?read(uid,b.id):null
  if(b.id&&!old)throw Error('配置不存在，请刷新')
  if(old&&b.rev!==undefined&&b.rev!==old.rev)throw Error('配置已在其他设备修改，请刷新后重试')
  const custom=b.provider==='自定义'
  const base=custom?endpoint(b.base??b.baseUrl):Object.hasOwn(providers,b.provider)?providers[b.provider]:null
  if(!base)throw Error('请选择服务商')
  const model=typeof b.model==='string'?b.model.trim():''
  if((!preview||b.mode!=='list')&&(!model||model.length>200))throw Error('请填写模型 ID')
  const label=typeof b.label==='string'&&b.label.trim()?b.label.trim():model
  if(label.length>200)throw Error('配置名称过长')
  const prior=b.copyFrom?read(uid,b.copyFrom):old
  if(!b.key&&prior&&prior.base!==base)throw Error('地址已更改，请重新输入 API Key')
  const key=b.key||(prior&&prior.base===base?secret(prior):'')
  if(typeof key!=='string'||!/^[!-~]{6,1024}$/.test(key))throw Error('请填写有效的 API Key')
  return {old,label,base,model,key,custom,reasoning:b.reasoning||old?.reasoning||'auto'}
 }
 function activate(uid,id){
  if(!read(uid,id))throw Error('配置不存在，请刷新')
  db.prepare('update ai_profiles set active=0 where uid=? and active=1').run(uid)
  db.prepare('update ai_profiles set active=1 where uid=? and id=?').run(uid,id)
 }
 function change(uid,m,b){
  return tx(()=>{
   if(m==='PUT'){
    const {old,label,base,model,key,reasoning}=prepare(uid,b,false)
    const id=old?.id||crypto.randomUUID()
    const sealed=encrypt(uid,aad({id,base}),key)
    if(old)db.prepare('update ai_profiles set label=?,provider=?,base=?,model=?,reasoning=?,secret=?,rev=rev+1 where uid=? and id=?').run(label,b.provider,base,model,reasoning,sealed,uid,id)
    else insert.run(id,uid,label,b.provider,base,model,reasoning,sealed,0)
    if(!active(uid)||b.activate===true)activate(uid,id)
    return {ok:true,id,...list(uid)}
   }
   if(m==='POST')activate(uid,b.id)
   if(m==='DELETE'){
    const x=b.id?read(uid,b.id):active(uid)
    if(!x)throw Error('配置不存在，请刷新')
    if(!b.id&&list(uid).profiles.length>1)throw Error('请选择要删除的配置')
    if(b.rev!==undefined&&b.rev!==x.rev)throw Error('配置已变更，请刷新')
    db.prepare('delete from ai_profiles where uid=? and id=?').run(uid,x.id)
    if(x.active){
     const next=list(uid).profiles[0]
     if(next)activate(uid,next.id)
    }
   }
   return {ok:true,...list(uid)}
  })
 }
 return {active,config,prepare,list,change}
}
module.exports={hub,request,endpoint,allowed}
