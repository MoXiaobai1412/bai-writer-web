function localCopy(){
 if(info&&window.writerBackup&&data.size)window.writerBackup(draftKey,[...data.values()]).catch(()=>toast('本地备份失败'))
}
setInterval(localCopy,15*60000)
let offline=false,pendingDocs=new Map(),cacheId,draining
if((location.protocol==='https:'||location.hostname==='127.0.0.1')&&!mobile&&navigator.serviceWorker)navigator.serviceWorker.register('/worker.js').catch(()=>{})
const localDB=new Promise((ok,no)=>{
 const req=indexedDB.open('writer-workspace',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('local')
 req.onsuccess=()=>ok(req.result)
 req.onerror=()=>no(req.error)
})
async function localBox(k,value){
 const db=await localDB
 return new Promise((ok,no)=>{
  const tx=db.transaction('local',value?'readwrite':'readonly'),box=tx.objectStore('local')
  const req=value?box.put(value,k):box.get(k)
  tx.oncomplete=()=>ok(req.result)
  tx.onabort=()=>no(tx.error)
 })
}
async function loadCache(){
 cacheId=base+'|'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)))).join('-')
 const cached=await localBox(cacheId).catch(()=>null)
 let fresh
 try{fresh=await api('items');offline=false}
 catch(e){if(e.status||!cached?.info)throw e;offline=true;fresh=cached.info}
 pendingDocs=new Map(cached?.pending||[])
 const map=new Map(fresh.items.map(x=>[x.id,x]))
 for(const x of pendingDocs.values())map.set(x.id,x)
 fresh.items=[...map.values()]
 await localBox(cacheId,{info:fresh,pending:[...pendingDocs]}).catch(()=>toast('离线存储不可用'))
 return fresh
}
function cacheDocs(){
 return localBox(cacheId,{info:{...info,items:[...data.values()],cursor},pending:[...pendingDocs]}).catch(()=>{if(pendingDocs.size)throw Error('离线存储失败，请保持页面打开并联网')})
}
// Compare user data only. A matching reply to a retry is a successful save.
function docContents(x){
 return JSON.stringify([x.type,x.book||'',x.title,x.text??'',!!x.deleted,x.meta||{}],(_,v)=>
  v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
}
async function digestText(text){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
 return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('')
}
async function uploadDoc(x){
 const payload=docContents(x),prior=[].concat(x._sent||[])
 // The fingerprint follows only descendants of this local edit, even after reload.
 const stamp=await digestText(payload)
 const remember=(previous=[])=>{
  x._sent=[...previous.filter(v=>v!==stamp).slice(-7),stamp]
  if(current?.id===x.id&&dirty&&current.rev===x.rev){
   current._sent=x._sent
   try{storage.setItem(draftKey,JSON.stringify(current))}catch{}
  }
 }
 async function send(rev){
  const {_sent,...doc}=x
  return api('items/'+x.id,'PUT',{...doc,rev})
 }
 remember(prior)
 if(pendingDocs.get(x.id)===x)await cacheDocs()
 try{return await send(x.rev)}
 catch(e){
  if(e.status!==409||!e.current)throw e
  const remote=docContents(e.current)
  if(payload===remote)return e.current
  if(prior.length&&e.current.rev===x.rev+1&&prior.includes(await digestText(remote))){
   x.rev=e.current.rev
   if(dirty&&current?.id===x.id)current.rev=x.rev
   remember()
   if(pendingDocs.get(x.id)===x)await cacheDocs()
   return send(x.rev)
  }
  throw e
 }
}
async function conflictDraft(x){
 const origin=x.meta?.conflictOf||x.id
 const title=('冲突副本 · '+x.title.replace(/^(冲突副本 · )+/,'')).slice(0,300)
 const copy={...x,title,rev:0,deleted:false,meta:{...x.meta,conflictOf:origin}}
 delete copy._sent
 // Replaying the same unresolved change targets the same copy, including after a lost reply.
 const id='conflict-'+await digestText(JSON.stringify([origin,x.rev,docContents(copy)]))
 const match=list().find(y=>y.meta.conflictOf===origin&&docContents(y)===docContents(copy))
 if(match)return match
 const candidate={...copy,id}
 try{return await uploadDoc(candidate)}
 catch(e){
  if(e.status!==409)throw e
  return uploadDoc({...copy,id:crypto.randomUUID()})
 }
}
async function writeCache(x){
 if(draining)await draining
 let y
 if(!pendingDocs.has(x.id)&&!pendingDocs.has(x.book)){
  try{y=await uploadDoc(x);offline=false}
  catch(e){if(e.status||!(e instanceof TypeError))throw e}
 }
 if(!y){
  if(!writable())throw Error('只读账号')
  offline=true
  y={...x,updated:Date.now()}
  pendingDocs.set(x.id,y)
 }
 data.set(y.id,y);await cacheDocs()
 return y
}
async function drainQueue(){
 if(!pendingDocs.size||draining||!writable())return draining
 draining=(async()=>{
 for(const [id,x] of pendingDocs){
  let saved,copy
  try{saved=await uploadDoc(x)}
  catch(e){
   if(e.status!==409||!e.current)throw e
   saved=e.current
   copy=await conflictDraft(x)
   data.set(copy.id,copy);toast('两端都有改动，已另存冲突副本。请到版本与备份中合并')
  }
  data.set(id,saved);pendingDocs.delete(id)
  if(book?.id===id)book=saved
  if(current?.id===id){
   if(!dirty&&!saving)select(copy||saved,false)
   else{
    const next=copy||saved
    current={...current,id:next.id,rev:next.rev}
    delete current._sent
    if(copy){current.title=title.value=copy.title;current.meta={...current.meta,conflictOf:copy.meta.conflictOf}}
    storage.setItem(draftKey,JSON.stringify(current))
   }
  }
  await cacheDocs()
 }
 offline=false;draw()
 })()
 try{await draining}finally{draining=null}
}
window.addEventListener('online',()=>flush().then(drainQueue).catch(error))
let dock,dockId,dragTab
function rememberEditor(){
 if(current&&dock){
  dock.positions[current.id]=[body.selectionStart,body.scrollTop]
  storeDock()
 }
}
function storeDock(){try{storage[dockId]=JSON.stringify(dock)}catch{}}
window.addEventListener('pagehide',rememberEditor)
const chooseDoc=(id,v,arr=docs())=>`<select id="${id}"><option value="">请选择</option>${arr.map(x=>`<option value="${esc(x.id)}" ${x.id===v?'selected':''}>${esc(x.title)}</option>`).join('')}</select>`
function renderDock(){
 const slot=draftKey+':tabs:'+book.id
 const opening=slot!==dockId
 if(opening){dockId=slot;dock=JSON.parse(storage[slot]||'null')||{ids:[],pins:[],positions:{}}}
 dock.ids=dock.ids.filter(id=>data.get(id)&&!data.get(id).deleted)
 if(opening||!$('main').classList.contains('inPlot'))dock.noDoc=false
 if(!dock.noDoc&&!dock.ids.includes(current.id))dock.ids.push(current.id)
 dock.ids.sort((a,b)=>Number(dock.pins.includes(b))-Number(dock.pins.includes(a)))
 if(opening&&dock.positions[current.id]){const [pos,y]=dock.positions[current.id];body.setSelectionRange(pos,pos);body.scrollTop=y}
 const root=$('#tabsDock'),hits=linkedTabs()
 if(dock.suppress){
  for(const id of dock.suppress)if(hits.has(id))hideLinked(id)
  delete dock.suppress
 }
 const fresh=prefs().autoLinkOpen===false?[]:[...hits.keys()].filter(id=>!dock.dismissed?.includes(id))
 dock.linked=prefs().autoLinkClose===false?[...new Set([...(dock.linked||[]),...fresh])]:fresh
 dock.linked=dock.linked.filter(id=>data.get(id)?.book===book.id&&!data.get(id).deleted&&!dock.ids.includes(id))
 const linked=dock.linked
 const tabs=[...dock.ids,...linked]
 root.innerHTML=`<button id="storyTab" ${dock.hideStory?'hidden':''} data-a="plotHub" title="剧情管理">${icon('network')}剧情</button><div class="tabLane">${tabs.map(id=>`<div draggable="${dock.ids.includes(id)}" data-tab="${esc(id)}" title="${esc(data.get(id)?.title)}" class="${hits.has(id)?'linkedTab':''} ${id===current.id?'front':''}">${btn('switchDoc',data.get(id)?.title||current.title,dock.pins.includes(id)?'pin':hits.has(id)?'link':'',id)}${btn('closeDoc','','x',id)}</div>`).join('')}</div><button data-a="tabSettings" title="标签设置" aria-label="标签设置">${icon('settings-2')}</button><button data-a="board" aria-label="关联标签与打开文稿">${icon('list-filter')}</button><button title="标签与分屏" data-a="splitPick">${icon('columns-2')}</button><button title="批注与书签 · Ctrl+Alt+M" data-a="notesList" aria-label="批注与书签">${icon('message-square')}</button><button title="版本与备份" data-a="vault">${icon('git-branch')}</button>`
 paintAtlasTabs()
 boardLabel()
 const lane=root.querySelector('.tabLane'),front=lane.querySelector('.front')
 requestAnimationFrame(()=>{
  if(!front?.isConnected||!lane.clientWidth)return
  const a=front.getBoundingClientRect(),b=lane.getBoundingClientRect()
  if(a.right>b.right||a.left<b.left)lane.scrollLeft+=a.left-b.left-Math.max(0,(b.width-a.width)/2)
 })
 for(const el of root.querySelectorAll('[data-tab]')){
  if(!dock.ids.includes(el.dataset.tab))continue
  el.ondragstart=()=>dragTab=el.dataset.tab
  el.ondragover=e=>e.preventDefault()
  el.ondrop=e=>{e.preventDefault();if(!dragTab||dragTab===el.dataset.tab)return;dock.ids=dock.ids.filter(i=>i!==dragTab);dock.ids.splice(dock.ids.indexOf(el.dataset.tab),0,dragTab);dragTab=null;renderDock();icons()}
 }
 const pair=data.get(dock.pair),section=$('article section')
 if(!$('#panes')){
  section.insertAdjacentHTML('beforebegin','<div id="panes"></div>')
  $('#panes').append(section)
 }
 const panes=$('#panes')
 panes.className=dock.axis||''
 const show=pair&&pair.book===book.id&&!pair.deleted&&pair.id!==current.id
 if(!show||$('#aux')?.dataset.doc!==pair?.id||(!$('#aux.modified')&&$('#aux')?.source?.rev!==pair.rev)){
  $('#aux')?.remove();$('#gutter')?.remove()
  if(show){
   panes.insertAdjacentHTML('beforeend',`<div id="gutter"></div><div id="aux" data-doc="${esc(pair.id)}"><div>${btn('swapPane',pair.title,'arrow-left-right',pair.id)}${btn('unsplit','','x')}</div><textarea aria-label="分屏文稿" ${writable()?'':'readonly'}></textarea>${btn('savePane','保存分屏','check')}</div>`)
   const box=$('#aux textarea')
   box.value=pair.text
   box.oninput=()=>{storage[dockId+':aux:'+pair.id]=JSON.stringify({value:box.value,rev:pair.rev});$('#aux').classList.add('modified')}
   const cached=storage[dockId+':aux:'+pair.id]
   const saved=cached&&JSON.parse(cached)
   if(saved){box.value=saved.value;$('#aux').classList.add('modified')}
   $('#aux').source=saved?{...pair,rev:saved.rev}:pair
   $('#gutter').onpointerdown=e=>{
    const h=panes.className==='stack',r=panes.getBoundingClientRect()
    const move=e=>{dock.size=Math.max(25,Math.min(75,100*(h?(e.clientY-r.y)/r.height:(e.clientX-r.x)/r.width)));panes.style.setProperty('--split',dock.size+'%');align()}
    document.addEventListener('pointermove',move)
    document.addEventListener('pointerup',()=>{document.removeEventListener('pointermove',move);storeDock()},{once:true})
   }
  }
 }
 renderExtraPanes(panes)
 panes.style.setProperty('--split',(dock.size||45)+'%')
 storeDock()
}
let paneSaving
async function savePane(){
 while(paneSaving)await paneSaving
 if(!$('#aux.modified,.extraPane.modified'))return
 paneSaving=savePaneOnce()
 try{await paneSaving}finally{paneSaving=null}
 if($('#aux.modified,.extraPane.modified'))return savePane()
}
async function savePaneOnce(){
 const aux=$('#aux.modified,.extraPane.modified')
 if(!aux)return
 const box=aux.querySelector('textarea'),x=aux.source
 if(x.type==='章节')box.value=paragraphText(box.value)
 try{aux.source=await put({...x,text:box.value})}
 catch(e){
  if(e.status!==409)throw e
  data.set(x.id,e.current)
  const copy=await conflictDraft({...x,text:box.value})
  data.set(copy.id,copy);await cacheDocs()
  if(aux.id==='aux')dock.pair=copy.id;else dock.extra[+aux.dataset.slot]=copy.id;storeDock();aux.source=copy;toast('分屏有冲突，已保留副本')
 }
 if(box.value===aux.source.text){delete storage[dockId+':aux:'+x.id];aux.classList.remove('modified')}
}
async function switchDoc(id){
 if(!keepMount(data.get(id))&&!closeRef())return
 $('#desk')?.remove()
 finishProse()
 const pos=dock?.positions[id]
 await savePane();await flush();dialog.close();select(data.get(id),true,true)
 if(pos&&current.type!=='章节'){body.setSelectionRange(pos[0],pos[0]);body.scrollTop=pos[1]}
}
document.addEventListener('keydown',e=>{
 if(e.ctrlKey&&e.key==='Tab'&&!dialog.open&&dock&&shelfPage.hidden&&pages.hidden){
  e.preventDefault();const a=dock.ids;switchDoc(a[(a.indexOf(current.id)+(e.shiftKey?-1:1)+a.length)%a.length]).catch(error)
 }
})
Object.assign(deskActions,{
 switchDoc,savePane,
 async swapPane(id){await savePane();dock.pair=current.id;return switchDoc(id)},
 async unsplit(){await savePane();dock.pair=null;dock.extra=[];dock.axis='';dialog.close();draw()},
 async closeDoc(id){
  dock.linked=dock.linked?.filter(k=>k!==id)
  if(dock.pins.includes(id))return toast('请先取消固定')
  if(deskMatches(tabSource()).has(id))hideLinked(id)
  if(!dock.ids.includes(id)){renderDock();icons();return}
  if(dock.chapter===id){dock.chapter=null;$('#desk')?.remove()}
  if(dock.ids.length===1){await savePane();await flush();return library()}
  dock.ids=dock.ids.filter(i=>i!==id)
  if(current.id===id)return switchDoc(dock.ids.includes(dock.chapter)?dock.chapter:dock.ids.at(-1))
  draw()
 },
 splitPick:()=>pickLayout(),
 pinDoc(){const id=current.id;dock.pins=dock.pins.includes(id)?dock.pins.filter(i=>i!==id):[...dock.pins,id];dialog.close();draw()},
 split:axis=>useLayout(axis)
})

const prefs=()=>data.get(prefsId)?.meta||{}

// Keep the textarea, link overlay, clipboard and saved prose on the same offsets.
function autoIndent(){return current?.type==='章节'&&prefs().paragraphIndent!==false}
function paragraphText(text,atStart=true){
 if(prefs().paragraphIndent===false)return text
 return text.replace(/^[ \t\u00a0　]*(?=\S)/gm,(s,i)=>i||atStart?'　　':s)
}
function indentLines(source,at,blank){
 const changes=[]
 const text=source.replace(/^[ \t\u00a0　]*/gm,(space,start)=>{
  if(space==='　　')return space
  const next=source[start+space.length]
  if((!next||next==='\n')&&!(blank&&start+space.length===at))return space
  changes.push({start,end:start+space.length})
  return '　　'
 })
 if(!changes.length)return
 function map(pos,edge=false){
  let delta=0
  for(const {start,end} of changes){
   if(pos<start||edge&&pos===start)break
   if(pos<=end)return start+delta+2
   delta+=2-(end-start)
  }
  return pos+delta
 }
 return {text,map}
}
function applyParagraphIndent(blank=false){
 const source=body.value,start=body.selectionStart,end=body.selectionEnd
 const formatted=indentLines(source,start,blank)
 if(!formatted)return
 const {map,text}=formatted,scroll=body.scrollTop,dir=body.selectionDirection
 if(marks().length){
  const updated=marks().map(m=>{
   const pos=map(m.pos)
   if(!m.quote||m.detached||!source.startsWith(m.quote,m.pos))return {...m,pos}
   return {...m,pos,quote:text.slice(pos,map(m.pos+m.quote.length,true))}
  })
  current={...current,meta:{...current.meta,marks:updated}}
 }
 body.value=text
 body.setSelectionRange(map(start),map(end,start!==end),dir)
 body.scrollTop=scroll
}
body.addEventListener('compositionend',()=>{
 const id=current?.id
 queueMicrotask(()=>{
  if(current?.id===id&&autoIndent()&&writable()&&indentLines(body.value,body.selectionStart,false))edit({inputType:'indentComposition'})
 })
})

const template='ss=【思考中...】\\n|\\n【思考结束】'
const checkBox=(id,label,on)=>`<label class="check"><input id="${id}" type="checkbox" ${on?'checked':''}>${label}</label>`
body.addEventListener('beforeinput',e=>{
 if(!writable()||current.type!=='章节'||e.isComposing||!e.cancelable)return
 const p=prefs(),pos=body.selectionStart,prior=body.value.slice(0,pos)
 let t,a=pos,caret
 if(autoIndent()){
  const enter=e.inputType==='insertLineBreak'||e.inputType==='insertParagraph'
  if(enter)t='\n'
  if(e.inputType==='deleteContentBackward'&&pos===body.selectionEnd&&prior.endsWith('\n　　')){
   e.preventDefault();body.setRangeText('',pos-3,pos,'end');edit(e);return
  }
  if(e.inputType==='deleteContentForward'&&pos===body.selectionEnd&&body.value.startsWith('\n　　',pos)){
   e.preventDefault();body.setRangeText('',pos,pos+3,'end');edit(e);return
  }
 }
 if(e.inputType==='insertText'&&e.data){
  const pair={'“':'”','‘':'’','（':'）','《':'》','【':'】','(' :')','[':']','"':'”'}
  if(p.pairs&&Object.values(pair).includes(e.data)&&body.value[pos]===e.data){e.preventDefault();body.setSelectionRange(pos+1,pos+1);return}
  if(p.pairs&&pair[e.data]){t=(e.data==='"'?'“':e.data)+selected()+pair[e.data];caret=t.length-1}
  if(p.shortcuts&&e.data===' '){
   for(const line of (p.snippets??template).split('\n')){
    const i=line.indexOf('=')
    if(i>0&&prior.endsWith(line.slice(0,i))){a-=i;t=line.slice(i+1).replaceAll('\\n','\n');caret=t.indexOf('|');t=t.replace('|','');break}
   }
  }
 }
 if(t){e.preventDefault();body.setRangeText(t,a,body.selectionEnd,'end');if(caret>=0)body.setSelectionRange(a+caret,a+caret);edit(e)}
})
function marks(){return current.meta.marks||[]}
function issues(){
 const t=body.value,found=[...t.matchAll(/([\u4e00-\u9fa5]{2,8})\1|([^。！？\n]{3,90}[。！？])\2/g)].map(m=>m[0])
 for(const word of (prefs().banned||'').split(/[,，\n]/).filter(Boolean))if(t.includes(word))found.push(word)
 const lines=t.split('\n')
 for(let i=1;i<lines.length;i++)if(lines[i].trim().startsWith('“')&&lines[i-1].trim().startsWith('“'))found.push(lines[i])
 return [...new Set(found)].slice(0,60)
}
async function metaChange(p){
 await flush()
 current=await put({...current,meta:{...current.meta,...p}})
 if(current.id===book.id)book=current
 draw()
}
Object.assign(deskActions,{
 writingPrefs(){
  const p=prefs()
  modal('码字与快捷输入',checkBox('pairs','引号、括号和书名号配对',p.pairs)+checkBox('indentNew','正文首行自动缩进两字（含粘贴）',p.paragraphIndent!==false)+checkBox('shortcuts','缩写后按空格展开',p.shortcuts)+flowText('snippets','每行一条，\\n 换行，| 定位光标','',p.snippets??template,4)+flowText('banned','敏感词与禁用词，每行一个','',p.banned,3)+btn('prefsSave','保存设置','check','','primary')+btn('inspectText','检查重复、连续对白和禁用词','scan-text')+btn('normalize','规范中文标点','type'))
 },
 async prefsSave(){await setAppearance({pairs:$('#pairs').checked,paragraphIndent:$('#indentNew').checked,shortcuts:$('#shortcuts').checked,snippets:$('#snippets').value,banned:$('#banned').value});dialog.close();highlight()},
 normalize(){body.value=cleanProse(body.value).replace(/([\u3400-\u9fff])([,!?;:])/g,(_,c,p)=>c+'，！？；：'[',!?;:'.indexOf(p)]).replace(/\.{3,}/g,'……');edit();dialog.close()},
 inspectText(){modal('重复、连续对白和禁用词',issues().map(t=>btn('locateText',t,'search',t,'row')).join('')||'未发现匹配项')},
 locateText(t){const i=body.value.indexOf(t);if(i<0)throw Error('原句已变化');dialog.close();if($('#settingsPage'))routeShelf(false);body.focus();body.setSelectionRange(i,i+t.length)},
 allMarks(){
  const rows=docs().flatMap(d=>(d.meta.marks||[]).map((m,i)=>({d,i,m})))
  modal('全书批注与书签',rows.map(({m,d,i})=>'<div class="proposal"><small>'+esc(d.title)+' · '+(m.done?'已解决':'待处理')+'</small>'+btn('jumpMark',m.note,m.star?'star':'bookmark',d.id+':'+i,'row')+'<p>'+esc(m.quote.slice(0,90))+'</p></div>').join('')||'<p>还没有记录</p>')
 },
 async jumpMark(value){const [id,i]=value.split(':');await switchDoc(id);deskActions.findMark(i)},

})
const archive=(action,extra={})=>api('archive','POST',{action,book:book.id,...extra})
let batch,restorePlan,versions,comparison
async function refreshAll(){
 const j=await api('items')
 data=new Map(j.items.map(x=>[x.id,x]));cursor=j.cursor;await cacheDocs()
 dialog.close();select(data.get(current.id)?.deleted?data.get(book.id):data.get(current.id))
}
function historyDiff(){
 const x=versions[+$('#diffVersion').value],old=current.text
 comparison=x
 const parts=Diff.diffChars(old,x.text,{timeout:300})||[{removed:true,value:old},{added:true,value:x.text}]
 $('#diffView').innerHTML=parts.map(p=>p.added?'<ins>'+esc(p.value)+'</ins>':p.removed?'<del>'+esc(p.value)+'</del>':esc(p.value)).join('')
 $('#mergeText').value=x.text
}
Object.assign(deskActions,{
 batchText(){
  modal('全书查找替换',field('needle','查找',selected())+field('replacement','替换为')+checkBox('regexOn','正则表达式',false)+checkBox('refsOn','包含资料库',false)+field('range','章节范围（如 2-8，留空全部）')+btn('batchPreview','预览修改','search','','primary')+'<div id="changes"></div>')
 },
 async batchPreview(){
  await flush()
  const q=$('#needle').value
  if(!q)return
  const range=$('#range').value.trim()
  if(range&&!/^\d+-\d+$/.test(range))throw Error('请使用 起章-终章')
  const [lo,hi]=range?range.split('-').map(Number):[1,Infinity],cs=chapters()
  const re=$('#regexOn').checked?new RegExp(q,'gu'):q
  batch=[]
  for(const d of docs()){
   const n=cs.indexOf(d)+1
   if(n?n<lo||n>hi:d.type==='章节'||!$('#refsOn').checked)continue
   const text=d.text.replaceAll(re,$('#replacement').value)
   if(d.text!==text)batch.push({id:d.id,text,rev:d.rev})
  }
  $('#changes').innerHTML=batch.map((e,i)=>`<details><summary><input type="checkbox" name="applyBatch" checked value="${i}">${esc(data.get(e.id).title)}</summary><pre>${esc(e.text)}</pre></details>`).join('')+(batch.length?btn('runBatch','应用勾选项','check','','primary'):'没有变化');icons()
 },
 async runBatch(){
  if(pendingDocs.size)throw Error('请先联网同步')
  const edits=[...dialog.querySelectorAll('[name=applyBatch]:checked')].map(el=>batch[+el.value])
  const {previous}=await archive('batch',{edits})
  await refreshAll()
  modal('替换完成',btn('snapPreview','撤销整批修改','undo',previous)+btn('close','完成','check'))
 },
 openLocal(){return window.writerBackup(null)},
 async vault(){
  const origin=$('#settingsPage')
  if(!book)throw Error('请先打开作品')
  await savePane();await flush()
  if(pendingDocs.size)throw Error('请先联网同步')
  const a=await archive('list')
  if(origin&&!origin.isConnected)return
  modal('版本与备份',`<div class="workshop"><h3>${esc(current.title)}</h3><div class="flowLinks">${btn('compare','逐字对比','columns-2')+btn('branch','另开分支','git-branch')+btn('batchText','全书替换','replace')}</div>
  ${docs().filter(x=>x.meta.parent===current.id||x.meta.conflictOf===current.id).map(x=>btn('compare','合并 · '+x.title,'git-merge',x.id,'row')).join('')}
  ${current.meta.parent||current.meta.conflictOf?btn('mergeBack','合入原稿','git-merge'):''}
  <h3>全书快照</h3>${field('snapshotLabel','命名当前版本')}${btn('snap','创建快照','camera','','solid')}
  ${a.marks.map(x=>btn('snapPreview',x.label+' · '+new Date(x.stamp).toLocaleString(),'history',x.id,'row')).join('')}
  ${field('restoreDate','按日期回看','','datetime-local')}${btn('snapPreview','预览指定时间','calendar')}
  <h3>安全备份</h3><small>服务器每天备份，保留最近 30 份。第三方云备份已开启 ${a.targets?.filter(x=>x.enabled).length||0} 项。</small>
  <div class="flowLinks">${(window.writerBackup?btn('openLocal','本地备份目录','folder-open'):'')+btn('backup','立即备份','cloud')+btn('json','下载本地副本','download')+btn('cloudHome','第三方云备份','cloud')}</div>
  ${a.files.map(f=>'<div class="flowLinks">'+btn('verify',f+' · 校验','shield-check',f)+btn('snapPreview','预览恢复','history','file'+f)+'</div>').join('')}<p id="backupState"></p></div>`)
 },
 async snap(){await archive('mark',{label:$('#snapshotLabel').value});await deskActions.vault()},
 async snapPreview(id){
  const args=String(id).startsWith('file')?{file:id.slice(4)}:id?{id:+id}:{time:new Date($('#restoreDate').value).getTime()}
  const r=await archive('preview',args)
  restorePlan={...args,version:r.version,digest:r.digest}
  modal('全书恢复预览','<p>恢复全部章节与资料，之后新增的内容移入回收站。系统将先保存当前快照。</p>'+btn('restoreAll','确认恢复','history','','primary')+r.items.filter(x=>!x.deleted).map(x=>`<details><summary>${esc(x.title)}</summary><pre>${esc(x.text)}</pre></details>`).join(''))
 },
 async restoreAll(){await archive('restore',restorePlan);await refreshAll()},
 branch(){modal('创建独立分支',field('branchName','分支标题',current.title+' · 备选')+btn('branchSave','创建并编辑','git-branch','','primary'))},
 async branchSave(){const x=await put({...current,rev:0,id:crypto.randomUUID(),title:$('#branchName').value,meta:{...current.meta,parent:current.id}});dialog.close();select(x)},
 async mergeBack(){const id=current.id,origin=data.get(current.meta.parent||current.meta.conflictOf);if(!origin||origin.deleted)throw Error('请先恢复原稿');select(origin);await deskActions.compare(id)},
 async compare(id){
  versions=id?[data.get(id)]:await api('items/'+current.id+'/history')
  modal('版本对比与合并',`<div class="workshop"><select id="diffVersion">${versions.map((x,i)=>`<option value="${i}" ${!id&&i===1?'selected':''}>${esc(x.title)} · v${x.rev} · ${new Date(x.updated).toLocaleString()}</option>`).join('')}</select><p>红色为当前稿独有，绿色为所选稿独有。</p><pre id="diffView"></pre><label>选取要合入的段落<textarea id="mergeText" rows="7"></textarea></label>${flowText('merged','合并结果 · 可先选中要替换的内容','',current.text,8)}<div class="flowLinks">${btn('mergePiece','合入选段','arrow-down')+btn('mergeSave','保存合并结果','check','','solid')}</div></div>`)
  $('#diffVersion').onchange=historyDiff;historyDiff()
 },
 mergePiece(){const t=$('#mergeText'),m=$('#merged');m.setRangeText(t.value.slice(t.selectionStart,t.selectionEnd)||t.value,m.selectionStart,m.selectionEnd,'end')},
 async mergeSave(){const x=await put({...current,text:$('#merged').value});dialog.close();select(x)},
 async backup(){localCopy();const r=await archive('backup');await deskActions.vault();$('#backupState').textContent=backupMessage(r)},
 async verify(date){const r=await archive('verify',{date});$('#backupState').textContent=date+' 校验通过 · '+r.total+' 项'},

})

const plotKinds=['时间线','人物关系','伏笔','人物状态']
let historyOnly=false,realOrder=false,faction='',plotKind=0,plotLine='',plotAt='',plotPerson='',showSecret=true
const records=()=>book.meta.plot||[]
function applicable(row,ch){
 const cs=chapters()
 return !ch||!row.chapter||cs.findIndex(x=>x.id===row.chapter)<=cs.indexOf(ch)
}
function stateSummary(x,ch){
 if(!book)return ''
 const rows=records().filter(r=>r.kind===3&&(!r.auto||data.get(r.chapter)?.text.includes(r.quote))&&r.person===x.id&&applicable(r,ch))
 const latest=new Map()
 for(const r of rows.sort((a,b)=>chapters().indexOf(data.get(a.chapter))-chapters().indexOf(data.get(b.chapter))))latest.set(r.title,r.text)
 return [...latest].map(([k,v])=>`<div class="stateLine"><b>${esc(k)}</b>　${esc(v)}</div>`).join('')
}
function plotView(){
 if(atlasKind!==-1&&plotKind!==atlasKind)leaveAtlas()
 const atlas=atlasKind!==-1
 paintAtlasTabs()
 const cs=chapters(),people=docs().filter(x=>x.type==='人物'),rows=records(),ch=data.get(plotAt)
 const names=[...new Set(rows.filter(x=>!x.kind).map(x=>x.line).filter(Boolean))]
 const match=rows.filter(r=>(!ch||!r.outline||!!r.chapter||r.stage==='前史')&&(plotKind!==0||!historyOnly||r.stage==='前史')&&(plotKind!==1||!faction||r.faction===faction)&&r.kind===plotKind&&applicable(r,ch)&&(!plotKind?!plotLine||r.line===plotLine:(!plotPerson||[r.person,r.other].includes(plotPerson))&&(showSecret||!r.secret)))
 const order=id=>cs.findIndex(c=>c.id===id)
 match.sort((a,b)=>plotKind?(book.meta.manualPlot?.includes(plotKind)?0:order(a.chapter)-order(b.chapter)):realOrder?(a.real||'').localeCompare(b.real||''):a.order-b.order)
 const label=id=>esc(data.get(id)?.title||'')
 pages.innerHTML=`<div class="pageWrap plotPage"><header><div><small>${esc(book.title)}</small><h1>${atlas?plotKinds[plotKind]:'剧情管理'}</h1></div><div class="grow"></div>${btn('write','返回正文','pen-line')}${btn('specialBrowse','批量管理','list-checks')}${btn('plotForm','新增','plus','','solid')}</header>
 ${atlas?'':chronBar()}<div class="atlasLinks">${[0,1].filter(k=>k!==atlasKind).map(k=>btn('atlasOpen',k?'人物关系图':'可视化时间线',k?'network':'route',k)).join('')}${atlas?btn('plotHub','剧情管理','list'):''}</div><div class="plotNav">${plotKinds.map((t,i)=>btn('plotKind',t,['route','network','scan-search','user-round'][i],i,i===plotKind?'active':'')).join('')}</div>
 <div class="plotFilters"><label>截至章节${chooseDoc('plotChapter',plotAt,cs)}</label>
 ${!plotKind?`<label>世界线<select id="lineFilter"><option value="">全部世界线</option>${options(names,plotLine)}</select></label>`:`<label>关联人物${chooseDoc('plotWho',plotPerson,people)}</label>`}
 ${plotKind===0?checkBox('onlyPast','仅前史',historyOnly)+checkBox('byReal','按写作日期',realOrder):''}
 ${plotKind===1?'<label>阵营 / 组织<select id="faction"><option value="">全部</option>'+options([...new Set(rows.map(x=>x.faction).filter(Boolean))],faction)+'</select></label>'+checkBox('includeSecret','显示隐藏关系',showSecret):''}</div>
 ${atlas?atlasBody(match):plotKind===1?'<div id="graph"></div>':''}
 <div class="plotRows" ${atlas?'hidden':''}>${(atlas?[]:match).map(r=>{
 const late=r.kind===2&&r.status!=='已回收'&&r.end&&order(r.end)<(plotAt?order(plotAt):cs.length-1)
 return `<div class="plotCard" data-plot-id="${esc(r.id)}"><div class="plotCaption"><small>${esc([r.stage,r.line,r.date,r.real?'写于 '+r.real:'',r.secret?'隐藏关系':'',late?'已超期':r.status].filter(Boolean).join(' · '))}</small>${btn('plotForm','编辑','pen-line',r.id)}</div>
 <h3>${label(r.person)} ${r.kind===1?(r.both?'↔':'→')+label(r.other)+' · ':''}${esc(r.title)}</h3><p>${esc(r.text)}</p>${chronEvidence(r)}
 <div class="flowLinks">${[r.chapter,r.end,r.person,r.other,r.link].filter(id=>data.get(id)).map(id=>btn('switchDoc',(id===r.end?'预计回收 · ':'')+data.get(id).title,'link',id)).join('')}</div></div>`
 }).join('')||'<p>暂无记录，点右上角新增。人物可在资料库中建立。</p>'}</div></div>`
 $('#plotChapter').onchange=e=>{plotAt=e.target.value;plotView()}
 if($('#plotWho'))$('#plotWho').onchange=e=>{plotPerson=e.target.value;plotView()}
 if($('#lineFilter'))$('#lineFilter').onchange=e=>{plotLine=e.target.value;plotView()}
 if($('#faction'))$('#faction').onchange=e=>{faction=e.target.value;plotView()}
 if($('#includeSecret'))$('#includeSecret').onchange=e=>{showSecret=e.target.checked;plotView()}
 if($('#onlyPast'))$('#onlyPast').onchange=e=>{historyOnly=e.target.checked;plotView()}
 if($('#byReal'))$('#byReal').onchange=e=>{realOrder=e.target.checked;plotView()}
 if(!atlas)bindManagedCards()
 if(plotKind===1&&match.length)drawRelations(match)
 if(atlas)rememberAtlas()
 icons()
}

function drawRelations(rows){
 const host=$('#graph'),ids=[...new Set(rows.flatMap(r=>[r.person,r.other]))]
 const key=dockId+':graph',saved=JSON.parse(storage[key]||'{}')
 const compact=host.clientWidth<560,n=ids.length
 const w=Math.max(compact?360:680,Math.min(940,host.clientWidth-40),n*74)
 const h=Math.max(compact&&n>2?410:300,n*49)
 const boxes=[],nodes=new Map(),groups=new Map()
 const measure=document.createElement('canvas').getContext('2d')
 const overlaps=(a,b)=>Math.abs(a.x-b.x)<(a.w+b.w)/2+9&&Math.abs(a.y-b.y)<(a.h+b.h)/2+8
 function box(title,node){
  const font=node?15:13,limit=node?155:148,lines=[]
  measure.font='500 '+font+'px "Microsoft Yahei",sans-serif'
  let line=''
  for(const c of Array.from(title)){
   if(line&&measure.measureText(line+c).width>limit){lines.push(line);line=''}
   line+=c
  }
  lines.push(line)
  return {title,lines,w:Math.max(node?88:52,Math.ceil(Math.max(...lines.map(t=>measure.measureText(t).width)))+(node?28:20)),h:lines.length*20+(node?20:10)}
 }
 function place(b,x,y){
  const clamp=(v,s,total)=>Math.max(s/2+8,Math.min(total-s/2-8,v))
  function accept(cx,cy){
   b.x=clamp(cx,b.w,w);b.y=clamp(cy,b.h,h)
   if(boxes.some(o=>overlaps(b,o)))return false
   boxes.push(b);return true
  }
  if(accept(x,y))return
  for(let radius=20;radius<Math.max(w,h);radius+=20){
   for(let i=0;i<16;i++){
    const angle=i*Math.PI/8
    if(accept(x+radius*Math.sin(angle),y+radius*Math.cos(angle)))return
   }
  }
  b.x=clamp(x,b.w,w)
  b.y=Math.max(...boxes.map(o=>o.y+o.h/2))+b.h/2+14
  boxes.push(b)
 }
 ids.forEach((id,i)=>{
  const angle=2*Math.PI*i/n
  const b=box(data.get(id)?.title||'已移除人物',true)
  const p=saved[id]
  const x=p?w*p[0]/640:w/2+(w/2-88)*Math.cos(angle)
  const y=p?h*p[1]/360:h/2+(h/2-44)*Math.sin(angle)
  place(b,x,y);nodes.set(id,b)
 })
 for(const r of rows){
  const pair=JSON.stringify([r.person,r.other].sort())
  if(!groups.has(pair))groups.set(pair,[])
  groups.get(pair).push(r)
 }
 const links=[]
 for(const group of groups.values()){
  const a=nodes.get(group[0].person),b=nodes.get(group[0].other)
  const labels=group.map(r=>box(r.title,false))
  const height=labels.reduce((s,t)=>s+t.h+14,0)-14
  let y=(a.y+b.y-height)/2
  for(const [i,t] of labels.entries()){
   const r=group[i]
   const vertical=Math.abs(a.y-b.y)>1.25*Math.abs(a.x-b.x)
   const x=(a.x+b.x)/2
   place(t,vertical?x+(i-(group.length-1)/2)*(Math.max(...labels.map(l=>l.w))+16):x,vertical?(a.y+b.y)/2:y+t.h/2)
   y+=t.h+14
   links.push({a:nodes.get(r.person),b:nodes.get(r.other),t,r})
  }
 }
 function boundary(a,t){
  const dx=t.x-a.x,dy=t.y-a.y
  const s=Math.min((a.w/2+4)/Math.abs(dx),(a.h/2+4)/Math.abs(dy))
  return [a.x+s*dx,a.y+s*dy]
 }
 const path=({a,b,t,r})=>{
  const p=boundary(a,t),q=boundary(b,t)
  const d=`M${p} L${t.x} ${t.y} L${q}`
  return `<path d="${d}" marker-end="url(#arr)" ${r.both?'marker-start="url(#arr)"':''} fill="none" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="${r.secret?'5 5':'none'}"/>`
 }
 function badge(b,node,id){
  return `<g class="${node?'graphNode':'graphLabel'}" data-a="${node?'switchDoc':'plotForm'}" data-id="${esc(id)}" transform="translate(${b.x},${b.y})"><title>${esc(b.title)}</title>
   <rect x="${-b.w/2}" y="${-b.h/2}" width="${b.w}" height="${b.h}" rx="${node?13:9}" fill="${node?'var(--tint)':'var(--paper)'}" stroke="${node?'none':'var(--line)'}" stroke-width="1"/>
   <text style="font-size:${node?15:13}px;font-weight:500">${b.lines.map((v,i)=>`<tspan x="0" y="${(i-(b.lines.length-1)/2)*20+(node?5:4.5)}">${esc(v)}</tspan>`).join('')}</text></g>`
 }
 const height=Math.max(h,...boxes.map(b=>b.y+b.h/2+10))
 host.innerHTML=`<svg viewBox="0 0 ${w} ${height}" style="width:${w}px;min-width:${w*.81}px;max-width:100%;max-height:none;display:block;margin:auto"><defs><marker id="arr" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto-start-reverse"><path d="M0 0 L7 3 L0 6" fill="var(--accent)"/></marker></defs>
 ${links.map(path).join('')}${links.map(l=>badge(l.t,false,l.r.id)).join('')}${ids.map(id=>badge(nodes.get(id),true,id)).join('')}</svg>`
 const svg=host.querySelector('svg')
 if(atlasKind===1)scaleAtlas()
 for(const g of svg.querySelectorAll('.graphNode'))g.onpointerdown=e=>{
  const start=e.clientX,y=e.clientY
  let xy
  g.setPointerCapture(e.pointerId)
  g.onpointermove=t=>{
   if(Math.hypot(t.clientX-start,t.clientY-y)<5)return
   const pt=new DOMPoint(t.clientX,t.clientY).matrixTransform(svg.getScreenCTM().inverse())
   xy=[Math.min(w,Math.max(0,pt.x)),Math.min(h,Math.max(0,pt.y))]
   g.setAttribute('transform','translate('+xy+')')
  }
  g.onpointercancel=()=>drawRelations(rows)
  g.onpointerup=()=>{
   g.onpointermove=null
   if(!xy)return
   saved[g.dataset.id]=[640*xy[0]/w,360*xy[1]/h];storage[key]=JSON.stringify(saved)
   g.removeAttribute('data-a');drawRelations(rows)
  }
 }
}

async function plotCommit(arr){
 book=await put({...book,meta:{...book.meta,plot:arr}})
 if(current.id===book.id)current=book
 dialog.close();if(!pages.hidden)plotView();else toast('剧情记录已保存')
}
Object.assign(deskActions,{
 async plotHub(){
  if(!book)throw Error('请先打开作品')
  finishProse();await savePane();await flush();dialog.close();routeShelf(false,false)
  if(dock.hideStory){dock.hideStory=false;$('#storyTab').hidden=false;storeDock()}
  $('main').classList.add('inPlot');$('article').append(pages)
  pages.hidden=false;pages.scrollTop=0
  document.body.classList.remove('showleft','showright')
  $('#desk')?.remove();history.replaceState(null,'','#write')
  faction=plotAt=plotLine=plotPerson='';plotView()
 },
 plotKind(id){leaveAtlas();plotKind=+id;plotPerson='';plotView()},
 async foreshadow(){await flush();plotKind=2;deskActions.plotForm('')},
 plotForm(id){
  const r=records().find(x=>x.id===id)||{chapter:plotAt||current.id,person:plotPerson,line:plotLine||'主线',text:pages.hidden?selected():''}
  const k=plotKind,people=docs().filter(x=>x.type==='人物')
  modal(plotKinds[k],field('pTitle',['事件','关系名称','伏笔名称','属性名'][k],r.title)+
   (k===0?(r.outline?'<label>进度<select id="pStage">'+options(['前史','已写','规划','待定'],r.stage)+'</select></label>':'')+field('pLine','世界线',r.line)+field('pDate','纪元与时间',r.date)+field('pReal','现实写作日期',r.real||new Date().toISOString().slice(0,10),'date')+field('pOrder','时间排序值',r.order||0,'number'):'')+
   `<label>关联章节${chooseDoc('pChapter',r.chapter,chapters())}</label><label>人物${chooseDoc('pPerson',r.person,people)}</label>`+
   (k===1?`<label>另一人物${chooseDoc('pOther',r.other,people)}</label>${field('pFaction','阵营 / 组织',r.faction)+checkBox('both','双向关系',r.both)}${checkBox('secret','隐藏关系',r.secret)}`:'')+
   (k===2?`<label>预计回收${chooseDoc('pEnd',r.end,chapters())}</label><select id="pStatus">${options(['已埋设','推进中','已回收'],r.status)}</select>`:'')+
   `<label>关联资料${chooseDoc('pLink',r.link,docs().filter(isRef))}</label>`+flowText('pText',k===3?'当前值':'说明','',r.text,3)+btn('plotSave','保存','check',id,'primary')+(id?btn('plotDel','删除','trash-2',id):''))
 },
 plotSave(id){
  const r={...records().find(x=>x.id===id),auto:false,stage:$('#pStage')?.value,id:id||crypto.randomUUID(),kind:plotKind,title:$('#pTitle').value.trim(),text:$('#pText').value,person:$('#pPerson').value,faction:$('#pFaction')?.value,other:$('#pOther')?.value,both:$('#both')?.checked,secret:$('#secret')?.checked,chapter:$('#pChapter').value,link:$('#pLink').value,end:$('#pEnd')?.value,status:$('#pStatus')?.value,line:$('#pLine')?.value,real:$('#pReal')?.value,date:$('#pDate')?.value,order:+$('#pOrder')?.value||0}
  if(!r.title||[1,3].includes(plotKind)&&!r.person||plotKind===1&&(!r.other||r.other===r.person))throw Error('请填写标题并检查人物选择')
  return plotCommit([...records().filter(x=>x.id!==id),r])
 },
 plotDel(id){return manageOne('special','plot:'+id)}
})

let ambience,zenClock,zenEnd
const zen=JSON.parse(storage.writerZen||'{}')
function zenRefresh(){
 const on=document.body.classList.contains('focus')
 for(const el of [body,mirror]){
  el.style.fontFamily=zen.font||''
  el.style.paddingBottom=on&&zen.center?'50vh':''
  el.style.maskImage=''
 }
 if(!on||mdReading||!(zen.fade||zen.center))return
 const pos=body.selectionStart,before=body.value.slice(0,pos),rest=body.value.slice(pos).split('\n')[0]
 const ruler=document.createElement('div')
 const css=getComputedStyle(body)
 Object.assign(ruler.style,{position:'fixed',visibility:'hidden',whiteSpace:'pre-wrap',overflowWrap:'break-word',width:body.clientWidth+'px',font:css.font,lineHeight:css.lineHeight,letterSpacing:css.letterSpacing,padding:'0 10px'})
 document.body.append(ruler)
 const h=text=>{ruler.textContent=text+'\u200b';return ruler.offsetHeight}
 const line=parseFloat(css.lineHeight),top=parseFloat(css.paddingTop)
 if(zen.center)body.scrollTop=h(before)+top-body.clientHeight/2
 const y=h(before.slice(0,before.lastIndexOf('\n')+1))+top-line-body.scrollTop
 const end=h(before+rest)+top-body.scrollTop
 ruler.remove()
 if(zen.fade)for(const el of [body,mirror])el.style.maskImage='linear-gradient(to bottom,#0005 '+y+'px,black '+y+'px,black '+end+'px,#0005 '+end+'px)'
}
body.addEventListener('input',zenRefresh)
body.addEventListener('click',zenRefresh)
body.addEventListener('keyup',zenRefresh)
document.addEventListener('keyup',e=>{if(e.key==='Escape')zenRefresh()})
function noise(kind){
 ambience?.close()
 if(!kind||kind==='静音'){ambience=null;return}
 const ctx=ambience=new AudioContext(),buf=ctx.createBuffer(1,ctx.sampleRate*5,ctx.sampleRate)
 const samples=buf.getChannelData(0)
 for(let i=0;i<samples.length;i++)samples[i]=(Math.random()-.5)*(kind==='雨声'&&Math.random()<.005?.45:.055)
 const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter()
 src.buffer=buf;src.loop=true;filter.frequency.value=kind==='咖啡馆'?850:kind==='雨声'?4300:20000
 src.connect(filter).connect(ctx.destination);src.start()
}
function zenPage(){
 return '<div class="zenPage"><h2>专注与番茄钟</h2><div class="zenGrid"><div>'+checkBox('typeCenter','光标行居中',zen.center)+checkBox('fade','突出当前段落',zen.fade)+field('typeFont','设备字体名称',zen.font)+
  `</div><div><label>环境音<select id="sound">${options(['静音','白噪音','雨声','咖啡馆'],zen.sound)}</select></label>
  <label>背景图片<input id="zenFile" type="file" accept="image/*"></label><label>背景可见度<input id="zenAlpha" type="range" min="0" max="60" value="${zen.alpha??15}"></label>`+
  checkBox('removePaper','移除图片',false)+field('minutes','番茄钟分钟数（0 关闭）',25,'number')+'</div></div><div class="flowLinks">'+btn('startZen','进入专注','timer','','solid')+btn('stopZen','关闭计时和声音','square')+'</div></div>'
}
Object.assign(deskActions,{
 stopZen(){clearInterval(zenClock);noise('静音');$('#edition').textContent='v'+$('meta[name=writer-version]').content;dialog.close()},
 async startZen(){
  const file=$('#zenFile').files[0],mins=Number($('#minutes').value)
  if(!Number.isInteger(mins)||mins<0||mins>1440)throw Error('请输入 0 至 1440 之间的整数分钟')
  const origin=$('#zenFile')
  Object.assign(zen,{font:$('#typeFont').value,fade:$('#fade').checked,center:$('#typeCenter').checked,alpha:$('#zenAlpha').value,sound:$('#sound').value})
  noise(zen.sound)
  if(file)await localBox('wallpaper',file)
  if($('#removePaper').checked)await localBox('wallpaper',{})
  storage.writerZen=JSON.stringify(zen)
  await wallpaper()
  if(!origin.isConnected)return
  clearInterval(zenClock)
  $('#edition').textContent='v'+$('meta[name=writer-version]').content
  if(mins>0){
   zenEnd=Date.now()+mins*60000
   zenClock=setInterval(()=>{
    const n=Math.ceil((zenEnd-Date.now())/1000)
    $('#edition').textContent=Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
    if(n<=0){clearInterval(zenClock);$('#edition').textContent='休息';toast('本轮专注结束，休息一下')}
   },1000)
  }
  dialog.close();routeShelf(false);document.body.classList.add('focus');body.focus();zenRefresh()
 }
})
async function wallpaper(){
 const file=await localBox('wallpaper')
 sheet.style.background=file instanceof Blob?'linear-gradient(color-mix(in srgb,var(--paper) '+(100-zen.alpha)+'%,transparent) 0 100%),url('+URL.createObjectURL(file)+') center/cover':''
 body.style.backgroundColor=file instanceof Blob?'transparent':''
 zenRefresh()
}
wallpaper().catch(()=>{})

;
// All dialog content scrolls inside a single viewport between two independent bars.
function arrangeDialog(){
 const content=dialog.querySelector('.dialogContent'),bar=dialog.querySelector('.dialogActions')
 const inner=content.firstElementChild
 const form=inner?.matches('#composer,.workshop:not(.agent),#forks,#reviewPanel,.chron,#modelManager')&&content.childElementCount===1?inner:content
 const last=form.lastElementChild
 if(!last)return
 const groups='.modelButtons,.chronSave,.forkControls,.rvBar,.shelfFoot,.flowLinks'
 if(last.matches(groups)&&last.querySelector('button')&&!last.querySelector('input,textarea,select')){
  bar.append(last)
 }else if(last.id==='rawPast'){
  bar.append(last.previousElementSibling,last)
 }else{
  const controls=[]
  for(let el=last;el?.matches('button:not(.row),#error');el=el.previousElementSibling){
   if(el.id!=='error')controls.unshift(el)
  }
  if(controls.length&&controls.length<=4&&controls.length<form.childElementCount)bar.append(...controls)
 }
 // Some forms place secondary tools or a result list after their main action.
 if(!bar.children.length){
  const main=form.querySelectorAll(':scope > button.primary:not(.row),:scope > button.solid:not(.row)')
  if(main.length===1)bar.append(main[0])
 }
 if(!bar.children.length&&form.querySelector(':scope > .flowLinks > [data-a=getNames]'))bar.append(form.querySelector('[data-a=getNames]').parentElement)
 const err=content.querySelector('#error')
 if(err)dialog.querySelector('.dialogNotice').append(err)
}
function fitDialog(){
 const vv=window.visualViewport
 if(!vv)return
 document.documentElement.style.setProperty('--frameHeight',Math.round(vv.height)+'px')
 document.documentElement.style.setProperty('--frameTop',Math.round(vv.offsetTop)+'px')
}
window.visualViewport?.addEventListener('resize',fitDialog)
window.visualViewport?.addEventListener('scroll',fitDialog)
fitDialog()

// Each device keeps its own sizes for docked and overlay panels.
;(()=>{
 let pendingAlign=0
 const defaults={left:256,right:284,refPanel:400}
 const labels={left:'目录',right:'写作助手',refPanel:'资料编辑'}
 const ids=Object.keys(defaults)
 const overlay=id=>innerWidth<=(id==='left'?780:id==='right'?1120:980)
 const sizeKey=id=>'panel-width:'+id+(overlay(id)?':drawer':':dock')
 const pref=id=>Number(storage[sizeKey(id)])||defaults[id]
 function bounds(id){
  const min=id==='left'?205:id==='right'?235:305
  const cap=overlay(id)?innerWidth-24:innerWidth-86-350-(id==='left'?235:205)
  return [Math.min(min,cap),Math.min(cap,id==='refPanel'?740:520)]
 }
 const limit=(n,[min,max])=>Math.min(max,Math.max(min,n))
 function layout(){
  const widths={}
  for(const id of ids)widths[id]=limit(pref(id),bounds(id))
  const other=document.body.classList.contains('reading')?'refPanel':'right'
  if(!overlay(other)&&!document.body.classList.contains('showleft')){
   const extra=widths.left+widths[other]+86+350-innerWidth
   if(extra>0){
    widths[other]=Math.max(bounds(other)[0],widths[other]-extra)
    widths.left=Math.min(widths.left,innerWidth-86-350-widths[other])
   }
  }
  for(const id of ids){
   const [min,max]=bounds(id)
   const grip=$('#'+id+' .sideGrip')
   if(grip){
    grip.setAttribute('aria-valuemin',min);grip.setAttribute('aria-valuemax',max)
    grip.setAttribute('aria-valuenow',Math.round(widths[id]))
   }
   document.body.style.setProperty('--size-'+id,widths[id]+'px')
  }
  if(current&&!pendingAlign)pendingAlign=requestAnimationFrame(()=>{pendingAlign=0;if($('article').offsetWidth)align()})
 }
 function attach(id){
  const panel=$('#'+id)
  if(!panel||panel.querySelector('.sideGrip'))return
  const grip=document.createElement('div')
  grip.className='sideGrip';grip.tabIndex=0;grip.setAttribute('role','separator')
  grip.setAttribute('aria-orientation','vertical');grip.setAttribute('aria-label','调整'+labels[id]+'宽度')
  grip.title='拖动调宽 · 双击恢复默认 · 方向键微调'
  panel.append(grip)
  const sign=id==='left'?1:-1
  function resize(width){
   const next=limit(Math.round(width),bounds(id))
   storage[sizeKey(id)]=next
   layout()
  }
  grip.onpointerdown=e=>{
   if(e.button!==0)return
   e.preventDefault();grip.setPointerCapture(e.pointerId)
   const start=e.clientX,w=panel.getBoundingClientRect().width
   grip.onpointermove=t=>resize(w+sign*(t.clientX-start))
   grip.classList.add('dragging')
  }
  grip.onlostpointercapture=()=>{grip.onpointermove=null;grip.classList.remove('dragging')}
  grip.ondblclick=()=>{storage.removeItem(sizeKey(id));layout()}
  grip.onkeydown=e=>{
   if(e.key==='Home'){e.preventDefault();return grip.ondblclick()}
   if(!['ArrowLeft','ArrowRight'].includes(e.key))return
   e.preventDefault()
   resize(panel.getBoundingClientRect().width+(e.key==='ArrowRight'?1:-1)*sign*(e.shiftKey?32:8))
  }
 }
 const watch=new MutationObserver(records=>{
  const panels=new Set(records.map(r=>r.target.id))
  if(records.some(r=>r.target===$('main')))panels.add('refPanel')
  for(const id of panels)if(ids.includes(id))attach(id)
  layout()
 })
 for(const id of ['left','right'])watch.observe($('#'+id),{childList:true})
 watch.observe($('main'),{childList:true})
 watch.observe(document.body,{attributes:true,attributeFilter:['class']})
 window.addEventListener('resize',layout)
 layout()
})()

const chapterFormats=['第一章','第1章','1章','一章','第001章','不自动编号']
const volumeRows=work=>list().filter(x=>x.book===work.id&&x.type==='章节'&&!x.meta.parent&&!x.meta.conflictOf).sort((a,b)=>(+a.meta.order||0)-(+b.meta.order||0))
const volumeNames=work=>[...new Set([...volumeRows(work).map(x=>x.meta.volume),...(work.meta.volumes||[])].filter(Boolean))]
function volumeField(id,work,value=''){
 return `<label>所属分卷<input id="${id}" list="volumes-${id}" placeholder="未分卷，可直接输入新卷名" value="${esc(value)}"><datalist id="volumes-${id}">${volumeNames(work).map(v=>`<option value="${esc(v)}"></option>`).join('')}</datalist></label>`
}
function foldedVolumes(){return new Set(JSON.parse(storage[draftKey+':fold:'+book.id]||'[]'))}
function foldVolume(name,fold){
 const set=foldedVolumes()
 if(fold)set.add(name);else set.delete(name)
 storage[draftKey+':fold:'+book.id]=JSON.stringify([...set])
}
let batchBook='',lastPicked=''
const pickedChapters=new Set()
function batchActive(){return batchBook===book?.id&&category==='章节'&&writable()}
function directoryRows(){return docs().filter(x=>x.type==='章节')}
function clearPicks(){batchBook=lastPicked='';pickedChapters.clear()}
function chapterHeader(){
 if(!batchActive())return `<header class="chapterHeader"><small>章节 · ${directoryRows().length}</small><div class="grow"></div>${writable()?btn('pickMode','多选')+btn('organize','卷管理','','volumes')+btn('volumeNew','分卷','folder-plus')+btn('new','章','plus','章节'):''}</header>`
 return `<div class="pickTools"><div><b id="pickCount"></b>${btn('pickAll','全选')}${btn('pickExit','取消')}</div>
 <div>${btn('pickMove','移动','folder-open')}${btn('pickTrash','删除','trash-2')}</div>
 ${directoryRows().some(x=>x.meta.conflictOf)?btn('pickConflicts','仅选冲突副本','git-branch'):''}</div>`
}
function updatePicks(){
 const rows=directoryRows(),valid=new Set(rows.map(x=>x.id))
 for(const id of pickedChapters)if(!valid.has(id))pickedChapters.delete(id)
 const n=pickedChapters.size
 $('#pickCount').textContent='已选 '+n+' / '+rows.length
 $('[data-a=pickAll]').textContent=n&&n===rows.length?'清空':'全选'
 for(const a of ['pickMove','pickTrash'])$('[data-a='+a+']').disabled=!n
 for(const el of document.querySelectorAll('#tree .pickRow'))el.setAttribute('aria-pressed',pickedChapters.has(el.dataset.id))
 for(const el of document.querySelectorAll('#tree [data-a=pickVolume]')){
  const siblings=el.closest('.volGroup').querySelectorAll('.pickRow')
  el.textContent=[...siblings].every(b=>pickedChapters.has(b.dataset.id))?'取消本卷':'选本卷'
 }
}
function bindPicks(tree){
 bindChapterDrag(tree)
 tree.onclick=e=>{
  const el=e.target.closest('.pickRow')
  if(!el)return
  e.stopPropagation()
  const id=el.dataset.id
  const visible=[...tree.querySelectorAll('.volBody:not([hidden]) .pickRow')].map(x=>x.dataset.id)
  const a=visible.indexOf(lastPicked),b=visible.indexOf(id)
  if(e.shiftKey&&a>=0&&b>=0){
   for(const value of visible.slice(Math.min(a,b),Math.max(a,b)+1))pickedChapters.add(value)
  }else if(pickedChapters.has(id))pickedChapters.delete(id)
  else pickedChapters.add(id)
  lastPicked=id;updatePicks()
 }
 updatePicks()
}
function redrawPicks(){
 const y=$('#tree').scrollTop
 draw();$('#tree').scrollTop=y
}
Object.assign(deskActions,{
 pickMode(){clearPicks();batchBook=book.id;redrawPicks()},
 pickExit(){clearPicks();redrawPicks()},
 pickAll(){
  const rows=directoryRows(),all=pickedChapters.size===rows.length
  pickedChapters.clear();lastPicked=''
  if(!all)for(const x of rows)pickedChapters.add(x.id)
  updatePicks()
 },
 pickVolume(v){
  const rows=directoryRows().filter(x=>(x.meta.volume||'')===v)
  const all=rows.every(x=>pickedChapters.has(x.id))
  for(const x of rows)if(all)pickedChapters.delete(x.id);else pickedChapters.add(x.id)
  lastPicked='';updatePicks()
 },
 pickConflicts(){
  pickedChapters.clear();lastPicked=''
  for(const x of directoryRows())if(x.meta.conflictOf)pickedChapters.add(x.id)
  updatePicks()
 },
 pickMove(){return deskActions.chooseMove('')},
 pickTrash(){
  const docs=directoryRows().filter(x=>pickedChapters.has(x.id))
  if(!docs.length)return
  const copies=docs.filter(x=>x.meta.conflictOf).length
  modal('移入回收站',`<b>确认删除选中的 ${docs.length} 章？</b>
   <p>可在回收站恢复。${copies?'包含 '+copies+' 份冲突副本，请确认没有需要保留的改稿。':''}</p>
   ${docs.map(x=>`<div class="trashPreview"><small>${esc(x.meta.volume||'未分卷')}</small> ${esc(x.title)}</div>`).join('')}`+
   btn('close','取消')+btn('confirmTrash','移入回收站','trash-2','','primary'))
 },
 confirmTrash(){return moveChapter('',{trash:true})}
})
function renderContents(){
 const tree=$('#tree'),items=docs().filter(x=>x.type===category)
 const row=x=>btn('open',x.title,x.meta.status==='定稿'?'circle-check':'file-text',x.id,x.id===current.id?'chosen':'')
 if(category!=='章节'){
  renderLibrary(tree)
  return
 }
 const groups=new Map(),closed=foldedVolumes()
 for(const x of items){
  const v=x.meta.volume||''
  if(!groups.has(v))groups.set(v,[])
  groups.get(v).push(x)
 }
 for(const name of volumeNames(book))if(!groups.has(name))groups.set(name,[])
 tree.innerHTML=rankList([...groups],'volumes:'+book.id,x=>x[0]).map(([name,rows])=>`<div class="volGroup"><div class="volHead">
 <button data-a="foldVolume" data-id="${esc(name)}" aria-expanded="${!closed.has(name)}">${icon('chevron-down')}<b title="${esc(name)}">${esc(name||'未分卷')}</b><small>${rows.length}</small></button>
 ${batchActive()&&rows.length?btn('pickVolume','选本卷','',name):''}${!batchActive()&&name?`<button data-a="renameVolume" data-id="${esc(name)}" aria-label="重命名分卷" title="重命名分卷">${icon('pen-line')}</button>`:''}<button data-a="volumeChapter" data-id="${esc(name)}" title="卷内新建章节" aria-label="卷内新建章节">${icon('plus')}</button></div>
 <div class="volBody" ${closed.has(name)?'hidden':''}>${rows.map(x=>chapterLine(x,row(x))).join('')||btn('volumeChapter','添加第一章','file-plus',name)}</div></div>`).join('')
 if(batchActive())bindPicks(tree);else bindChapterDrag(tree)
}
function cnChapter(n){
 if(n>=10000)return cnChapter(Math.floor(n/10000))+'万'+(n%10000?(n%10000<1000?'零':'')+cnChapter(n%10000).replace(/^十/,'一十'):'')
 let out='',zero=false
 for(let i=3;i>=0;i--){
  const d=Math.floor(n/10**i)%10
  if(!d){zero=!!out;continue}
  out+=(zero?'零':'')+(i===1&&d===1&&!out?'':'零一二三四五六七八九'[d])+'个十百千'[i].replace('个','')
  zero=false
 }
 return out
}
function chapterPrefix(n,fmt){
 const cn=cnChapter(n)
 return ['第'+cn+'章','第'+n+'章',n+'章',cn+'章','第'+String(n).padStart(3,'0')+'章',''][chapterFormats.indexOf(fmt)]||''
}
function titleNumber(title){
 const value=title.trim().match(/^第?([0-9零〇一二三四五六七八九十百千万]+)章/)?.[1]
 if(!value)return 0
 if(/^\d+$/.test(value))return Number(value)
 let total=0,part=0,num=0
 for(const c of value){
  if(c==='万'){total+=(part+num)*10000;part=num=0}
  else if('十百千'.includes(c)){part+=(num||1)*({十:10,百:100,千:1000})[c];num=0}
  else num=Math.max(0,'零一二三四五六七八九'.indexOf(c))
 }
 return total+part+num
}
function chapterDialog(work,vol){
 const rows=volumeRows(work),fmt=work.meta.chapterFormat||chapterFormats[0],n=Math.max(rows.length,...rows.map(x=>titleNumber(x.title)))+1
 const name=chapterPrefix(n,fmt)
 modal('新建章节',volumeField('chapterVolume',work,vol??rows.at(-1)?.meta.volume??volumeNames(work).at(-1)??'')+
 `<div class="numFields"><label>自动编号<select id="chapterFormat">${options(chapterFormats,fmt)}</select></label>${field('chapterNumber','章序号',n,'number')}</div>`+
 field('chapterName','章节标题',name?name+'　':'')+'<small>格式将随本书同步，已有标题不变。可直接在编号后输入章名。</small>'+btn('saveChapter','创建并写作','plus',work.id,'primary'))
 const t=$('#chapterName'),num=$('#chapterNumber'),format=$('#chapterFormat')
 let prefix=name
 function refresh(){
  if(!Number.isInteger(+num.value)||+num.value<1||+num.value>999999)return
  const rest=t.value.startsWith(prefix)?t.value.slice(prefix.length).trimStart():t.value
  prefix=chapterPrefix(+num.value,format.value)
  t.value=(prefix?prefix+'　':'')+rest
  num.disabled=format.value===chapterFormats.at(-1)
 }
 num.min=1;num.max=999999;num.oninput=format.onchange=refresh;refresh()
 t.focus();t.setSelectionRange(t.value.length,t.value.length)
}
async function createNumberedChapter(id,el){
 const raw=$('#chapterName').value.trim(),volume=$('#chapterVolume').value.trim(),fmt=$('#chapterFormat').value
 const prefix=chapterPrefix(Math.min(999999,Math.max(1,+$('#chapterNumber').value)),fmt)
 const title=prefix&&!titleNumber(raw)?prefix+(raw?'　'+raw:''):raw
 if(!title)throw Error('请填写章节标题')
 if(!$('#chapterNumber').disabled&&(!$('#chapterNumber').value||!$('#chapterNumber').checkValidity()))throw Error('请填写有效章序号')
 el.disabled=true
 try{
  finishProse();await flush()
  let work=data.get(id)
  if(fmt!==(work.meta.chapterFormat||chapterFormats[0])){
   work=await put({...work,meta:{...work.meta,chapterFormat:fmt}})
   if(book?.id===id)book=work
  }
  const rows=volumeRows(work),last=rows.findLastIndex(x=>(x.meta.volume||'')===volume)
  let order=Math.max(0,...rows.map(x=>+x.meta.order||0))+1
  if(last>=0&&last<rows.length-1){
   const a=+rows[last].meta.order||0,b=+rows[last+1].meta.order||0
   if(b>a)order=(a+b)/2
  }
  const y=await put({id:crypto.randomUUID(),type:'章节',title,book:id,text:'',rev:0,meta:{order,volume}})
  dialog.close();select(y);foldVolume(volume,false);renderContents();icons()
  $('#tree .chosen')?.scrollIntoView({block:'nearest'});body.focus()
 }finally{el.disabled=false}
}
Object.assign(deskActions,{
 foldVolume(id,el){
  const close=el.getAttribute('aria-expanded')==='true'
  foldVolume(id,close);el.setAttribute('aria-expanded',!close);el.closest('.volGroup').lastElementChild.hidden=close
 },
 renameVolume(id){
  modal('重命名分卷',field('volumeName','分卷名称',id)+'<small>本卷的所有章节将同步更新，保留章节标题、顺序和正文。</small>'+btn('commitVolumeName','保存卷名','check',id,'primary'))
  $('#volumeName').maxLength=100;$('#volumeName').select()
 },
 async commitVolumeName(from,el){
  const to=$('#volumeName').value.trim()
  if(!to||to==='未分卷'||volumeNames(book).includes(to))throw Error('请输入未使用的新卷名')
  el.disabled=true
  try{
   await savePane();await flush()
   if(pendingDocs.size)throw Error('请先联网同步')
   const id=book.id,closed=foldedVolumes().has(from)
   dialog.oncancel=e=>e.preventDefault()
   const {items}=await api('volume-rename','POST',{book:id,rev:book.rev,from,to})
   for(const x of items)data.set(x.id,x)
   if(book.id!==id)return
   book=data.get(id);const latest=data.get(current.id)
   if(latest.rev!==current.rev&&(latest.text!==current.text||latest.title!==current.title))select(latest,false)
   else current=latest
   foldVolume(from,false);foldVolume(to,closed)
   dialog.close();draw();await cacheDocs();toast('卷名已更新 · '+(items.length-1)+' 章')
  }finally{el.disabled=false;dialog.oncancel=null}
 },
 volumeChapter(id){chapterDialog(book,id)},
 volumeNew(){
  modal('新建分卷',field('volumeName','分卷名称','第'+cnChapter(volumeNames(book).length+1)+'卷')+btn('volumeSave','创建分卷','folder-plus','','primary'))
  $('#volumeName').maxLength=100;$('#volumeName').focus();$('#volumeName').select()
 },
 async volumeSave(_,el){
  const name=$('#volumeName').value.trim()
  if(!name||name==='未分卷'||volumeNames(book).includes(name))throw Error('请输入未使用的分卷名称')
  el.disabled=true
  try{
   await flush()
   book=await put({...book,meta:{...book.meta,volumes:[...(book.meta.volumes||[]),name]}})
   if(current.id===book.id)current=book
   dialog.close();foldVolume(name,false);renderContents();icons();$('#tree').scrollTop=$('#tree').scrollHeight
  }finally{el.disabled=false}
 }
})


let atlasKind=-1
function paintAtlasTabs(){
 const lane=$('#tabsDock .tabLane')
 if(!lane||!dock||(!dock.atlases?.length&&!lane.querySelector('.atlasTab')))return
 lane.querySelectorAll('.atlasTab').forEach(el=>el.remove())
 lane.insertAdjacentHTML('afterbegin',(dock.atlases||[]).map(k=>`<div data-atlas="${k}" class="atlasTab ${atlasKind===k?'atlasActive':''}">
 ${btn('atlasOpen',plotKinds[k],k?'network':'route',k)}<button data-a="atlasClose" data-id="${k}" aria-label="关闭${plotKinds[k]}">${icon('x')}</button></div>`).join(''))
 if(atlasKind>=0)lane.scrollLeft=0
 icons()
}
function leaveAtlas(){
 if(atlasKind<0)return
 atlasKind=-1;$('main').classList.remove('inAtlas');paintAtlasTabs()
}
function rememberAtlas(){
 dock.atlasState??={}
 dock.atlasState[atlasKind]={plotAt,plotLine,plotPerson,faction,showSecret,historyOnly,realOrder}
 storeDock()
}
function atlasBody(rows){
 const total=rows.length
 const head=`<div class="atlasTools"><b>${total} ${atlasKind?'条关系':'个事件'}</b><div class="grow"></div>${atlasKind?btn('atlasZoom','−','','-1')+'<small id="zoomText"></small>'+btn('atlasZoom','+','','1')+btn('atlasReset','重排','refresh-cw'):btn('atlasFold','展开 / 收起','list')}</div>`
 if(!total)return '<p class="atlasEmpty">没有符合条件的记录。可以调整筛选条件，或点「新增」补充资料。</p>'
 if(atlasKind)return head+'<div id="graph"></div><small>拖动人物调整布局，点击人物查看资料，点击关系编辑详情。</small>'
 return head+'<div class="eventRail">'+rows.map((r,i)=>{
  const ch=data.get(r.chapter),when=[r.stage,r.date,realOrder&&r.real].filter(Boolean).join(' · ')
  return `<div class="eventPoint ${r.stage==='前史'?'past':''}">
  <div class="eventDate">${esc(when||'事件 '+(i+1))}</div>
  <details ${total<=10||!i?'open':''}><summary><small>${esc(r.line||'主线')}</small><b>${esc(r.title)}</b></summary>
  <p>${esc(r.text)}</p>${chronEvidence(r)}
  <div class="eventActions">${ch?btn('switchDoc',ch.title,'file-text',ch.id):''}${btn('plotForm','编辑','pen-line',r.id)}</div></details></div>`
 }).join('')+'</div>'
}
function scaleAtlas(){
 const svg=$('#graph svg')
 if(!svg)return
 const zoom=dock.graphZoom||100
 svg.style.cssText='display:block;margin:auto;max-height:none;max-width:none;width:'+svg.viewBox.baseVal.width*zoom/100+'px'
 $('#zoomText').textContent=zoom+'%'
}
Object.assign(deskActions,{
 async atlasOpen(id){
  const k=Number(id)
  if(![0,1].includes(k))return
  if(!$('main').classList.contains('inPlot'))await deskActions.plotHub()
  if(!$('main').classList.contains('inPlot'))return
  dock.atlases??=[]
  if(!dock.atlases.includes(k))dock.atlases.push(k)
  const state=dock.atlasState?.[k]
  if(state||plotKind!==k){
   plotAt=state?.plotAt||'';plotPerson=state?.plotPerson||'';plotLine=state?.plotLine||''
   faction=state?.faction||'';showSecret=state?.showSecret??true;historyOnly=state?.historyOnly||false;realOrder=state?.realOrder||false
  }
  atlasKind=plotKind=k
  $('main').classList.add('inAtlas')
  pages.scrollTop=0;plotView()
 },
 atlasClose(id){
  dock.atlases=dock.atlases.filter(k=>k!==+id);storeDock()
  if(atlasKind===+id)return actions('write')
  paintAtlasTabs()
 },
 atlasFold(){
  const all=[...document.querySelectorAll('.eventPoint>details')],open=all.some(x=>!x.open)
  for(const d of all)d.open=open
 },
 atlasZoom(id){dock.graphZoom=Math.max(40,Math.min(220,(dock.graphZoom||100)+20*Number(id)));scaleAtlas();storeDock()},
 atlasReset(){storage.removeItem(dockId+':graph');dock.graphZoom=100;plotView()}
})


// A handle also opens a precise destination picker for keyboard and long-distance moves.
let movingChapter=false,chapterDrag=null
function movableChapter(x){return writable()&&!x.meta.parent&&!x.meta.conflictOf}
function chapterLine(x,button){
 if(batchActive())return '<div class="chapterLine" data-chapter="'+esc(x.id)+'">'+btn('pickRow',x.title,'',x.id,'pickRow')+'<button class="chapterGrip" title="拖动已选章节"><span></span></button></div>'
 if(!movableChapter(x))return button
 return `<div class="chapterLine" data-chapter="${esc(x.id)}">${button}<button class="chapterGrip" data-a="chooseMove" data-id="${esc(x.id)}" title="拖动排序或跨卷移动，点击选择位置" aria-label="移动章节 · ${esc(x.title)}"><span></span></button></div>`
}
Object.assign(deskActions,{
 chooseMove(id){
  const x=data.get(id),batch=!id
  modal('移动章节',`<b>${batch?'移动 '+pickedChapters.size+' 章 · 保持目录顺序':esc(x.title)}</b><label>目标分卷<select id="moveVolume">${['',...volumeNames(book)].map(v=>`<option value="${esc(v)}">${esc(v||'未分卷')}</option>`).join('')}</select></label><label>插入位置<select id="moveAnchor"></select></label><small>只调整顺序和所属分卷，保留原有标题。</small>`+btn('confirmMove','移动','check',id,'primary'))
  const sel=$('#moveVolume')
  sel.value=x?.meta.volume||''
  sel.onchange=()=>$('#moveAnchor').innerHTML='<option value="">卷末</option>'+(batch?directoryRows():chapters()).filter(y=>(batch?!pickedChapters.has(y.id):y.id!==id)&&(y.meta.volume||'')===sel.value).map(y=>`<option value="${esc(y.id)}">在「${esc(y.title)}」之前</option>`).join('')
  sel.onchange()
 },
 confirmMove(id){return moveChapter(id,{volume:$('#moveVolume').value,anchor:$('#moveAnchor').value})}
})
async function moveChapter(source,target){
 if(movingChapter||!target||source===target.anchor)return
 const main=$('main'),tree=$('#tree'),scroll=tree.scrollTop
 movingChapter=true
 const popup=dialog.open
 const buttons=popup?[...dialog.querySelectorAll('button,select')]:[]
 buttons.forEach(x=>x.disabled=true)
 if(popup)dialog.oncancel=e=>e.preventDefault()
 main.inert=true
 try{
  finishProse();await savePane();await flush()
  if(pendingDocs.size)throw Error('请先联网同步再移动章节')
  const batch=!source,sources=batch?[...pickedChapters]:undefined
  if(batch&&(!batchActive()||!sources.length))throw Error('请重新选择章节')
  const versions=(batch?directoryRows():chapters()).map(x=>[x.id,x.rev])
  const {items}=await api(target.trash?'chapter-trash':'chapter-move','POST',{book:book.id,rev:book.rev,source,sources,...target,versions},AbortSignal.timeout(30000))
  if(popup)dialog.close()
  for(const x of items)data.set(x.id,x)
  if(!items.length){toast('章节已在该位置');return}
  book=data.get(book.id);current=data.get(current.id)
  if(batch)clearPicks()
  if(!target.trash)foldVolume(target.volume,false)
  if(current.deleted)select(chapters()[0]||book)
  else draw()
  if($('.plotPage'))plotView()
  const next=$('#tree')
  next.scrollTop=scroll
  const row=[...next.querySelectorAll('.chapterLine')].find(x=>batch?sources.includes(x.dataset.chapter):x.dataset.chapter===source)
  row?.scrollIntoView({block:'nearest'})
  row?.classList.add('justMoved')
  await cacheDocs()
  toast(target.trash?'已将 '+(sources?.length||1)+' 章移入回收站':(batch?sources.length+' 章':'')+'已移动至「'+(target.volume||'未分卷')+'」')
 }finally{
  main.inert=false;movingChapter=false
  buttons.forEach(x=>x.disabled=false)
  if(popup)dialog.oncancel=null
 }
}
function bindChapterDrag(tree,ranked=false){
 tree.onpointerdown=e=>{
  const line=e.target.closest(ranked?rankSelector:'.chapterLine')
  if(!line||ranked&&(!writable()||e.target.closest('.chapterRows'))||movingChapter||chapterDrag||e.button!==0||!e.isPrimary)return
  if(e.pointerType==='touch'&&!e.target.closest('.chapterGrip'))return
  const source=ranked?getRankRow(line):line.dataset.chapter,startX=e.clientX,startY=e.clientY
  let x=startX,y=startY,ghost,marked,target,frame
  const pointer=e.pointerId
  function clearTarget(){
   marked?.classList.remove('dropBefore','dropAfter','dropInside')
   marked=null;target=null
  }
  function aim(){
   clearTarget()
   const el=document.elementFromPoint(x,y)
   if(el?.closest('#left [data-a=trash]')&&tree.id==='tree'){
    target={trash:true};marked=el.closest('[data-a=trash]');marked.classList.add('dropInside');return
   }
   if(!tree.contains(el))return
   if(ranked){
    const hit=el.closest(rankSelector)||el.closest('.volGroup')?.querySelector('[data-rank-type]')
    if(!hit||hit===line)return
    const dst=getRankRow(hit)
    const inside=source.kind==='ref'&&dst.kind==='type'
    if(!inside&&source.kind!==dst.kind)return
    const box=hit.getBoundingClientRect(),after=y>=box.top+box.height/2
    target={dst,after}
    marked=hit;hit.classList.add(inside?'dropInside':after?'dropAfter':'dropBefore')
    return
   }
   const group=el.closest('.volGroup')
   if(!group)return
   const volume=group.querySelector('[data-a=foldVolume]').dataset.id
   const hit=el.closest('.chapterLine')
   if(hit===line)return
   if(hit){
    const box=hit.getBoundingClientRect(),after=y>=box.top+box.height/2
    target={volume,anchor:hit.dataset.chapter,after}
    marked=hit;hit.classList.add(after?'dropAfter':'dropBefore')
   }else if(el.closest('.volHead')||!group.querySelector('.chapterLine')||el.closest('[data-a=volumeChapter]')){
    target={volume}
    marked=group.querySelector('.volHead');marked.classList.add('dropInside')
   }
  }
  function scrollEdge(){
   if(!tree.isConnected)return finish(null)
   const r=tree.getBoundingClientRect()
   if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom){
    const step=y<r.top+34?-7:y>r.bottom-34?7:0
    if(step){tree.scrollTop+=step;aim()}
   }
   frame=requestAnimationFrame(scrollEdge)
  }
  function drag(t){
   if(t.pointerId!==pointer)return
   x=t.clientX;y=t.clientY
   if(!ghost){
    if(Math.hypot(x-startX,y-startY)<6)return
    ghost=document.createElement('div')
    if(!ranked&&batchActive()&&!pickedChapters.has(source)){pickedChapters.add(source);updatePicks()}
    ghost.className='chapterGhost';ghost.textContent=ranked?(refPicking()&&source.kind==='ref'?'移动所选资料':source.title):batchActive()?'移动 '+pickedChapters.size+' 章':data.get(source).title
    if(tree.id==='tree')document.body.classList.add('treeDragging')
    document.body.append(ghost)
    line.classList.add('lifting')
    tree.setPointerCapture(pointer)
    frame=requestAnimationFrame(scrollEdge)
   }
   t.preventDefault()
   ghost.style.left=Math.max(4,Math.min(innerWidth-ghost.offsetWidth-6,x+12))+'px'
   ghost.style.top=Math.max(0,y-46)+'px'
   aim()
  }
  function finish(t){
   if(t&&t.pointerId!==pointer)return
   chapterDrag=null
   window.removeEventListener('pointermove',drag)
   window.removeEventListener('pointerup',finish)
   window.removeEventListener('pointercancel',finish)
   window.removeEventListener('keydown',escape)
   window.removeEventListener('blur',cancel)
   if(!ghost)return
   document.body.classList.remove('treeDragging')
   if(t?.type==='pointerup'){x=t.clientX;y=t.clientY;aim()}
   const dest=target
   cancelAnimationFrame(frame);clearTarget();ghost.remove();line.classList.remove('lifting')
   if(tree.hasPointerCapture(pointer))tree.releasePointerCapture(pointer)
   if(t?.type==='pointerup'){
    if(ranked||batchActive()){window.addEventListener('click',stopRankClick,true);setTimeout(()=>window.removeEventListener('click',stopRankClick,true),80)}
    if(dest)(ranked?dropLibrary(source,dest):moveChapter(batchActive()?'':source,dest)).catch(error)
   }
  }
  function cancel(){finish(null)}
  function escape(t){if(t.key==='Escape')cancel()}
  chapterDrag=source
  window.addEventListener('pointermove',drag,{passive:false})
  window.addEventListener('pointerup',finish)
  window.addEventListener('pointercancel',finish)
  window.addEventListener('keydown',escape)
  window.addEventListener('blur',cancel)
 }
}

const backupKinds={
 dav:{name:'坚果云',icon:'cloud',hint:'WebDAV · 已有文件夹',steps:['在坚果云根目录新建 WriterBackup 文件夹，或填写已有的 WebDAV 文件夹地址。','在坚果云网页的账户信息 → 安全选项 → 第三方应用管理，创建小白写作应用密码。','填写坚果云账号和应用密码。不要填写登录密码。免费版注意每月上传流量。']},
 r2:{name:'Cloudflare R2',icon:'database',hint:'S3 接口 · 私有存储桶',steps:['在 Cloudflare 控制台开启 R2，创建私有存储桶，使用默认管辖区。复制账户 ID 和桶名。','在 R2 → 管理 API 令牌中创建令牌，选择对象读写，仅允许访问这个存储桶。','复制 S3 的 Access Key ID 和 Secret Access Key。请勿填写全局 API Key。超出免费额度可能计费。']},
 onedrive:{name:'OneDrive',icon:'folder',hint:'微软个人账号 · 应用文件夹',steps:['如果站点已配置应用 ID，直接获取授权码。否则在 entra.microsoft.com 的应用注册中新建支持个人 Microsoft 账户的应用。','在身份验证中允许公共客户端流，在 Microsoft Graph 委托权限中添加 Files.ReadWrite.AppFolder 和 offline_access。复制概述中的应用程序（客户端）ID。','获取授权码，在自己的浏览器打开 microsoft.com/devicelogin 输入，确认应用名称及权限后授权。保留此窗口，完成后会自动连接。无需提供微软密码。']}
}
const backupMessage=r=>['本地校验通过 · '+r.total+' 项',...(r.results||[]).map(x=>backupKinds[x.kind].name+' · '+(x.error||'上传成功'))].join(' ｜ ')
const cloudDate=t=>new Date(t).toLocaleString('zh-CN',{hour12:false})
function cloudCenter(a,notice=''){
 const targets=a.targets
 if(!targets)throw Error('请先升级服务器至 3.25 或更高版本')
 modal('第三方云备份',`<div class="workshop" id="cloudCenter">
 <div class="cloudIntro"><b>已启用 ${targets.filter(x=>x.enabled).length} / 3</b><span>可多选 · 勾选后自动保存</span></div>
 <p>每天上传本账号所有作品和资料的 JSON 快照，同一天覆盖同名文件。云端文件未加密，请使用私有目录。关闭后保留已有副本。</p>
 ${Object.entries(backupKinds).map(([kind,k])=>{
  const x=targets.find(v=>v.kind===kind)
  return `<section class="cloudRow"><div class="cloudHeading"><label class="check"><input data-cloud="${kind}" type="checkbox" ${x?.enabled?'checked':''}>${icon(k.icon)}${k.name}</label><small>${!x?'未配置':x.enabled?'已开启':'已暂停'}</small></div>
  <small>${esc(x?.location||k.hint)}</small>
  ${x?.lastOk?'<small>上次成功 · '+cloudDate(x.lastOk)+'</small>':''}
  ${x?.lastError?'<small class="cloudFail">'+cloudDate(x.attempt)+' · '+esc(x.lastError)+'</small>':''}
  <div class="flowLinks">${btn('cloudSetup','配置与指南','settings',kind)}${x?btn('cloudCheck','测试写入','check',kind)+btn('cloudForget','断开','unlink',kind):''}</div></section>`
 }).join('')}
 <small>测试仅写入一个小型测试文件。每日上传失败后按小时重试，最多重试 3 次。远端保留期限由你管理。</small>
 <p role="status" id="cloudStatus">${esc(notice)}</p>
 <div class="flowLinks">${btn('vault','版本与备份','arrow-left')}${btn('cloudRun','立即备份','cloud','','solid')}</div></div>`)
 for(const input of dialog.querySelectorAll('[data-cloud]'))input.onchange=()=>{
  const kind=input.dataset.cloud,enabled=input.checked
  input.checked=!enabled
  if(!targets.some(x=>x.kind===kind))return cloudSetup(kind,a,true)
  cloudTask(async()=>{const r=await archive('cloudToggle',{kind,enabled})
   return ()=>cloudCenter({...a,targets:r.targets},backupKinds[kind].name+(enabled?'已开启':'已暂停'))
  }).catch(error)
 }
 $('#cloudCenter').cloudData=a
}
function cloudSetup(kind,a,activate=false){
 const k=backupKinds[kind],x=a.targets.find(t=>t.kind===kind)
 const fields=kind==='dav'?field('davUrl','WebDAV 文件夹地址',x?.location||'https://dav.jianguoyun.com/dav/WriterBackup/')+field('davName','账号')+field('davKey','第三方应用密码','','password'):
 kind==='r2'?field('r2Account','账户 ID')+field('r2Bucket','存储桶名称',x?.location)+field('r2Access','Access Key ID')+field('r2Secret','Secret Access Key','','password'):
 (a.msReady?'<p>站点已配置微软应用，可直接授权。</p>':field('msClient','应用程序（客户端）ID'))+'<div id="msDevice"></div>'
 modal(k.name+' · 备份配置',`<div class="workshop" id="cloudForm"><div class="cloudSetup"><section>${fields}
 <label class="check"><input type="checkbox" id="cloudEnable" ${activate||x?.enabled?'checked':''}>配置完成后开启每日备份</label>
 <small>每日快照包含所有作品，上传的是未加密 JSON。</small></section>
 <section><h3>配置指南</h3><ol>${k.steps.map(s=>'<li>'+esc(s)+'</li>').join('')}</ol><small>保存后可单独测试写入，再立即备份。</small></section></div>
 <p role="status" id="cloudStatus"></p>
 <div class="flowLinks">${btn('cloudHome','返回','arrow-left')}${btn('cloudSave',kind==='onedrive'?'获取授权码':'保存配置','check',kind,'solid')}</div></div>`)
}
async function cloudTask(fn){
 const node=$('#cloudStatus')
 if(!node||node.dataset.busy)return
 node.dataset.busy='1';node.textContent='正在处理…'
 const controls=dialog.querySelectorAll('button:not([data-a=close]):enabled,input:enabled')
 controls.forEach(x=>x.disabled=true)
 const live=()=>dialog.open&&node.isConnected
 try{
  const done=await fn(live,node)
  if(live())done?.()
 }catch(e){if(live())node.textContent=e.message}
 finally{delete node.dataset.busy;controls.forEach(x=>x.disabled=false)}
}
Object.assign(deskActions,{
 async cloudHome(){const origin=$('#settingsPage'),a=await archive('list');if(!origin||origin.isConnected)cloudCenter(a)},
 cloudSetup(kind){cloudSetup(kind,$('#cloudCenter').cloudData)},
 cloudCheck(kind){return cloudTask(async(live,node)=>{
  await archive('cloudTest',{kind})
  node.textContent=backupKinds[kind].name+' · 测试写入成功，未上传文稿'
 })},
 cloudForget(kind){
  if(!confirm('清除本账号的 '+backupKinds[kind].name+' 配置？云端文件会保留。'))return
  return cloudTask(async()=>{
   const r=await archive('cloudRemove',{kind})
   return ()=>cloudCenter({...$('#cloudCenter').cloudData,targets:r.targets},'已断开连接')
  })
 },
 cloudRun(){return cloudTask(async()=>{
  localCopy()
  const result=await archive('backup'),a=await archive('list')
  return ()=>cloudCenter(a,backupMessage(result))
 })},
 cloudSave(kind){return cloudTask(async(live,node)=>{
  const enable=$('#cloudEnable').checked
  let result
  if(kind==='onedrive'){
   const auth=await archive('cloudAuthorize',{kind,clientId:$('#msClient')?.value})
   if(!live())return
   $('#msDevice').innerHTML='<p>浏览器打开 <b>microsoft.com/devicelogin</b></p><strong>'+esc(auth.code)+'</strong><p>请勿与他人分享授权码</p>'
   node.textContent='等待微软授权…'
   let interval=auth.interval
   do{
    await new Promise(resolve=>setTimeout(resolve,interval*1000))
    if(!live())return
    result=await archive('cloudPoll',{kind,ticket:auth.ticket,enable})
    interval=result.interval
   }while(result.pending)
  }else{
   const cfg=kind==='dav'?{url:$('#davUrl').value,user:$('#davName').value,pass:$('#davKey').value}:
    {account:$('#r2Account').value,bucket:$('#r2Bucket').value,access:$('#r2Access').value,secret:$('#r2Secret').value}
   result=await archive('cloudSave',{kind,...cfg,enable})
  }
  
  const a=await archive('list')
  return ()=>cloudCenter(a,backupKinds[kind].name+' 已保存，建议测试写入')
 })}
})

