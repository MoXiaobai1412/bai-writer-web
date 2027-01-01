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
 specialBrowse(){
  const entries=specialLibrary(book,docs())
  modal('特殊资料',`<div class="specialGroup">${specialTypes.map((type,i)=>{
   const list=entries.filter(x=>x.kind===i)
   return `<details><summary>${icon(specialIcons[i])}${type}<small>${list.length} 项</small></summary>${btn('openSpecial','管理'+type,'arrow-up-right',i,'row')}
   ${list.map(x=>btn('pickSpecial',x.title,specialIcons[i],i+':'+x.id,'row')).join('')}</details>`
  }).join('')}</div>${btn('stateHistory','人物状态回档','history','','row')}${btn('summarizePlot','AI 归纳','sparkles','','primary')}`)
 },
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

