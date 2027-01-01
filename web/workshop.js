// Long-running work lives on the server. The dialog may be closed while it runs.
const flowBooks=(id,allowNew=false)=>`<label>作品<select id="flowBook">${allowNew?'<option value="">＋ 新建作品</option>':''}${books().map(x=>`<option value="${x.id}" ${id===x.id?'selected':''}>${esc(x.title)}</option>`).join('')}</select></label>`
const flowButton=(a,text,i='sparkles',id='')=>btn(a,text,i,id,'solid')
const flowText=(id,label,placeholder='',text='',rows=4)=>`<label>${label}<textarea id="${id}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(text)}</textarea></label>`
const flowHeader=()=>`<div class="flowLinks">${btn('planAI','按需写章','pen-line') }${btn('planBook','一键成书','book-open') }${btn('libraryChat','设定 Agent','messages-square') }${btn('jobsAI','任务进度','list-checks')}</div>`
function currentBook(id){return id||(dialog.open&&$('#flowBook')?.value)||book?.id||books()[0]?.id}
async function syncFlow(){
 const update=await api('items?since='+cursor)
 for(const x of update.items)if((data.get(x.id)?.rev||0)<x.rev)data.set(x.id,x)
 cursor=Math.max(cursor,update.cursor)
 if(!dirty&&current){if(data.get(current.id)?.rev!==current.rev)select(data.get(current.id),false);else{book=data.get(book.id);draw()}}
 else if(!current&&books().length)select(books()[0],false)
 renderShelf()
}
async function readyFlow(){
 if(!['owner','full'].includes(info.scope))throw Error('请使用网页账号或 full 设备密钥')
 if(!closeRef())return false
 await flush()
 return true
}
function composeFlow(id,mode){
 const chapter=mode==='chapter'
 const brief=dialog.open?($('#brief')?.value||$('#flowBrief')?.value||''):''
 modal(chapter?'按需求写一章':'从设定到成书',`<div class="workshop">${flowHeader()}
 ${chapter?'':btn('guideBook','按思路创作 · 先选书名和大纲','route')}
 ${flowBooks(id,true)}<div id="flowNew" hidden>${field('flowTitle','新作品书名')}</div>
 <label>创作方式<select id="flowMode"><option value="book">整书 · 完善设定并逐章写到结局</option><option value="setup">只建设定、人物、任务与大纲</option><option value="chapter">单章 · 读取本书资料后新增一章</option></select></label>
 ${flowText('flowBrief','需求、世界观与故事走向','例如：沿海小镇禁止夜间点灯。女主偷点灯塔寻找父亲，代价是失去一段记忆。第三人称，结局回收第一章的铜铃。',brief,5)}
 <div class="aiGrid"><label id="flowCountLabel">新增章数（1–30）<input type="number" id="flowCount" min="1" max="30" value="5"></label>
 <label id="flowWordsLabel">每章目标字数<input type="number" id="flowWords" min="300" max="4000" value="1500"></label></div>
 <p id="estimate"></p><small>会使用本书简介、相关资料和最近三章的摘要与结尾。结果分步入库，只新增条目。已完成步骤在停止后保留，模型按实际调用计费。</small>
 <div class="flowLinks">${btn('jobsAI','已有任务','list-checks')}${flowButton('startJob','开始生成','play')}</div></div>`)
 $('#flowMode').value=mode
 function update(){
  const m=$('#flowMode').value
  $('#flowNew').hidden=!!$('#flowBook').value
  $('#flowCountLabel').hidden=m!=='book';$('#flowWordsLabel').hidden=m==='setup'
  const steps=m==='chapter'?4:m==='setup'?3:3+4*(+$('#flowCount').value||0)
  $('#estimate').textContent='预计 '+steps+' 次模型调用 · '+(m==='setup'?'世界观 → 人物与任务 → 总纲与伏笔':'每章依次生成细纲、起草、审校、归档')
 }
 for(const k of ['flowBook','flowCount','flowMode'])$('#'+k).oninput=update
 update()
}
let jobView,watch,chatState,sceneState,extractState
async function monitor(id){
 clearTimeout(watch)
 const panel=$('#jobPanel')
 if(!panel||!dialog.open||!id)return
 try{
  const {job}=await api('jobs?book='+encodeURIComponent(id))
  if(panel!==$('#jobPanel')||id!==$('#flowBook')?.value||!dialog.open)return
  jobView=job
  if(!job){panel.innerHTML='<p>这部作品尚无任务。</p>';return}
  const status={running:'生成中',done:'已完成',paused:'已暂停',cancelled:'已结束',failed:'可重试'}[job.status]
  const running=job.status==='running',canResume=['paused','failed'].includes(job.status)
  const oldScroll=panel.querySelector('.steps')?.scrollTop
  panel.innerHTML=`<div class="progressText"><b>${status} · ${job.done} / ${job.steps.length}</b><strong>${job.progress}%</strong></div><progress max="100" value="${job.progress}"></progress>
   <p>${esc(job.error||job.steps[job.done]?.label||'全部步骤已完成')}</p>
   <div class="steps">${job.steps.map((s,i)=>`<div class="step ${i<job.done?'completed':i===job.done?'now':''}">${icon(i<job.done?'circle-check':i===job.done&&running?'loader':'circle')}<div>${esc(s.label)}
   ${reasonBadge(s.reasoning)}${s.sources?.length?`<details><summary>已参考 ${s.sources.length} 条资料</summary>${esc(s.sources.join('、'))}</details>`:''}
   ${s.note?`<details><summary>查看记录</summary>${esc(s.note)}</details>`:''}</div></div>`).join('')}</div>
   <div class="flowLinks">${running?btn('pauseJob','暂停','pause'):canResume?flowButton('resumeJob','从当前步骤继续','play'):''}${running||canResume?btn('cancelJob','结束任务','square'):''}</div>
   <h4>已入库 · ${job.outputs.length}</h4><div class="flowLinks outputs">${job.outputs.map(x=>btn('openOutput',x.type+' · '+x.title,'file-text',x.id)).join('')}</div>`
  icons()
  const steps=panel.querySelector('.steps')
  steps.scrollTop=oldScroll??Math.max(0,(job.done-2)*42)
  if(running)watch=setTimeout(()=>monitor(id),1800)
  else await syncFlow()
 }catch(e){if(dialog.open&&panel===$('#jobPanel'))error(e)}
}
function showJob(id){
 modal('任务进度',`<div class="workshop">${flowHeader()}${flowBooks(id)}<div id="jobPanel">正在读取任务…</div></div>`)
 $('#flowBook').onchange=e=>showJob(e.target.value)
 return monitor($('#flowBook').value)
}
async function controlJob(action){
 if(!jobView)return
 if(action==='cancel'&&!confirm('结束本次任务？已保存的章节和资料会保留。'))return
 const bookId=jobView.book
 clearTimeout(watch)
 await api('jobs','POST',{book:bookId,id:jobView.id,action})
 return showJob(bookId)
}
const agentDrafts=new Map()
const agentKey=()=>info.uid+'|'+$('#flowBook').value+'|'+chatState.thread
async function chat(id,thread){
 modal('设定 Agent',`<div class="workshop agent">${flowHeader()}${flowBooks(id)}<div id="chatPanel">正在读取讨论…</div></div>`)
 $('#flowBook').onchange=e=>chat(e.target.value)
 const panel=$('#chatPanel')
 const bookId=$('#flowBook').value
 const j=await api('library-chat?book='+encodeURIComponent(bookId)+'&thread='+encodeURIComponent(thread||storage[draftKey+':thread:'+bookId]||'main'))
 if(panel.isConnected&&dialog.open)renderChat(j)
}
function proposalCards(items,drop='dropProposal'){
 return items.map((c,i)=>`<div class="proposal decisionRow">
 <input type="checkbox" name="accept" aria-label="选择资料 ${i+1}" value="${i}">
 <details name="libraryReview" ${i===0?'open':''}><summary><b>${({create:'新增',update:'修改',delete:'移入回收站'})[c.op]} · ${esc(c.type||c.old.type)}</b><span>${esc(c.title||c.old.title)}</span></summary>
 ${c.reason?`<p>${esc(c.reason)}</p>`:''}
 ${c.old?`<details><summary>原资料 · ${esc(c.old.title)}</summary><small>${esc(c.old.meta.aliases)}</small><pre>${esc(c.old.text)}</pre></details>`:''}
 ${c.text?`<details open><summary>拟写入 · ${esc(c.title)}</summary><label>副链接 · 可修改后应用<input data-alias="${i}" value="${esc(c.aliases)}" maxlength="4000"></label><pre>${esc(c.text)}</pre></details>`:''}
 ${btn(drop,'放弃此项','x',i)}</details></div>`).join('')
}
function renderChat(j){
 chatState=j
 storage[draftKey+':thread:'+$('#flowBook').value]=j.thread
 const id=$('#flowBook').value,key=agentKey(),draft=agentDrafts.get(key)||{}
 const docs=list().filter(x=>x.book===id&&(isRef(x)||x.type==='章节'))
 const messages=j.messages.map(m=>`<div class="bubble ${m.role}"><b>${m.role==='user'?'我':m.role==='system'?'资料库':'设定 Agent'}</b>
 ${m.pin?`<small> · 附带 ${esc(m.pin)}</small>`:''}
 ${m.log?.length?`<details><summary>检索过程 · ${m.log.length}</summary>${m.log.map(esc).join('<br>')}</details>`:''}
 <div>${esc(m.text)}</div>
 ${m.warning?`<p class="agentWarning">${esc(m.warning)}</p>`:''}
 ${(m.sources||[]).map(x=>btn('agentSource',x.title,'book-open',x.id)).join('')}</div>`).join('')
 const changes=proposalCards(j.pending)
 $('#chatPanel').innerHTML=`<div class="threadBar"><select aria-label="历史对话" id="thread">${j.threads.map(t=>`<option value="${esc(t.id)}" ${t.id===j.thread?'selected':''}>${esc(t.name)}</option>`).join('')}</select>${btn('newChat','新建对话','plus')}</div><div id="threadForm" hidden><input id="threadName" maxlength="60" aria-label="新对话名称" placeholder="新对话名称">${btn('createThread','创建','check') }${btn('cancelThread','取消','x')}</div><div class="agentLayout"><div class="agentChat"><div id="messages">${messages||'<h3>从一个想法聊起</h3><p>讨论支线、核对设定，或直接告诉我哪些内容需要调整。</p>'}</div>
 <div class="agentSettings"><select id="agentMode" aria-label="协作方式"><option value="assist">确认后入库</option><option value="direct">直接入库（删除需确认）</option><option value="discuss">只讨论</option></select>
 <select id="agentPin" aria-label="指定参考条目"><option value="">自动检索 · 可指定参考</option>${docs.map(x=>`<option value="${x.id}">${esc(x.type)} · ${esc(x.title)}</option>`).join('')}</select></div>
 <textarea id="chatInput" aria-label="与设定 Agent 讨论" maxlength="16000" rows="3" placeholder="例如：保留她的身世，把第二条支线补进大纲，再查查哪些人物卡要同步修改。">${esc(draft.text)}</textarea>
 <div class="flowLinks chatControls"><small>Ctrl + Enter 发送</small>${btn('clearChat','清空','trash-2')}<button type="button" class="pauseAgent" hidden>${icon('pause')}暂停</button>${flowButton('askChat','发送','send')}</div>
 ${reasonBadge(j.reasoning)}<small>模型可检索本书资料、章节片段和讨论记录。每条消息最多调用 4 次。正文只读。</small></div>
 <div class="agentReview"><h3>待确认 · ${j.pending.length}</h3>${changes?`<div class="agentCards">${changes}</div>
 <div class="flowLinks">${btn('markProposals','全选','check-check') }${flowButton('applyChat','应用勾选项','check')}</div>`:
 '<p>明确采纳或纠正设定后，修改会列在这里。继续讨论时未处理的方案会保留。</p><h4>试着问</h4>'+['展示目前的大纲，找出未回收的伏笔','有哪些人物关系与现有剧情矛盾？','把刚才我确认的内容整理进对应资料'].map(t=>btn('agentExample',t,'message-circle',t,'row')).join('')}</div></div>`
 icons()
 $('#thread').onchange=e=>chat(id,e.target.value)
 const box=$('#chatInput')
 $('#agentMode').value=draft.mode||'assist'
 $('#agentPin').value=docs.some(x=>x.id===draft.pin)?draft.pin:''
 const remember=()=>agentDrafts.set(key,{text:box.value,mode:$('#agentMode').value,pin:$('#agentPin').value})
 box.oninput=$('#agentMode').onchange=$('#agentPin').onchange=remember
 box.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.isComposing){e.preventDefault();$('#chatPanel [data-a=askChat]').click()}}
 $('#messages').scrollTop=$('#messages').scrollHeight
}
async function talk(action,idx){
 const id=$('#flowBook').value,el=$('#chatPanel'),key=agentKey()
 const indices=action==='discard'?[Number(idx)]:[...el.querySelectorAll('[name=accept]:checked')].map(n=>+n.value)
 if(action==='apply'&&indices.some(i=>chatState.pending[i].op==='delete')&&!confirm('确认将勾选的删除项移入回收站？'))return
 if(action==='clear'&&!confirm('清空当前对话和它的未应用方案？其他对话会保留。'))return
 if(el.dataset.busy)return
 const aliases=Object.fromEntries([...el.querySelectorAll('[data-alias]')].map(x=>[x.dataset.alias,x.value]))
 const ask=action==='ask',box=$('#chatInput'),message=box.value
 if(ask&&!message.trim())return
 el.dataset.busy='yes'
 const pause=el.querySelector('.pauseAgent'),send=el.querySelector('[data-a=askChat]'),status=el.querySelector('.chatControls small')
 const controls=[...dialog.querySelectorAll('.agent button:enabled,.agent textarea:enabled,.agent input:enabled,.agent select:enabled')].filter(x=>x!==pause&&(!ask||x!==box))
 controls.forEach(x=>x.disabled=true)
 const mode=$('#agentMode').value,pin=$('#agentPin').value
 const controller=new AbortController(),stop=()=>controller.abort()
 let pending
 if(ask){
  $('#error')?.remove()
  pending=outgoingChat(box,$('#messages'),message,status)
  status.textContent='正在查阅设定…'
  send.hidden=true;pause.hidden=false;pause.onclick=stop
  dialog.addEventListener('close',stop,{once:true})
 }else status.textContent='正在同步…'
 try{
  let j=await api('library-chat','POST',{action,book:id,revision:chatState.revision,message,indices,mode:mode==='direct'?'assist':mode,pin,thread:chatState.thread,aliases},controller.signal)
  if(controller.signal.aborted)throw new DOMException('暂停','AbortError')
  pause.hidden=true
  if(action==='ask'&&mode==='direct'&&el.isConnected&&dialog.open){
   try{j=await fileNewProposals(id,chatState,j)}
   catch(err){renderChat(j);throw err}
  }
  if(ask)agentDrafts.set(key,{text:box.value,mode:mode==='direct'?'assist':mode,pin})
  if(action==='clear')agentDrafts.delete(key)
  if(!el.isConnected||!dialog.open)return
  $('#error')?.remove();renderChat(j)
  if(action==='apply')await syncFlow()
 }catch(err){
  if(ask&&box.isConnected){pending.retry();status.textContent=controller.signal.aborted?'已暂停，可重新发送':'发送失败，请重试'}
  if(!controller.signal.aborted)throw err
 }finally{
  pending?.finish();dialog.removeEventListener('close',stop)
  delete el.dataset.busy;controls.forEach(x=>x.disabled=false)
  send.hidden=false;pause.hidden=true
 }
}
document.addEventListener('keydown',e=>{
 if(e.altKey&&e.code==='KeyJ'&&!dialog.open&&info&&book){e.preventDefault();workshop.libraryChat(book.id).catch(error)}
})

function readCards(){
 for(const div of dialog.querySelectorAll('.refCard')){
  const x=extractState.cards[+div.dataset.index]
  for(const f of ['type','title','text','aliases','merge','instruction'])x[f]=div.querySelector('[name='+f+']').value
  x.checked=div.querySelector('[name=pick]').checked
  x.open=div.open
 }
}
function cardsUI(){
 const s=extractState
 const refs=list().filter(x=>x.book===s.book&&isRef(x))
 modal('情节提取 · 审阅资料',`<div class="workshop">${reasonBadge(s.reasoning)}<p>逐卡修改，勾选后保存。追加只在目标原文后补充内容。未找到可靠原句的条目请特别核实。</p>
 ${s.cards.map((x,i)=>`<details class="refCard" data-index="${i}" ${x.open?'open':''}>
 <summary><input type="checkbox" name="pick" aria-label="保存此卡" ${x.checked?'checked':''}> ${esc(x.type)} · ${esc(x.title)} ${refs.some(r=>r.title===x.title)?'（已有同名）':''}</summary>
 <blockquote>${esc(x.quote||'没有匹配到逐字原句')}</blockquote>
 <div class="aiGrid"><label>类别<select name="type">${options(['人物','地点','世界观','伏笔'],x.type)}</select></label><label>标题<input name="title" value="${esc(x.title)}"></label></div>
 <label>别名<input name="aliases" value="${esc(x.aliases)}"></label>
 <label>资料模板 · Markdown<textarea maxlength="16000" name="text" rows="7">${esc(x.text)}</textarea></label>
 <label>润色要求<input name="instruction" value="${esc(x.instruction)}" placeholder="如：保留原文口头禅，区分事实和猜测"></label>
 <div class="flowLinks">${btn('polishCard','润色此卡','sparkles',i)}${x.before?btn('undoCard','撤回润色','undo',i):''}</div>
 <label>入库方式<select name="merge"><option value="">另存新条目（同名请改标题）</option>${refs.filter(y=>y.type===x.type).map(y=>`<option value="${y.id}" ${x.merge===y.id?'selected':''}>追加至 ${esc(y.title)}</option>`).join('')}</select></label></details>`).join('')||'<p>没有提取到有依据的条目，请尝试其他情节。</p>'}
 <div class="flowLinks">${btn('pickAll','全选 / 取消','check-check')}${flowButton('saveCards','保存勾选项','save')}</div></div>`)
 for(const select of dialog.querySelectorAll('.refCard [name=type]'))select.onchange=()=>{readCards();cardsUI()}
}
function sceneForm(){
 const s=sceneState
 const cast=list().filter(x=>x.book===s.book&&x.type==='人物')
 const cs=chapters()
 const choices=(items,name,sel)=>items.map(x=>`<label class="check"><input type="checkbox" name="${name}" value="${x.id}" ${sel.includes(x.id)?'checked':''}>${esc(x.title)}</label>`).join('')
 modal('模拟对话',`<div class="workshop"><div class="writingTitle">${esc(s.doc.title)} · 插入点</div>
 <blockquote>${esc(s.doc.text.slice(Math.max(0,s.at-75),s.at))}<b class="cursorMark">▏</b>${esc(s.doc.text.slice(s.at,s.at+60))}</blockquote>
 <h4>人物 · 最多 8 位</h4><small>建议在人物卡中写明语气、口头禅和对白示例，帮助模型区分人物。</small><div class="contextList">${choices(cast,'actors',s.cast)||'请先在资料库中创建人物，并写下口吻和对白示例。'}</div>
 <h4>参考剧情 · 最多 6 章</h4><div class="contextList">${choices(cs,'plot',s.chapters)}</div>
 <div class="aiGrid"><label>表现形式<select id="sceneMode">${options(['对话与心理','纯对话','纯心理'],s.mode)}</select></label><label>目标句数<select id="sceneCount">${options(['4','8','12','16','24'],String(s.count))}</select></label></div>
 ${flowText('direction','后续进展（可选）','留空由 AI 推演。可指定冲突、秘密或希望停下的位置。',s.direction,3)}
 <small>发送所选人物卡、所选章节摘要与末尾片段、光标前后原文。插入不会替换选段。</small>
 <div class="flowLinks">${s.turns.length?btn('returnScene','返回台词','arrow-left'):''}${flowButton('simulate','模拟对话','messages-square')}</div></div>`)
}
function readTurns(){
 const fields=dialog.querySelectorAll('.turn textarea')
 fields.forEach((field,i)=>sceneState.turns[i].text=field.value)
}
function sceneView(){
 const s=sceneState
 modal('对话排演',`<div class="workshop"><div class="flowLinks">${btn('sceneSetup','调整剧情','settings')}${btn('refreshScene','全部重生成','refresh-cw') }${s.undo?btn('undoScene','上个版本','undo'):''}</div>
 <div id="turns">${s.turns.map((t,i)=>`<div class="turn"><div class="flowLinks"><b>${esc(data.get(t.id)?.title)}</b><small>${esc(t.kind)}</small>${btn('refreshLine','重写本句','refresh-cw',i)}</div><textarea rows="2">${esc(t.text)}</textarea></div>`).join('')}</div>
 ${reasonBadge(s.reasoning)}<small>可直接编辑每句。「润色后添加」会再次调用 AI，补齐动作、称谓、神态和衔接，再插入原光标处并自动保存。</small>
 <div class="flowLinks">${flowButton('insertScene','润色后添加','pen-line')}</div></div>`)
}
async function busyFlow(label,fn,cancellable=false){
 const box=dialog.querySelector('.workshop'),controls=dialog.querySelectorAll('input,textarea,button,select')
 if(!box||box.dataset.busy)return
 const wait=document.createElement('div')
 wait.className='flowWait';wait.textContent=label;box.prepend(wait)
 const cancel=dialog.oncancel
 const controller=new AbortController()
 if(cancellable){
  const stop=document.createElement('button')
  stop.textContent='停止'
  stop.onclick=()=>controller.abort()
  wait.append(stop)
  $('.dialogContent').scrollTop=0
 }
 dialog.oncancel=e=>{e.preventDefault();if(cancellable)controller.abort()}
 box.dataset.busy='yes';controls.forEach(n=>n.disabled=true);$('#error')?.remove()
 try{await fn(box,controller.signal)}
 catch(e){if(!controller.signal.aborted)throw e}
 finally{if(box.isConnected){dialog.oncancel=cancel;controls.forEach(n=>n.disabled=false);delete box.dataset.busy;wait.remove()}}
}
async function runScene(action,index){
 const s=sceneState
 readTurns()
 if(action==='simulate'){
  const checks=name=>[...dialog.querySelectorAll('[name='+name+']:checked')].map(n=>n.value)
  const cast=checks('actors'),chapters=checks('plot')
  if(cast.length<1||cast.length>8||chapters.length>6)throw Error('请选 1–8 位人物和最多 6 章剧情')
  Object.assign(s,{cast,chapters,direction:$('#direction').value,mode:$('#sceneMode').value,count:+$('#sceneCount').value})
 }
 await busyFlow(action==='insert'?'正在根据前后文润色…':'正在模拟人物…',async (box,signal)=>{
  const {book,source,rev,at,cast,chapters,direction,mode,count,turns}=s
  const r=await api('scene','POST',{book,source,rev,at,cast,chapters,direction,mode,count,action,index,turns:['line','insert','refresh'].includes(action)?turns:[]},signal)
  if(!box.isConnected||!dialog.open)return
  if(action==='insert'){
   if(current.id!==source||current.rev!==rev||body.value!==s.doc.text)throw Error('原文已变化，请重新定位')
   const before=body.value.slice(0,at),after=body.value.slice(at)
   const text=(before&&!before.endsWith('\n')?'\n':'')+r.text+(after&&!after.startsWith('\n')?'\n':'')
   dialog.close();body.focus();body.setSelectionRange(at,at)
   aiInsertion(()=>{if(!document.execCommand?.('insertText',false,text))replaceText(text,at,at)})
   await flush();toast('已添加到正文，可撤销或在历史版本中恢复')
   return
  }
  s.reasoning=r.reasoning
  s.undo=turns.length&&action!=='simulate'?structuredClone(turns):null
  if(action==='line')s.turns[index]=r.turns[0]
  else s.turns=r.turns
  sceneView()
 },true)
}
const workshop={
 async planAI(id){if(await readyFlow())composeFlow(currentBook(id),'chapter')},
 async planBook(id){if(await readyFlow())composeFlow(id||(dialog.open&&$('#flowBook')?.value)||(!shelfPage.hidden?'':book?.id),'book')},
 async jobsAI(id){if(await readyFlow())await showJob(currentBook(id))},
 async startJob(){
  const mode=$('#flowMode').value,brief=$('#flowBrief').value.trim(),count=+$('#flowCount').value,words=+$('#flowWords').value
  let id=$('#flowBook').value
  if(!brief||brief.length>8000)throw Error('请填写 1–8000 字的创作需求')
  if(mode==='book'&&(!Number.isInteger(count)||count<1||count>30))throw Error('章数为 1–30 的整数')
  if(mode!=='setup'&&(!Number.isInteger(words)||words<300||words>4000))throw Error('目标字数应为 300–4000 的整数')
  if(!info.ai)throw Error('请先在 AI 配置中保存模型密钥')
  await busyFlow('正在建立任务…',async()=>{
   if(!id){
    const title=$('#flowTitle').value.trim()
    if(!title)throw Error('请输入新作品书名')
    const created=await put(make('作品',title,brief,{status:'写作中'}))
    id=created.id;$('#flowBook').add(new Option(title,id,true,true))
    if(!current)select(created,false)
    renderShelf()
   }
   await api('jobs','POST',{action:'start',mode,book:id,brief,count,words})
   await showJob(id)
  })
 },
 pauseJob(){return controlJob('pause')},resumeJob(){return controlJob('resume')},cancelJob(){return controlJob('cancel')},
 async openOutput(id){await syncFlow();const x=data.get(id);if(!x||x.deleted)throw Error('该条目已移至回收站');dialog.close();select(x)},
 async libraryChat(id){if(await readyFlow())await chat(currentBook(id))},
 newChat(){$('#threadForm').hidden=false;$('#threadName').value='新对话 '+chatState.threads.length;$('#threadName').select()},
 cancelThread(){$('#threadForm').hidden=true},
 async createThread(){
  const panel=$('#chatPanel'),book=$('#flowBook').value
  const name=$('#threadName').value
  if(!name?.trim())throw Error('请输入对话名称')
  const j=await api('library-chat','POST',{book,name,action:'new'})
  if(panel.isConnected&&dialog.open)renderChat(j)
 },
 askChat(){return talk('ask')},dropProposal(i){return talk('discard',i)},
 agentExample(t){const box=$('#chatInput');box.value=t;box.oninput();box.focus()},
 agentSource(id){const x=data.get(id);if(!x||x.deleted||x.book!==$('#flowBook').value)throw Error('资料已变动，请刷新');dialog.close();select(x)},
 markProposals(){const nodes=[...dialog.querySelectorAll('[name=accept]')],all=nodes.every(n=>n.checked);nodes.forEach(n=>n.checked=!all)},applyChat(){return talk('apply')},clearChat(){return talk('clear')},
 async extractAI(){
  const selection=selected()
  if(current?.type!=='章节'||!selection.trim())throw Error('请在章节正文中先选中一段情节')
  if(!await readyFlow())return
  extractState={book:book.id,source:current.id,rev:current.rev,selection}
  modal('选段提取资料',`<div class="workshop"><p>将选中的 ${count(selection)} 字发送给模型，提取人物、世界观、地点、伏笔。预览后再选择是否保存。</p><blockquote>${esc(selection.slice(0,260))}</blockquote>${flowText('extractHint','提取要求','例如：把人物口吻和昵称单独列出，伏笔标注出处。','',3)}${flowButton('doExtract','生成资料卡')}</div>`)
 },
 doExtract(){return busyFlow('正在提取资料…',async(box,signal)=>{
  const s=extractState
  const {items,reasoning}=await api('extract','POST',{action:'extract',book:s.book,selection:s.selection,instruction:$('#extractHint').value},signal)
  s.reasoning=reasoning
  s.cards=items.map((x,i)=>({...x,checked:false,open:i===0}))
  cardsUI()
 },true)},
 pickAll(){const nodes=[...dialog.querySelectorAll('[name=pick]')],all=nodes.every(n=>n.checked);nodes.forEach(n=>n.checked=!all)},
 polishCard(i){readCards();return busyFlow('正在润色此卡…',async(box,signal)=>{
  const s=extractState,x=s.cards[i]
  const r=await api('extract','POST',{action:'polish',book:s.book,selection:s.selection,title:x.title,type:x.type,text:x.text,instruction:x.instruction},signal)
  s.reasoning=r.reasoning
  x.before=x.text;x.text=r.text;cardsUI()
 },true)},
 undoCard(i){readCards();const x=extractState.cards[i];x.text=x.before;x.before=null;cardsUI()},
 saveCards(){readCards();return busyFlow('正在保存勾选资料…',async()=>{
  const s=extractState
  const cards=s.cards.filter(x=>x.checked).map(({title,text,type,merge,quote,aliases})=>({title,text,type,merge,quote,aliases,rev:data.get(merge)?.rev}))
  if(!cards.length)throw Error('请先勾选资料卡')
  const j=await api('extract','POST',{action:'save',book:s.book,source:s.source,rev:s.rev,cards})
  for(const y of j.items)data.set(y.id,y)
  dialog.close();draw();toast('已保存 '+j.items.length+' 条资料')
 })},
 async scene(){
  if(current?.type!=='章节')throw Error('请先打开章节并定位插入点')
  const at=body.selectionEnd
  if(!await readyFlow())return
  sceneState={book:book.id,doc:current,source:current.id,rev:current.rev,at,turns:[],direction:'',mode:'对话与心理',count:8,cast:[],chapters:[current.id]}
  sceneForm()
 },
 sceneSetup(){readTurns();sceneForm()},returnScene:sceneView,
 simulate(){return runScene('simulate')},refreshScene(){return runScene('refresh')},
 refreshLine(i){return runScene('line',+i)},insertScene(){return runScene('insert')},
 undoScene(){readTurns();const s=sceneState;[s.turns,s.undo]=[s.undo,s.turns];sceneView()}
}

// Never accept older untouched proposals or deletions as part of a direct request.
async function fileNewProposals(book,previous,next){
 const old=new Set((previous?.pending||[]).map(x=>JSON.stringify(x)))
 const indices=next.pending.flatMap((c,i)=>['create','update'].includes(c.op)&&!old.has(JSON.stringify(c))?[i]:[])
 if(!indices.length)return next
 const result=await api('library-chat','POST',{book,thread:next.thread,revision:next.revision,action:'apply',indices})
 await syncFlow()
 return result
}

// Keep the outgoing message separate from any new draft typed while waiting.
function outgoingChat(box,log,question,status){
 box.value=''
 const row=document.createElement('div')
 row.className='authorQ chatOutgoing'
 row.textContent=question
 log.querySelector('.authorWelcome')?.remove()
 log.append(row);log.scrollTop=log.scrollHeight
 status.classList.add('chatLoading')
 status.setAttribute('role','status')
 return {
  retry(){
   if(!box.value){box.value=question;row.remove()}
   else{
    const reuse=document.createElement('button')
    reuse.textContent='重新填入'
    reuse.onclick=()=>{box.value=question+'\n'+box.value;row.remove();box.focus()}
    row.append(reuse)
   }
   box.dispatchEvent(new Event('input'))
  },
  finish(){status.classList.remove('chatLoading')}
 }
}
