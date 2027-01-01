const isTop=(k,id)=>prefs().ranks?.[k]?.pinned?.includes(id)
function rankList(items,k,id=x=>x,manual=true){
 const order=prefs().ranks?.[k]?.order||[]
 const index=new Map(order.map((x,i)=>[x,i]))
 return items.sort((a,b)=>Number(!!isTop(k,id(b)))-Number(!!isTop(k,id(a)))||(manual?(index.get(id(a))??Infinity)-(index.get(id(b))??Infinity):0))
}
const referenceCall=(action,params={})=>api('reference','POST',{action,...params})
let managedReferences=[]
async function refShelf(){
 const items=managedReferences=rankList(await referenceCall('list'),'references',x=>x.id)
 modal('参考书',`<div class="co"><p>仅上传有权使用的 TXT 或 Markdown 文件（UTF-8，单本最大 64 MiB）。参考书独立存放，不参与普通 AI 检索。请在 AI 写作中明确选择需要参考的片段。</p>
 <div class="refUpload"><input id="referenceFile" type="file" accept=".txt,.md,.markdown">${btn('uploadReference','导入参考书','upload','','coMain')}<small id="refProgress" role="status"></small></div>
 ${items.length?btn('organize','批量管理','list-checks','references'):''}
 ${items.map(x=>'<div class="coCard" data-ref-book="'+esc(x.id)+'"><small>参考书 · '+x.size+' 字符</small><div class="coTop"><b>'+esc(x.title)+'</b>'+btn('readReference','阅读','book-open',x.id)+btn('deleteReference','删除','trash-2',x.id)+'</div></div>').join('')}</div>`)
 const lines=[...dialog.querySelectorAll('[data-ref-book]')],index=new Map(managedRows('references').map(x=>[x.key,x]))
 for(const line of lines)line.querySelector('.coTop').insertAdjacentHTML('beforeend','<button class="orgGrip" title="拖动排序">'+icon('grip-vertical')+'</button>')
 sortableRows(lines,l=>index.get(l.dataset.refBook),()=>[],async list=>{await reorderManaged('references',list,0);await refShelf()},items=>removeManaged('references',items))
 icons()
}
const guideFields=[
 ['genre','类型',['科幻','都市','奇幻','悬疑','历史','仙侠','言情']],
 ['theme','主题',['成长与和解','人性与技术','命运与选择','复仇与救赎']],
 ['plot','主要情节',['寻找失落的故乡','重返灾难发生前','追查一桩旧案','敌对双方被迫结盟']],
 ['roles','主要角色',['失忆的调查员与知情的搭档','落魄发明家与孤独的机器人','相互误解的师徒']]]
let guide
function guideBook(){
 guide={}
 modal('按思路创作 · 1 / 4',`<div class="co"><p>点选灵感或写下自己的想法。书名与大纲确认后再构建资料。</p>${guideFields.map(([k,t,choices])=>'<label>'+t+'<input id="g_'+k+'" maxlength="1000"></label><div class="coTop">'+choices.map(v=>btn('seedGuide',v,'',k)).join('')+'</div>').join('')}
 ${field('guideN','候选方案数量（1–8）',3,'number')}</div>${btn('guideOptions','生成候选','sparkles','','primary')}`)
}
function optionPage(){
 modal('选书名与大纲 · 2 / 4',`<div class="co">${guide.options.map((x,i)=>'<div class="coCard">'+field('pickTitle'+i,'候选 '+(i+1),x.title)+flowText('pickOutline'+i,'大纲','',x.outline,7)+btn('guideCards','用此方案构建资料','layers',i,'coMain')+'</div>').join('')}</div>${btn('guideOptions','刷新全部方案','refresh-cw')}`)
}
function cardPage(){
 modal('核对资料库 · 3 / 4',`<div class="co"><h3>${esc(guide.title)}</h3>
 ${guide.items.map((r,i)=>'<div class="coCard"><label><input type="checkbox" name="useCard" value="'+i+'" checked> '+esc(r.type)+'</label>'+field('cardName'+i,'标题',r.title)+field('cardAlias'+i,'副链接',r.aliases||'')+flowText('cardText'+i,'资料内容','',r.text,4)+'</div>').join('')}</div>${btn('backOptions','返回方案','arrow-left')}${btn('prepareBook','新建作品并保存资料','check','','primary')}`)
}
async function guideAction(action,id,el){
 if(el.disabled)return
 el.disabled=true
 try{
  if(action==='options'&&$('#guideN')){
   guide.brief=guideFields.map(([k,t])=>t+'：'+$('#g_'+k).value.trim()).join('\n')
   guide.genre=$('#g_genre').value.trim();guide.count=+$('#guideN').value
   if(!guide.genre||!$('#g_plot').value.trim())throw Error('请至少填写类型和主要情节')
  }
  if(action==='cards'){
   guide.options.forEach((x,i)=>{x.title=$('#pickTitle'+i).value.trim();x.outline=$('#pickOutline'+i).value.trim()})
   Object.assign(guide,guide.options[id])
  }
  if(action==='create'){
   guide.selected=[...dialog.querySelectorAll('[name=useCard]:checked')].map(c=>{
    const i=c.value
    return {type:guide.items[i].type,title:$('#cardName'+i).value,aliases:$('#cardAlias'+i).value,text:$('#cardText'+i).value}
   })
  }
  const state=guide
  el.textContent=action==='create'?'正在保存…':'正在生成…'
  const r=await api('guide','POST',{action,...guide,options:undefined,items:action==='create'?guide.selected:undefined})
  if(!el.isConnected||state!==guide)return
  if(action==='options'){guide.options=r.items;optionPage()}
  if(action==='cards'){guide.items=r.items;cardPage()}
  if(action==='create'){
   guide.book=r.id;await syncFlow()
   modal('确认逐章生成 · 4 / 4',`<div class="co"><h3>${esc(guide.title)}</h3><p>大纲和 ${guide.selected.length} 份资料已保存。可先打开作品继续修改，或立即生成。每章将依次完成细纲、正文、审校与记忆。</p>${field('guideCount','章节数（1–30）',5,'number')}${field('guideWords','每章字数（300–4000）',1500,'number')}</div>${btn('book','先打开作品','book-open',r.id)}${btn('guideRun','开始逐章生成','play','','primary')}`)
  }
 }finally{el.disabled=false;if(el.isConnected)el.textContent='重试'}
}
Object.assign(deskActions,{
 refShelf,guideBook,backOptions:optionPage,
 seedGuide(id,el){$('#g_'+id).value=el.textContent},
 guideOptions:(id,el)=>guideAction('options',id,el),
 guideCards:(id,el)=>guideAction('cards',id,el),
 prepareBook:(id,el)=>guideAction('create',id,el),
 async guideRun(){
  const id=guide.book,count=+$('#guideCount').value,words=+$('#guideWords').value
  if(!Number.isInteger(words)||words<300||words>4000)throw Error('目标字数应在 300–4000 之间')
  await api('jobs','POST',{action:'start',book:id,mode:'book',prepared:true,count,words,brief:(guide.brief+'\n遵循已确认大纲：'+guide.outline).slice(0,8000)})
  return showJob(id)
 },
 async uploadReference(){
  const input=$('#referenceFile'),f=input.files[0],submit=$('[data-a=uploadReference]'),status=$('#refProgress')
  if(!f||!f.size||f.size>64*1024*1024||!/[.](txt|md|markdown)$/i.test(f.name))throw Error('请选择非空的 TXT 或 Markdown 文件，单本最大 64 MiB。')
  const id=crypto.randomUUID(),size=1024*1024
  submit.disabled=input.disabled=true
  $('#error')?.remove()
  try{
   for(let part=0;part*size<f.size;part++){
    if(!input.isConnected||!dialog.open)return
    status.textContent='正在导入 · '+Math.floor(part*size/f.size*100)+'%'
    const chunk=await new Promise((resolve,reject)=>{
     const reader=new FileReader()
     reader.onerror=()=>reject(Error('无法读取文件'))
     reader.onload=()=>resolve(reader.result.split(',')[1])
     reader.readAsDataURL(f.slice(part*size,(part+1)*size))
    })
    await referenceCall('upload',{id,title:f.name.replace(/\.[^.]+$/,''),bytes:f.size,part,chunk})
   }
   if(input.isConnected&&dialog.open)await refShelf()
  }finally{status.textContent='';submit.disabled=input.disabled=false}
 },
 async readReference(id){
  modal('阅读参考书','<div class="refPager"></div><textarea readonly rows="20" id="refPages"></textarea>'+btn('refShelf','返回参考书','arrow-left'))
  await referencePages($('#refPages'),id,$('.refPager'))
 },
 async deleteReference(id){if(confirm('永久删除这本参考书？')){await referenceCall('delete',{id});await refShelf()}},
 async pickReference(){
  const host=$('#explicitRef'),list=await referenceCall('list')
  if(!list.length)throw Error('请先在书架导入参考书')
  host.innerHTML='<label>本次引用 · 仅提交选中的 1–4000 字<select id="refSource"><option value="">选择参考书</option>'+list.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.title)+'</option>').join('')+'</select></label><div class="refPager"></div><textarea id="refExcerpt" rows="5" readonly></textarea>'+btn('useReference','确认选段','check')+btn('clearReference','取消引用','x')
  $('#refSource').onchange=async e=>{
   const id=e.target.value,box=$('#refExcerpt');box.value='';delete box.dataset.id
   const pager=host.querySelector('.refPager');pager.replaceChildren();pager.dataset.source=id
   if(id)try{await referencePages(box,id,pager)}catch(err){error(err)}
  }
 },
 useReference(){
  const box=$('#refExcerpt'),length=box.selectionEnd-box.selectionStart
  if(!length||length>4000||!box.dataset.id)throw Error('请在参考书中选中 1–4000 字')
  writing.explicitRef={id:box.dataset.id,page:+box.dataset.page,start:box.selectionStart,length}
  $('#explicitRef').innerHTML='本次引用 '+length+' 字 · '+esc($('#refSource').selectedOptions[0].textContent)+btn('clearReference','取消引用','x')
 },
 clearReference(){delete writing.explicitRef;$('#explicitRef').innerHTML=btn('pickReference','本次引用参考书片段','library')}
})

// The shelf, category headers and reference rows use the directory pointer driver.
const rankSelector='.novel[data-rank],[data-rank-type],[data-rank-ref]'
function stopRankClick(e){e.preventDefault();e.stopImmediatePropagation();window.removeEventListener('click',stopRankClick,true)}
function rankGrip(name){
 return writable()?'<button class="chapterGrip rankGrip" title="拖动排序 · 点击更多操作" aria-label="移动或管理 '+esc(name)+'"><span></span></button>':''
}
function refGroups(){
 const hidden=new Set((book.meta.trashedLibraries||[]).filter(x=>!x.volume).map(x=>x.type))
 for(const x of docs())hidden.delete(x.type)
 return rankList([...new Set([...info.types.slice(2,-1),...libraries()])].filter(t=>!hidden.has(t)),'types:'+book.id)
}
const refKey=t=>'refs:'+book.id+':'+t
const libraryFolds=new Map()
function expandedRefs(){
 if(!libraryFolds.has(draftKey+':'+book.id))libraryFolds.set(draftKey+':'+book.id,new Set([category]))
 return libraryFolds.get(draftKey+':'+book.id)
}
function libraryHeader(){
 if(refPicking())return '<div class="pickTools"><div><b>已选 '+chosenRefs.size+'</b>'+btn('selectRefs','全选')+btn('endRefs','取消')+'</div><div>'+btn('moveRefs','换库','folder-input')+btn('trashRefs','移至回收站','trash-2')+'</div></div>'
 return '<header class="libBar"><small>资料库</small><div class="grow"></div>'+btn('foldAllRefs','收起','fold-vertical')+(writable()?btn('beginRefs','多选')+btn('organize','库管理','','types')+btn('libraryAdd','新建','folder-plus'):'')+'</header><div class="libBar">'+btn('knowledgeMap','图谱与检查','network')+specialNav()+'</div>'
}
function renderLibrary(tree){
 const open=expandedRefs(),all=docs()
 tree.innerHTML=refGroups().map(t=>{
  const k=refKey(t),rows=rankList(all.filter(x=>x.type===t),k,x=>x.id)
  return '<div class="volGroup"><div class="volHead rankGroup" data-rank-type="'+esc(t)+'"><button data-a="rankFold" data-id="'+esc(t)+'" aria-expanded="'+open.has(t)+'">'+icon('chevron-down')+icon(isTop('types:'+book.id,t)?'pin':open.has(t)?'folder-open':'folder')+'<b>'+esc(t)+'</b><small>'+rows.length+'</small></button>'+(refPicking()?btn('groupRefs','选库','',t):writable()?btn('new','','plus',t):'')+rankGrip(t)+'</div>'+
  (open.has(t)?'<div class="volBody">'+(rows.map(x=>'<div class="chapterLine" data-rank-ref="'+esc(x.id)+'">'+(refPicking()?btn('toggleRef',x.title,chosenRefs.has(x.id)?'square-check':'square',x.id,chosenRefs.has(x.id)?'chosen':''):btn('open',x.title,isTop(k,x.id)?'pin':'file-text',x.id,x.id===current.id?'chosen':''))+rankGrip(x.title)+'</div>').join('')||'<small class="libEmpty">暂无资料 · 可拖入此处</small>')+'</div>':'')+'</div>'
 }).join('')
 bindChapterDrag(tree,true)
}
function updateRefs(){
 const tree=$('#tree'),pos=tree.scrollTop
 renderLibrary(tree);tree.scrollTop=pos;icons()
}
Object.assign(deskActions,{
 rankFold(t){const set=expandedRefs();if(set.has(t))set.delete(t);else set.add(t);updateRefs()},
 foldAllRefs(){expandedRefs().clear();updateRefs()}
})
function getRankRow(el){
 const {rank,rankRef,rankType}=el.dataset
 if(rankType)return {kind:'type',id:rankType,title:rankType,k:'types:'+book.id}
 const doc=data.get(rank||rankRef)
 return {kind:rank?'book':'ref',id:doc.id,title:doc.title,k:rank?'books':refKey(doc.type),doc}
}
function rankIds(r){
 if(r.kind==='type')return refGroups()
 if(r.kind==='ref')return rankList(docs().filter(x=>x.type===r.doc.type),r.k,x=>x.id).map(x=>x.id)
 const ids=rankList(books(),r.k,x=>x.id).map(x=>x.id)
 const visible=Array.from(document.querySelectorAll('#catalog [data-rank]'),x=>x.dataset.rank)
 const shown=new Set(visible)
 let i=0
 return ids.map(id=>shown.has(id)?visible[i++]:id)
}
let rankBusy=false
async function moveRank(src,{dst,after,pin=false}){
 if(rankBusy||!writable())return
 rankBusy=true
 try{
  let k=src.k,ids=rankIds(src),pins=new Set(prefs().ranks?.[k]?.pinned),ranks={...prefs().ranks}
  const top=pins.has(src.id)
  if(pin){
   if(top)pins.delete(src.id);else pins.add(src.id)
  }else{
   if(!dst||src.id===dst.id&&src.kind===dst.kind)return
   if(src.kind==='ref'&&src.k!==dst.k){
    const type=dst.kind==='type'?dst.id:dst.doc.type
    if(type!==src.doc.type){
     if(!closeRef())return
     await flush()
     const x=data.get(src.id)
     if(!x||x.deleted||x.book!==book.id||pendingDocs.has(x.id)||pendingDocs.has(book.id))throw Error('请先同步资料再移动')
     const moved=await api('ref-move','POST',{id:x.id,rev:x.rev,type})
     data.set(x.id,moved)
     if(current.id===x.id){current=moved;category=type}
     await cacheDocs()
     pins.delete(src.id)
     ranks[k]={order:ids.filter(id=>id!==src.id),pinned:[...pins]}
     k=refKey(type)
     ids=rankIds({...src,k,doc:moved})
     pins=new Set(prefs().ranks?.[k]?.pinned)
     if(top)pins.add(src.id);else pins.delete(src.id)
     expandedRefs().add(type)
    }
   }
   ids=ids.filter(id=>id!==src.id)
   if(dst.kind===src.kind){
    const j=ids.indexOf(dst.id)
    if(j<0)throw Error('目标已变化，请重新拖动')
    const at=j+Number(after),boundary=ids.filter(id=>pins.has(id)).length
    if(at<boundary)pins.add(src.id)
    if(at>boundary)pins.delete(src.id)
    ids.splice(at,0,src.id)
   }else ids.push(src.id)
  }
  ranks[k]={order:ids,pinned:[...pins]}
  await setAppearance({ranks})
  if(src.kind==='book'){
   if($('#sortBook'))$('#sortBook').selectedIndex=0
   renderShelf()
  }else if(category!=='章节')draw()
  const row=[...document.querySelectorAll(rankSelector)].find(el=>getRankRow(el).k===k&&getRankRow(el).id===src.id)
  row?.classList.add('justMoved')
  row?.scrollIntoView({block:'nearest'})
 }finally{rankBusy=false}
}

const leftRowSelector=rankSelector+',#tree .chapterLine,#tree .volHead,#tree .volBody>[data-a=open],.chapterRows .jump'
function showRowMenu(row,x,y){
 if(!row||dialog.open||chapterDrag||$('#gate'))return
 dismissTabMenu()
 const list=[],add=(label,i,run,disabled=false)=>list.push({label,i,run,disabled})
 const call=(a,id='')=>()=>actions(a,id)
 const ranked=row.matches(rankSelector)?getRankRow(row):null
 const write=writable()
 let label
 if(ranked?.kind==='book'){
  const id=ranked.id
  label=ranked.title
  add('继续写作','pen-line',call('book',id))
  add(expandedBooks.has(id)?'收起目录':'展开目录','list',call('unfold',id))
  if(write){
   add('批量管理','list-checks',call('organize','books'))
   add('移至回收站','trash-2',()=>manageOne('books',id))
   add('新建章节','file-plus',call('newInBook',id))
   add('书名、简介与封面','book-open',call('editBook',id))
   add('AI 写作','sparkles',call('composeBook',id))
  }
 }else if(ranked?.kind==='type'){
  const t=ranked.id
  label=t
  add(expandedRefs().has(t)?'收起分类':'展开分类','folder',call('rankFold',t))
  if(write){add('新建资料','file-plus',call('new',t));add('新建分类','folder-plus',call('libraryAdd'))}
  if(write)add('批量管理资料库','list-checks',call('organize','types'))
  if(write)add('移至回收站','trash-2',()=>{if(confirm('将「'+t+'」及库内全部资料移至回收站？'))return dropLibrary(ranked,{trash:true})})
  add('收起全部分类','fold-vertical',call('foldAllRefs'))
 }else if(row.matches('.volHead')){
  const button=row.querySelector('[data-a=foldVolume]'),name=button.dataset.id
  label=name||'未分卷'
  add(button.ariaExpanded==='true'?'收起分卷':'展开分卷','folder',()=>button.click())
  if(write){
   add('卷内新建章节','file-plus',call('volumeChapter',name))
   if(name)add('重命名分卷','pencil',call('renameVolume',name))
   add('管理分卷','list-checks',call('organize','volumes'))
   if(name)add('移至回收站','trash-2',()=>manageOne('volumes',name))
   add('新建分卷','folder-plus',call('volumeNew'))
   if(!batchActive())add('多选章节','list-checks',call('pickMode'))
  }
 }else{
  const id=ranked?.id||row.dataset.chapter||row.dataset.id,doc=data.get(id)
  if(!doc)return
  label=doc.title
  const openThen=a=>async()=>{
   await actions('open',id)
   if(current.id===id&&!$('#gate'))await actions(a,id)
  }
  add(isRef(doc)?'打开资料':'打开章节','file-text',call('open',id))
  if(row.closest('#tree')){
   if(isRef(doc)){
    add('挂载到右边页','panel-right-open',call('mountRef',id))
    if(write){
     add('跨库多选','list-checks',call('beginRefs',id))
     add('管理副链接','link',call('links',id))
     add('移动到其他分类','folder-input',()=>{
      modal('移动资料','<p>'+esc(label)+'</p><select id="moveRefType">'+options(refGroups().filter(t=>t!==doc.type))+'</select>'+btn('rankTransfer','移动','check',id,'primary'))
     })
    }
   }else if(write){
    add('同卷新建章节','file-plus',call('volumeChapter',doc.meta.volume||''))
    if(movableChapter(doc))add('移动或调整顺序','folder-input',call('chooseMove',id))
    add('多选章节','list-checks',()=>{deskActions.pickMode();document.querySelector('#tree [data-id="'+CSS.escape(id)+'"][data-a=pickRow]')?.click()})
   }
   add('历史版本','history',openThen('history'))
   if(write){
    add('重命名','pencil',async()=>{
     await actions('open',id)
     if(current.id===id&&!$('#gate')){title.focus();title.select()}
    })
    add('移至回收站','trash-2',openThen('delete'))
   }
  }
 }
 if(ranked&&write){
  const {id,k}=ranked,pinned=!!isTop(k,id)
  add(pinned?'取消置顶':'置顶','pin',()=>moveRank(ranked,{pin:true}))
  const ids=rankIds(ranked).filter(i=>!!isTop(k,i)===pinned),pos=ids.indexOf(id)
  for(const d of [-1,1]){
   const next=ids[pos+d]
   add(d<0?'上移':'下移',d<0?'arrow-up':'arrow-down',()=>moveRank(ranked,{dst:{...ranked,id:next},after:d>0}),!next)
  }
 }
 const menu=document.createElement('div')
 menu.id='tabPopup';menu.setAttribute('role','menu')
 menu.innerHTML='<strong>'+esc(label)+'</strong>'+list.map(({label,i,disabled},n)=>'<button role="menuitem" data-op="'+n+'" '+(disabled?'disabled':'')+'>'+icon(i)+esc(label)+'</button>').join('')
 document.body.append(menu);icons()
 menu.style.left=Math.max(6,Math.min(x,innerWidth-menu.offsetWidth-8))+'px'
 menu.style.top=Math.max(6,Math.min(y,innerHeight-menu.offsetHeight-8))+'px'
 menu.onclick=async e=>{
  e.stopPropagation()
  const b=e.target.closest('button')
  if(!b)return
  dismissTabMenu()
  try{await list[b.dataset.op].run()}catch(err){error(err)}
 }
 menu.querySelector('button:enabled')?.focus({preventScroll:true})
}
deskActions.rankTransfer=async id=>{
 const row=[...document.querySelectorAll('[data-rank-ref]')].find(r=>r.dataset.rankRef===id)
 if(!row)throw Error('请重新选择资料')
 const type=$('#moveRefType').value
 dialog.close()
 await moveRank(getRankRow(row),{dst:{kind:'type',id:type}})
}
document.addEventListener('contextmenu',e=>{
 const row=e.target.closest(leftRowSelector)
 if(!row)return
 e.preventDefault();showRowMenu(row,e.clientX,e.clientY)
})
document.addEventListener('click',e=>{
 const grip=e.target.closest('.rankGrip')
 if(!grip)return
 e.stopPropagation()
 const r=grip.getBoundingClientRect()
 showRowMenu(grip.closest(rankSelector),r.left,r.bottom)
},true)
document.addEventListener('pointerdown',e=>{
 const row=e.target.closest(leftRowSelector)
 if(!row||e.pointerType!=='touch'||e.target.closest('.chapterGrip'))return
 const cancel=()=>{clearTimeout(timer);for(const name of events)window.removeEventListener(name,cancel,true)}
 const events=['pointerup','pointermove','pointercancel','contextmenu']
 const timer=setTimeout(()=>{
  cancel()
  if(row.isConnected){
   showRowMenu(row,e.clientX,e.clientY)
   row.addEventListener('click',stopRankClick,{capture:true,once:true})
   setTimeout(()=>row.removeEventListener('click',stopRankClick,true),700)
  }
 },520)
 for(const name of events)window.addEventListener(name,cancel,true)
},true)

async function referencePages(box,id,bar){
 let index=0,serial=0
 async function show(page){
  const n=++serial
  delete box.dataset.id;box.value=''
  const r=await referenceCall('page',{id,page})
  if(n!==serial||!box.isConnected||bar.dataset.source!==id)return
  index=r.page
  box.value=r.body;box.scrollTop=0;box.dataset.page=index;box.dataset.id=id
  bar.innerHTML='<button type="button" '+(index?'':'disabled')+'>上一页</button><label>第 <input type="number" min="1" max="'+r.pages+'" value="'+(index+1)+'"> / '+r.pages+' 页</label><button type="button" '+(index+1<r.pages?'':'disabled')+'>下一页</button>'
  bar.firstElementChild.onclick=()=>show(index-1).catch(error)
  bar.lastElementChild.onclick=()=>show(index+1).catch(error)
  bar.querySelector('input').onchange=e=>show(Math.max(0,Math.min(r.pages-1,Math.trunc(+e.target.value)-1))).catch(error)
 }
 bar.dataset.source=id
 await show(0)
}

const chosenRefs=new Set()
let refPickBook=''
function refPicking(){return !!book&&refPickBook===book.id&&category!=='章节'}
function resetRefPicks(){refPickBook='';chosenRefs.clear()}
function libraryBin(){
 return (book?.meta.trashedLibraries||[]).map(x=>btn(x.volume?'restoreVolume':'restoreLibrary',(x.volume?'恢复分卷 · ':'恢复资料库 · ')+''+x.type+'（'+x.count+'）','folder',x.id,'row')).join('')
}
function toggleRefs(only){
 const ids=docs().filter(x=>isRef(x)&&(!only||x.type===only)).map(x=>x.id)
 const drop=ids.every(id=>chosenRefs.has(id))
 for(const id of ids)if(drop)chosenRefs.delete(id);else chosenRefs.add(id)
 draw()
}
Object.assign(deskActions,{
 beginRefs(id){resetRefPicks();refPickBook=book.id;if(id)chosenRefs.add(id);draw()},
 endRefs(){resetRefPicks();draw()},
 selectRefs(){toggleRefs()},
 groupRefs(t){toggleRefs(t)},
 toggleRef(id){if(chosenRefs.has(id))chosenRefs.delete(id);else chosenRefs.add(id);draw()},
 moveRefs(){
  if(!chosenRefs.size)throw Error('请先勾选资料')
  modal('移动所选资料','<label>目标资料库<select id="refDestination">'+options(refGroups())+'</select></label>'+btn('commitRefs','移动','check','','primary'))
 },
 commitRefs(){return batchRefs({type:$('#refDestination').value})},
 trashRefs(){return batchRefs({trash:true})},
 restoreLibrary(restore){return batchRefs({restore})}
})
async function dropLibrary(src,dest){
 if(src.kind==='book')return moveRank(src,dest)
 if(src.kind==='type'&&dest.trash)return batchRefs({group:src.id})
 if(src.kind==='ref'){
  if(refPicking())chosenRefs.add(src.id)
  if(dest.trash)return batchRefs({trash:true},refPicking()?chosenRefs:new Set([src.id]))
  if(refPicking())return batchRefs({type:dest.dst.kind==='type'?dest.dst.id:dest.dst.doc.type,anchor:dest.dst.doc?.id,after:dest.after})
 }
 return moveRank(src,dest)
}
async function batchRefs(opts,ids=chosenRefs){
 if(rankBusy||!writable()||!closeRef())return
 rankBusy=true
 const main=$('main'),was=main.inert;main.inert=true
 try{
  const root=book.id
  finishProse();await savePane();await flush()
  if(root!==book.id||pendingDocs.size)throw Error('请先完成同步')
  const all=docs().filter(isRef)
  const selected=opts.restore?[]:refGroups().flatMap(t=>rankList(all.filter(x=>x.type===t&&(opts.group?t===opts.group:ids.has(x.id))),refKey(t),x=>x.id))
  if(!selected.length&&!opts.group&&!opts.restore)throw Error('请先选择资料')
  const versions=selected.map(x=>[x.id,x.rev])
  const {items}=await api('ref-batch','POST',{book:root,rev:book.rev,versions,...opts})
  items.forEach(x=>data.set(x.id,x))
  await cacheDocs()
  if(book.id!==root)return
  book=data.get(root);current=data.get(current.id)
  if(opts.group||opts.restore||opts.type)expandedRefs().add(opts.type||category)
  if(opts.type){
   const k=refKey(opts.type),set=new Set(selected.map(x=>x.id))
   const order=rankList(docs().filter(x=>x.type===opts.type&&!set.has(x.id)),k,x=>x.id).map(x=>x.id)
   const idx=order.indexOf(opts.anchor)
   order.splice(idx<0?order.length:idx+Number(opts.after||false),0,...set)
   await setAppearance({ranks:{...prefs().ranks,[k]:{order,pinned:prefs().ranks?.[k]?.pinned||[]}}})
  }
  if(dialog.open)dialog.close()
  resetRefPicks()
  if(current.deleted){select(chapters()[0]||book);category='人物'}
  else if(isRef(current))category=current.type
  draw()
  toast(opts.restore?'已恢复资料库':opts.type?'已移至「'+opts.type+'」':'已移至回收站，可随时恢复')
 }finally{rankBusy=false;main.inert=was}
}
