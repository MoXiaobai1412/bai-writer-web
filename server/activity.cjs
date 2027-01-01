// Store only structured metadata. Never serialize a request, response or exception.
const day=86400000,groups=['human','ai','api']
const routes={
 account:'账号设置',transfer:'数据迁移',reference:'参考书',logout:'退出登录',code:'生成连接码',audit:'审批与审计',
 'ref-batch':'批量管理资料','ref-move':'移动资料',rename:'全书重命名','volume-rename':'重命名分卷','chapter-move':'移动章节','chapter-trash':'删除章节',
 'state-history':'人物状态回档',archive:'版本与备份',guide:'引导成书',jobs:'创作任务','library-chat':'设定 Agent',
 extract:'提取设定',scene:'模拟对话',ideas:'创作助手',model:'模型配置','model/preview':'模型测试',keys:'API 密钥',
 stats:'统计',items:'工作区',ai:'AI 写作',collab:'协作与试读','agent/status':'Skill 状态',logs:'操作日志'
}
const actions={
 create:'创建',update:'修改',delete:'删除',role:'调整权限',revoke:'撤销',resolve:'处理反馈',comment:'添加批注',edit:'编辑',
 removeNote:'删除批注',updateNote:'修改批注',apply:'应用方案',discard:'放弃方案',approve:'批准',reject:'拒绝',toggle:'切换审批',
 backup:'立即备份',restore:'恢复',remoteRestore:'云端恢复',remoteConfig:'备份策略',revert:'回退',cloudSave:'配置云端',
 import:'导入',export:'导出',add:'新增',upload:'导入',clear:'清空',ask:'发送',new:'新对话',pause:'暂停',resume:'继续',
 blueprint:'写作提纲',compose:'创作助手',chronicle:'剧情归纳',start:'开始',options:'候选方案',cards:'资料卡'
}
const stages={expand:'事件展开',blueprint:'写作提纲',compose:'创作助手',chat:'资料整理',options:'成书方案',cards:'构建资料库',scene:'模拟对话',dramatize:'对白润色',polish:'润色',extract:'资料提取',chapter:'生成章节',outline:'生成大纲',style:'文风',plan:'规划'}
const silent=new Set(['list','page','remoteList','log','notes','events','inbox','read','get','status','chunk','open','diff','preview'])
module.exports=function activity(db){
 db.exec(`
 CREATE TABLE IF NOT EXISTS activity_log(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,kind TEXT NOT NULL,stamp INTEGER NOT NULL,label TEXT,actor TEXT,detail TEXT,code INTEGER,ms INTEGER,doc TEXT);
 CREATE INDEX IF NOT EXISTS activity_by_account ON activity_log(uid,kind,id);
 CREATE INDEX IF NOT EXISTS activity_expiry ON activity_log(uid,kind,stamp);
 CREATE TABLE IF NOT EXISTS activity_policy(uid TEXT,kind TEXT,days INTEGER NOT NULL,PRIMARY KEY(uid,kind));`)
 const days=(uid,kind)=>db.prepare('select days from activity_policy where uid=? and kind=?').get(uid,kind)?.days??30
 const prune=(uid,kind)=>db.prepare('delete from activity_log where uid=? and kind=? and stamp<?').run(uid,kind,days(uid,kind)?Date.now()-days(uid,kind)*day:Number.MAX_SAFE_INTEGER)
 function cleanup(){
  try{
   for(const {uid,kind} of db.prepare('select distinct uid,kind from activity_log').all())prune(uid,kind)
  }catch{console.warn('日志清理失败')}
 }
 cleanup()
 const timer=setInterval(cleanup,3600000);timer.unref()
 function write(uid,kind,label,actor,detail='',code=200,ms=0,doc=''){
  try{
   if(!uid||!days(uid,kind))return
   db.prepare('insert into activity_log(uid,kind,stamp,label,actor,detail,code,ms,doc) values(?,?,?,?,?,?,?,?,?)')
    .run(uid,kind,Date.now(),label,actor,detail,code,Math.max(0,ms),doc)
  }catch{console.warn('操作日志写入失败')}
 }
 function api(uid,b,send){
  const {kind,action}=b
  const invalid=()=>send(400,{error:'请选择正确的日志分类和保留天数'})
  if(!groups.includes(kind))return invalid()
  if(action==='policy'){
   if(!Number.isInteger(b.days)||b.days<0||b.days>3650)return invalid()
   db.prepare('insert or replace into activity_policy values(?,?,?)').run(uid,kind,b.days)
  }else if(action==='clear'){
   if(b.confirm!==true)return invalid()
   db.prepare('delete from activity_log where uid=? and kind=?').run(uid,kind)
  }else if(action!=='list')return invalid()
  prune(uid,kind)
  const before=Number.isSafeInteger(b.before)&&b.before>0?b.before:Number.MAX_SAFE_INTEGER
  const q=String(b.search||'').trim().slice(0,80)
  const rows=db.prepare(`select id,stamp,label,actor,detail,code,ms,doc from activity_log
   where uid=? and kind=? and id<? and instr(lower(label||actor||detail),lower(?))>0 and (?=0 or code>=400)
   order by id desc limit 51`).all(uid,kind,before,q,+!!b.failed)
  return send(200,{rows:rows.slice(0,50),more:rows.length>50,days:days(uid,kind)})
 }
 function track(uid,actor,external,res,path,method,b,store){
  const start=Date.now(),route=path.slice(5),a=b.action
  const item=route.match(/^items\/([\w-]{1,80})(\/history)?$/)
  const endpoint=item?'items/:id'+(item[2]||''):Object.hasOwn(routes,route)?route:'other'
  const task=typeof a==='string'&&Object.hasOwn(actions,a)?actions[a]:''
  let label=Object.hasOwn(routes,route)?routes[route]:'其他接口'
  if(item)label=method==='GET'?item[2]?'读取历史版本':'读取资源':(b.deleted?'移入回收站':b.rev?'保存':'新建')+(['作品','章节','偏好'].includes(b.type)?b.type:'资料')
  else if(route==='keys')label+=method==='POST'?' · 创建':method==='DELETE'?' · 撤销':' · 查询'
  else if(task)label+=' · '+task
  const doc=item?.[1]||''
  const aiTask=['ai','model/preview','ideas','scene','extract','guide'].includes(route)||route==='library-chat'&&a==='ask'
  const skip=method==='GET'||route==='logs'||silent.has(a)||route==='reference'&&a==='upload'&&(b.part+1)*1048576<b.bytes
  const op=method+' /api/'+endpoint
  let called=false
  res.once('close',()=>{
   const code=res.writableFinished?(res.statusCode===200&&store.modelFailure||res.statusCode):499,ms=Date.now()-start
   if(external)write(uid,'api',label,actor,op,code,ms,doc)
   if(!called&&aiTask)write(uid,'ai',label,actor,op,code,ms)
   else if(!external&&!aiTask&&(!skip||code>=400)&&route!=='logs')write(uid,'human',store.operation||label,actor,op,code,ms,doc)
  })
  return config=>{
   const model=String(config.model||'').slice(0,96)
   return {...config,recordAI:(stage,code,ms,input,output)=>{
    called=true
    const name=Object.hasOwn(stages,stage)?stages[stage]:route==='ai'&&typeof a==='string'&&Object.hasOwn(require('./prompts.json'),a)?a:item?'自动更新人物状态':label
    if(code>=400)store.modelFailure=code
    write(uid,'ai',name,actor,[model,'输入 '+input+' 字符','输出 '+output+' 字符'].filter(Boolean).join(' · '),code,ms,doc)
   }}
  }
 }
 return {track,api,write,timer}
}
