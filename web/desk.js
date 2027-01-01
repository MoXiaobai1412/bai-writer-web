// One tab per document. Closing a tab never modifies the library.
function deskMatches(doc){
 const hits=new Map()
 if(doc?.type!=='章节')return hits
 const {terms,lookup}=referenceTerms(doc)
 if(!terms.length)return hits
 for(const m of doc.text.matchAll(new RegExp(terms.join('|'),'gu'))){
  const id=lookup.get(m[0]).id
  if(!hits.has(id))hits.set(id,new Set())
  hits.get(id).add(m[0])
 }
 return hits
}
let linksTimer
function tabSource(){
 const c=current.type==='章节'?current:data.get(dock.chapter)
 return c?.book===book.id&&!c.deleted?c:null
}
function linkedState(x){
 const ch=tabSource(),status=ch&&stateSummary(x,ch)
 return status?'<h3>'+esc(ch.title)+' · 人物状态</h3>'+status:''
}
function linkedTabs(){
 const ch=dock.noDoc?null:tabSource()
 dock.chapter=ch?.id
 if(!ch)return new Map()
 const key=draftKey+':desk:'+book.id+':'+ch.id
 if(dock.hiddenFor!==key){
  dock.hiddenFor=key
  try{
   const previous=JSON.parse(storage[key]||'{}')
   dock.dismissed=previous.hidden||[]
   if(previous.tabs){
    const hits=deskMatches(ch)
    for(const id of previous.tabs)if(data.get(id)?.book===book.id&&!data.get(id).deleted&&!hits.has(id)&&!dock.ids.includes(id))dock.ids.push(id)
    storage[key]=JSON.stringify({hidden:dock.dismissed})
   }
  }catch{dock.dismissed=[]}
 }
 return deskMatches(ch)
}
function hideLinked(id){
 if(!dock.hiddenFor)return
 if(id)dock.linked=dock.linked?.filter(k=>k!==id)
 dock.dismissed=id?[...new Set([...dock.dismissed,id])]:[]
 try{storage[dock.hiddenFor]=JSON.stringify({hidden:dock.dismissed})}catch{}
}
function tabPicker(){
 const existing=$('#desk')
 if(existing){existing.remove();return}
 const ch=tabSource(),hits=deskMatches(ch)
 const list=docs().filter(x=>x.type==='章节'||isRef(x))
 $('#tabsDock').insertAdjacentHTML('afterend',`<div id="desk"><div class="deskTop">${chooseDoc('deskPicker','',list).replace('请选择','＋ 打开章节或资料')}${btn('deskReload','恢复关联','refresh-cw')}${btn('board','','x')}</div>
 ${ch?`<small>${esc(ch.title)} · 本章关联 ${hits.size} 项</small><div class="dockHits">${[...hits].map(([id,words])=>btn('switchDoc',data.get(id).title+' · '+[...words].join('、'),'link',id)).join('')}</div>`:''}</div>`)
 $('#deskPicker').onchange=e=>{if(e.target.value)switchDoc(e.target.value).catch(error)}
 icons()
}
body.addEventListener('input',()=>{
 clearTimeout(linksTimer)
 linksTimer=setTimeout(()=>{
  if(current?.type==='章节'&&dock&&pages.hidden&&shelfPage.hidden){renderDock();icons()}
 },500)
})
// Keep undo history for each open document, invalidating it on remote edits.
const trails=new Map()
let replaying=false,typingAt=0,needsCleanup=false
function finishProse(){
 forgetContinuation()
 if(!needsCleanup||current?.type!=='章节'||!writable()||storage.cleanExit==='off')return
 needsCleanup=false
 const source=body.value
 const text=cleanProse(source)
 if(text===source)return
 const start=body.selectionStart,end=body.selectionEnd,scroll=body.scrollTop
 const mapped=pos=>{
  if(pos===source.length)return text.length
  const prefix=source.slice(0,pos)
  const n=cleanProse(prefix).length
  return n+(n>0&&/\s$/.test(prefix)&&/[\n ]/.test(text[n]||'')?1:0)
 }
 body.value=text
 body.setSelectionRange(mapped(start),mapped(end))
 body.scrollTop=scroll
 edit({inputType:'formatProse'})
 needsCleanup=false
}
body.addEventListener('pointerdown',()=>{
 if(current?.type==='章节'&&/\n[\s\u200B\u2060\uFEFF]*\n/.test(body.value))needsCleanup=true
})
body.addEventListener('blur',e=>{
 if(e.relatedTarget?.matches('[data-a=undoEdit],[data-a=redoEdit]'))return
 finishProse()
})
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&info){finishProse();flush().catch(error)}
})
window.addEventListener('pagehide',()=>{if(info)finishProse()})

function trailButtons(){
 const t=trails.get(current?.id)
 for(const name of ['undo','redo']){
  const button=$('[data-a="'+name+'Edit"]')
  button.disabled=!writable()||(mdReading?!(name==='undo'?noteEditor.canUndo():noteEditor.canRedo()):!t?.[name].length)
 }
}
function trailSelect(){
 needsCleanup=false
 const t=trails.get(current.id)
 if(t&&(t.last!==current.text||t.title!==current.title))trails.delete(current.id)
 typingAt=0;trailButtons()
}
function recordEdit(e){
 if(mdReading||replaying||current.text===body.value&&current.title===title.value)return
 if(current.type==='章节'&&current.text!==body.value)needsCleanup=true
 const t=trails.get(current.id)||{undo:[],redo:[]}
 const now=Date.now(),group=e?.inputType==='insertText'||e?.inputType==='insertCompositionText'||e?.inputType==='deleteContentBackward'
 if(!group||now-typingAt>650||t.target!==e?.target?.id||!t.undo.length||t.kind!==e.inputType&&e.inputType!=='insertCompositionText'){
  t.undo.push({text:current.text,title:current.title,pos:body.selectionStart,scroll:body.scrollTop})
  if(t.undo.length>Math.max(2,Math.min(100,4000000/Math.max(1,current.text.length))))t.undo.shift()
 }
 t.last=body.value;t.title=title.value;t.target=e?.target?.id;t.kind=e?.inputType;t.redo=[]
 typingAt=group?now:0
 trails.delete(current.id);trails.set(current.id,t)
 if(trails.size>12)trails.delete(trails.keys().next().value)
 trailButtons()
}
function replay(name){
 if(!writable())return
 if(mdReading)return noteEditor[name]()
 const t=trails.get(current.id),v=t?.[name].pop()
 if(!v)return
 t[name==='undo'?'redo':'undo'].push({text:body.value,title:title.value,pos:body.selectionStart,scroll:body.scrollTop})
 const titleOnly=body.value===v.text
 const target=titleOnly?title:body
 t.last=body.value=v.text;t.title=title.value=v.title
 target.focus()
 const pos=titleOnly?v.title.length:v.pos
 target.setSelectionRange(pos,pos);body.scrollTop=v.scroll
 replaying=true;typingAt=0;needsCleanup=false
 try{edit()}finally{replaying=false;trailButtons()}
}
document.addEventListener('keydown',e=>{
 if(![body,title].includes(e.target)||e.isComposing||!current||!(e.ctrlKey||e.metaKey)||e.altKey)return
 const k=e.key.toLowerCase()
 if(k==='z'||k==='y'){e.preventDefault();replay(k==='y'||e.shiftKey?'redo':'undo')}
})
for(const el of [body,title])el.addEventListener('beforeinput',e=>{
 if(e.cancelable&&['historyUndo','historyRedo'].includes(e.inputType)){
  e.preventDefault();replay(e.inputType==='historyUndo'?'undo':'redo')
 }
})
const prefsId='xiaobai-preferences'
function paint(){
 const p=data.get(prefsId)?.meta||{}
 document.body.dataset.skin=p.skin||'素纸'
 document.body.dataset.paper=p.paper||'纯色'
 document.body.classList.toggle('dark',p.dark??(storage.dark==='yes'))
}
async function setAppearance(p){
 const old=data.get(prefsId)||{id:prefsId,type:'偏好',title:'写作偏好',rev:0,meta:{}}
 if(old.type!=='偏好'||!writable())throw Error('无法写入账号偏好')
 await put({...old,meta:{...old.meta,...p}})
 paint()
}
const deskActions={
 search(){return openPage('search')},
 board(){if(current)tabPicker()},
 deskReload(){hideLinked();$('#desk')?.remove();renderDock();icons()},
 undoEdit(){replay('undo')},redoEdit(){replay('redo')},numbers(){return openPage('numbers')},
 async saveDaily(){const n=Number($('#daily').value);if(!Number.isInteger(n)||n<1||n>1000000)throw Error('目标应为 1–1000000 的整数');await setAppearance({daily:n});toast('目标已更新');await showStats($('#scopeBook').value)},
 async theme(){await setAppearance({dark:!document.body.classList.contains('dark')})}
}


// Use the rendered order, including temporary linked documents and plot views.
function tabKey(el){
 if(el.id==='storyTab')return '@story'
 return el.dataset.tab||'@atlas'+el.dataset.atlas
}
const tabSelector='#storyTab:not([hidden]),#tabsDock [data-tab],#tabsDock [data-atlas]'
function visibleTabIds(){return [...document.querySelectorAll(tabSelector)].map(tabKey)}
function tabLabel(id){return id==='@story'?'剧情':id.startsWith('@atlas')?plotKinds[+id.slice(6)]:data.get(id)?.title}
function tabTargets(mode,id,order){
 const index=order.indexOf(id)
 if(index<0)return []
 let ids=mode==='left'?order.slice(0,index):mode==='right'?order.slice(index+1):mode==='others'?order.filter(k=>k!==id):[id]
 if(mode==='related'){
  const related=deskMatches(id===current.id?current:data.get(id))
  ids.push(...order.filter(k=>related.has(k)))
 }
 return ids.filter(k=>!dock.pins.includes(k))
}
async function closeTabGroup(mode,id){
 const order=visibleTabIds(),owner=dockId
 const removed=new Set(tabTargets(mode,id,order))
 if(!removed.size)return
 const keep=order.filter(k=>!removed.has(k))
 const docsLeft=keep.filter(k=>!k.startsWith('@'))
 const active=pages.hidden?current.id:atlasKind<0?'@story':'@atlas'+atlasKind
 const inPlot=$('main').classList.contains('inPlot')
 const fallback=docsLeft.includes(dock.chapter)?dock.chapter:docsLeft.filter(k=>dock.ids.includes(k)).at(-1)||docsLeft.at(-1)
 const noPages=!docsLeft.length&&!keep.some(k=>k.startsWith('@atlas'))&&id!=='@story'&&!(inPlot&&keep.includes(active))
 if((noPages||removed.has(current.id)&&fallback===ref?.id)&&!closeRef())return
 finishProse();await savePane();await flush()
 if(dockId!==owner)return
 for(const k of removed)if(isRef(data.get(k)))hideLinked(k)
 dock.ids=dock.ids.filter(k=>!removed.has(k))
 dock.linked=(dock.linked||[]).filter(k=>!removed.has(k))
 dock.atlases=(dock.atlases||[]).filter(k=>!removed.has('@atlas'+k))
 if(removed.has('@story'))dock.hideStory=true
 if(removed.has(dock.chapter))dock.chapter=null
 dock.suppress=[...removed]
 if(mode==='others'&&data.get(id)?.type==='章节')dock.suppress.push(...deskMatches(data.get(id)).keys())
 storeDock()
 $('#desk')?.remove()
 if(noPages)return library()
 const focus=keep.includes(active)?active:keep.includes(id)?id:fallback||keep.at(-1)
 if(!focus)return library()
 if(focus.startsWith('@')){
  if(removed.has(current.id)&&fallback)await switchDoc(fallback)
  if(focus!==active||!$('main').classList.contains('inPlot')){
   if(focus==='@story')await deskActions.plotHub()
   else await deskActions.atlasOpen(focus.slice(6))
  }
  dock.hideStory=!keep.includes('@story')
  dock.noDoc=!docsLeft.length
  renderDock();icons()
 }else if(current.id!==focus||inPlot)await switchDoc(focus)
 else{renderDock();icons()}
}
Object.assign(deskActions,{
 tabSettings(){
  const p=prefs()
  modal('标签设置',checkBox('autoLinkOpen','自动打开正文提及的关联资料',p.autoLinkOpen!==false)+
   checkBox('autoLinkClose','自动关闭不再关联的资料标签',p.autoLinkClose!==false)+
   '<small>切换章节或删去相关词时生效。手动打开和固定的标签会保留。手动关闭的关联资料可在标签列表中恢复。</small>'+
   checkBox('storyVisible','显示剧情入口',!dock.hideStory)+btn('saveTabSettings','保存设置','check','','primary'))
 },
 async saveTabSettings(){
  const show=$('#storyVisible').checked
  const options={autoLinkOpen:$('#autoLinkOpen').checked,autoLinkClose:$('#autoLinkClose').checked}
  await setAppearance(options)
  dock.hideStory=!show
  if(!options.autoLinkOpen)dock.linked=[]
  dialog.close();renderDock();icons()
 }
})
function dismissTabMenu(){$('#tabPopup')?.remove()}
function openTabMenu(el,x,y){
 dismissTabMenu()
 const id=tabKey(el),doc=data.get(id),order=visibleTabIds()
 const menu=document.createElement('div')
 menu.id='tabPopup';menu.setAttribute('role','menu')
 const action=(mode,text,iconName,disabled=false)=>`<button role="menuitem" data-command="${mode}" ${disabled?'disabled':''}>${icon(iconName)}${text}</button>`
 const commands=[['one','关闭当前标签','x'],['right','关闭右侧标签','arrow-right-to-line'],['left','关闭左侧标签','arrow-left-to-line'],['others','关闭其他标签','between-horizontal-end']]
 if(doc?.type==='章节')commands.push(['related','关闭当前标签与关联标签','unlink'])
 menu.innerHTML=`<strong>${esc(tabLabel(id))}</strong>`+
  (isRef(doc)?action('mount','挂载到右边页','panel-right-open'):'')+
  commands.map(([m,t,i])=>action(m,t,i,!tabTargets(m,id,order).length)).join('')+
  (doc?action('pin',dock.pins.includes(id)?'取消固定':'固定标签','pin'):'')+
  action('settings','标签设置','settings-2')
 document.body.append(menu);icons()
 menu.style.left=Math.max(6,Math.min(x,innerWidth-menu.offsetWidth-8))+'px'
 menu.style.top=Math.max(6,Math.min(y,innerHeight-menu.offsetHeight-8))+'px'
 menu.onclick=async e=>{
  e.stopPropagation()
  const mode=e.target.closest('button')?.dataset.command
  if(!mode)return
  dismissTabMenu()
  try{
   if(mode==='mount')await studio.mountRef(id)
   else if(mode==='settings')deskActions.tabSettings()
   else if(mode==='pin'){
    if(!dock.ids.includes(id))dock.ids.push(id)
    dock.pins=dock.pins.includes(id)?dock.pins.filter(k=>k!==id):[...dock.pins,id]
    renderDock();icons()
   }else await closeTabGroup(mode,id)
  }catch(err){error(err)}
 }
 menu.querySelector('button:enabled')?.focus({preventScroll:true})
}
;(()=>{
 const bar=$('#tabsDock')
 bar.oncontextmenu=e=>{
  const el=e.target.closest(tabSelector)
  if(!el)return
  e.preventDefault()
  if(e.pointerType==='touch')block=Date.now()+900
  openTabMenu(el,e.clientX,e.clientY)
 }
 let timer,block=0
 const cancel=()=>clearTimeout(timer)
 bar.addEventListener('pointerdown',e=>{
  cancel()
  const el=e.target.closest(tabSelector)
  if(!el||e.pointerType!=='touch')return
  block=0
  timer=setTimeout(()=>{block=Date.now()+900;if(el.isConnected)openTabMenu(el,e.clientX,e.clientY)},520)
 })
 for(const event of ['pointerup','pointercancel','pointermove','contextmenu'])bar.addEventListener(event,cancel)
 bar.addEventListener('click',e=>{if(Date.now()<block){e.preventDefault();e.stopPropagation();block=0}},true)
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('#tabPopup'))dismissTabMenu()},true)
 document.addEventListener('keydown',e=>{
  if(!$('#tabPopup'))return
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dismissTabMenu()}
  if(['ArrowUp','ArrowDown'].includes(e.key)){
   e.preventDefault()
   const buttons=[...document.querySelectorAll('#tabPopup button:enabled')]
   buttons[(buttons.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus()
  }
 },true)
 window.addEventListener('resize',dismissTabMenu)
 bar.addEventListener('scroll',dismissTabMenu,true)
})()

// Keep the untyped next line out of saved revisions, exports and AI input.
let continuation=null
function forgetContinuation(){
 if(!continuation)return
 const {id,tail}=continuation
 continuation=null
 if(current?.id!==id||!body.value.endsWith(tail))return
 if(body.value!==current.text+tail){
  // Editing an earlier paragraph should not commit the unused line.
  if(body.selectionEnd<=body.value.length-tail.length)body.setRangeText('',body.value.length-tail.length,body.value.length,'preserve')
  return
 }
 const start=body.selectionStart,end=body.selectionEnd
 body.value=current.text
 body.setSelectionRange(start,end)
 highlight()
}
function formatChapterOnOpen(){
 const source=body.value,clean=storage.cleanExit!=='off'
 if(!source||!clean&&!autoIndent())return
 // Only alter line boundaries. Keep spacing inside dialogue and foreign names.
 const rows=[],spans=[]
 let length=0
 for(const match of source.matchAll(/[^\n\r\u2028\u2029]*(?:\r\n|[\n\r\u2028\u2029]|$)/g)){
  const raw=match[0].replace(/[\r\n\u2028\u2029]+$/,'')
  const lead=raw.match(/^[\s\u200b\u2060]*/u)[0].length
  if(clean&&lead===raw.length)continue
  if(!match[0])break
  const prefix=autoIndent()&&lead<raw.length?'　　':raw.slice(0,lead)
  const line=prefix+(clean?raw.slice(lead).replace(/[\s\u200b\u2060]+$/u,''):raw.slice(lead))
  spans.push({from:match.index+lead,to:length+prefix.length,size:line.length-prefix.length})
  rows.push(line)
  length+=line.length+1
 }
 const text=rows.join('\n')
 if(text===source)return
 const map=offset=>{
  for(const {from,to,size} of spans)if(offset<=from+size)return to+Math.max(0,offset-from)
  return text.length
 }
 if(marks().length){
  const updated=marks().map(m=>{
   const start=markPosition(m,source)
   if(start<0||m.detached)return m
   const pos=map(start)
   return {...m,pos,...(m.quote?{quote:text.slice(pos,map(start+m.quote.length))}:{})}
  })
  current={...current,meta:{...current.meta,marks:updated}}
 }
 body.value=text
 edit({inputType:'applyNote'})
 needsCleanup=false
}
function startAtEnd(){
 const text=body.value
 if(writable()&&/[。！？：；…!?;:.”’」』】）》〉〕〗"'）)\]]$/u.test(text)){
  const tail=autoIndent()?'\n　　':'\n'
  continuation={id:current.id,tail}
  body.value=text+tail
  highlight()
 }
 if(!dialog.open&&!$('#gate')&&matchMedia('(pointer:fine)').matches&&pages.hidden&&shelfPage.hidden)body.focus({preventScroll:true})
 const end=body.value.length
 body.setSelectionRange(end,end)
 body.scrollTop=body.scrollHeight
 mirror.scrollTop=body.scrollTop
}
