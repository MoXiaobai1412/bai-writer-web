const $=s=>document.querySelector(s), storage=localStorage, dialog=$('dialog'), body=$('#body'), title=$('#title')
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const icon=n=>n?`<i data-lucide="${n}"></i>`:''
const btn=(a,t,i='',id='',c='')=>`<button class="${c}" data-a="${a}" data-id="${esc(id)}">${icon(i)}${esc(t)}</button>`
const icons=()=>lucide.createIcons()
const count=s=>Array.from(s.replace(/\s/g,'')).length
const options=(list,v)=>list.map(t=>`<option ${t===v?'selected':''}>${esc(t)}</option>`).join('')
const field=(id,label,value='',type='text')=>`<label>${label}<input id="${id}" type="${type}" value="${esc(value)}"></label>`
let timeout
function toast(t,failed=false){
 const o=$('body>output')
 o.classList.toggle('warningToast',failed)
 o.textContent=t;o.hidden=false;o.scrollTop=0
 clearTimeout(timeout);timeout=setTimeout(()=>o.hidden=true,failed?7500:4200)
}
function modal(name,html,lock=false){
 dialog.innerHTML=`<header class="dialogHeader"><h2 id="dialogTitle">${esc(name)}</h2><div class="grow"></div>${lock?'':btn('close','','x')}</header><div class="dialogContent">${html}</div><div class="dialogNotice" role="alert"></div><div class="dialogActions"></div>`
 dialog.querySelector('.dialogHeader button')?.setAttribute('aria-label','关闭')
 arrangeDialog()
 dialog.oncancel=e=>{if(lock)e.preventDefault()}
 if(!showSettingsForm()&&!dialog.open)dialog.showModal()
 icons()
}
let base=storage.server??(location.protocol==='file:'?'http://127.0.0.1:8787':window.Capacitor?.isNativePlatform()?'':location.origin)
let key=storage.token||'', data=new Map(), current, book, info, cursor=0, tab='info', category='章节', dirty=false, timer, busy=false, saving, query='', historyList=[], result='', target, draftKey
const list=()=>[...data.values()].filter(x=>!x.deleted)
const books=()=>list().filter(x=>x.type==='作品')
const docs=()=>list().filter(x=>x.book===book?.id).sort((a,b)=>(Number(a.meta.order)||0)-(Number(b.meta.order)||0))
const chapters=()=>docs().filter(x=>x.type==='章节'&&!x.meta.parent&&!x.meta.conflictOf)
const writable=()=>['owner','full','write'].includes(info.scope)
async function api(path,method='GET',b,signal){
 const r=await fetch(base+'/api/'+path,{redirect:'error',credentials:'omit',signal,method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:b&&JSON.stringify(b)})
 const j=await r.json().catch(()=>{throw Error(r.status===429?'请求过于频繁，请稍后重试':r.status===504?'模型响应超时，请缩短输入后重试':'服务返回异常（HTTP '+r.status+'）')})
 if(r.status===401&&info&&path.startsWith('items')){storage.removeItem('token');location.reload()}
 if(!r.ok)throw Object.assign(new Error(j.error),{status:r.status,current:j.current})
 return j
}
const mobile=!!window.Capacitor?.isNativePlatform()||!!window.BaiWriterFiles
const client=mobile||location.protocol==='file:'
function login(mode=client?'device':'signin'){
 const web=mode==='signin'||mode==='signup'
 const main=mode==='device'?field('server','站点 · 可从网页设置复制',storage.server||'','url')+field('username','账号')+field('password','密码','','password')+btn('device','登录写作工作台','arrow-right','','primary')+btn('usePair','使用连接码','link')+'<small>请先在网页端注册，只向可信站点输入密码。</small>':web?field('username','账号（3–32 位中文、字母、数字或下划线）')+field('password','密码（至少 10 位）','','password')+btn(mode,mode==='signup'?'注册并生成连接码':'登录写作工作台','arrow-right','','primary')+btn(mode==='signup'?'toLogin':'toRegister',mode==='signup'?'已有账号，去登录':'注册新账号','user-round'):
 mode==='pair'?`<p>在你的写作站点注册或登录，在设置中获取连接码。</p><textarea id="pair" placeholder="粘贴 bai-writer. 开头的连接码" rows="3"></textarea>`+btn('pair','连接并登录','link','','primary'):
 field('server','服务地址',base)+field('key','API Key','','password')+btn('login','进入工作台','arrow-right','','primary')
 modal('小白写作 · '+(mode==='signup'?'注册':web?'登录':'连接工作区'),`<div class="cover edition"><b>写作工作台</b><span>v${esc($('meta[name=writer-version]').content)}</span></div><div class="features"><span>${icon('spell-check')}智能校对</span><span>${icon('book-open')}资料库</span><span>${icon('cloud')}云端 AI</span></div>${main}${mode==='manual'||mode==='pair'?btn('back','返回','arrow-left'):btn('manual','使用 API Key','key-round')}<p id="error"></p>`,true)
}
function showCode(code){
 modal('连接电脑与手机',`<p>在桌面端和 Android 端粘贴下方连接码即可登录。10 分钟内共可使用两次，请勿分享。重新生成会使旧码失效。</p><textarea id="code" readonly rows="4">${esc(code)}</textarea>`+btn('copy','复制连接码','copy','','primary')+btn($('#settingsPage')?'write':'close','开始写作','pen-line'))
}
async function connect(){
 if(!/^https:\/\/[^/]+$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)&&base!==location.origin)throw Error('远程服务请使用 HTTPS 域名')
 info=await loadCache()
 storage.server=base; storage.token=key
 data=new Map(info.items.map(x=>[x.id,x]));cursor=info.cursor
 draftKey='draft:'+base+':'+info.uid
 await gateStart();paint();dialog.close();dialog.innerHTML='';$('main').hidden=false
 const draft=JSON.parse(storage.getItem(draftKey)||'null')
 select(draft||data.get(storage[draftKey+':active']),true,!draft&&!!storage[draftKey+':active']&&['','#write'].includes(location.hash))
 setTimeout(localCopy,2000)
 if(draft&&writable()){dirty=true;await flush()}
 if(location.hash==='#settings')await openSettings(false)
 else if(location.hash==='#tools')await deskActions.toolsHub()
 else if(location.hash==='#shelf')library(false)
 else if(['#search','#numbers'].includes(location.hash))await openPage(location.hash.slice(1),false)
}
function select(x,navigate=true,opening=navigate&&x?.id!==current?.id){
 $('#desk')?.remove()
 rememberEditor()
 if(navigate&&(!shelfPage.hidden||!pages.hidden))routeShelf(false)
 if(!keepMount(x)&&!closeRef())return
 book=books().find(b=>b.id===(x?.type==='作品'?x.id:x?.book))||books()[0]
 if(!book){current=null;return library()}
 gateBook(book.id)
 current=x&&!x.deleted&&(x.book===book.id||x.id===book.id)?x:chapters()[0]||book
 category=current.type==='作品'?'章节':current.type
 if(category!=='章节')expandedRefs().add(category)
 storage[draftKey+':active']=current.id
 title.value=current.title;body.value=current.text;body.scrollTop=0;displayDoc(true);trailSelect()
 title.readOnly=body.readOnly=!writable()
 continuation=null
 const chapterOpen=opening&&current.type==='章节'
 if(chapterOpen&&writable())formatChapterOnOpen()
 document.body.classList.remove('showleft','showright')
 draw()
 if(chapterOpen)startAtEnd()
}
const leftPositions=new Map()
function draw(){
 if(!current)return
 if(!batchActive())clearPicks()
 if(!refPicking())resetRefPicks()
 const previous=$('#tree'),positionKey=JSON.stringify([draftKey,book.id,category==='章节'])
 if(previous?.clientHeight)leftPositions.set(previous.dataset.pos,previous.scrollTop)
 $('#left').innerHTML=`<button class="cover" data-a="books">${customCover(book)?`<img class="miniJacket" src="${customCover(book)}" alt="">`:''}<b>${esc(book.title)}</b><small>${chapters().length} 章 · ${chapters().reduce((s,x)=>s+count(x.text),0)} 字</small></button>
 <div class="tabs">${btn('cat','目录','list','章节',category==='章节'?'active':'')}${btn('cat','资料','layers','人物',category!=='章节'?'active':'')}</div>
 ${category==='章节'?chapterHeader():libraryHeader()}<div class="grow scroll" id="tree"></div>
 ${btn('import','导入与导出','arrow-left-right') }${btn('toolsHub','灵感箱','lightbulb','0')}${btn('trash','回收站','trash-2')}`
 renderContents()
 $('#crumb').textContent=book.title+'   /   '+(current.meta.volume||current.type)
 $('#tools').innerHTML=isRef(current)?btn('mountRef','挂载到右边页','panel-right-open',current.id)+btn('links','副链接 · '+(names(current).length-1),'link',current.id)+btn('libraryChat','设定 Agent','messages-square',book.id)+(['大纲','细纲'].includes(current.type)?btn('outlineChron','归纳时间线','route'):btn('historyChron','历史时间线','history'))+btn('noteMenu','更多','ellipsis'):(current.type==='章节'?btn('authorChat','创作助手','sparkles'):'')+btn('writeAI','AI 写作','pen-line')+btn('libraryChat','设定 Agent','messages-square',book.id)+btn('proof','校对','spell-check')+btn('more','更多','ellipsis')
 renderDock();applyKit();trailButtons();noteEditor?.refresh()
 side();stats();icons()
 const tree=$('#tree')
 tree.dataset.pos=positionKey
 tree.scrollTop=leftPositions.get(positionKey)||0
 tree.onscroll=()=>{if(tree.isConnected&&tree.clientHeight)leftPositions.set(positionKey,tree.scrollTop)}
}
function stats(){
 highlight()
 $('#count').textContent=count(body.value)+' 字  ·  '+(body.value.split(/\n/).filter(x=>x.trim()).length)+' 段'
 $('#sync').textContent=pendingDocs.size?'待上传 '+pendingDocs.size:offline?'离线':dirty?'待同步':'已同步'
}
function side(){
 if(tab==='comments'&&current.type==='章节')return commentPanel()
 if(tab==='comments')tab='info'
 if(isRef(current)){
 const links=names(current).slice(1)
 $('#right').innerHTML=`<div class="refInfo"><small>${esc(current.type)}</small>${linkedState(current)}<h3>副链接</h3><div class="linkTags">${links.map(t=>`<span>${esc(t)}</span>`).join('')||'<p>添加昵称或名录成员，正文提及时会自动关联。</p>'}</div>${btn('links','管理副链接','link',current.id,'primary')}${attachments(current)}${btn('knowledgeMap','双向链接与图谱','network',current.id,'row')}<h3>反向引用</h3>${backLinks(current)||'暂无关联'}<h3>资料工具</h3>${btn('nameIdeas','自动取名','tags',book.id,'row')}${btn('formatNote','AI 优化排版','sparkles','','row')}${btn('history','历史版本','history','','row')}${btn('delete','移至回收站','trash-2','','row')}</div>`
 return
 }
 const x=current, m=x.meta, refs=docs().filter(y=>!['章节','素材'].includes(y.type)&&y!==x)
 $('#right').innerHTML=`<div class="tabs">${btn('tab','文稿信息','notebook-pen','info',tab==='info'?'active':'')}${btn('tab','AI 助手','sparkles','ai',tab==='ai'?'active':'')}</div><div class="scroll grow">${tab==='info'?`
 <h3>写作进度</h3><div class="metric">${count(x.text)} <small>/ ${Number(m.goal)||3000} 字</small></div><progress max="${Number(m.goal)||3000}" value="${count(x.text)}"></progress>
 ${x.type==='章节'&&!m.parent&&!m.conflictOf?finishControls():''}<details class="metaSettings"><summary>章节信息与目标</summary>${field('goal','本文目标',Number(m.goal)||3000,'number')}
 <label>状态<select id="status">${options(['未开始','写作中','待修订','定稿'],m.status)}</select></label>
 ${volumeField('volume',book,m.volume)}${field('order','排序序号（从小到大）',m.order||0,'number')}
 <label>摘要与备注<textarea id="summary" rows="5" placeholder="记录这一场的转折…">${esc(m.summary)}</textarea></label>
 ${btn('meta','保存信息','check','','primary')}</details><h3>正文提及</h3>${refs.filter(y=>names(y).some(t=>x.text.includes(t))).map(y=>btn('ref',y.title,'link',y.id,'row')).join('')||'<small>暂无关联资料</small>'}`:`
 ${authorTools()}`}</div>`
 icons()
}
let insertingAI=false
function aiInsertion(fn){insertingAI=true;try{return fn()}finally{insertingAI=false}}
function edit(e){
 if(!writable())return
 forgetContinuation()
 if(e?.inputType!=='applyNote'&&current.type==='章节'&&marks().length&&current.text!==body.value)current={...current,meta:{...current.meta,marks:shiftComments(current.text,body.value,marks())}}
 if(!replaying&&!e?.isComposing&&current.type==='章节'&&(e?.inputType==='manualIndent'||autoIndent()&&(e?.target===body||e?.inputType==='indentComposition'||e?.inputType==='insertProse'))){
  applyParagraphIndent(['insertLineBreak','insertParagraph'].includes(e?.inputType))
 }
 recordEdit(e)
 current={...current,text:body.value,title:title.value,...(insertingAI?{_ai:true}:{})}
 dirty=true;stats();clearTimeout(timer)
 timer=setTimeout(()=>flush().catch(e=>toast(e.message)),1100)
 try{storage.setItem(draftKey,JSON.stringify(current))}catch{toast('本地缓存已满，请保持联网')}
}
function put(x){return writeCache(x)}
function make(type,name,text='',meta={}){
 return {id:crypto.randomUUID(),rev:0,type,title:name,text,meta,book:type==='作品'?'':book.id}
}
async function flush(){
 if(saving)return saving
 if(!dirty)return
 saving=(async()=>{
  if(draining)await draining
  while(dirty){
   const sent=current
   let y,conflict=false
   try{y=await put(sent)}catch(e){
    if(e.status!==409||!e.current)throw e
    data.set(sent.id,e.current)
    y=await conflictDraft(sent)
    data.set(y.id,y);await cacheDocs()
    conflict=true;toast('另一端也修改了原稿，本地改动已另存为冲突副本')
   }
   if(current.id!==sent.id)continue
   dirty=current!==sent
   if(dirty){
    const next={...current,id:y.id,rev:y.rev}
    if(!y._sent)delete next._sent
    if(conflict){next.title=y.title;next.meta={...next.meta,conflictOf:y.meta.conflictOf}}
    current=next
    storage.setItem(draftKey,JSON.stringify(current))
   }else{current=y;storage.removeItem(draftKey)}
   if(conflict){title.value=current.title;storage[draftKey+':active']=current.id}
   if(current.type==='作品')book=current
   stats()
   if(!dirty&&tab==='info'&&!$('#right').contains(document.activeElement)&&!$('.metaSettings[open]'))draw()
  }
 })()
 try{await saving}finally{saving=null}
}
async function poll(){
 if(chapterDrag||movingChapter||mountDirty()||$('#gate')||!info||busy||dirty||dialog.open||document.activeElement?.matches('#right input,#right textarea,#right select'))return
 busy=true
 try{
  await drainQueue()
  const j=await api('items?since='+cursor)
  offline=false
  if(chapterDrag||movingChapter||mountDirty()||dirty||dialog.open||saving||j.cursor<cursor)return
  showActiveModel(j.activeModel,j.ai);cursor=j.cursor
  if(j.items.length){
   const changed=j.items.filter(y=>(data.get(y.id)?.rev||0)<y.rev)
   for(const y of changed)data.set(y.id,y)
   if(changed.some(x=>x.id===prefsId))paint()
   refreshMount(changed)
   if(!current&&books().length)select(null,false)
   else if(changed.some(y=>y.id===current?.id))select(data.get(current.id),false)
   else if(changed.some(y=>y.id===book?.id)){
    const fresh=data.get(book.id)
    if(fresh.deleted)select(null,false)
    else{book=fresh;if($('.plotPage'))plotView();else draw()}
   }
   else if(changed.length&&current)draw()
   if(changed.length){renderShelf();cacheDocs()}
  }
  stats()
 }catch(e){offline=true;$('#sync').textContent=e.status===401?'密钥失效':'连接中断'}finally{busy=false}
}

const themes=['青山','丹霞','夜航','秋水','紫藤']
function customCover(x){
 const src=x?.meta?.cover
 return typeof src==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(src)?src:''
}
function jacket(x){
 const theme=Math.max(0,themes.indexOf(x.meta.theme)),src=customCover(x)
 if(src)return `<div class="jacket uploaded"><img src="${src}" alt="${esc(x.title)}的封面"></div>`
 return `<div class="jacket tone${theme}"><i></i><strong>${esc(x.title.slice(0,26))}</strong><span>小白写作</span></div>`
}
const shelfPage=$('#shelf')
let shelfFilter='全部作品'
function routeShelf(on,push=true){
 leaveSettings()
 if(pages.parentElement===$('article')){
  $('main').classList.remove('inPlot');leaveAtlas()
  $('#left').before(pages)
 }
 pages.hidden=true;pages.replaceChildren();$('main').classList.remove('inPage')
 $('nav .on')?.classList.remove('on')
 shelfPage.hidden=!on
 $('main').classList.toggle('inShelf',on)
 $('nav [data-a=books]').classList.toggle('on',on)
 $('nav [data-a=write]').classList.toggle('on',!on)
 document.title='小白写作 · '+(on?'我的书架':'写作工作台')+' v'+$('meta[name=writer-version]').content
 document.body.classList.remove('showleft','showright','focus')
 if(!on)shelfPage.replaceChildren()
 const hash=on?'#shelf':'#write'
 if(push&&location.hash!==hash)history.pushState(null,'',hash)
}
window.addEventListener('hashchange',async()=>{
 if(!info)return
 finishProse()
 if(activeRun||!closeRef()){history.replaceState(null,'',shelfPage.hidden?'#write':'#shelf');return}
 try{
  await flush()
  if(['#search','#numbers'].includes(location.hash))await openPage(location.hash.slice(1),false)
  else if(location.hash==='#settings')await openSettings(false)
  else if(location.hash==='#tools')await deskActions.toolsHub()
  else if(location.hash==='#shelf'||!current)library(false)
  else{dialog.close();routeShelf(false,false)}
 }catch(e){error(e)}
})
const expandedBooks=new Set()
function library(push=true){
 dialog.close()
 routeShelf(true,push)
 shelfFilter='全部作品'
 shelfPage.innerHTML=`<div class="shelfInner">
 <header class="libraryTop"><h1>我的书架</h1><small>v${esc($('meta[name=writer-version]').content)}</small><div class="grow"></div>${btn('trash','回收站','trash-2')}${btn('theme','','moon')}</header>
 <div id="totals"></div><div class="flowLinks shelfAI">${btn("planBook","一键成书","book-open")}${btn("guideBook","按思路创作","route")}${btn("refShelf","参考书","library")}${btn("jobsAI","任务进度","list-checks")}</div>
 <div class="shelfHead"><div class="shelfTabs">${['全部作品','创作中','已完结'].map(t=>btn('shelfFilter',t,'',t)).join('')}</div><div class="grow"></div>
 <div class="finder">${icon('search')}<input type="search" id="findBook" placeholder="搜索书名、简介、章节"></div>
 <select id="sortBook" aria-label="排序">${options(['手动排序','最近更新','字数最多','章节最多','书名排序'])}</select>
 ${writable()?btn('organize','批量管理','list-checks','books'):''}${btn('editBook','新建作品','plus','','solid')}</div>
 <div class="bookTable"><div class="columns labels"><span>作品信息</span><span>最近编辑章节</span><span>章节</span><span>全书字数</span><span>更新时间</span><span>操作</span></div>
 <div id="catalog"></div></div></div>`
 bindChapterDrag(shelfPage,true);$('#findBook').oninput=renderShelf;$('#sortBook').onchange=renderShelf;renderShelf()
}
function shelfDate(time){
 const d=new Date(time),pad=x=>String(x).padStart(2,'0')
 return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}<br>${pad(d.getHours())}:${pad(d.getMinutes())}`
}
function chapterRows(row,q){
 const sorted=row.chapters.sort((a,b)=>(+a.meta.order||0)-(+b.meta.order||0))
 const hits=q?sorted.filter(y=>y.title.toLowerCase().includes(q)):sorted
 return `<div class="chapterRows"><div class="chapterBar"><b>${esc(row.x.title)} · 目录</b><div class="grow"></div>${btn('newInBook','新建章节','plus',row.x.id)}</div>
 ${(hits.length?hits:sorted).map(y=>`<button class="jump" data-a="open" data-id="${y.id}"><span>${esc(y.meta.volume||'未分卷')}</span><b>${esc(y.title)}</b><span>${esc(y.meta.status||'未开始')}</span><span>${count(y.text).toLocaleString()} 字</span></button>`).join('')||'<p>还没有章节</p>'}</div>`
}
function renderShelf(){
 if(shelfPage.hidden)return
 const q=$('#findBook').value.trim().toLowerCase()
 const stats=new Map(books().map(x=>[x.id,{x,n:0,words:0,time:x.updated,chapters:[]}]))
 let total=0,num=0
 for(const y of list()){
  const row=stats.get(y.book)
  if(!row||y.type!=='章节')continue
  const size=count(y.text)
  row.words+=size;row.n++;total+=size;num++
  row.chapters.push(y)
  row.time=Math.max(row.time,y.updated)
  if(!row.recent||row.recent.updated<y.updated||(row.recent.updated===y.updated&&y.text&&!row.recent.text))row.recent=y
 }
 $('#totals').innerHTML=`<span>${icon('library-big')}<b>${stats.size}</b> 部作品</span><span>${icon('files')}<b>${num.toLocaleString()}</b> 章</span><span>${icon('pen-line')}<b>${total.toLocaleString()}</b> 字</span>`
 shelfPage.querySelectorAll('[data-a=shelfFilter]').forEach(t=>t.classList.toggle('selected',t.dataset.id===shelfFilter))
 const rows=[...stats.values()].filter(({x,chapters})=>((x.title+' '+x.text).toLowerCase().includes(q)||chapters.some(y=>y.title.toLowerCase().includes(q)))&&(shelfFilter==='全部作品'||(x.meta.status==='完结')===(shelfFilter==='已完结')))
 rows.sort([(a,b)=>b.time-a.time,(a,b)=>b.time-a.time,(a,b)=>b.words-a.words,(a,b)=>b.n-a.n,(a,b)=>a.x.title.localeCompare(b.x.title,'zh-CN')][$('#sortBook').selectedIndex])
 rankList(rows,'books',x=>x.x.id,$('#sortBook').selectedIndex===0)
 $('#catalog').innerHTML=rows.map(row=>{
  const {x,n,words,recent,time}=row
  const open=expandedBooks.has(x.id)
  const chapter=q&&row.chapters.find(y=>y.title.toLowerCase().includes(q))||recent
  return `<div class="novel" data-rank="${esc(x.id)}" ><div class="columns">
   <div class="bookInfo">${rankGrip(x.title)}
   <button class="unfold" aria-expanded="${open}" title="${open?'收起':'展开'}章节" data-a="unfold" data-id="${x.id}">${icon(open?'chevron-down':'chevron-right')}</button>
   <button class="front" title="更换封面" aria-label="更换${esc(x.title)}的封面" data-a="coverBook" data-id="${x.id}">${jacket(x)}<span class="camera">${icon('camera')}</span></button>
   <div class="nameBlock"><button title="${esc(x.text||x.title)}" data-a="unfold" data-id="${x.id}">${esc(x.title)}</button>
   <small><span class="statusPill ${x.meta.status==='完结'?'finished':''}">${isTop('books',x.id)?'置顶 · ':''}${esc(x.meta.status||'写作中')}</span>${esc(x.meta.genre||'小说')}</small></div></div>
   <div class="lastChapter">${chapter?`<button data-a="open" data-id="${chapter.id}" title="${esc(chapter.title)}">${esc(chapter.title)}</button><small>${count(chapter.text).toLocaleString()} 字 · ${esc(chapter.meta.status||'未开始')}</small>`:btn('newInBook','新建第一章','plus',x.id)}</div>
   <button class="numCh" data-a="unfold" data-id="${x.id}" title="查看目录">${n.toLocaleString()}<span>章</span></button>
   <div class="numWords">${words.toLocaleString()}<span> 字</span></div>
   <small class="lastTime">${shelfDate(time)}</small>
   <div class="novelActions">${btn('composeBook','AI 写作','sparkles',x.id)}${btn('book',recent?'继续写作':'开始写作','pen-line',x.id,'solid')}${btn('editBook','编辑','pencil',x.id)}</div>
  </div>${open?chapterRows(row,q):''}</div>`
 }).join('')||`<div class="emptyBooks">${icon('book-open')}${stats.size?'没有符合条件的作品':'点击「新建作品」，开始你的第一部小说。'}</div>`
 icons()
}
function bookForm(id){
 const x=data.get(id)
 modal(x?'编辑作品':'新建作品',`<div id="bookForm"><div><div id="coverPreview"></div><label class="uploadCover">${icon('image-plus')}选择封面<input type="file" id="coverFile" accept="image/jpeg,image/png,image/webp"></label></div><div>${field('novelTitle','书名',x?.title||'')}
 ${field('genre','题材',x?.meta.genre||'')}<label>状态<select id="novelStatus">${options(['写作中','筹备中','连载中','完结','暂停'],x?.meta.status)}</select></label></div></div>
 <div id="cropTools" hidden><small>拖动图片调整位置，或使用滑块缩放</small><label>缩放<input id="zoomCover" type="range" min="1" max="4" value="1" step="0.01"></label></div>
 <small id="coverHelp">JPG、PNG 或 WebP，建议比例 2:3，最大 12 MB。</small>
 <button id="clearCover" type="button" hidden>移除图片，使用默认封面</button>
 <label id="palette">封面配色<select id="themeBook">${options(themes,x?.meta.theme)}</select></label>
 <label>作品简介<textarea id="blurb" rows="4" placeholder="主角是谁？他想要什么，是什么阻挡了他？">${esc(x?.text)}</textarea></label>
 <div class="shelfFoot">${btn('books','返回书架','arrow-left')}<div class="grow"></div>${btn('saveBook','保存作品','check',id,'solid')}</div>`)
 const preview=$('#coverPreview'),file=$('#coverFile'),zoom=$('#zoomCover'),clear=$('#clearCover'),save=dialog.querySelector('[data-a=saveBook]')
 let src=customCover(x),bitmap,canvas,dx=0,dy=0,drag
 function paint(){
  const scale=Math.max(480/bitmap.width,720/bitmap.height)*Number(zoom.value)
  const w=bitmap.width*scale,h=bitmap.height*scale
  dx=Math.max(480-w,Math.min(0,(480-w)/2+dx))-(480-w)/2
  dy=Math.max(720-h,Math.min(0,(720-h)/2+dy))-(720-h)/2
  const c=canvas.getContext('2d')
  c.fillStyle='#fff';c.fillRect(0,0,480,720)
  c.drawImage(bitmap,(480-w)/2+dx,(720-h)/2+dy,w,h)
 }
 function update(){
  clear.hidden=!(src||bitmap);$('#palette').hidden=!clear.hidden;$('#cropTools').hidden=!bitmap
  if(!bitmap)preview.innerHTML=jacket({title:$('#novelTitle').value||'未命名',meta:{theme:$('#themeBook').value,cover:src}})
 }
 preview.readCover=()=>canvas?canvas.toDataURL('image/jpeg',.85):src
 file.onchange=async()=>{
  const f=file.files[0]
  if(!f)return
  file.value=''
  if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>12*1024*1024)return error(Error('请选择不超过 12 MB 的 JPG、PNG 或 WebP 文件'))
  save.disabled=file.disabled=true
  try{
   const image=await createImageBitmap(f)
   if(!file.isConnected){image.close();return}
   bitmap?.close();bitmap=image
   dx=dy=0;zoom.value='1'
   canvas=document.createElement('canvas');canvas.width=480;canvas.height=720
   preview.replaceChildren(canvas)
   canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,dx,dy}}
   canvas.onlostpointercapture=()=>drag=null
   canvas.onpointermove=e=>{
    if(!drag)return
    dx=drag.dx+(e.clientX-drag.x)*480/canvas.clientWidth
    dy=drag.dy+(e.clientY-drag.y)*720/canvas.clientHeight
    paint()
   }
   update();paint();$('#error')?.remove()
  }catch{error(Error('图片解码失败，请换一张图片'))}
  finally{save.disabled=file.disabled=false}
 }
 clear.onclick=()=>{bitmap?.close();src='';bitmap=canvas=null;update()}
 zoom.oninput=()=>{if(bitmap)paint()}
 $('#novelTitle').maxLength=280;$('#novelTitle').oninput=update;$('#themeBook').onchange=update;update()
}
let writing,activeRun
const aiTasks=['续写','章节起草','润色','扩写','对白改写','精简套话','章末悬念','场景转场','场景拆解','情节推演','章节记忆','伏笔追踪','一致性检查','提炼大纲','角色设计','自由指令']
const perspectives=['沿用原视角','第一人称','第三人称限知','第三人称全知']
const tones=['延续原文风格','克制留白','紧张悬疑','轻快幽默','写实细腻','古典凝练']
const helpAI={
 '精简套话':'选中需要打磨的段落，说明想保留的表达和要删去的习惯用语。',
 '章末悬念':'本章已经解决了什么？希望读者带着哪个疑问进入下一章？',
 '场景转场':'例如，从深夜电话自然过渡到次日清晨的车站，保留手套的细节。',
 '续写':'下一场发生什么？例如：林晚在邮局发现第二封信，先让读者察觉邮戳异常。',
 '章节起草':'写下场景目标、阻力、人物决定和结尾转折。可勾选大纲作为依据。',
 '开篇试写':'故事从谁的视角展开？第一幕要让读者产生什么疑问？',
 '章节记忆':'提取时间、人物状态、伏笔和结尾，保存为本章摘要，便于后文引用。',
 '自由指令':'描述你的写作任务和期望输出格式。'
}
function composer(doc,previous,task){
 const volume=doc.type==='作品'
 const docsForBook=list().filter(x=>x.book===(volume?doc.id:doc.book))
 const related=docsForBook.filter(x=>x.id!==doc.id)
 const selection=doc.id===current?.id?selected():''
 const tasks=volume?['开篇试写','章节起草','拟写简介','角色设计','场景拆解','情节推演','自由指令']:aiTasks
 const ordered=docsForBook.filter(x=>x.type==='章节').sort((a,b)=>(+a.meta.order||0)-(+b.meta.order||0))
 const idx=ordered.findIndex(x=>x.id===doc.id)
 const prior=idx>0?ordered.slice(Math.max(0,idx-2),idx).reverse():[]
 const relevant=selection||doc.text.slice(-9000)
 const hits=related.filter(x=>isRef(x)&&x.type!=='提示词'&&names(x).some(n=>relevant.includes(n)))
 const auto=[...new Set([...prior,...related.filter(x=>x.id===doc.meta.planId||x.type==='章节记忆'&&prior.some(p=>p.id===x.meta.chapter)),...related.filter(x=>x.type==='大纲').slice(0,1),...hits])].slice(0,12)
 const shelf=draftKey+':ai:'+doc.id+':'+doc.rev
 const versions=JSON.parse(sessionStorage.getItem(shelf)||'[]')
 writing=previous||{doc,selection,start:body.selectionStart,end:body.selectionEnd,task:tasks.includes(task)?task:selection&&!volume?'润色':tasks[0],hint:'',length:'约 800 字',refs:auto.map(x=>x.id),perspective:perspectives[0],tone:tones[0],window:'9000',versions,shelf}
 const w=writing
 const templates=related.filter(x=>x.type==='提示词')
 modal('AI 写作',`<div id="composer"><details class="moreIdeas"><summary>更多 AI 工具</summary><div class="flowLinks">${doc.type==='章节'?btn('branches','剧情分岔','git-fork')+btn('reader','读者试读','book-open-check')+btn('knowledge','人物知情检查','user-round-search')+btn('styleGuide','本书文风','feather'):''}${btn('nameIdeas','自动取名','tags',volume?doc.id:doc.book)}${doc.type==='章节'?btn('plotIdeas','情节展开','route'):''}${btn("planAI","按需写章","pen-line",volume?doc.id:doc.book)}${btn("planBook","一键成书","book-open",volume?doc.id:doc.book)}${btn("libraryChat","设定 Agent","messages-square",volume?doc.id:doc.book)}</div></details><div class="writingTitle">${icon('book-open')}${esc(doc.title)}<div class="grow"></div>${btn('configureWriting','模型配置','settings')}</div>
 <div class="aiGrid"><label>写作任务<select id="writingTask">${options(tasks,w.task)}</select></label>
 <label>目标篇幅<select id="writingSize">${options(['不限定','约 300 字','约 800 字','约 1500 字','约 2500 字'],w.length)}</select></label>
 <label>叙述视角<select id="perspective">${options(perspectives,w.perspective)}</select></label>
 <label>语言风格<select id="tone">${options(tones,w.tone)}</select></label></div>
 ${w.selection?`<blockquote>选段 · ${count(w.selection)} 字<br>${esc(w.selection.slice(0,120))}</blockquote>`:''}
 <div id="explicitRef">${btn('pickReference','本次引用参考书片段','library')}</div><label>创作要求<textarea id="brief"  rows="3" maxlength="5000">${esc(w.hint)}</textarea></label>
 ${templates.length?`<select id="template"><option value="">使用本书提示词…</option>${templates.map(x=>`<option value="${x.id}">${esc(x.title)}</option>`).join('')}</select>`:''}
 <details><summary>引用章节与资料 · <span id="refCount"></span></summary>
 <div class="shelfFoot">${btn('autoRefs','自动推荐','sparkles') }${btn('noRefs','全部取消','x')}<div class="grow"></div></div>
 <input id="filterRefs" type="search" placeholder="搜索标题或别名">
 <div class="contextList">${[...new Set([...auto,...related])].map(x=>`<label class="check"><input name="sourceDoc" type="checkbox" value="${x.id}" ${w.refs.includes(x.id)?'checked':''}>${esc(x.type+' · '+x.title)} ${prior.includes(x)?'（前文）':''}</label>`).join('')||'暂无资料'}</div></details>
 <div class="aiTags" id="chips"></div>
 <label>当前正文范围（选段附近或文末）<select id="ctxWindow">${['4000','9000','18000'].map(n=>`<option value="${n}" ${w.window===n?'selected':''}>最多 ${n} 字符</option>`).join('')}</select></label>
 <small>将发送本书简介、文风说明、当前文稿摘要、上述正文、选段与勾选的资料。章节引用包含摘要和末尾 2000 字符。</small>
 <div class="shelfFoot wrap">${w.versions.length?btn('historyAI','本次会话草稿 · '+w.versions.length,'history'):''}<div class="grow"></div>${btn('draftAI','生成草稿','sparkles','','solid')}</div></div>`)
 const boxes=[...dialog.querySelectorAll('[name=sourceDoc]')]
 const sync=()=>{
  const chosen=boxes.filter(n=>n.checked)
  $('#refCount').textContent=chosen.length+' / 20'
  $('#chips').innerHTML=chosen.map(n=>btn('removeRef',data.get(n.value).title,'x',n.value)).join('')
  icons()
 }
 for(const n of boxes)n.onchange=sync
 $('#composer [data-a=autoRefs]').onclick=e=>{e.stopPropagation();for(const n of boxes)n.checked=auto.includes(data.get(n.value));sync()}
 $('#composer [data-a=noRefs]').onclick=e=>{e.stopPropagation();for(const n of boxes)n.checked=false;sync()}
 $('#filterRefs').oninput=e=>{for(const n of boxes)n.parentElement.hidden=!names(data.get(n.value)).join(' ').includes(e.target.value)}
 if($('#template'))$('#template').onchange=e=>{const item=data.get(e.target.value);if(item)$('#brief').value=($('#brief').value+'\n'+item.text).trim().slice(0,5000);e.target.value=''}
 $('#writingTask').onchange=()=>$('#brief').placeholder=helpAI[$('#writingTask').value]||'补充要保留的细节、人物动机或禁止出现的情节。'
 $('#writingTask').onchange();sync()
}
function readBrief(){
 Object.assign(writing,{task:$('#writingTask').value,length:$('#writingSize').value,hint:$('#brief').value,perspective:$('#perspective').value,tone:$('#tone').value,window:$('#ctxWindow').value,refs:[...dialog.querySelectorAll('[name=sourceDoc]:checked')].map(x=>x.value)})
}
function cacheDrafts(){
 try{sessionStorage.setItem(writing.shelf,JSON.stringify(writing.versions))}catch{toast('空间不足，草稿仅保留在当前窗口')}
}
function showDraft(index=0){
 const w=writing,v=w.versions[index],isBook=w.doc.type==='作品'
 Object.assign(w,v.settings,{start:v.start,end:v.end,selection:v.selection,task:v.task})
 modal('AI 草稿 · '+v.task,`<div class="shelfFoot"><select id="variants" aria-label="草稿版本">${w.versions.map((o,i)=>`<option value="${i}" ${i===index?'selected':''}>${i+1} · ${esc(o.task)} · ${esc(o.time)}</option>`).join('')}</select><small id="aiLength">${count(v.text)} 字</small></div>
 ${v.warning?`<p class="aiAlert">${esc(v.warning)}</p>`:''}
 ${reasonBadge(v.reasoning)}
 <textarea id="generated" rows="10">${esc(v.text)}</textarea>
 <div class="shelfFoot wrap">${btn('backWriting','调整要求','arrow-left') }${btn('retryAI','再写一版','refresh-cw') }${btn('continueAI','接着写','pen-line')}</div>
 <div class="shelfFoot"><input id="feedback" placeholder="例如，保留结局，把对话改得更含蓄" maxlength="600">${btn('reviseAI','改稿','sparkles')}</div>
 ${field('draftName','另存标题',v.name||'新章节')}
 <div class="shelfFoot wrap">${btn('storeDraft','存笔记','notebook','笔记')}
 ${isBook?btn('storeDraft','更新简介','pencil','简介'):btn('storeDraft','追加正文','plus','追加')}
 ${v.task==='章节记忆'?btn('storeDraft','保存摘要','bookmark','摘要'):''}
 ${w.selection?btn('storeDraft','替换选段','replace','替换'):''}${btn('storeDraft','存为新章节','book-plus','章节','solid')}</div>`)
 $('#variants').onchange=e=>showDraft(+e.target.value)
 $('#generated').oninput=e=>{v.text=e.target.value;$('#aiLength').textContent=count(v.text)+' 字';cacheDrafts()}
 $('#draftName').oninput=e=>{v.name=e.target.value;cacheDrafts()}
}
async function generateDraft(mode,feedback=''){
 const w=writing
 if(activeRun)return
 const onceRef=w.explicitRef;delete w.explicitRef
 if(w.refs.length>20)throw Error('最多勾选 20 条资料')
 const previous=mode?$('#generated').value:''
 const name=$('#draftName')?.value||(w.task==='开篇试写'&&!list().some(y=>y.type==='章节'&&y.book===w.doc.id)?'第一章':'新章节')
 const controller=new AbortController()
 activeRun=controller
 let reasoning,text=mode==='接续草稿'?previous+'\n\n':'',warning='',received=false,finished=false
 modal('正在写作 · '+(mode||w.task),`<div id="liveReason" role="status"></div><textarea readonly id="liveDraft" rows="12" placeholder="正在连接模型…"></textarea><div class="shelfFoot"><small id="liveCount">等待模型响应</small><div class="grow"></div>${btn('stopAI','停止生成','square')}</div>`,true)
 try{
  const r=await fetch(base+'/api/ai',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({id:w.doc.id,reference:onceRef,rev:w.doc.rev,stream:true,action:mode||w.task,withBook:true,selection:w.selection,start:w.start,context:w.refs,window:+w.window,previous,instruction:[feedback?'本次修改：'+feedback:'',w.hint,w.length,w.perspective,w.tone].filter(Boolean).join('\n')})})
  if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'服务请求失败 '+r.status)
  function consume(chunk){
   if(chunk.error)throw Error(chunk.error)
   if(chunk.done||chunk.output)finished=true
   if(chunk.reasoning){
    reasoning=chunk.reasoning
    $('#liveReason').textContent=reasonLabel(reasoning)
   }
   if(chunk.warning)warning=chunk.warning
   if(chunk.delta||chunk.output){
    received=true;text+=chunk.delta||chunk.output
    const live=$('#liveDraft')
    live.value=text;live.scrollTop=live.scrollHeight;$('#liveCount').textContent=count(text)+' 字'
   }
  }
  if(r.headers.get('content-type')?.includes('ndjson')){
   const reader=r.body.getReader(),decoder=new TextDecoder()
   let buffer=''
   while(true){
    const {done,value}=await reader.read()
    if(done)break
    const lines=(buffer+decoder.decode(value,{stream:true})).split('\n')
    buffer=lines.pop()
    for(const line of lines)if(line.trim())consume(JSON.parse(line))
   }
  }else consume(await r.json())
  if(!finished)throw Error('连接中断，以下仅为已收到的部分')
 }catch(e){warning=controller.signal.aborted?'已停止生成':e.message}
 finally{activeRun=null}
 if(!received){
  if(w.versions.length)showDraft();else composer(w.doc,w)
  return error(Error(warning||'未收到正文'))
 }
 const {hint,refs,perspective,tone,window:range,length}=w
 w.versions.unshift({text,warning,reasoning,task:w.task,start:w.start,end:w.end,selection:w.selection,time:new Date().toLocaleTimeString(),name,settings:{hint,refs,perspective,tone,window:range,length}})
 w.versions=w.versions.slice(0,6);cacheDrafts();showDraft()
}
const shelfActions={
 unfold(id){
  if(expandedBooks.has(id))expandedBooks.delete(id);else expandedBooks.add(id)
  renderShelf()
 },
 newInBook(id){chapterDialog(data.get(id))},
 async saveChapter(id,el){return createNumberedChapter(id,el)},
 shelfFilter(id){shelfFilter=id;renderShelf()},
 coverBook(id){bookForm(id);$('#coverFile').click()},
 async editBook(id){await flush();bookForm(id)},
 async saveBook(id,el){
  const x=data.get(id),name=$('#novelTitle').value.trim()
  if(!name)throw Error('请填写书名')
  const meta={...x?.meta,cover:$('#coverPreview').readCover(),genre:$('#genre').value.trim(),status:$('#novelStatus').value,theme:$('#themeBook').value}
  el.disabled=true
  try{
   const y=await put({...x||make('作品',name),title:name,text:$('#blurb').value,meta})
   if(!current||current.id===y.id)select(y,false)
   else if(book.id===y.id){book=y;draw()}
   library()
  }finally{el.disabled=false}
 },
 async composeBook(id){await flush();composer(data.get(id))},
 async writeAI(id){await flush();composer(current,null,id)},
 async configureWriting(){readBrief();await studio.models();$('#modelKey').dataset.returnTo='writing'},
 backWriting(){composer(writing.doc,writing)},
 removeRef(id){const n=[...dialog.querySelectorAll('[name=sourceDoc]')].find(x=>x.value===id);n.checked=false;n.onchange()},
 historyAI(){readBrief();showDraft()},
 async draftAI(){readBrief();await generateDraft()},
 stopAI(){activeRun?.abort()},
 retryAI(){return generateDraft()},
 continueAI(){return generateDraft('接续草稿')},
 reviseAI(){const msg=$('#feedback').value.trim();if(!msg)throw Error('请填写改稿要求');return generateDraft('改稿',msg)},
 async storeDraft(mode,el){
  if(!writable())throw Error('当前账号无写入权限')
  const {doc,start,end}=writing,text=$('#generated').value.trim(),name=$('#draftName').value.trim()
  if(!text)throw Error('草稿为空')
  const parent=doc.type==='作品'?doc.id:doc.book
  if(!closeRef())return
  el.disabled=true
  try{
   let x
   if(['章节','笔记'].includes(mode)){
    if(!name)throw Error('请填写另存标题')
    const order=1+Math.max(0,...list().filter(y=>y.book===parent&&y.type==='章节').map(y=>Number(y.meta.order)||0))
    x=await put({...make(mode,name,mode==='章节'?paragraphText(text):text,{order,volume:doc.meta.volume||''}),book:parent,_ai:true})
   }else{
    if(mode==='摘要'){x=await put({...doc,meta:{...doc.meta,summary:text}})}else{
    const insertion=doc.type==='章节'?paragraphText(text,mode==='追加'||!start||doc.text[start-1]==='\n'):text
    const content=mode==='简介'?text:mode==='追加'?[doc.text,insertion].filter(Boolean).join('\n'):doc.text.slice(0,start)+insertion+doc.text.slice(end)
    x=await put({...doc,text:content,_ai:true})}
   }
   if(['替换','追加'].includes(mode)&&doc.id===current?.id&&doc.type==='章节'){
    body.value=x.text;recordEdit({inputType:'aiDraft'})
    current=x;dialog.close();body.focus()
    const pos=mode==='替换'?x.text.length-(doc.text.length-end):x.text.length
    body.setSelectionRange(pos,pos);draw();toast('已写入正文，可撤销')
   }else{
    dialog.close();select(x)
    if(mode==='简介')library()
   }
  }finally{el.disabled=false}
 }
}
function download(name,text){
 if(window.BaiWriterFiles)return window.BaiWriterFiles.save(name,text)
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:name.endsWith('.html')?'text/html;charset=utf-8':'text/plain;charset=utf-8'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
async function actions(a,id,el){
 if(['books','open','book','create','jump','settings','board','history','logout','numbers','showLibrary'].includes(a))finishProse()
 if(['books','composeBook','saveBook','search','numbers'].includes(a)&&!closeRef())return
 if(a==='showLibrary'){
  await flush()
  category=category==='章节'?'人物':category
  document.body.classList.remove('focus','showright')
  document.body.classList.toggle('showleft',matchMedia('(max-width:780px)').matches)
  draw()
  $('#tree [data-a=rankFold]')?.focus({preventScroll:true})
  return
 }
 if($('#refPanel')&&['book','create','recover','restore','upload','delete','makeRef','logout'].includes(a)&&!closeRef())return
 if(Object.hasOwn(deskActions,a))return deskActions[a](id,el)
 if(Object.hasOwn(workshop,a))return workshop[a](id,el)
 if(Object.hasOwn(shelfActions,a))return shelfActions[a](id,el)
 if(Object.hasOwn(studio,a))return studio[a](id,el)
 if(a==='accountPanel')return accountPanel()
 if(a==='movePanel')return movePanel()
 if(['confirmReset','saveAccount','generateRecovery','cancelRecovery','transferIn','transferOut'].includes(a))return manageAccount(a,el)
 if(a==='usePair')return login('pair')
 if(a==='copySite'){
  try{await navigator.clipboard.writeText(base);el.textContent='已复制'}
  catch{prompt('复制站点地址',base)}
  return
 }
 if(a==='bindSkill')return authorizeSkill(el)
 if(a==='back')return login()
 if(a==='manual')return login('manual')
 if(a==='toLogin')return login('signin')
 if(a==='toRegister')return login('signup')
 if(a==='copy'){
  $('#code').select()
  try{await navigator.clipboard.writeText($('#code').value);el.textContent='已复制'}catch{el.textContent='已选中，请手动复制'}
  return
 }
 if(a==='code'){
  const origin=$('#settingsPage'),result=await api('code','POST',{})
  if(!origin||origin.isConnected)showCode(result.code)
  return
 }
 if(['device','pair','signup','signin'].includes(a)){
  key=''
  let path,payload
  if(a==='pair'){
   const code=$('#pair').value.trim()
   try{
    if(!/^(?:bai-writer|YZ1)\./.test(code))throw Error()
    const [origin,name,secret]=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.slice(code.indexOf('.')+1).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))))
    if(new URL(origin).origin!==origin||(!origin.startsWith('https://')&&origin!=='http://127.0.0.1:8787'))throw Error()
    if(origin!==storage.server&&!confirm('连接到 '+origin+' 并登录 '+name+'？'))return
    base=origin;path='redeem';payload={name,secret,mobile}
   }catch{throw Error('请粘贴完整连接码')}
  }else{
   if(a==='device'){
    const value=$('#server').value.trim()
    let url
    try{url=new URL(value.includes('://')?value:'https://'+value)}catch{throw Error('请输入有效站点')}
    if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||
       !(url.protocol==='https:'||url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname)))throw Error('请从网页设置复制 HTTPS 站点根地址')
    base=url.origin
   }else base=location.origin
   path=a==='signup'?'register':'login'
   payload={name:$('#username').value,password:$('#password').value,device:a==='device',mobile}
  }
  if(el?.disabled)return
  if(el)el.disabled=true
  try{
   const j=await api(path,'POST',payload)
   key=j.key;await connect()
   if(j.code)showCode(j.code)
  }finally{if(el)el.disabled=false}
  return
 }
 if(a==='login'){
  base=$('#server').value.trim().replace(/\/+$/,'');key=$('#key').value.trim()
  return connect()
 }
 if(a==='close'){if($('#modelKey')?.dataset.returnTo==='writing')return composer(writing.doc,writing);dialog.close();if(!current&&!$('#settingsPage'))library();return}
 if(a==='left'||a==='right'){document.body.classList.toggle('show'+a);document.body.classList.remove(a==='left'?'showright':'showleft');return}
 if(a==='focus'){document.body.classList.toggle('focus');zenRefresh();return}
 if(a==='write'){if(dock?.noDoc){dock.noDoc=false;renderDock();icons()}if(!current)return bookForm('');if(!shelfPage.hidden||!pages.hidden)routeShelf(false);document.body.classList.remove('focus','showleft','showright');if(mdReading)noteEditor.focus();else body.focus();return}
 if(a==='tab'){tab=id;side();return}
 if(a==='prefs')return modal('外观与排版',`<div class="aiGrid"><label>皮肤<select id="skin">${options(['素纸','松竹','暖杏','雾蓝','紫藤'],document.body.dataset.skin)}</select></label><label>写作背景<select id="paper">${options(['纯色','横线','点阵','远山'],document.body.dataset.paper)}</select></label></div><small>皮肤与背景跟随账号同步，夜间模式可在底栏切换。</small>`+field('size','字号（14–32）',storage.size||19,'number')+field('line','行距（1–3）',storage.line||2,'number')+`<label class="check"><input type="checkbox" id="cleanPaste" ${storage.cleanPaste==='off'?'':'checked'}>粘贴正文时自动清理空格和空行</label><label class="check"><input type="checkbox" id="cleanExit" ${storage.cleanExit==='off'?'':'checked'}>打开章节时清理空行，退出编辑时清理空格和空行</label><p>保留段落、原有两格全角缩进和英文单词间距。仅在本设备生效。</p>`+btn('apply','应用','check','','primary'))
 if(a==='apply'){
  if(writable())await setAppearance({skin:$('#skin').value,paper:$('#paper').value})
  storage.cleanExit=$('#cleanExit').checked?'on':'off'
  storage.cleanPaste=$('#cleanPaste').checked?'on':'off'
  storage.size=Math.min(32,Math.max(14,+$('#size').value));storage.line=Math.min(3,Math.max(1,+$('#line').value));style();dialog.close();return
 }
 if(a==='skillSetup')return openSkillSetup()
 if(a==='copySkill')return copySkill(id,el)
 if(a==='issueSkill')return issueSkill(el)
 if(a==='downloadSkill'){
  const r=await fetch(base+'/api/skills/bai-writer/SKILL.md',{credentials:'omit',redirect:'error'})
  if(!r.ok)throw Error('下载失败，请稍后再试')
  return download('SKILL.md',await r.text())
 }
 if(a==='clearSkill'){$('#skillToken').value='';dialog.close();return}
 if(a==='settings')return openSettings()
 if(a==='logout'){if($('#settingsPage')&&!confirm('确认退出当前工作区？'))return;await savePane();await flush();if(pendingDocs.size)throw Error('还有离线修改，请联网同步再退出');if(dirty&&!confirm('还有待同步草稿，仍要退出？'))return;if(info.name)await api('logout','POST',{}).catch(()=>{});await localBox(cacheId,{info:null,pending:[]}).catch(()=>{});storage.removeItem('token');location.reload();return}
 if(a==='keys'){
  const origin=$('#settingsPage'),keys=await api('keys')
  if(origin&&!origin.isConnected)return
  return modal('API 密钥',field('name','用途','移动端')+`<select id="scope">${options(['read','write','ai','full'])}</select><p>read 只读 · write 读写 · ai 读取与生成 · full 读写与生成</p>`+btn('issue','签发密钥','plus','','primary')+keys.map(x=>btn('revoke','撤销 '+x.name+' · '+x.scope,'x',x.id,'row')).join(''))
 }
 if(a==='issue'){
  const k=await api('keys','POST',{name:$('#name').value,scope:$('#scope').value})
  return modal('仅展示一次，请妥善保存',`<textarea readonly rows="4">${k.key}</textarea>`)
 }
 if(a==='revoke'&&confirm('撤销此密钥？')){await api('keys','DELETE',{id});return actions('keys')}
 if(a==='meta'&&!writable())throw Error('只读权限');if(a==='meta'){
  current.meta={...current.meta,volume:$('#volume').value,summary:$('#summary').value,status:$('#status').value,phase:$('#status').value==='定稿'?(current.meta.phase==='已发布'?'已发布':'已定稿'):$('#status').value==='待修订'?'待修改':'草稿',goal:+$('#goal').value,order:+$('#order').value}
  edit()
 }
 await flush()
 switch(a){
 case 'meta':draw();toast('已保存');break
 case 'books':library();break
 case 'book':{
  const work=data.get(id)
  const last=list().filter(x=>x.type==='章节'&&!x.meta.parent&&!x.meta.conflictOf&&x.book===id).sort((a,b)=>b.updated-a.updated)[0]
  const first=last||(!writable()?work:await put({id:crypto.randomUUID(),type:'章节',title:'第一章',rev:0,book:id}))
  dialog.close();select(first,true,true);body.focus();break
 }
 case 'open':await switchDoc(id);break
 case 'cat':if($('main').classList.contains('inPlot'))routeShelf(false);category=id;draw();break
 case 'new':if(id==='章节')return chapterDialog(book,current.type==='章节'?current.meta.volume:undefined);if(id==='作品')return bookForm('');modal('新建'+id,field('name','标题')+btn('create','创建','plus',id,'primary'));break
 case 'create':{
  const name=$('#name').value.trim()
  if(!name)throw Error('请输入标题')
  const x=await put(make(id,name,'',id==='章节'?{volume:current.meta.volume||'',order:Math.max(0,...chapters().map(x=>Number(x.meta.order)||0))+1}:{}))
  dialog.close();select(x);if(mdReading)noteEditor.focus();else body.focus();break
 }
 case 'delete':dialog.close();
  if(confirm('将“'+current.title+'”移至回收站？')){
   await put({...current,deleted:true});select(null)
  }break
 case 'trash':modal('回收站',specialBin()+libraryBin()+[...data.values()].filter(x=>x.deleted&&!x.meta.binId).map(x=>btn('recover','恢复 · '+x.title,'rotate-ccw',x.id,'row')).join('')||'暂无已删除内容');break
 case 'recover':if(data.get(id).meta.workBin)return organizeBatch('books',[id],true);dialog.close();await flush();select(await put({...data.get(id),deleted:false}),true,false);break

 case 'history':
  historyList=await api('items/'+current.id+'/history')
  modal('历史版本',btn('vault','版本对比与分支','git-branch','','primary')+historyList.map((x,i)=>btn('preview','v'+x.rev+' · '+new Date(x.updated).toLocaleString()+' · '+count(x.text)+' 字','clock',i,'row')).join(''));break
 case 'preview':modal(historyList[id].title,`<p>版本 ${historyList[id].rev} · ${esc(new Date(historyList[id].updated).toLocaleString())} · ${count(historyList[id].text)} 字。恢复会创建新版本，当前稿仍保留在历史记录中。</p>`+`<textarea readonly rows="12">${esc(historyList[id].text)}</textarea>`+btn('restore','恢复为新版本','undo',id,'primary'));break
 case 'restore':dialog.close();select(await put({...historyList[id],rev:current.rev,deleted:false}));break
 case 'replace':modal('本文查找替换',field('from','查找',body.value.slice(body.selectionStart,body.selectionEnd))+field('to','替换为')+btn('sub','全部替换','replace','','primary'));break
 case 'sub':if($('#from').value&&writable()){body.value=body.value.split($('#from').value).join($('#to').value);edit();dialog.close()}break
 case 'indent':if(writable()&&current.type==='章节')edit({inputType:'manualIndent'});break
 case 'import':modal('导入与导出','<label>导入 TXT / Markdown 为新章节<input type="file" id="file" accept=".txt,.md"></label>'+btn('upload','导入','upload','','primary')+btn('toolsHub','多选章节、资料与 HTML 导出','download','5','row')+btn('txt','导出全书 TXT','download','','row')+btn('md','导出全书 Markdown','download','','row')+btn('json','导出工作区 JSON（含回收站）','download','','row')+btn('open','编辑作品简介','book',book.id,'row'));break
 case 'upload':{
  const f=$('#file').files[0];if(!f)return
  const x=await put(make('章节',f.name.replace(/\.(txt|md)$/i,''),await f.text()))
  dialog.close();select(x);break
 }
 case 'json':download('小白写作.json',JSON.stringify([...data.values()],null,2));break
 case 'txt':case 'md':download(book.title+'.'+a,(a==='md'?'# ':'')+book.title+'\n\n'+chapters().map(x=>(a==='md'?'## ':'')+x.title+'\n\n'+x.text).join('\n\n'));break
 }
}
function error(e){
 const message=String(e?.message||e||'操作失败，请重试').trim()
 if(!dialog.open)return toast(message,true)
 const notice=dialog.querySelector('.dialogNotice')
 let line=dialog.querySelector('#error')
 if(!line){line=document.createElement('p');line.id='error'}
 notice.replaceChildren(line)
 line.textContent=message
 notice.scrollTop=0
}
document.onclick=e=>{
 const el=e.target.closest('[data-a]')
 if(!e.target.closest('aside,dialog,[data-a=left],[data-a=right]'))document.body.classList.remove('showleft','showright');if(!el)return
 actions(el.dataset.a,el.dataset.id,el).catch(error)
}
document.onchange=e=>{if(e.target.id==='category'){category=e.target.value;draw()}}
body.oninput=title.oninput=edit
document.onkeydown=e=>{
 if(e.key==='Escape'&&!dialog.open)closeRef()
 if(e.key==='Escape')document.body.classList.remove('focus','showleft','showright')
 if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();savePane().then(()=>flush()).catch(error)}
 if(e.key==='Enter'&&dialog.open&&($('#key')||$('#password')))dialog.querySelector('.primary').click()
}
window.onbeforeunload=e=>{if(dirty||activeRun||mountDirty()||$('#aux.modified,.extraPane.modified')){e.preventDefault();e.returnValue=true}}
function style(){document.body.style.setProperty("--leading",((+storage.size||19)*(+storage.line||2))+"px");body.style.fontSize=(storage.size||19)+'px';body.style.lineHeight=storage.line||2;if(typeof align==='function')align()}
style()
if(storage.dark==='yes')document.body.classList.add('dark')
if(!client)base=location.origin
const skillChallenge=!client&&location.hash.match(/^#skill-bind=([0-9a-f]{40})$/)?.[1]
function browserGrant(){
 modal('登录并绑定小白写作 Skill',`<div class="skillSite">${icon('link')}<b>${esc(location.origin)}</b></div>
 <p>授权编号 <strong>${skillChallenge.slice(-8)}</strong> · 5 分钟有效</p>
 <small>仅在你刚刚发起绑定、编号与 Agent 显示一致时继续。授权覆盖账号下全部作品。</small>
 ${field('username','账号')}${field('password','密码','','password')}
 <label>授予 Agent 的权限<select id="bindScope"><option value="write">读写作品和资料</option><option value="read">只读</option><option value="full">完整访问 · 含云端 AI 额度</option></select></label>
 ${btn('bindSkill','登录并授权','key-round','','primary')}<p id="error"></p>`,true)
}
async function authorizeSkill(el){
 if(!skillChallenge||el.disabled)return
 el.disabled=true
 try{
  const r=await fetch('/api/login',{method:'POST',redirect:'error',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:$('#username').value,password:$('#password').value,skillCode:skillChallenge,scope:$('#bindScope').value})})
  const j=await r.json().catch(()=>({}))
  if(!r.ok||!j.approved)throw Error(j.error||(r.status===429?'尝试过多，请稍后再试':'授权失败，请检查站点版本'))
  history.replaceState(null,'','/')
  modal('已授权 · '+skillChallenge.slice(-8),'<p>请返回 Agent 查看绑定结果。可在网页设置的 API 密钥管理中撤销授权。</p><a href="/">返回小白写作</a>',true)
 }finally{el.disabled=false}
}
function startupFailure(message,allowLogin){
 const retry=document.createElement('button')
 retry.textContent='重新加载'
 retry.onclick=()=>location.reload()
 const p=document.createElement('p')
 p.textContent=message
 dialog.replaceChildren(p,retry)
 if(allowLogin){
  const other=document.createElement('button')
  other.textContent='切换账号';other.onclick=()=>login()
  dialog.append(other)
 }
 dialog.oncancel=e=>e.preventDefault()
 if(!dialog.open)dialog.showModal()
}
window.addEventListener('DOMContentLoaded',()=>{
 if(typeof renderExtraPanes!=='function'||typeof rankList!=='function'||typeof renderDock!=='function'||typeof lucide==='undefined'){
  try{
   if(!sessionStorage.startupRetry){
    sessionStorage.startupRetry='1'
    setTimeout(()=>location.reload(),1500)
    return
   }
  }catch{}
  return startupFailure('写作组件未加载完整，请检查网络后重试。登录信息已保留。')
 }
 try{sessionStorage.removeItem('startupRetry')}catch{}
 if(recoverySecret)return resetPage()
 if(skillChallenge)return browserGrant()
 if(!key)return login()
 connect().catch(e=>{
  if(e.status===401){login();error(e)}
  else startupFailure('工作台加载失败，登录信息已保留。'+e.message,true)
 })
})
setInterval(poll,3500)
window.ononline=()=>flush().catch(error)


const skillModes={
 browser:['网页登录 · 自动绑定','在打开的小白写作网页核对授权编号，输入账号密码，选择权限并登录。Agent 将自动领取密钥并验证连接。'],
 header:['连接器 / 请求头','在 Agent 的 HTTP 连接器中选择 Bearer 鉴权，在受保护的令牌栏只填专用密钥。自定义请求头请填 Authorization，值为 Bearer 加空格再加密钥。'],
 local:['本地凭据文件','在运行 Agent 的设备上，用本地编辑器把专用密钥单独保存为用户主目录下的 .xiaobai/站点主机名.key，仅允许本人读取。请勿放到项目或同步目录。'],
 env:['环境变量','在运行 Agent 的环境中配置 BAI_WRITER_KEY，然后重新启动 Agent。']
}
function skillInstallText(origin,digest,mode='browser',clientHash){
 if(mode==='browser')return `请安装或更新小白写作 Skill（bai-writer），绑定站点 ${origin}。
从 ${origin}/api/skills/bai-writer/SKILL.md 和 ${origin}/api/skills/bai-writer/client.py 分别下载原始文件，不跟随重定向。逐一核验 SHA-256，不匹配则停止：
SKILL.md ${digest}
client.py ${clientHash}
把两个文件安装在同一 bai-writer Skill 目录，旁边的 site.txt 只写 ${origin}。用 Python 3.9+ 在该目录运行 python client.py login，保持进程运行，并立即把授权编号和网页链接展示给我。如果不能在等待时展示链接，先执行 python client.py login --start-only，给我链接，等我确认后运行 python client.py finish。不要向我索取密码或密钥，不要读取凭据文件。只报告站点、权限和验证结果，本次不读取作品。`

 const auth=mode==='header'?'优先使用我为该站点设置的 HTTP 连接器，由连接器自动注入 Bearer 请求头。没有连接器时按 Skill 的本地凭据方式指导我配置，不强制使用环境变量。':mode==='local'?'在请求工具内部直接读取 ~/.xiaobai/'+new URL(origin).hostname+'.key，去除首尾空白并注入 Bearer 请求头，禁止输出文件内容。':'使用 BAI_WRITER_KEY 环境变量。'
 return `请帮我安装并连接小白写作 Skill（bai-writer）。目标站点为 ${origin}。
1. 无需登录，直接下载 ${origin}/api/skills/bai-writer/SKILL.md ，不要跟随重定向。核对原始文件 SHA-256 为 ${digest}，不一致时停止并提醒我重新生成指令。
2. 用你支持的 Skill 安装机制，把文件保存为用户技能目录下的 bai-writer/SKILL.md，在同目录的 site.txt 中仅写入 ${origin} 。如果已有其他站点绑定或本地修改，先询问我。加载这个 Skill，若需要重启或缺少安装权限，请说明下一步。
3. ${auth}不要让我把密钥发到聊天中。仅向上述站点发送密钥，不要显示或记录密钥。
4. 配置完成后按照 Skill 使用 Bearer 鉴权请求 GET ${origin}/api/agent/status ，告诉我站点、权限及能否写入。此次仅安装和验连，不读取或修改作品。后续按我的指令操作。`
}
async function openSkillSetup(){
 const url=new URL(base)
 if(url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('请使用站点根地址连接')
 const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname)
 if(url.protocol!=='https:'&&!(local&&url.protocol==='http:'))throw Error('远程 Agent 接入需要 HTTPS 站点')
 const origin=url.origin
 const settings=$('#settingsPage')||$('#dialogTitle')
 const status=await api('agent/status')
 if(!settings?.isConnected)return
 if(status.service!=='小白写作'||![status.skillSha256,status.clientSha256].every(x=>/^[0-9a-f]{64}$/.test(x)))throw Error('请检查服务器版本')
 const text=skillInstallText(origin,status.skillSha256,'browser',status.clientSha256)
 modal('AI Skill 接入',`<div id="skillSetup">
  <div class="skillSite">${icon('link')}<b>${esc(origin)}</b></div>
  ${local?'<small>这是本机地址。请在同一台电脑上运行 Agent。</small>':''}
  <label>接入方式<select id="skillMode">${Object.entries(skillModes).map(([k,[name]])=>`<option value="${k}">${name}</option>`).join('')}</select></label>
  <h3>1　把安装指令发给 Agent</h3>
  <small>需要支持联网下载和安装 Skill 的 Agent。指令不包含密钥。</small>
  <textarea id="skillPrompt" readonly rows="5" aria-label="Agent 安装指令">${esc(text)}</textarea>
  <div class="skillRow">${btn('copySkill','复制安装指令','copy','prompt','solid')}${btn('downloadSkill','下载 SKILL.md','download')}</div>
  <div id="autoGrant"><h3>2　网页登录授权</h3><p>${skillModes.browser[1]}</p><small>需支持 Python 3.9+、联网和持久用户目录。未弹出浏览器时，打开 Agent 返回的授权链接即可。</small>${info.scope==='owner'?btn('keys','管理与撤销','settings'):''}</div>
  <div id="manualGrant" hidden><h3>2　单独配置 API 密钥</h3>
  <small><span id="skillGuide"></span>使用小白写作专用密钥，请勿粘贴到聊天或使用模型密钥。</small>
  ${info.scope==='owner'?`<div id="skillIssue"><label>权限范围<select id="skillScope">
  <option value="write">读写 · 查看和修改作品</option><option value="read">只读 · 查看作品</option><option value="full">完整 · 读写并调用云端 AI</option></select></label>
  <small>授权范围涵盖当前账号的全部作品。完整权限还可使用云端模型额度。</small>
  <div class="skillRow">${btn('issueSkill','生成专用密钥','key-round','','solid')}${btn('keys','管理与撤销','settings')}</div></div>`:'<p>请使用账号所有者签发的 API 密钥。</p>'}
  <small>3　配置后告诉 Agent「请验证小白写作连接」，核对站点和权限。</small></div></div>`)
 const mode=$('#skillMode')
 mode.onchange=()=>{
  $('#autoGrant').hidden=mode.value!=='browser'
  $('#manualGrant').hidden=mode.value==='browser'
  $('#skillGuide').textContent=skillModes[mode.value][1].replace('站点主机名',url.hostname)
  $('#skillPrompt').value=skillInstallText(origin,status.skillSha256,mode.value,status.clientSha256)
  $('#skillSetup [data-id=prompt]').textContent='复制安装指令'
 }
 mode.onchange()
}
async function issueSkill(el){
 const scope=$('#skillScope').value,box=$('#skillIssue')
 const controls=dialog.querySelectorAll('button,select')
 controls.forEach(b=>b.disabled=true)
 dialog.oncancel=e=>e.preventDefault()
 try{
  const credential=await api('keys','POST',{scope,name:'Agent · '+new Date().toISOString().slice(0,16).replace('T',' ')+' UTC'})
  if(!box.isConnected)return
  box.innerHTML=`<label>已签发 · ${esc(scope)} · 仅显示一次<input type="password" readonly autocomplete="off" id="skillToken"></label>
   <div class="skillRow">${btn('copySkill','复制密钥','copy','secret','solid')}${btn('clearSkill','已保存，清除显示','check')}</div>`
  const input=$('#skillToken')
  input.value=credential.key
  dialog.addEventListener('close',()=>{input.value=''},{once:true})
  icons();box.scrollIntoView({block:'nearest'})
 }finally{controls.forEach(b=>b.disabled=false);dialog.oncancel=null}
}
async function copySkill(id,el){
 const input=$(id==='secret'?'#skillToken':'#skillPrompt')
 if(!input?.value)return
 try{await navigator.clipboard.writeText(input.value);el.textContent=id==='secret'?'密钥已复制':'指令已复制'}
 catch{
  if(id==='secret')input.type='text'
  input.focus();input.select()
  toast('已选中，请手动复制')
 }
}


const recoverySecret=!client&&location.hash.match(/^#recover=([0-9a-f]{64})$/)?.[1]
const transferPrefs=['size','line','cleanPaste','cleanExit','dark','boardKey','writerZen']
function nextFields(optional=false){
 return field('newPass','新密码 · 10–128 位'+(optional?'，留空只改账号':''),'','password')+field('againPass','再次输入新密码','','password')
}
function readNext(){
 const next=$('#newPass').value
 if(next!==$('#againPass').value)throw Error('两次输入的新密码不一致')
 return next
}
function resetPage(){
 history.replaceState(null,'','/')
 modal('重置登录密码','<p>'+esc(location.origin)+' · 重置后所有设备与密钥将退出，恢复脚本随即失效。</p>'+nextFields()+btn('confirmReset','重置密码','lock','','primary'),true)
}
function accountPanel(){
 modal('账号与密码',`<div class="accountGrid"><section>
 <h3>登录信息</h3>${field('accountName','登录账号',info.name)}${field('verifyPass','当前密码 · 保存和管理恢复脚本均需验证','','password')}${nextFields(true)}
 <p>修改密码后仅保留当前会话，其他设备、API 密钥和恢复脚本会失效。</p>${btn('saveAccount','保存更改','check','','primary')}</section>
 <section><h3>一次性恢复脚本</h3><p>先填写当前密码。忘记密码时，在电脑运行脚本即可打开本站的重置页面。</p>
 <p>有效期 365 天。持有文件的人可以重置密码，请离线保管。重新生成会让旧文件失效。</p>
 <label>运行环境<select id="scriptType"><option value="cmd">Windows · 双击运行 .cmd</option><option value="py">跨平台 · Python 3</option></select></label>
 ${btn('generateRecovery','验证并下载','download')}${btn('cancelRecovery','撤销脚本','x')}</section></div>`)
}
function movePanel(){
 modal('跨账号数据迁移',`<div class="accountGrid"><section><h3>导出本账号</h3><p>包含作品、资料库、回收站、历史版本、人物回档、写作偏好和本机排版设置。ZIP 未加密，请妥善保管。</p>
 <small>不含密码、密钥、云端连接配置和未同步草稿。解压后最大 128 MiB。</small><p>${btn('transferOut','下载迁移包','download','','primary')}</p></section>
 <section><h3>导入到 ${esc(info.name||'本机')}</h3><p>${esc(base)}</p><p>追加导入，同名作品也会保留。写作偏好及排版设置将使用迁移包中的值。请仅使用自己的可信文件。</p>
 <input type="file" id="moveFile" accept=".zip">${btn('transferIn','检查并导入','upload')}</section></div><p id="moveStatus" role="status"></p>`)
}
async function transferData(out){
 const status=$('#moveStatus'),limit=128*1024*1024
 await savePane();await flush()
 if(dirty||pendingDocs.size||offline)throw Error('请先联网并同步未保存的内容')
 if(out){
  status.textContent='正在读取全部历史…'
  const data=await api('transfer','POST',{action:'export'})
  data.settings=Object.fromEntries(transferPrefs.filter(k=>storage[k]!=null).map(k=>[k,storage[k]]))
  const bytes=fflate.strToU8(JSON.stringify(data))
  if(bytes.length>limit)throw Error('数据超过 128 MiB')
  sendBytes('bai-writer-'+Date.now()+'.zip',fflate.zipSync({'workspace.json':bytes},{level:4}))
  status.textContent='已生成迁移包 · '+data.versions.length+' 条版本记录'
  return
 }
 const file=$('#moveFile').files[0]
 if(!file||file.size>limit+1048576)throw Error('请选择有效的迁移 ZIP 文件')
 let raw,data
 try{
  let seen=false
  const files=fflate.unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:e=>{
   if(seen||e.name!=='workspace.json'||!e.originalSize||e.originalSize>limit)throw Error()
   return seen=true
  }})
  raw=fflate.strFromU8(files['workspace.json']);data=JSON.parse(raw)
  if(data.format!=='bai-writer-1'||!Array.isArray(data.versions))throw Error()
 }catch{throw Error('无法识别迁移包，请使用小白写作导出的 ZIP')}
 const books=new Set(data.versions.filter(([,d])=>d.type==='作品').map(([,d])=>d.id))
 if(!confirm('向当前账号追加 '+books.size+' 部作品（含示例和回收站），共 '+data.versions.length+' 条版本记录，并应用写作设置？重复导入会创建副本。'))return
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),v=>v.toString(16).padStart(2,'0')).join('')
 let n=0
 for(let i=0;i<raw.length;){
  let end=Math.min(i+2500000,raw.length)
  if(end<raw.length&&/[\uD800-\uDBFF]/.test(raw[end-1]))end--
  let part=raw.slice(i,end)
  if(new Blob([JSON.stringify(part)]).size>7900000)part=part.slice(0,1000000)
  status.textContent='上传中 · '+Math.floor(i/raw.length*100)+'%'
  await api('transfer','POST',{action:'chunk',n:n++,part})
  i+=part.length
 }
 const result=await api('transfer','POST',{action:'import',hash})
 for(const k of transferPrefs){
  const value=data.settings?.[k]
  if(typeof value!=='string'||value.length>8192)continue
  if(k==='writerZen'){try{if(!JSON.parse(value))continue}catch{continue}}
  try{storage[k]=value}catch{}
 }
 alert('迁移完成 · '+result.items+' 条资源')
 location.reload()
}
async function manageAccount(a,el){
 if(el.disabled)return
 el.disabled=true
 try{
  if(a==='transferIn'||a==='transferOut')return await transferData(a==='transferOut')
  if(a==='confirmReset'){
   const r=await fetch('/api/reset',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:recoverySecret,next:readNext()})})
   const j=await r.json()
   if(!r.ok)throw Error(j.error)
   modal('密码已重置','<p>请使用新密码登录。</p><a href="/">返回登录</a>',true)
   return
  }
  const password=$('#verifyPass').value
  if(!password)throw Error('请先输入当前密码')
  if(a==='saveAccount'){
   const next=readNext(),name=$('#accountName').value.trim()
   if(!next&&name===info.name)throw Error('请更改账号或输入新密码')
   const result=await api('account','POST',{password,name,next})
   info.name=result.name
   dialog.close();if($('.settingsIdentity b'))$('.settingsIdentity b').textContent=info.name;toast('登录信息已更新')
   return
  }
  const create=a==='generateRecovery'
  const site=new URL(base)
  if(!/^https:\/\/[a-z0-9.-]+(:\d+)?$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(site.origin))throw Error('请检查站点地址')
  const py=$('#scriptType').value==='py'
  const result=await api('account','POST',{password,action:create?'create':'revoke'})
  $('#verifyPass').value=''
  if(create){
   const url=site.origin+'/#recover='+result.secret
   download('bai-writer-recovery.'+(py?'py':'cmd'),py?'import webbrowser\nwebbrowser.open("'+url+'")\n':'@echo off\r\nstart "" "'+url+'"\r\n')
  }
  toast(create?'已生成，请离线保存':'已撤销恢复脚本')
 }finally{el.disabled=false}
}