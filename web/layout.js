const pages=$('#pages')
function numbers(){return openPage('numbers')}
async function openPage(kind,push=true){
 finishProse()
 await flush()
 dialog.close()
 routeShelf(false,false)
 $('main').classList.add('inPage')
 pages.hidden=false
 const stats=kind==='numbers',heading=stats?'码字统计':'全库搜索'
 document.title=heading+' · 小白写作'
 $('nav .on')?.classList.remove('on')
 $('nav [data-a='+kind+']').classList.add('on')
 if(push&&location.hash!=='#'+kind)history.pushState(null,'','#'+kind)
 pages.innerHTML=`<div class="pageWrap"><header><h1>${heading}</h1><div class="grow"></div><select id="scopeBook" aria-label="作品范围">${stats?'':'<option value="">全部作品</option>'}${books().map(x=>`<option value="${esc(x.id)}" ${stats&&book?.id===x.id?'selected':''}>${esc(x.title)}</option>`).join('')}</select></header>
 ${stats?'':`<div class="queryBox">${icon('search')}<input type="search" id="query" placeholder="搜索书名、章节、资料、副链接或正文" value="${esc(query)}"><select id="kind" aria-label="资料类型">${options(['全部类型','章节','资料','作品'])}</select></div>`}
 <div id="pageContent"></div></div>`
 pages.scrollTop=0;icons()
 if(stats){
  $('#scopeBook').onchange=e=>showStats(e.target.value).catch(error)
  await showStats($('#scopeBook').value)
 }else{
  $('#scopeBook').onchange=$('#kind').onchange=searchPage
  $('#query').oninput=searchPage;searchPage();$('#query').focus()
 }
}
function searchPage(){
 query=$('#query').value
 const q=query.trim().toLowerCase(),scope=$('#scopeBook').value,type=$('#kind').value
 const index=new Map(books().map(x=>[x.id,x.title]))
 const results=[]
 function marked(text){
  const i=text.toLowerCase().indexOf(q)
  if(!q||i<0)return esc(text)
  return esc(text.slice(0,i))+'<mark>'+esc(text.slice(i,i+q.length))+'</mark>'+esc(text.slice(i+q.length))
 }
 for(const x of list()){
  const parent=x.type==='作品'?x.id:x.book
  if(!index.has(parent)||scope&&scope!==parent||type!=='全部类型'&&!(type==='资料'?isRef(x):x.type===type))continue
  const extra=[...names(x).slice(1),x.meta.summary,x.meta.volume].filter(Boolean).join(' · ')
  const pos=x.text.toLowerCase().indexOf(q)
  const rank=x.title.toLowerCase().includes(q)?0:extra.toLowerCase().includes(q)?1:2
  if(rank===2&&pos<0)continue
  const start=Math.max(0,pos-35)
  results.push({x,rank,parent,preview:rank===1?extra:(start?'…':'')+x.text.slice(start,start+130)})
 }
 results.sort((a,b)=>a.rank-b.rank||b.x.updated-a.x.updated)
 let limit=60
 function render(){
  $('#pageContent').innerHTML=`<h3>${q?'搜索结果':'最近更新'} · ${results.length}</h3><div class="results">${results.slice(0,limit).map(({x,parent,preview})=>`<button data-a="open" data-id="${esc(x.id)}"><small>${esc(index.get(parent))} / ${esc(x.type)}</small><b>${marked(x.title)}</b><span>${marked(preview)}</span></button>`).join('')||'<p>没有匹配内容，试试其他关键词或作品范围。</p>'}</div>${limit<results.length?'<button id="nextHits">加载更多</button>':''}`
  if($('#nextHits'))$('#nextHits').onclick=()=>{limit+=60;render()}
 }
 render()
}
async function showStats(id){
 const out=$('#pageContent')
 if(!id){out.textContent='创建作品后即可查看统计。';return}
 out.textContent='正在汇总章节…'
 const {days,origins}=await api('stats?book='+encodeURIComponent(id)+'&year=1')
 if(!out.isConnected||$('#scopeBook').value!==id)return
 const cs=list().filter(x=>x.book===id&&x.type==='章节'&&!x.meta.parent&&!x.meta.conflictOf)
 const sum=n=>days.slice(-n).reduce((v,d)=>v+d.delta,0)
 const goal=Math.max(1,Math.min(1000000,Number(data.get(prefsId)?.meta.daily)||2000))
 const top=Math.max(1,...days.slice(-7).map(d=>Math.abs(d.delta)))
 const streak=[...days].reverse().findIndex(x=>x.delta<=0)
 out.innerHTML=`<div class="numbers"><div class="score"><small>今日净增</small><div class="metric">${sum(1).toLocaleString()} 字</div><progress max="${goal}" value="${Math.max(0,sum(1))}"></progress><p>每日目标 ${goal} 字 · ${Math.max(0,Math.floor(sum(1)*100/goal))}%</p></div>
 <div class="digits">${[['近 7 天',sum(7)],['近 30 天',sum(30)],['全书字数',cs.reduce((v,c)=>v+count(c.text),0)],['章节数',cs.length]].map(([label,n])=>`<div><small>${label}</small><b>${n.toLocaleString()}</b></div>`).join('')}</div>
 <div class="weekly"><h3>近七天 · 连续正增长 ${streak<0?'365+':streak} 天</h3>
 ${days.slice(-7).map(d=>`<div class="day"><small>${d.date.slice(5)}</small><div><i style="width:${Math.round(100*Math.abs(d.delta)/top)}%" class="${d.delta<0?'loss':''}"></i></div><b>${d.delta}</b></div>`).join('')}</div>
 <div><h3>写作目标</h3>${field('daily','每日目标（全账号）',goal,'number')}${btn('saveDaily','保存目标','check','','primary')}<p>按北京时间统计已保存的章节净增字数。含粘贴、导入和 AI，删字会扣减，空白与回收站操作不计。</p></div></div>`
 if(origins)out.innerHTML+='<div class="originPanel"><h3>全书字数来源</h3><div class="originCounts">'+Object.entries({human:'手写',ai:'AI',api:'API',unknown:'历史未分类'}).map(([k,name])=>'<div><small>'+name+'</small><b>'+origins[k].toLocaleString()+'</b></div>').join('')+'</div><small>按已同步的在稿正文估算。手写含粘贴、手动导入及协作者编辑，API 含外部密钥写入。大段重写按替换统计，空白和回收站不计。</small></div>'
 out.innerHTML+=extendedStats(id,cs,days)
 icons()
}
Object.assign(deskActions,{
 boardShortcut,
 clearHotkey(){$('#hotkey').value=''},
 resetHotkey(){$('#hotkey').value='Alt+B'},
 saveHotkey(){storage.boardKey=$('#hotkey').value;boardLabel();dialog.close();toast('已保存关联标签快捷键')},
 async links(id){
  if(!closeRef())return
  await flush()
  const x=data.get(id)
  if(!isRef(x)||x.deleted)return
  modal('管理副链接',`<h3>${esc(x.title)}</h3><p>正文出现这些名字时会自动关联这份资料。可用逗号或换行分隔。</p><textarea id="linkNames" rows="5" placeholder="输入昵称、别名或名录成员">${esc(names(x).slice(1).join('，'))}</textarea><div class="linkStrip">${btn('guessLinks','识别名录','scan-text',x.id)}<small id="aliasTotal"></small></div>${btn('commitLinks','保存副链接','check',x.id,'primary')}`)
  $('#linkNames').oninput=()=>{const values=sublinks.split($('#linkNames').value),dup=values.filter(t=>docs().some(d=>d.id!==x.id&&isRef(d)&&names(d).includes(t)));$('#aliasTotal').textContent=values.length+' 个'+(dup.length?' · 重名 '+dup.join('、'):'')}
  $('#linkNames').oninput();$('#linkNames').focus()
 },
 guessLinks(id){const x=data.get(id),a=$('#linkNames');a.value=sublinks.merge(a.value,sublinks.suggest(x.text,x.title));a.oninput()},
 async commitLinks(id){
  const x=data.get(id),y=await put({...x,meta:{...x.meta,manualLinks:true,aliases:sublinks.merge($('#linkNames').value)}})
  if(current.id===id)current=y
  dialog.close();draw();toast('副链接已保存')
 },
 noteMenu(){modal('资料工具',btn('formatNote','AI 优化排版','sparkles','','row')+btn('history','历史版本','history','','row')+btn('delete','移至回收站','trash-2','','row'))},
 async formatNote(id,el){
  const doc=current
  if(!doc.text||!writable())return
  if(!confirm('将当前资料发给模型排版？结果可撤销。'))return
  dialog.close();el.disabled=true
  try{const r=await api('ai','POST',{action:'资料排版',id:doc.id,selection:doc.text})
  if(current.id===doc.id&&current.text===doc.text)noteEditor.replace(r.output)
  else toast('资料已更改，未覆盖原文')}finally{el.disabled=false}
 }
})
const boardDesktop=!mobile&&!/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)
const boardHotkey=()=>storage.boardKey??'Alt+B'
function boardLabel(){
 const toggle=$('#tabsDock [data-a=board]');if(toggle)toggle.title='关联标签与打开文稿'+(boardDesktop&&boardHotkey()?' · '+boardHotkey():'')
}
function boardCombo(e){
 if(e.metaKey||!(e.ctrlKey||e.altKey)||!/^Key[A-Z]$|^Digit\d$/.test(e.code))return ''
 return [e.ctrlKey&&'Ctrl',e.altKey&&'Alt',e.shiftKey&&'Shift',e.code.slice(-1)].filter(Boolean).join('+')
}
function boardShortcut(){
 modal('关联标签快捷键',`<p>点击输入框，按下 Ctrl 或 Alt 加字母或数字，可搭配 Shift。设置保存在当前设备。</p><input id="hotkey" readonly aria-label="关联标签快捷键" placeholder="已停用" value="${esc(boardHotkey())}"><div class="flowLinks">${btn('clearHotkey','停用')+btn('resetHotkey','恢复默认')+btn('saveHotkey','保存','check','','solid')}</div>`)
 const input=$('#hotkey')
 input.focus()
 input.onkeydown=e=>{
  if(e.key==='Escape'||e.key==='Tab')return
  e.preventDefault();e.stopPropagation()
  const combo=boardCombo(e)
  if(!combo)return
  $('#error')?.remove()
  if(/^Ctrl\+(?:[ASZXCVYFNRPTWLHO]|Shift\+[TZINRW])$|^Alt\+[DF]$/.test(combo))return error(Error('与常用快捷键冲突，请换一组'))
  input.value=combo
 }
}
boardLabel()
document.addEventListener('keydown',e=>{
 if(!boardDesktop||e.isComposing||e.repeat||!info||!current||!boardHotkey()||boardCombo(e)!==boardHotkey())return
 if(dialog.open||$('#gate'))return
 if(!dialog.open&&(!pages.hidden||!shelfPage.hidden))return
 e.preventDefault();e.stopImmediatePropagation()
 actions('board').catch(error)
},true)

// Settings uses the workspace page just like search and statistics.
// Reuse the form renderer in normal document flow for its detail views.
function settingsGroups(){
 const owner=info.scope==='owner'
 return [
  ['写作与外观',[
   ['editorKit','编辑器与补全','sliders-horizontal','字体、光标、常用工具、词库与主题'],
   ['writingPrefs','码字与快捷输入','keyboard','首行缩进、符号配对、缩写与禁用词'],
   ['prefs','皮肤与背景','palette','主题配色、字号、行距与粘贴清理'],
   ...(boardDesktop?[['boardShortcut','关联标签快捷键','command','当前快捷键 · '+(boardHotkey()||'已停用')]]:[]),
   ...(book&&dock?[['tabSettings','标签管理','panels-top-left','章节与关联资料的自动打开和关闭']]:[])
  ]],
  ['AI 与接入',[
   ['models','云端 AI 配置','cpu',info.ai?'当前模型 · '+(info.activeModel||'已配置'):'添加模型、服务地址与 API Key'],
   ['skillSetup','AI Skill 接入','bot','复制 Agent 安装指令与连接信息'],
   ...(owner?[['keys','API 密钥管理','key-round','签发密钥、分配权限或撤销访问']]:[])
  ]],
  ['数据与设备',[
   ...(['owner','full'].includes(info.scope)?[
    ['activityLog','操作日志','scroll-text','人为操作、AI 请求、API 操作与保留时间'],
    ...(info.name?[['accountPanel','账号与密码','user-round','更改登录账号、密码或生成一次性恢复脚本']]:[]),
    ['movePanel','跨账号数据迁移','archive','导出 ZIP 或从其他站点导入作品、资料和设置']
   ]:[]),
   ...(current&&book?[['vault','版本与备份','archive','快照、版本对比与按日期恢复'],
    ['cloudHome','第三方云备份','cloud','坚果云、Cloudflare R2 与 OneDrive']]:[]),
   ['settingsPrivacy','隐私与设备','lock','启动密码、加密副本与登录设备'],
   ...(info.name&&owner?[['code','生成设备连接码','smartphone','连接 Windows 或 Android 客户端']]:[])
  ]]
 ]
}
function settingsMenu(){
 const target=$('#settingsGroups')
 if(!target)return
 target.innerHTML=settingsGroups().map(([name,items])=>`<div class="settingsGroup"><h2>${name}</h2><div class="settingsRows">${items.map(([action,label,image,hint])=>`<button class="settingChoice" data-a="${action}"><span class="settingGlyph">${icon(image)}</span><span><b>${label}</b><small>${esc(hint)}</small></span>${icon('chevron-right')}</button>`).join('')}</div></div>`).join('')
 const filter=$('#settingsFilter')
 filter.oninput=()=>{
  let count=0
  for(const group of target.children){
   const rows=[...group.querySelectorAll('button')]
   for(const row of rows){
    row.hidden=!(group.firstElementChild.textContent+row.textContent).toLowerCase().includes(filter.value.trim().toLowerCase())
    if(!row.hidden)count++
   }
   group.hidden=rows.every(row=>row.hidden)
  }
  $('#settingsEmpty').hidden=count>0
 }
 filter.oninput()
 icons()
}
async function openSettings(push=true){
 if($('#settingsPage')){dialog.close();return}
 if(!closeRef())return
 finishProse();await savePane();await flush()
 dialog.close()
 routeShelf(false,false)
 $('main').classList.add('inPage')
 $('nav .on')?.classList.remove('on')
 $('nav [data-a=settings]').classList.add('on')
 if(push&&location.hash!=='#settings')history.pushState(null,'','#settings')
 document.title='设置 · 小白写作'
 pages.hidden=false
 pages.innerHTML=`<div id="settingsPage">
 <div class="settingsHome">
  <header><h1>设置</h1><div class="grow"></div>${btn(current?'write':'books',current?'返回写作':'返回书架','arrow-left')}</header>
  <div class="settingsIdentity"><span class="settingGlyph">${icon('user-round')}</span><div><b>${esc(info.name||'本机工作区')}</b><small>站点 · ${esc(base)} · ${esc(({owner:'所有者',full:'完整访问',read:'只读',write:'读写',ai:'AI 访问'})[info.scope]||info.scope)}</small>${btn('copySite','复制站点','copy')}</div>${btn('logout','退出工作区','log-out')}</div>
  <label class="settingsSearch">${icon('search')}<input type="search" id="settingsFilter" placeholder="搜索设置，例如备份、快捷键" aria-label="搜索设置"></label>
  <div id="settingsGroups"></div><p hidden id="settingsEmpty">没有匹配的设置，请尝试其他关键词。</p>
  <small class="settingsEdition">小白写作 · v${esc($('meta[name=writer-version]').content)}</small>
 </div><div id="settingsDetail"></div></div>`
 pages.scrollTop=0
 settingsMenu()
}
function leaveSettings(){
 if(!$('#settingsPage'))return
 if(dialog.parentElement?.id==='settingsDetail'){
  dialog.close()
  document.body.append(dialog)
  dialog.replaceChildren()
 }
}
function showSettingsForm(){
 const host=$('#settingsDetail')
 if(!host)return false
 if(dialog.parentElement!==host){
  host.dataset.top=pages.scrollTop
  host.append(dialog)
 }
 const back=dialog.querySelector('.dialogHeader button')
 if(back){back.innerHTML=icon('arrow-left')+'返回设置';back.setAttribute('aria-label','返回设置')}
 if(!dialog.open)dialog.show()
 pages.scrollTop=0
 dialog.querySelector('.dialogContent').scrollTop=0
 return true
}
dialog.addEventListener('close',()=>{
 const host=$('#settingsDetail')
 if(!host||dialog.parentElement!==host||dialog.open)return
 document.body.append(dialog)
 dialog.replaceChildren()
 settingsMenu()
 pages.scrollTop=Number(host.dataset.top)||0
})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!e.isComposing&&dialog.open&&dialog.parentElement?.id==='settingsDetail'){
  e.preventDefault();dialog.close()
 }
})
Object.assign(deskActions,{
 settingsPrivacy(){modal('隐私与设备',privacyPage())}
})


deskActions.activityLog=async()=>{
 const kinds={human:'人为操作',ai:'AI 请求',api:'API 操作'}
 modal('操作日志','<div id="activity"><div class="activityTabs">'+Object.entries(kinds).map(([k,t])=>'<button type="button" data-kind="'+k+'">'+t+'</button>').join('')+'</div>'+
 '<div class="activityTools"><input type="search" id="logQuery" maxlength="80" placeholder="搜索操作、来源、模型或接口" aria-label="搜索日志"><label><input type="checkbox" id="logFailed"> 仅异常</label><button id="logRefresh">'+icon('refresh-cw')+'刷新</button></div>'+
 '<div class="activityPolicy"><label>保留 <input type="number" id="logDays" min="0" max="3650" step="1" aria-label="保留天数"> 天</label><button id="logSave">保存设置</button><button id="logClear">清空本类</button></div>'+
 '<p id="logHint"></p><div id="logRows" aria-live="polite"></div><button id="logMore" hidden>加载更早记录</button></div>')
 const root=$('#activity'),q=s=>root.querySelector(s)
 let kind='human',ticket=0,last,retention,timer
 const rows=q('#logRows'),more=q('#logMore'),input=q('#logDays'),query=q('#logQuery')
 const control=[q('#logSave'),q('#logClear'),input]
 const hints={
  human:'记录登录、保存、移动和设置变更等服务器操作。纯本地操作和后台读取不记录。',
  ai:'按模型调用记录。输入输出为字符数，仅供估算。记录调用结果，不代表已采纳或入库。',
  api:'记录外部密钥与 Skill 的操作。来源仅显示密钥编号的前 8 位。'
 }
 function row(r){
  const label=r.code===499?'已取消':r.code===504?'超时':r.code>=400?'失败':r.code===202?'待处理':'成功'
  const target=data.get(r.doc)?.title
  return '<article><div><b>'+esc(r.label)+'</b>'+(target?' · '+esc(target):'')+'<small>'+esc(r.actor)+' · '+esc(r.detail)+'</small></div><span class="logResult '+(r.code>=400?'logFailure':'')+'">'+label+' '+r.code+'</span><time>'+esc(new Date(r.stamp).toLocaleString('zh-CN',{hour12:false}))+'<small>'+r.ms+' ms</small></time></article>'
 }
 async function load(action='list',append=false){
  const n=++ticket
  clearTimeout(timer)
  control.forEach(el=>el.disabled=true)
  more.disabled=true
  if(!append){rows.textContent='正在读取…';more.hidden=true}
  root.querySelectorAll('[data-kind]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.kind===kind))
  q('#logHint').textContent=hints[kind]+' 仅影响本类日志。0 天表示关闭并删除已有记录，最多保留 3650 天。'
  try{
   const result=await api('logs','POST',{action,kind,before:append?last:undefined,days:input.valueAsNumber,confirm:action==='clear',failed:q('#logFailed').checked,search:query.value})
   if(n!==ticket||!root.isConnected)return
   if(action!=='list'||retention==null)input.value=result.days
   retention=result.days
   if(!append)rows.replaceChildren()
   rows.insertAdjacentHTML('beforeend',result.rows.map(row).join(''))
   if(!rows.children.length)rows.textContent=result.days?'暂无匹配记录':'本类日志已关闭'
   last=result.rows.at(-1)?.id;more.hidden=!result.more
   if(action!=='list')toast(action==='clear'?'已清空'+kinds[kind]:'已更新'+kinds[kind]+'保留时间')
  }catch(err){if(n===ticket&&root.isConnected)rows.textContent=err.message}
  finally{if(n===ticket){control.forEach(el=>el.disabled=false);more.disabled=false}}
 }
 root.querySelectorAll('[data-kind]').forEach(el=>el.onclick=()=>{
  if(kind===el.dataset.kind)return
  kind=el.dataset.kind;query.value='';input.value='';retention=null;load()
 })
 query.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>load(),300)}
 q('#logFailed').onchange=q('#logRefresh').onclick=()=>load()
 more.onclick=()=>load('list',true)
 q('#logSave').onclick=()=>{
  const d=input.valueAsNumber
  if(!Number.isInteger(d)||d<0||d>3650)return toast('请输入 0–3650 之间的整数',true)
  if(d<retention&&!confirm(d?'将立即删除超过 '+d+' 天的「'+kinds[kind]+'」日志，确定继续？':'确定停止记录并清空「'+kinds[kind]+'」？'))return
  load('policy')
 }
 q('#logClear').onclick=()=>{if(confirm('清空全部「'+kinds[kind]+'」日志？此操作不可撤销，不影响作品历史和备份。'))load('clear')}
 await load()
}
