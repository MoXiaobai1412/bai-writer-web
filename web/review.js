;(()=>{
 const modes={
  dialogue:{title:'对白流畅度检验',icon:'messages-square',lead:'按场景逐句检验对白，每 12 句候选台词调用一次模型。',topics:['接话与潜台词','人物口吻','信息灌输'],hint:'例如，鲸鲸故意模仿人类幼崽，保留她偶尔露出的机械语气。'},
  optimize:{title:'优化建议',icon:'message-square-plus',lead:'把优化建议写在原句旁',topics:['精简赘述','对白自然度','画面与节奏'],hint:'例如，保留角色口癖，重点看对白和重复叙述。'},
  reader:{title:'读者试读',icon:'book-open-check',lead:'第一次读到这里，哪一句让我想追下去？',topics:['开场吸引力','阅读节奏','章末悬念'],hint:'例如，初次登场的人物会不会太多？',next:'读完还想问'},
  knowledge:{title:'人物知情检查',icon:'user-round-search',lead:'分清人物亲眼所见、听说和推测的事。',topics:['秘密泄露','视角切换','知情时间'],hint:'例如，梁宇什么时候才知道鲸鲸的身份？',next:'下一场要留意'}
 }
 let state
 const region=s=>s.start===s.at?s.doc.text:s.doc.text.slice(s.start,s.at)
 const infoLine=s=>`<div class="rvMeta">${icon(s.mode.icon)}<b>${esc(s.doc.title)}</b><span>${s.start===s.at?'本章':'选段'} · ${count(region(s))} 字</span></div>`
 function view(s,html){
  modal(s.mode.title,`<div id="reviewPanel">${infoLine(s)}${html}</div>`)
  $('.dialogContent').scrollTop=0
 }
 function setup(s){
  view(s,`<div class="rvIntro"><strong>${s.mode.lead}</strong><p>结合前情和资料定位原句。只有你采纳的改写才会写入正文。</p></div>
   <label>关注点（可选）<textarea id="reviewFocus" maxlength="1000" rows="3" placeholder="${esc(s.mode.hint)}">${esc(s.request)}</textarea></label>
   <div class="rvBar">${s.mode.topics.map(t=>btn('reviewTopic',t,'plus',t)).join('')}</div>
   ${btn('reviewRun',s.action==='optimize'?'生成批注':'开始'+s.mode.title,'sparkles','','primary')}`)
 }
 async function open(action){
  if(current?.type!=='章节')throw Error('请打开章节后使用')
  if(!closeRef())return
  finishProse()
  await flush()
  const s={doc:current,start:body.selectionStart,at:body.selectionEnd,action,mode:modes[action],request:''}
  if(!region(s).trim()||region(s).length>24000)throw Error('请选中 1 至 24000 字符的正文')
  state=s
  setup(s)
 }
 function card(item,i,s){
  const pos=s.doc.text.slice(0,item.start).split('\n').length
  return `<div class="rvCard" data-review="${i}">
   <div class="rvBar rvHeading"><button data-a="rvExpand" data-id="${i}" aria-expanded="${i===0}">${icon('chevron-right')}<b>${esc(item.label)}</b><span>${esc(item.quote)}</span></button>${btn('reviewLocate','第 '+pos+' 行','locate-fixed',i)}</div>
   <div class="rvDetail" ${i===0?'':'hidden'}>
   ${item.flow?`<div class="lineVerdict"><span>流畅度 · ${esc(item.flow)}</span><span>人设 · ${esc(item.voice)}</span></div>`:''}
   <blockquote>${esc(item.quote)}</blockquote>
   <div>${esc(item.note)}</div>
   ${item.citation?`<details><summary>查阅依据 · ${esc(item.citation.source)}</summary>${esc(item.citation.evidence)}</details>`:''}
   ${item.text?`<label>建议改写 · 可编辑<textarea class="rvText" rows="3" maxlength="3000">${esc(item.text)}</textarea></label>
    <div class="rvBar rvApply">${btn('reviewPatch','采纳改写','check',i,'solid')}</div>`:''}
  </div></div>`
 }
 function results(s,r){
  s.items=r.items
  const status=window.reasonLabel?.(r.reasoning)
  view(s,`<div class="rvIntro">${esc(r.summary)}${r.next?`<p><b>${s.mode.next}</b>　${esc(r.next)}</p>`:''}</div>
   <div class="rvBar"><small>${r.items.length} 条可定位点评${status?' · '+esc(status):''}</small>${btn('reviewAgain','调整关注点','rotate-cw')}</div>
   ${r.warning?'<p>'+esc(r.warning)+'</p>':''}
   ${r.items.map((item,i)=>card(item,i,s)).join('')}`)
 }
 function ensureFresh(s){
  if(s!==state||s.doc!==current||dirty||saving||body.value!==s.doc.text)throw Error('原稿已变动，请重新打开检查')
 }
 async function dialogueRun(s,signal,active){
  const items=[]
  let total=1,skipped=0,missing=0,boundary=false
  for(let batch=0;batch<total;batch++){
   const label=$('#dialogueProgress')
   if(label)label.textContent=batch?'正在检验第 '+(batch+1)+' / '+total+' 批对白':'正在提取场景并检验对白'
   const r=await api('ideas','POST',{action:'dialogue',source:s.doc.id,rev:s.doc.rev,book:s.doc.book,start:s.start,at:s.at,request:s.request,batch},signal)
   if(!active()||signal.aborted)return
   ensureFresh(s)
   total=r.total
   skipped+=r.skipped||0;missing+=r.missing||0
   if(boundary&&r.items.length)r.items[0].newScene=true
   boundary=r.pendingScene||boundary&&!r.items.length
   items.push(...r.items)
  }
  s.items=items
  const scenes=[]
  let issues=0
  items.forEach((item,i)=>{
   if(!scenes.length||item.newScene)scenes.push({name:item.scene||'场景 '+(scenes.length+1),html:'',count:0,issues:0})
   const group=scenes.at(-1)
   group.count++
   if(item.flow==='生硬'||item.voice==='偏离'){issues++;group.issues++}
   group.html+=card(item,i,s)
  })
  const summary=items.length?scenes.length+' 个场景 · '+items.length+' 句对白 · '+issues+' 句建议调整':'没有识别到人物对白'
  view(s,`<div class="rvIntro"><strong>${summary}</strong>
   ${!items.length?'<p>支持引号对白、人物名加冒号和破折号开头的对白。请检查所选范围。</p>':''}
   ${skipped?'<p>已略过 '+skipped+' 处非对白内容。</p>':''}
   ${missing?'<p>'+missing+' 句缺少有效点评，已标为待核实。</p>':''}</div>
   <div class="rvBar">${btn('reviewAgain','调整关注点','rotate-cw')}</div>
   ${scenes.map((g,i)=>`<details class="dialogueScene" open><summary>${i+1} · ${esc(g.name)}<small>${g.count} 句 · ${g.issues} 处建议</small></summary>${g.html}</details>`).join('')}`)
 }
 async function run(){
  const s=state
  if(s.pending)return
  ensureFresh(s)
  s.request=$('#reviewFocus').value.trim()
  const controller=new AbortController()
  s.pending=controller
  const stop=()=>controller.abort()
  dialog.addEventListener('close',stop,{once:true})
  view(s,`<div class="rvIntro" role="status"><span id="dialogueProgress">正在对照前情和原文…</span> <span id="reviewElapsed">0</span> 秒<progress aria-label="正在检查"></progress></div>
   <div class="rvBar">${btn('reviewStop','停止检查','circle-stop')}</div>`)
  const panel=$('#reviewPanel'),clock=$('#reviewElapsed'),began=Date.now()
  const timer=setInterval(()=>clock.textContent=Math.floor((Date.now()-began)/1000),1000)
  const active=()=>s===state&&dialog.open&&panel.isConnected
  try{
   if(s.action==='dialogue')return await dialogueRun(s,controller.signal,active)
   const r=await api('ideas','POST',{action:s.action,source:s.doc.id,rev:s.doc.rev,book:s.doc.book,start:s.start,at:s.at,request:s.request},controller.signal)
   if(!active()||controller.signal.aborted)return
   ensureFresh(s)
   if(s.action==='optimize')return await addSuggestions(s.doc,r)
   results(s,r)
  }catch(e){
   if(active()){
    setup(s)
    if(!controller.signal.aborted)error(e)
   }
  }finally{
   clearInterval(timer)
   dialog.removeEventListener('close',stop)
   s.pending=null
  }
 }
 async function patch(i){
  const s=state
  if(s.pending||!writable())return
  ensureFresh(s)
  const item=s.items[i],node=$('[data-review="'+i+'"]'),input=node.querySelector('textarea')
  const undo=item.applied,from=undo?item.text:item.quote,to=undo?item.quote:input.value
  if(!to.trim()||to===from)throw Error('请输入与原句不同的改写')
  if(s.doc.text.slice(item.start,item.end)!==from)throw Error('原句位置已变化，请重新检查')
  const text=s.doc.text.slice(0,item.start)+to+s.doc.text.slice(item.end)
  const buttons=dialog.querySelectorAll('button')
  buttons.forEach(b=>b.disabled=true)
  input.disabled=true
  dialog.oncancel=e=>e.preventDefault()
  s.pending=true
  $('#error')?.remove()
  try{
   const saved=await put({...s.doc,text})
   body.setSelectionRange(item.start,item.end)
   body.value=saved.text
   recordEdit({inputType:'reviewPatch'})
   current=s.doc=saved
   const delta=to.length-from.length
   for(const other of s.items)if(other.start>=item.end){
    other.start+=delta
    other.end+=delta
   }
   if(s.start!==s.at)s.at+=delta
   else s.start=s.at=0
   item.end+=delta
   body.setSelectionRange(item.start,item.end)
   if(!undo)item.text=to
   item.applied=!undo
   input.readOnly=item.applied
   node.classList.toggle('rvApplied',item.applied)
   node.querySelector('.rvApply').innerHTML=item.applied?`<small>已写入正文</small>${btn('reviewPatch','撤销此处','undo-2',i)}`:btn('reviewPatch','采纳改写','check',i,'solid')
   s.items.forEach((x,j)=>{if(x.start>item.start)$('[data-review="'+j+'"] [data-a=reviewLocate]').innerHTML=icon('locate-fixed')+'第 '+saved.text.slice(0,x.start).split('\n').length+' 行'})
   $('.rvMeta').outerHTML=infoLine(s)
   stats();icons()
  }catch(e){
   node.querySelector('.rvApply small')?.remove()
   const warn=document.createElement('small')
   warn.textContent=e.status===409?'其他设备已改稿，请关闭后同步':e.message
   node.querySelector('.rvApply').prepend(warn)
  }finally{
   s.pending=null
   dialog.oncancel=null
   buttons.forEach(b=>b.disabled=false)
   input.disabled=false
  }
 }
 Object.assign(deskActions,{
  dialogue:()=>open('dialogue'),optimize:()=>open('optimize'),reader:()=>open('reader'),knowledge:()=>open('knowledge'),
  reviewTopic(t){
   const input=$('#reviewFocus')
   if(!input.value.includes(t))input.value=(input.value.trim()?input.value.trim()+'，':'')+t
   input.focus()
  },
  reviewRun:run,
  reviewStop(){state.pending?.abort()},
  reviewAgain(){setup(state)},
  rvExpand(i){
   const node=$('[data-review="'+i+'"]'),detail=node.querySelector('.rvDetail')
   detail.hidden=!detail.hidden
   node.querySelector('[data-a=rvExpand]').setAttribute('aria-expanded',String(!detail.hidden))
  },
  reviewPatch:patch,
  reviewLocate(i){
   ensureFresh(state)
   const {start,end}=state.items[i]
   dialog.close()
   document.body.classList.remove('showright')
   body.focus()
   body.setSelectionRange(start,end)
   const probe=body.cloneNode()
   probe.id='reviewMeasure'
   const css=getComputedStyle(body)
   for(const key of ['font','letterSpacing','lineHeight','paddingTop','paddingLeft','paddingRight','wordBreak','whiteSpace','overflowWrap','boxSizing'])probe.style[key]=css[key]
   probe.style.cssText+=';position:fixed;visibility:hidden;height:0;min-height:0;padding-bottom:0;border:0;width:'+body.clientWidth+'px;overflow:hidden'
   probe.value=body.value.slice(0,start)
   document.body.append(probe)
   body.scrollTop=Math.max(0,probe.scrollHeight-body.clientHeight*.4)
   probe.remove()
   highlight()
  }
 })
})()

let activeComment=-1,commentFilter='待处理',commentDoc=''
const noteDrafts=new Map()
function markPosition(m,text=body.value){
 if(!m.quote)return Math.min(m.pos,text.length)
 if(!m.detached&&text.startsWith(m.quote,m.pos))return m.pos
 if(m.ai)return -1
 if(m.detached)return -1
 const i=text.indexOf(m.quote)
 return i===text.lastIndexOf(m.quote)?i:-1
}
// Follow insertions before a range. If an edit crosses the quote, keep the note but
// require an exact match at the edit site before enabling a replacement again.
function shiftComments(before,after,items){
 let a=0,b=before.length,c=after.length
 while(a<b&&a<c&&before[a]===after[a])a++
 while(b>a&&c>a&&before[b-1]===after[c-1]){b--;c--}
 return items.map(m=>{
  const start=m.detached?m.pos:markPosition(m,before)
  if(start<0)return {...m,detached:true}
  const pos=m.detached?start:start>=b?start+c-b:start
  const overlap=start<b&&start+m.quote.length>a
  const detached=overlap&&!m.detached||m.detached&&!after.startsWith(m.quote,pos)
  return {...m,pos,detached}
 })
}
function paintComments(){
 const ranges=marks().flatMap((m,i)=>{
  if(m.done||m.bookmark||!m.quote)return []
  const start=markPosition(m)
  return start<0?[]:[{start,end:start+m.quote.length,i,ai:m.ai}]
 }).sort((a,b)=>a.start-b.start)
 if(!ranges.length)return
 const walker=document.createTreeWalker(mirror,NodeFilter.SHOW_TEXT),nodes=[]
 let node,offset=0,k=0
 while(node=walker.nextNode())nodes.push(node)
 for(const t of nodes){
  const end=offset+t.length
  while(k<ranges.length&&ranges[k].end<=offset)k++
  if(k>=ranges.length)break
  const hits=[]
  for(let j=k;j<ranges.length&&ranges[j].start<end;j++)if(ranges[j].end>offset)hits.push(ranges[j])
  if(hits.length){
   const cuts=[...new Set([offset,end,...hits.flatMap(x=>[Math.max(x.start,offset),Math.min(x.end,end)])])].sort((a,b)=>a-b)
   const frag=document.createDocumentFragment()
   for(let i=1;i<cuts.length;i++){
    const p=cuts[i-1],str=t.data.slice(p-offset,cuts[i]-offset)
    const hit=hits.find(x=>x.i===activeComment&&x.start<=p&&x.end>p)||hits.find(x=>x.start<=p&&x.end>p)
    if(!hit){frag.append(str);continue}
    const span=document.createElement('span')
    span.className='noteRange'+(hit.ai?' aiRange':'')+(hit.i===activeComment&&tab==='comments'?' activeRange':'')
    span.dataset.mark=hit.i;span.textContent=str;frag.append(span)
   }
   t.replaceWith(frag)
  }
  offset=end
 }
}
function focusComment(i,locate=false){
 const m=marks()[i]
 if(!m)return
 activeComment=+i
 const box=$('#commentList')
 if(box){
  box.querySelectorAll('.noteCard').forEach(card=>card.classList.toggle('picked',+card.dataset.index===+i))
  const card=box.querySelector('.picked')
  if(card?.querySelector('.noteFold'))card.querySelector('.noteFold').open=true
  if(card){const r=card.getBoundingClientRect(),s=box.getBoundingClientRect();if(r.top<s.top||r.bottom>s.bottom)box.scrollTop+=r.top-s.top-6}
 }
 highlight()
 if(!locate)return
 const pos=markPosition(m)
 if(pos<0)return toast('原句已修改，可重新选择正文并关联')
 if(innerWidth<=1120)document.body.classList.remove('showright')
 body.focus();body.setSelectionRange(pos,pos+m.quote.length)
 const span=mirror.querySelector('[data-mark="'+i+'"]')
 if(span)body.scrollTop+=span.getBoundingClientRect().top-mirror.getBoundingClientRect().top-body.clientHeight*.35
 else{
  const range=document.createRange(),walk=document.createTreeWalker(mirror,NodeFilter.SHOW_TEXT)
  let n,left=pos
  while(n=walk.nextNode()){
   if(left<=n.length){range.setStart(n,left);range.collapse(true);body.scrollTop+=range.getBoundingClientRect().top-mirror.getBoundingClientRect().top-body.clientHeight*.35;break}
   left-=n.length
  }
 }
}
function commentPanel(){
 if(commentDoc!==current.id){commentDoc=current.id;activeComment=-1;commentFilter='待处理'}
 const list=marks().map((m,i)=>({m,i,pos:markPosition(m)})).filter(({m})=>commentFilter==='全部'||(commentFilter==='已解决'?m.done:!m.done))
 list.sort((a,b)=>Number(!!b.m.star)-Number(!!a.m.star)||a.pos-b.pos)
 $('#right').innerHTML=`<div class="commentHead"><b>批注 · ${marks().filter(m=>!m.done).length}</b><div class="grow"></div>${btn('allMarks','全书','list')}<button data-a="hideComments" aria-label="关闭批注">${icon('x')}</button></div>
 <div class="commentCompose"><small id="quoteLabel"></small><textarea id="remark" maxlength="3000" rows="2" placeholder="选中原句，写下批注…">${esc(noteDrafts.get(current.id)||'')}</textarea>
 <div class="noteButtons">${btn('markAdd','书签','bookmark')}${btn('markAdd','发布批注','send','note','solid')}</div></div>
 <div class="commentHead"><select id="noteFilter" aria-label="筛选批注">${options(['待处理','已解决','全部'],commentFilter)}</select>${btn('optimize','优化建议','sparkles')}</div>
 ${marks().some(m=>m.ai&&!m.done)?btn('noteReview','列表审批 · '+marks().filter(m=>m.ai&&!m.done).length,'list-checks','','noteReviewLink'):''}
 <div id="commentList"  class="scroll grow">${list.map(({m,i,pos})=>`<div class="noteCard ${i===activeComment?'picked':''}" data-index="${i}">
 <div class="commentHead"><b>${m.ai?'AI · '+esc(m.label):m.bookmark?'书签':'我的批注'}</b><div class="grow"></div>
 ${!m.done?btn('editNote','','pen-line',i):''}<button title="标为重要" data-a="toggleMark" data-id="s${i}" class="${m.star?'starred':''}">${icon('star')}</button>
 <button title="删除批注" data-a="toggleMark" data-id="d${i}">${icon('trash-2')}</button></div>
 <button class="noteQuote" data-a="findMark" data-id="${i}">${pos<0?'原句已变化 · ':''}${esc(m.quote||'定位到书签')}</button>
 ${m.ai?'<details class="noteFold" '+(activeComment===i?'open':'')+'><summary>说明与建议</summary>':''}<p>${esc(m.note)}</p>${m.suggestion?`<div class="suggested"><small>${m.applied?'已采纳':'建议改为'}</small><p>${esc(m.suggestion)}</p></div>`:''}
 ${m.ai?'</details>':''}${(m.replies||[]).map(r=>`<div class="noteReply"><small>回复</small><p>${esc(r)}</p></div>`).join('')}
 <div class="noteButtons">
 ${!m.done&&m.suggestion&&!m.applied&&pos>=0?btn('acceptNote','采纳','check',i,'solid'):''}
 ${pos<0&&!m.ai?btn('reattachNote','关联选段','link',i):''}
 ${btn('replyNote','回复','message-square',i)}${btn('toggleMark',m.done?'重新打开':m.ai?'忽略':'解决',m.done?'rotate-ccw':'check-check',i)}
 </div></div>`).join('')||'<p class="emptyNotes">这里暂无批注。选中一句正文后发布批注，或使用「优化建议」。</p>'}</div>`
 $('#remark').oninput=e=>noteDrafts.set(current.id,e.target.value)
 $('#noteFilter').onchange=e=>{commentFilter=e.target.value;commentPanel()}
 for(const el of document.querySelectorAll('[data-a=editNote]'))el.title='编辑批注'
 updateQuoteLabel();icons()
}
function updateQuoteLabel(){
 const line=$('#quoteLabel')
 if(line)line.textContent=body.selectionStart===body.selectionEnd?'光标所在句 · 可选中一段正文':'已选 '+(body.selectionEnd-body.selectionStart)+' 字'
}
function showComments(i=-1){
 if(current.type!=='章节')throw Error('请先打开章节')
 if(!closeRef())return
 dialog.close();document.body.classList.remove('focus')
 document.body.classList.toggle('showright',innerWidth<=1120)
 tab='comments';commentDoc=current.id;activeComment=i
 if(i>=0)commentFilter=marks()[i]?.done?'已解决':'待处理'
 commentPanel()
 if(i>=0)focusComment(i)
}
async function writeNotes(items,i=-1,applied=false){
 if(!writable())throw Error('只读权限')
 current={...current,meta:{...current.meta,marks:items}}
 if(applied)aiInsertion(()=>edit({inputType:'applyNote'}));else edit()
 showComments(i)
 await flush()
}
async function addSuggestions(doc,r){
 if(current!==doc||dirty||body.value!==doc.text)throw Error('原稿已变动，请重新生成')
 const a=marks().slice(),first=a.length
 for(const x of r.items){
  if(doc.text.slice(x.start,x.end)!==x.quote||a.some(m=>m.ai&&!m.done&&m.quote===x.quote&&markPosition(m)===x.start))continue
  a.push({ai:true,label:x.label,note:x.note,quote:x.quote,pos:x.start,suggestion:x.text})
 }
 if(a.length===first){
  modal('优化建议','<p>'+esc(r.items.length?'这些原句已有待处理的建议。':r.summary||'未发现需要优化的句子。')+'</p><small>'+esc(r.warning||'')+'</small>'+btn('notesList','查看批注','message-square','','primary'))
  return
 }
 await writeNotes(a,first)
 toast('新增 '+(a.length-first)+' 条批注，正文未改动'+(r.warning?' · '+r.warning:''))
}

let approvalDoc
function passage(){
 const text=body.value
 let pos=body.selectionStart,end=body.selectionEnd
 if(pos===end){
  const sep=/[。！？!?；\n]/
  if(pos&&(!text[pos]||text[pos]==='\n'))pos--
  while(pos>0&&!sep.test(text[pos-1]))pos--
  while(end<text.length&&!sep.test(text[end]))end++
  if(end<text.length&&text[end]!=='\n')end++
 }
 return {pos,quote:text.slice(pos,end)}
}
Object.assign(deskActions,{
 async noteReview(){
  await flush()
  approvalDoc=current
  const rows=marks().map((m,i)=>({m,i,pos:markPosition(m)})).filter(({m})=>m.ai&&!m.done).sort((a,b)=>a.pos-b.pos)
  modal('优化建议 · 列表审批',`<div id="approvalList"><small>展开比较原句与建议。原句发生变化时只能忽略。</small>
  ${rows.map(({m,i,pos},n)=>{
   const ok=pos>=0&&m.quote&&m.suggestion?.trim()&&m.suggestion!==m.quote
   const status=pos<0?'原句已变化':!ok?'仅点评':'第 '+body.value.slice(0,pos).split('\n').length+' 段'
   return `<div class="decisionRow"><input type="checkbox" value="${i}" aria-label="选择建议 ${n+1}" data-ready="${!!ok}">
    <details name="noteDecision" ${n===0?'open':''}><summary><b>${status} · ${esc(m.label)}</b><span>${esc(m.quote)}</span></summary>
    <p>${esc(m.note)}</p><div class="compareEdit"><section><small>原文</small><p>${esc(m.quote)}</p></section><section><small>建议</small><p>${esc(m.suggestion||'无替换文字')}</p></section></div></details></div>`
  }).join('')}</div><div class="flowLinks"><small id="approvalCount"></small>${btn('pickReady','全选可采纳','check-check')}${btn('decideNotes','忽略勾选','x','skip')}${btn('decideNotes','采纳勾选','check','accept','solid')}</div>`)
  const box=$('#approvalList')
  box.onchange=()=>{
   const picked=[...box.querySelectorAll('input:checked')]
   $('#approvalCount').textContent='已选 '+picked.length+' / '+rows.length
   dialog.querySelector('[data-id=accept]').disabled=!picked.length||picked.some(x=>x.dataset.ready!=='true')
   dialog.querySelector('[data-id=skip]').disabled=!picked.length
  }
  box.onchange()
 },
 pickReady(){
  const boxes=[...dialog.querySelectorAll('#approvalList input')],all=boxes.every(x=>x.dataset.ready!=='true'||x.checked)
  boxes.forEach(x=>x.checked=!all&&x.dataset.ready==='true')
  $('#approvalList').onchange()
 },
 async decideNotes(mode){
  if(!writable()||approvalDoc!==current||saving||dirty||body.value!==current.text)throw Error('原稿已变化，请重新打开审批列表')
  let items=structuredClone(marks()),text=current.text,limit=text.length
  const ids=[...dialog.querySelectorAll('#approvalList input:checked')].map(el=>+el.value).sort((a,b)=>items[b].pos-items[a].pos)
  if(!ids.length)return
  for(const i of ids){
   const m=items[i]
   if(!m?.ai||m.done)throw Error('建议已更新，请重新打开审批列表')
   if(mode==='skip'){m.done=true;continue}
   const start=markPosition(m,text),end=start+m.quote.length
   if(!m.quote||!m.suggestion?.trim()||m.suggestion===m.quote||start<0||end>limit)throw Error('原句已变化或多条建议位置重叠，请分开处理')
   const next=text.slice(0,start)+m.suggestion+text.slice(end)
   items=shiftComments(text,next,items)
   items[i]={...m,original:m.quote,quote:m.suggestion,pos:start,done:true,applied:true}
   text=next;limit=start
  }
  if(mode==='accept')body.value=text
  await writeNotes(items,-1,mode==='accept')
  toast((mode==='accept'?'已采纳':'已忽略')+ids.length+' 条建议')
 },

 notesList(){
  if(current.type!=='章节'){
   modal('批注与书签',flowText('remark','书签备注','输入备注','',2)+btn('markAdd','添加书签','bookmark')+btn('allMarks','全书批注','list')+marks().map((m,i)=>btn('findMark',m.note,'bookmark',i,'row')+btn('toggleMark','删除','trash-2','d'+i)).join(''))
   return
  }
  commentFilter='待处理';showComments();if(innerWidth>780)$('#remark')?.focus()
 },
 hideComments(){tab='info';document.body.classList.remove('showright');side();highlight()},
 async markAdd(id){
  const note=$('#remark').value.trim(),a=marks().slice()
  if(current.type!=='章节'){
   await metaChange({marks:[...a,{note:note||'书签',pos:0,quote:'',bookmark:true}]})
   return deskActions.notesList()
  }
  const range=id?passage():{pos:body.selectionStart,quote:selected()||body.value.slice(body.selectionStart,body.selectionStart+28)}
  if(id&&(!note||!range.quote.trim()))throw Error('请选中正文并填写批注内容')
  noteDrafts.delete(current.id)
  a.push({...range,note:note||'书签',bookmark:!id})
  await writeNotes(a,a.length-1)
 },
 async toggleMark(id){
  const a=structuredClone(marks()),i=+id.replace(/\D/g,'')
  if(id.startsWith('d')){
   if(!confirm('删除这条批注及其回复？'))return
   a.splice(i,1)
  }else if(id.startsWith('s'))a[i].star=!a[i].star
  else a[i].done=!a[i].done
  if(current.type!=='章节'){await metaChange({marks:a});return deskActions.notesList()}
  await writeNotes(a,id.startsWith('s')?i:-1)
 },
 findMark(i){
  dialog.close()
  if(current.type!=='章节')return toast(marks()[i].note)
  if(tab!=='comments')showComments(+i)
  focusComment(+i,true)
 },
 editNote(i){
  const m=marks()[i]
  modal(m.ai?'编辑建议':'编辑批注','<blockquote>'+esc(m.quote)+'</blockquote>'+flowText('noteText','批注内容','',m.note,3)+(m.ai?flowText('replacementText','建议改为','可直接采纳的替换句',m.suggestion,4):'')+btn('saveNoteEdit','保存','check',i,'primary'))
 },
 async saveNoteEdit(i){
  const a=structuredClone(marks()),m=a[i]
  m.note=$('#noteText').value.trim()
  if(!m.note)throw Error('请填写批注')
  if(m.ai)m.suggestion=$('#replacementText').value.trim()
  await writeNotes(a,+i)
 },
 replyNote(i){
  modal('回复批注','<blockquote>'+esc(marks()[i].note)+'</blockquote>'+flowText('replyText','回复','','',3)+btn('saveReply','发布回复','send',i,'primary'))
  $('#replyText').focus()
 },
 async saveReply(i){
  const a=structuredClone(marks()),text=$('#replyText').value.trim()
  if(!text)throw Error('请填写回复')
  ;(a[i].replies??=[]).push(text)
  await writeNotes(a,+i)
 },
 async reattachNote(i){
  if(!selected())throw Error('请在正文中选择新的原句')
  const a=structuredClone(marks())
  if(a[i].ai)return
  Object.assign(a[i],passage(),{detached:false})
  await writeNotes(a,+i)
 },
 async acceptNote(i){
  if(!writable())throw Error('只读权限')
  const a=structuredClone(marks()),m=a[i],pos=markPosition(m)
  if(!m.ai||m.done||!m.suggestion||m.suggestion===m.quote||pos<0||!body.value.startsWith(m.quote,pos))throw Error('原句已变化，请重新生成建议')
  body.setRangeText(m.suggestion,pos,pos+m.quote.length,'end')
  const moved=shiftComments(current.text,body.value,a)
  for(let j=0;j<a.length;j++)if(j!==+i)a[j]=moved[j]
  m.original=m.quote;m.quote=m.suggestion;m.pos=pos;m.done=m.applied=true
  await writeNotes(a,-1,true)
  toast('已采纳，可用撤销恢复正文')
 }
})
body.addEventListener('select',updateQuoteLabel)
body.addEventListener('click',()=>{
 if(current?.type!=='章节'||body.selectionStart!==body.selectionEnd)return
 const i=marks().findIndex(m=>{
  if(m.done||m.bookmark)return false
  const p=markPosition(m)
  return p>=0&&p<=body.selectionStart&&body.selectionStart<p+m.quote.length
 })
 if(i>=0)showComments(i)
})
document.addEventListener('keydown',e=>{
 if(!dialog.open&&current?.type==='章节'&&pages.hidden&&shelfPage.hidden&&e.ctrlKey&&e.altKey&&e.code==='KeyM'){
  e.preventDefault();deskActions.notesList()
 }
})

