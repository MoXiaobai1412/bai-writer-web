const specialTypes=['时间线','人物关系','伏笔','人物状态','地图']
const specialIcons=['route','network','scan-search','user-round','map']
const specialNav=()=>btn('specialBrowse','特殊资料 · 剧情与地图','panels-top-left','','specialEntry')
const finishControls=()=>`<div class="finishTools">${btn('finishChapter',current.meta.status==='定稿'?'重新归档':'完成本章','circle-check')+btn('stateHistory','状态回档','history',current.id)}</div>`
function fictionSources(){
 return [...docs().filter(x=>!['偏好','作品'].includes(x.type)).map(x=>({key:'doc:'+x.id,rev:x.rev,title:x.title,type:x.type,text:x.text})),...specialLibrary(book,docs()).map(x=>({...x,type:'特殊 · '+x.type}))]
}
function sourceChooser(){
 const pool=fictionSources(),types=[...new Set(pool.map(x=>x.type))]
 return `<details id="refChooser"><summary>勾选参考章节与资料 <small id="chosenCount">已选 0 项</small></summary>
 <p>参考内容只辅助理解。地图提供标记、坐标、路线与关联资料名称。</p>
 <div class="chronFields"><select id="filterKind">${options(['全部分类',...types])}</select><input id="filterText" placeholder="查找标题或内容"></div>
 <div class="sourcePool">${pool.map((x,i)=>`<label class="check"><input type="checkbox" data-index="${i}" data-ref="${esc(x.key)}" data-rev="${x.rev}"><small>${esc(x.type)}</small><span>${esc(x.title)}</span></label>`).join('')||'暂无资料'}</div></details>`
}
function wireSources(){
 const pool=fictionSources(),box=$('#refChooser')
 function filter(){
  const q=$('#filterText').value.toLowerCase(),k=$('#filterKind').value
  for(const el of box.querySelectorAll('[data-index]')){
   const x=pool[+el.dataset.index]
   el.parentElement.hidden=!!q&&!x.title.toLowerCase().includes(q)&&!x.text.toLowerCase().includes(q)||k!=='全部分类'&&k!==x.type
  }
 }
 $('#filterText').oninput=$('#filterKind').onchange=filter
 box.onchange=()=>{
  const chosen=[...box.querySelectorAll('[data-ref]:checked')]
  const size=chosen.reduce((n,el)=>{const x=pool[+el.dataset.index];return n+x.text.length+x.title.length},0)
  $('#chosenCount').textContent=`已选 ${chosen.length} 项 · ${size} / 48000 字符`
 }
}
Object.assign(deskActions,{
 specialBrowse(){organize('special')},
 async openSpecial(i){
  if(+i===4)return deskActions.toolsHub('2')
  if(!closeRef())return
  plotKind=+i;await deskActions.plotHub()
 },
 async pickSpecial(key){
  const [kind,id]=key.split(':')
  if(+kind===4){mapIndex=+id;return deskActions.toolsHub('2')}
  if(!closeRef())return
  plotKind=+kind;await deskActions.plotHub();deskActions.plotForm(id)
 },
 async finishChapter(){
  if(!writable()||current.type!=='章节'||current.meta.parent||current.meta.conflictOf||!body.value.trim())throw Error('请先写入正文章节')
  if(!confirm('将本章标记为定稿并保存人物状态回档。'+(book.meta.autoStates!==false&&info.ai?'将调用云端 AI 更新已建档人物，可能产生费用。':'')+'继续吗？'))return
  finishProse()
  await metaChange({status:'定稿',phase:current.meta.phase==='已发布'?'已发布':'已定稿',finishToken:crypto.randomUUID()})
  toast(offline?'联网同步后将自动归档':'本章已定稿，状态回档已保存')
 }
})

;(()=>{
 let historyRows=[],seenBook,seenRev,filterId
 const historyAPI=(action,extra={})=>api('state-history','POST',{book:book.id,action,...extra})
 function historyView(){
  const rows=historyRows.filter(x=>!filterId||x.chapter===filterId)
  modal('人物状态回档',`<p>定稿时先保存章末状态，AI 更新后另存一份。包含从前章延续的属性。</p>${chooseDoc('historyChapter',filterId,chapters()).replace('请选择','全部章节')}
   <div class="snapRows">${rows.map(x=>btn('inspectState',(data.get(x.chapter)?.title||'已删除章节')+' · '+x.reason+' · '+x.total+' 项\n'+new Date(x.stamp).toLocaleString()+' · 正文 v'+x.revision,'history',x.id,'row')).join('')||'<p>暂无回档。完成章节后可在这里查看。</p>'}</div>`)
  $('#historyChapter').onchange=e=>{filterId=e.target.value;historyView()}
 }
 Object.assign(deskActions,{
  async stateHistory(id){
   await flush();seenBook=book.id
   historyRows=await historyAPI('list')
   filterId=id||'';historyView()
  },
  async inspectState(id){
   if(book.id!==seenBook)throw Error('作品已切换')
   const x=historyRows.find(r=>r.id===id),res=await historyAPI('view',{id})
   seenRev=res.rev
   modal('章末状态 · '+(data.get(x.chapter)?.title||'已删除章节'),`<p>${esc(x.reason)} · ${new Date(x.stamp).toLocaleString()}</p>${res.items.map(r=>`<div class="stateLine"><b>${esc(r.name)} · ${esc(r.title)}</b><p>${esc(r.text)}</p></div>`).join('')||'当时没有已记录的状态'}
   ${btn('stateHistory','返回列表','arrow-left',filterId)}${res.items.length?btn('restoreState','恢复到该章','history',id,'primary'):''}`)
  },
  async restoreState(id){
   if(book.id!==seenBook||!confirm('将回档中的属性写回该章，覆盖同名属性，保留其他属性。恢复前另存一份回档，正文和其他章节记录保持不变。'))return
   const {saved,restored}=await historyAPI('restore',{id,rev:seenRev})
   data.set(saved.id,saved);book=saved;if(current.id===book.id)current=book
   await cacheDocs();dialog.close();draw();if($('.plotPage'))plotView()
   toast('已恢复 '+restored+' 项状态')
  }
 })
})()



// Shared batch manager. Only rearrange slots belonging to the same kind.
const managerTitles={clips:'随手记',references:'参考书',books:'作品',volumes:'分卷',types:'资料库',special:'特殊资料',maps:'地图',forms:'我的模板',points:'地图标记'}
function managedRows(kind){
 const item=(key,title=key)=>({key,title,kind:0})
 if(kind==='clips')return rankList(clips().reverse(),'clips',x=>x.id).map(x=>item(x.id,x.title))
 if(kind==='references')return rankList(managedReferences,'references',x=>x.id).map(x=>item(x.id,x.title))
 if(kind==='books')return rankList(books(),'books',x=>x.id).map(x=>item(x.id,x.title))
 if(kind==='types')return refGroups().map(t=>item(t))
 if(kind==='volumes')return rankList(volumeNames(book),'volumes:'+book.id).map(t=>item(t))
 if(kind==='forms'||kind==='points')return (kind==='forms'?extraList('forms'):extraList('atlases')[mapIndex]?.points||[]).map((x,i)=>item(String(i),x.name))
 return specialLibrary(book,docs()).filter(x=>kind==='special'||x.kind===4).sort((a,b)=>a.kind-b.kind)
}
function specialBin(){
 return (book?.meta.specialBin||[]).map(x=>btn('restoreSpecial','恢复 · '+x.title,'rotate-ccw',x.id,'row')).join('')
}
async function organizeBatch(kind,names,restore=false){
 if(!writable()||rankBusy)return
 rankBusy=true
 try{
  const id=book?.id
  if(!closeRef())return
  finishProse();await savePane();await flush()
  if(id!==book?.id||pendingDocs.size)throw Error('请先完成同步')
  const items=['books','clips'].includes(kind)?names.map(n=>data.get(n)):docs().filter(x=>names.includes(kind==='types'?x.type:x.meta.volume))
  const result=await api('organize','POST',{kind,book:id,rev:book?.rev,names,restore,versions:items.map(x=>[x.id,x.rev])})
  result.items.forEach(x=>data.set(x.id,x));await cacheDocs()
  dialog.close();resetRefPicks();clearPicks()
  if(kind==='clips')extraShow()
  else if(kind==='books'){
   if(!book||data.get(id)?.deleted){current=null;book=null}
   library(false)
  }else{
   book=data.get(id)
   if(data.get(current?.id)?.deleted)select(chapters()[0]||book)
   else{if(current?.id===id)current=book;draw()}
  }
  toast(restore?'已恢复':'已移至回收站')
 }finally{rankBusy=false}
}
async function saveManaged(meta){
 if(rankBusy||!writable())throw Error('当前无法修改')
 rankBusy=true
 try{
  const original=book
  await flush()
  if(book.id!==original.id||book.rev!==original.rev||pendingDocs.has(book.id))throw Error('作品有更新，请重新打开列表')
  const saved=await put({...book,meta:{...book.meta,...meta}})
  if(book.id!==original.id)return
  book=saved;if(current?.id===book.id)current=book
  dialog.close()
  if(!pages.hidden&&$('.plotPage'))plotView()
  else if(!pages.hidden&&$('.extPage'))extraShow()
 }finally{rankBusy=false}
}
deskActions.restoreVolume=id=>organizeBatch('volumes',[id],true)
deskActions.restoreSpecial=async id=>{
 const bins=book.meta.specialBin||[],entry=bins.find(x=>x.id===id)
 if(!entry)throw Error('记录已变化')
 const {field,index,value}=entry,rows=[...(book.meta[field]||[])]
 if(field==='points'){
  const maps=structuredClone(extraList('atlases')),map=maps.find(x=>x.uid===entry.map)
  if(!map)throw Error('请先恢复所属地图')
  map.points.splice(index,0,value)
  return saveManaged({atlases:maps,specialBin:bins.filter(x=>x.id!==id)})
 }
 if(field==='plot'&&rows.some(x=>x.id===value.id))throw Error('该剧情已存在，请先检查当前记录')
 rows.splice(index,0,value)
 await saveManaged({[field]:rows,specialBin:bins.filter(x=>x.id!==id)})
 toast('已恢复')
}
function manageOne(kind,key){return removeManaged(kind,managedRows(kind).filter(x=>x.key===key))}
async function removeManaged(kind,rows){
 if(!rows.length||!writable())return
 const group=['books','types','volumes'].includes(kind)
 const title=rows.length===1?'「'+rows[0].title+'」':rows.length+' 项'
 if(kind==='references'){
  if(!confirm('永久删除参考书 '+title+'？此操作无法撤销。'))return
  await referenceCall('delete',{ids:rows.map(x=>x.key)});return refShelf()
 }
 if(!confirm('将'+title+(group?'及其全部内容':'')+'移至回收站？'))return
 if(group||kind==='clips')return organizeBatch(kind,rows.map(x=>x.key))
 const bins=[...(book.meta.specialBin||[])],patch={specialBin:bins}
 const save=(field,value,index,title)=>bins.push({field,value,index,title,id:crypto.randomUUID()})
 if(kind==='points'){
  const maps=structuredClone(extraList('atlases')),m=maps[mapIndex]
  m.uid||=crypto.randomUUID()
  m.points=m.points.filter((p,i)=>{
   if(!rows.some(r=>r.key===String(i)))return true
   save('points',p,i,p.name);bins.at(-1).map=m.uid;return false
  })
  patch.atlases=maps
 }else{
  const keys=new Set(rows.map(x=>x.key))
  for(const field of kind==='forms'?['forms']:['plot','atlases']){
   patch[field]=(book.meta[field]||[]).filter((x,i)=>{
    const key=field==='forms'?String(i):field==='plot'?'plot:'+x.id:'map:'+i
    if(!keys.has(key))return true
    save(field,x,i,rows.find(r=>r.key===key).title);return false
   })
  }
 }
 await saveManaged(patch);toast('已移至回收站')
}
async function reorderManaged(kind,rows,sub){
 const order=rows.map(x=>x.key)
 if(['books','types','volumes','clips','references'].includes(kind)){
  const k=['books','clips','references'].includes(kind)?kind:kind+':'+book.id
  await setAppearance({ranks:{...prefs().ranks,[k]:{...prefs().ranks?.[k],order}}})
  if(kind==='books'){$('#sortBook').selectedIndex=0;renderShelf()}else if(kind==='clips')extraShow();else if(kind!=='references')draw()
 }else if(kind==='forms')await saveManaged({forms:order.map(i=>extraList('forms')[i])})
 else if(kind==='points'){
  const maps=structuredClone(extraList('atlases')),m=maps[mapIndex]
  m.points=order.map(i=>m.points[i]);await saveManaged({atlases:maps})
 }else if(sub===4){
  const maps=extraList('atlases'),next=rows.map(x=>maps[x.id])
  mapIndex=Math.max(0,next.indexOf(maps[mapIndex]))
  await saveManaged({atlases:next})
 }else{
  const source=new Map(records().map(x=>['plot:'+x.id,x])),queue=order.map(k=>source.get(k))
  let i=0
  const plot=records().map(x=>x.kind===sub?{...queue[i++],...(!sub?{order:i}: {})}:x)
  await saveManaged({plot,manualPlot:[...new Set([...(book.meta.manualPlot||[]),sub])]})
 }
}
deskActions.organize=kind=>organize(kind)
function organize(kind,expanded=[],scroll=0){
 const rows=managedRows(kind),special=kind==='special',write=writable(),snapshot=book,activeMap=mapIndex
 const row=x=>'<div class="orgRow" data-index="'+rows.indexOf(x)+'">'+(write?'<input type="checkbox" aria-label="选择 '+esc(x.title)+'">':'')+
  (special?btn('pickSpecial',x.title,specialIcons[x.kind],x.kind+':'+x.id,'row'):'<span>'+esc(x.title)+'</span>')+
  (write?'<button class="orgGrip" title="拖动排序或点击管理">'+icon('grip-vertical')+'</button>':'')+'</div>'
 modal(managerTitles[kind],'<div class="organizer specialGroup">'+(special?specialTypes.map((type,i)=>{
  const list=rows.filter(x=>x.kind===i)
  return '<details '+(expanded.includes(i)?'open':'')+'><summary>'+icon(specialIcons[i])+type+' · '+list.length+'</summary>'+btn('openSpecial','管理'+type,'arrow-up-right',i,'row')+list.map(row).join('')+'</details>'
 }).join('')+btn('stateHistory','人物状态回档','history','','row')+btn('summarizePlot','AI 归纳','sparkles','','primary'):rows.map(row).join('')||'暂无条目')+'</div>'+
 (write?'<div class="flowLinks"><small>拖动右侧手柄排序 · 同类可成组移动</small><button id="orgAll">全选</button><button id="orgTrash" disabled>移至回收站</button></div>':''))
 if(!write)return
 const box=$('.organizer'),lines=[...box.querySelectorAll('.orgRow')],get=l=>rows[l.dataset.index],selected=()=>lines.filter(l=>l.firstChild.checked).map(get)
 const valid=()=>{if(!['books','clips','references'].includes(kind)&&(snapshot.id!==book.id||snapshot.rev!==book.rev||activeMap!==mapIndex))throw Error('资料已更新，请重新打开列表')}
 const update=()=>{const n=selected().length;$('#orgTrash').disabled=!n;$('#orgTrash').textContent=(kind==='references'?'永久删除':'移至回收站')+(n?' · '+n:'');$('#orgAll').textContent=n===rows.length?'清空':'全选'}
 update();box.onchange=update
 $('#orgAll').onclick=()=>{const check=selected().length!==rows.length;lines.forEach(l=>l.firstChild.checked=check);update()}
 $('#orgTrash').onclick=async()=>{try{valid();await removeManaged(kind,selected())}catch(e){error(e)}}
 const content=dialog.querySelector('.dialogContent');content.scrollTop=scroll
 sortableRows(lines,get,selected,async(list,sub)=>{
  valid()
  const pos=content.scrollTop,opened=[...box.querySelectorAll('details')].flatMap((x,i)=>x.open?[i]:[])
  await reorderManaged(kind,list,sub);organize(kind,opened,pos)
 },items=>{valid();return removeManaged(kind,items)},kind==='references')
}
function sortableRows(lines,get,selected,save,remove,permanent=false){
 const resolve=l=>selected().includes(get(l))?selected():[get(l)]
 for(const line of lines){
  const grip=line.querySelector('.orgGrip')
  line.oncontextmenu=e=>{
   e.preventDefault();e.stopPropagation()
   document.querySelector('.orgMenu')?.remove()
   const menu=document.createElement('div'),items=resolve(line)
   menu.className='orgMenu'
   menu.innerHTML='<button>'+icon('trash-2')+(permanent||line.dataset.refBook?'永久删除 · ':'移至回收站 · ')+items.length+'</button>'
   ;(dialog.open?dialog:document.body).append(menu);icons()
   const r=menu.getBoundingClientRect()
   menu.style.left=Math.max(4,Math.min(innerWidth-r.width-5,e.clientX)-r.left)+'px'
   menu.style.top=Math.max(4,Math.min(innerHeight-r.height-5,e.clientY)-r.top)+'px'
   menu.firstChild.onclick=async()=>{menu.remove();try{await remove(items)}catch(e){error(e)}}
   menu.firstChild.onblur=()=>setTimeout(()=>menu.remove(),120)
   menu.firstChild.focus({preventScroll:true})
  }
  grip.onpointerdown=e=>{
   if(e.button!==0)return
   e.stopPropagation();grip.setPointerCapture(e.pointerId)
   const src=get(line),picked=resolve(line).filter(x=>x.kind===src.kind)
   let target,after,moved=false
   const clear=()=>target?.classList.remove('orgBefore','orgAfter')
   grip.onpointermove=p=>{
    if(Math.hypot(p.clientX-e.clientX,p.clientY-e.clientY)<6)return
    moved=true;clear()
    const hit=document.elementFromPoint(p.clientX,p.clientY)
    target=lines.find(l=>l.contains(hit)&&get(l).kind===src.kind&&!picked.includes(get(l)))
    const pane=line.closest('.dialogContent')||pages,b=pane.getBoundingClientRect()
    if(p.clientY<b.top+45)pane.scrollTop-=22
    if(p.clientY>b.bottom-45)pane.scrollTop+=22
    if(!target)return
    const r=target.getBoundingClientRect()
    after=p.clientY>r.y+r.height/2
    target.classList.add(after?'orgAfter':'orgBefore')
   }
   grip.onpointercancel=()=>{clear();grip.onpointerup=grip.onpointermove=null}
   grip.onpointerup=async p=>{
    grip.onpointercancel()
    if(!moved)return line.oncontextmenu(p)
    if(!target)return
    const next=lines.map(get).filter(x=>x.kind===src.kind&&!picked.includes(x))
    next.splice(next.indexOf(get(target))+Number(after),0,...picked)
    try{await save(next,src.kind)}catch(e){error(e)}
   }
  }
 }
}


function bindManagedCards(){
 if(!writable())return
 for(const [kind,selector,key] of [
  ['special','.plotCard[data-plot-id]',l=>'plot:'+l.dataset.plotId],
  ['maps','[data-a=pickMap]',l=>'map:'+l.dataset.id],
  ['clips','[data-clip]',l=>l.dataset.clip],
  ['forms','[data-form-index]',l=>l.dataset.formIndex]
 ]){
  const lines=[...pages.querySelectorAll(selector)]
  if(!lines.length)continue
  const rev=book?.rev,id=book?.id,all=managedRows(kind),byKey=new Map(all.map(x=>[x.key,x])),get=l=>byKey.get(key(l))
  if(lines.some(l=>!get(l)))continue
  const elements=lines.map(l=>{
   if(kind==='maps'){
    const wrap=document.createElement('span');wrap.className='orgMap';wrap.dataset.id=l.dataset.id;l.replaceWith(wrap);wrap.append(l);l=wrap
   }
   const bar=l.querySelector('.plotCaption')||l
   bar.insertAdjacentHTML('beforeend','<button class="orgGrip" title="拖动排序 · 点击管理">'+icon('grip-vertical')+'</button>')
   return l
  })
  const check=()=>{if(book?.id!==id||book?.rev!==rev)throw Error('请刷新后重新操作')}
  sortableRows(elements,get,()=>[],(list,sub)=>{
   check()
   if(kind==='special'&&!sub&&realOrder)throw Error('请先关闭按写作日期排序')
   const visible=new Set(list)
   let i=0
   return reorderManaged(kind,all.filter(x=>x.kind===sub).map(x=>visible.has(x)?list[i++]:x),sub)
  },items=>{check();return removeManaged(kind,items)})
 }
}

