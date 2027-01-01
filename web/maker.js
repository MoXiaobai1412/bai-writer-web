const isTop=(k,id)=>prefs().ranks?.[k]?.pinned?.includes(id)
function rankList(items,k,id=x=>x,manual=true){
 const order=prefs().ranks?.[k]?.order||[]
 const index=new Map(order.map((x,i)=>[x,i]))
 return items.sort((a,b)=>Number(!!isTop(k,id(b)))-Number(!!isTop(k,id(a)))||(manual?(index.get(id(a))??Infinity)-(index.get(id(b))??Infinity):0))
}
async function saveRank(k,order,pinned){
 await setAppearance({ranks:{...prefs().ranks,[k]:{order,pinned}}})
 if(k==='books'){if($('#sortBook'))$('#sortBook').selectedIndex=0;renderShelf()}
 else draw()
}
let movingBook
document.addEventListener('dragstart',e=>{movingBook=e.target.closest('[data-rank]')?.dataset.rank})
document.addEventListener('dragend',()=>movingBook=null)
document.addEventListener('dragover',e=>{if(movingBook&&e.target.closest('[data-rank]'))e.preventDefault()})
document.addEventListener('drop',e=>{
 const dst=e.target.closest('[data-rank]')?.dataset.rank,src=movingBook
 if(!src||!dst||src===dst)return
 e.preventDefault()
 if(!!isTop('books',src)!==!!isTop('books',dst))return toast('请先在排序置顶中调整置顶状态')
 const order=[...document.querySelectorAll('#catalog [data-rank]')].map(el=>el.dataset.rank)
 const i=order.indexOf(dst)
 order.splice(order.indexOf(src),1);order.splice(i,0,src)
 for(const x of books())if(!order.includes(x.id))order.push(x.id)
 saveRank('books',order,prefs().ranks?.books?.pinned||[]).catch(error)
})
function orderHub(kind){
 const k=kind==='books'?'books':kind==='types'?'types:'+book.id:'refs:'+book.id+':'+category
 const list=kind==='books'?books():kind==='types'?[...new Set([...info.types.slice(2,-1),...libraries()])].map(t=>({id:t,title:t})):docs().filter(x=>x.type===category)
 const items=rankList(list,k,x=>x.id),pins=new Set(prefs().ranks?.[k]?.pinned)
 modal('排序与置顶','<p>拖动同组条目调整顺序，或用箭头移动。置顶组始终靠前。</p><div id="rankRows" class="co"></div>'+btn('applyRank','保存顺序','check','','primary'))
 const root=$('#rankRows')
 let from
 function move(i,j){
  if(!items[j]||pins.has(items[i].id)!==pins.has(items[j].id))return
  items.splice(j,0,...items.splice(i,1));render()
 }
 function render(){
  items.sort((a,b)=>Number(pins.has(b.id))-Number(pins.has(a.id)))
  root.innerHTML=items.map((x,i)=>`<div draggable="true" data-i="${i}" class="coTop"><b>⠿　${esc(x.title)}</b><button data-op="pin" class="${pins.has(x.id)?'coSelected':''}">${pins.has(x.id)?'取消置顶':'置顶'}</button><button data-op="up" aria-label="上移">↑</button><button data-op="down" aria-label="下移">↓</button></div>`).join('')
 }
 const idx=e=>Number(e.target.closest('[data-i]')?.dataset.i)
 root.ondragstart=e=>from=idx(e);root.ondragover=e=>e.preventDefault()
 root.ondrop=e=>{e.preventDefault();if(items[from])move(from,idx(e))}
 root.onclick=e=>{
  const op=e.target.dataset.op,i=idx(e)
  if(!op)return
  if(op==='pin'){const id=items[i].id;pins.has(id)?pins.delete(id):pins.add(id);render()}
  else move(i,i+(op==='up'?-1:1))
 }
 render()
 dialog.querySelector('[data-a=applyRank]').onclick=async e=>{
  e.stopPropagation()
  try{await saveRank(k,items.map(x=>x.id),[...pins]);dialog.close()}catch(err){error(err)}
 }
}
const referenceCall=(action,params={})=>api('reference','POST',{action,...params})
async function refShelf(){
 const items=await referenceCall('list')
 modal('参考书',`<div class="co"><p>仅上传有权使用的 TXT 或 Markdown 文件（UTF-8，最大 7 MiB）。参考书独立存放，不参与普通 AI 检索。请在 AI 写作中明确选择需要参考的片段。</p>
 <input id="referenceFile" type="file" accept=".txt,.md,.markdown">${btn('uploadReference','导入参考书','upload','','coMain')}
 ${items.map(x=>'<div class="coCard"><small>参考书 · '+x.size+' 字符</small><div class="coTop"><b>'+esc(x.title)+'</b>'+btn('readReference','阅读','book-open',x.id)+btn('deleteReference','删除','trash-2',x.id)+'</div></div>').join('')}</div>`)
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
 orderHub,refShelf,guideBook,backOptions:optionPage,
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
  const f=$('#referenceFile').files[0]
  if(!f||f.size>7*1024*1024||!/[.](txt|md|markdown)$/i.test(f.name))throw Error('请选择不超过 7 MiB 的 TXT 或 Markdown')
  await referenceCall('add',{title:f.name.replace(/\.[^.]+$/,''),text:new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())});await refShelf()
 },
 async readReference(id){
  const r=await referenceCall('read',{id})
  modal('参考书 · '+r.title,'<textarea readonly rows="20" id="refPages"></textarea>'+btn('refShelf','返回参考书','arrow-left'))
  $('#refPages').value=r.body
 },
 async deleteReference(id){if(confirm('永久删除这本参考书？')){await referenceCall('delete',{id});await refShelf()}},
 async pickReference(){
  const host=$('#explicitRef'),list=await referenceCall('list')
  if(!list.length)throw Error('请先在书架导入参考书')
  host.innerHTML='<label>本次引用 · 仅提交选中的 1–4000 字<select id="refSource"><option value="">选择参考书</option>'+list.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.title)+'</option>').join('')+'</select></label><textarea id="refExcerpt" rows="5" readonly></textarea>'+btn('useReference','确认选段','check')+btn('clearReference','取消引用','x')
  $('#refSource').onchange=async e=>{
   const id=e.target.value,box=$('#refExcerpt');box.value='';delete box.dataset.id
   if(id)try{const r=await referenceCall('read',{id});if(e.target.value===id){box.value=r.body;box.dataset.id=id}}catch(err){error(err)}
  }
 },
 useReference(){
  const box=$('#refExcerpt'),length=box.selectionEnd-box.selectionStart
  if(!length||length>4000||!box.dataset.id)throw Error('请在参考书中选中 1–4000 字')
  writing.explicitRef={id:box.dataset.id,start:box.selectionStart,length}
  $('#explicitRef').innerHTML='本次引用 '+length+' 字 · '+esc($('#refSource').selectedOptions[0].textContent)+btn('clearReference','取消引用','x')
 },
 clearReference(){delete writing.explicitRef;$('#explicitRef').innerHTML=btn('pickReference','本次引用参考书片段','library')}
})
