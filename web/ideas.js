let ideas
function reasonLabel(status){
 return ({observed:'模型已返回推理信号',requested:'已请求思考 · 未收到确认',fallback:'思考参数不兼容 · 已用默认模式',default:'模型默认模式'})[status]||''
}
const reasonBadge=status=>reasonLabel(status)?`<small class="reasonBadge">${icon('brain-circuit')}${esc(reasonLabel(status))}</small>`:''
function authorTools(){
 const chapter=current.type==='章节'
 const group=(name,rows)=>`<h3>${name}</h3><div class="authorGrid">${rows.map(([a,t,i,id])=>btn(a,t,i,id)).join('')}</div>`
 const write=(t,i)=>['writeAI',t,i,t]
 const lab=(t,i)=>['labTask',t,i,t]
 return `<div class="authorTools"><button data-a="models" class="aiProfile">${icon('cpu')}<span id="activeProfile">${esc(info.activeModel||(info.ai?'服务器默认':'配置模型'))}</span>切换 ${icon('chevron-right')}</button>${chapter?`<button data-a="authorChat" class="authorHero">${icon('sparkles')}<span><b>创作助手</b><small>聊剧情、改正文、整理资料</small></span>${icon('chevron-right')}</button>`:''}
 ${group('正文创作',[write('续写','pen-line'),write('章节起草','file-pen-line'),write('润色','wand-sparkles'),write('扩写','expand'),write('对白改写','messages-square'),write('精简套话','scissors'),write('章末悬念','eye'),write('场景转场','arrow-right-left'),lab('多方案创作','layers'),write('自由指令','terminal')])}
 ${group('构思与推演',[['nameIdeas','自动取名','tags',book.id],write('角色设计','user-round'),write('场景拆解','blocks'),write('情节推演','route'),lab('剧情沙盘','boxes'),lab('伏笔设计','scan-search'),...(chapter?[['branches','剧情分岔','git-fork'],['plotIdeas','情节展开','route'],['scene','模拟对话','messages-square'],['styleGuide','本书文风','feather']]:[])])}
 ${group('文风与修订',[lab('文风学习','feather'),lab('自动修订','file-check'),lab('节奏曲线','chart-line'),lab('机械感检查','bot'),lab('逻辑审计','list-checks'),lab('读者模拟','book-open')])}
 ${chapter?group('试读与校审',[['dialogue','对白流畅度检验','messages-square'],['optimize','优化建议','message-square-plus'],['notesList','批注与书签','messages-square'],['reader','读者试读','book-open-check'],['knowledge','人物知情','user-round-search'],['proof','校对','spell-check'],['writeAI','一致性检查','list-checks','一致性检查']]):''}
 ${group('设定与回顾',[write('提炼大纲','list-tree'),['lab','分层记忆','layers','memory'],['libraryChat','设定 Agent','layers',book.id],...(chapter?[['summarizePlot','剧情与关系归纳','network'],['extractAI','选段提取','scan-text'],['writeAI','章节记忆','book-marked','章节记忆'],['writeAI','伏笔追踪','scan-search','伏笔追踪']]:[])])}
 ${group('长篇任务',[['planAI','按需写章','pen-line',book.id],['planBook','一键成书','book-open',book.id],['jobsAI','任务进度','list-checks',book.id]])}
 ${group('发布与管理',[['lab','发布与存稿','send','release'],['lab','审计与审批','clipboard-check','history'],['lab','离线与恢复','archive','backup']])}</div>`
}

let styleTarget
Object.assign(deskActions,{
 async styleGuide(){
  if(current?.type!=='章节'||!await readyFlow())return
  const doc=current,start=body.selectionStart,at=body.selectionEnd
  const sample=start===at?doc.text.slice(-8000):doc.text.slice(start,at)
  styleTarget={doc,work:book,start,at}
  modal('本书文风',`<div class="workshop voiceGuide"><b>${esc(book.title)}</b>
  <p>保存后，写作时会参考这份文风说明。可以直接写，也可以先从满意的正文里提炼。</p>
  <div class="sampleBar"><small>${start===at?'本章末尾':'当前选段'} · ${count(sample)} 字</small>${btn('detectStyle','提炼文风','sparkles')}</div>
  <blockquote>${esc(sample.slice(0,130))}${sample.length>130?'…':''}</blockquote>
  <label>文风说明<textarea id="voiceText" maxlength="1500" rows="8" placeholder="例如，限知视角。用短句写对话，内心独白单独成段，保留角色特有的标记。">${esc(book.meta.writingStyle)}</textarea></label>
  <div id="voiceProposal" hidden></div>
  <div class="flowLinks"><small>清空后保存可移除。仅影响本书。</small>${btn('saveStyle','保存文风','check','','solid')}</div></div>`)
 },
 async detectStyle(){
  const {doc,start,at}=styleTarget
  return busyFlow('正在提炼视角、节奏与对白特点…',async (box,signal)=>{
   const r=await api('ideas','POST',{action:'style',book:doc.book,source:doc.id,rev:doc.rev,start,at},signal)
   if(!box.isConnected||!dialog.open)return
   const out=$('#voiceProposal')
   out.hidden=false
   out.innerHTML=`<h4>提炼建议</h4>${reasonBadge(r.reasoning)}<pre>${esc(r.text)}</pre>${btn('takeStyle','采用并编辑','arrow-up')}`
   icons();out.scrollIntoView({block:'nearest'})
  },true)
 },
 takeStyle(){$('#voiceText').value=$('#voiceProposal pre').textContent;$('#voiceProposal').hidden=true;$('#voiceText').focus()},
 async saveStyle(){
  const {work}=styleTarget,writingStyle=$('#voiceText').value.trim()
  return busyFlow('正在同步文风…',async()=>{
   book=await put({...work,meta:{...work.meta,writingStyle}})
   dialog.close();draw();toast(writingStyle?'本书文风已同步':'已移除本书文风')
  })
 }
})

const authorThreads=new Map()
let author
function authorTrace(r){
 return (r.steps?.length?'<details class="sourceNote"><summary>工具记录 · '+r.steps.length+' 步</summary>'+r.steps.map((x,i)=>'<div>'+(i+1)+' · '+esc(x)+'</div>').join('')+'</details>':'')+
 (r.proposal?'<details class="sourceNote"><summary>资料助手答复</summary>'+esc(r.proposal)+'</details>':'')
}
function authorRow(r,i){
 const s=author
 const extra=`${r.plan?`<details class="planNote"><summary>写作提纲</summary>${esc(r.plan)}${reasonBadge(r.planReason)}</details>`:''}${r.sources?.length?`<details class="sourceNote"><summary>本次提供的上下文 · ${r.sources.length}</summary>${esc(r.sources.join('、'))}</details>`:''}`
 const changes=r.changes?.length?`<details ${i===s.rows.length-1?'open':''}><summary>${r.undone?'已撤销':'已写入'} · ${r.changes.length} 处</summary>${r.changes.map(e=>`<div>${e.old?'<del>'+esc(e.old)+'</del>':''}<ins>${esc(e.text)}</ins></div>`).join('')}</details>`:''
 return `<div class="authorQ">${esc(r.question)}</div><div class="authorA">${reasonBadge(r.reasoning)}${esc(r.answer)}${authorTrace(r)}${extra}${changes}${s.last===r&&r.rev===current.rev&&!r.undone?btn('undoAuthor','撤销本次改稿','undo'):''}</div>`
}
function authorPreview(){
 const p=author.preview
 if(!p)return ''
 return `<div class="authorQ">${esc(p.row.question)}</div><div class="authorA pendingEdits">${reasonBadge(p.row.reasoning)}<b>待确认 · 原文尚未改动</b><div>${esc(p.row.answer)}</div>${authorTrace(p.row)}${author.refs?.pending.length?'<small>处理完正文建议后，可继续确认资料草案。</small>':''}${p.row.plan?`<details><summary>写作提纲</summary>${esc(p.row.plan)}</details>`:''}
 ${p.edits.map((e,i)=>{
  const old=p.doc.text.slice(e.start,e.end),line=p.doc.text.slice(0,e.start).split('\n').length
  return `<div class="decisionRow"><input type="checkbox" checked data-pick="${i}" aria-label="采纳建议 ${i+1}"><details name="draftReview" ${i===0?'open':''}><summary><b>第 ${line} 段 · ${old?'替换':'插入'}</b><span>${esc(e.text)}</span></summary><div class="compareEdit"><section><small>${old?'原文':'插入位置前文'}</small><p>${esc(old||p.doc.text.slice(Math.max(0,e.start-100),e.start)||'章首')}</p></section><label>建议 · 可编辑<textarea rows="4" data-revision="${i}" aria-label="建议 ${i+1}"></textarea></label></div></details></div>`
 }).join('')}</div>`
}
function authorProposals(s){
 const items=s.refs?.pending
 if(!items?.length||s.preview)return ''
 return `<section class="agent authorRefs"><h4>资料待确认 · ${items.length} 项</h4><small>可继续对话调整方案，勾选后才会写入资料库。</small>
 ${proposalCards(items,'dropAuthorRef')}
 <div class="flowLinks">${btn('markProposals','全选','check-check')}${btn('applyAuthorRefs','应用勾选资料','check','','solid')}</div></section>`
}
async function loadAuthorLibrary(s){
 const panel=$('#authorPanel'),send=panel.querySelector('[data-a=askAuthor]')
 s.loading=true;send.disabled=true
 try{
  s.refs=await api('library-chat?book='+encodeURIComponent(current.book)+'&thread='+encodeURIComponent(storage[s.slot+':library']))
  if(s.refs.pending.length&&panel.isConnected&&dialog.open&&author===s){
   const log=$('#authorLog')
   log.querySelector('.authorWelcome')?.remove()
   log.insertAdjacentHTML('beforeend',authorProposals(s))
   icons();log.scrollTop=log.scrollHeight
  }
 }finally{s.loading=false;send.disabled=false}
}
async function askAuthorLibrary(s,args,signal){
 const key=s.slot+':library'
 if(!s.refs){
  s.refs=storage[key]?await api('library-chat?book='+encodeURIComponent(args.book)+'&thread='+encodeURIComponent(storage[key]),'GET',undefined,signal):
   await api('library-chat','POST',{book:args.book,action:'new',name:'创作助手 · '+current.title},signal)
  storage[key]=s.refs.thread
 }
 const {book,source,rev,start,at,history,request,mode}=args
 return api('library-chat','POST',{author:true,book,pin:source,rev,start,at,history,action:'ask',message:request,mode:mode==='ask'?'discuss':'assist',picks:args.picks,steps:args.steps,original:args.original,thread:s.refs.thread,revision:s.refs.revision},signal)
}
async function decideAuthorRefs(drop){
 const s=author,panel=$('#authorPanel')
 if(s.pending||s.loading||!s.refs||!writable())return
 const apply=drop===undefined
 const indices=apply?[...panel.querySelectorAll('[name=accept]:checked')].map(el=>+el.value):[drop]
 if(!indices.length)throw Error('请先勾选需要写入的资料')
 const chosen=indices.map(i=>s.refs.pending[i])
 const deleted=chosen.filter(c=>c.op==='delete').map(c=>c.old.title)
 if(apply&&deleted.length&&!confirm('确认移入回收站？\n'+deleted.join('、')))return
 const aliases=Object.fromEntries([...panel.querySelectorAll('[data-alias]')].map(el=>[el.dataset.alias,el.value]))
 const input=$('#authorInput').value
 const controls=dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)')
 s.pending=true;controls.forEach(el=>el.disabled=true);dialog.oncancel=e=>e.preventDefault()
 try{
  s.refs=await api('library-chat','POST',{book:current.book,thread:s.refs.thread,revision:s.refs.revision,action:apply?'apply':'discard',indices,aliases})
  const answer=apply?s.refs.messages.at(-1).text:'已放弃「'+(chosen[0].title||chosen[0].old.title)+'」的方案。'
  retainAuthor(s,{question:apply?'应用勾选资料':'放弃此项',answer})
  $('#authorInput').value=input
  if(apply)await syncFlow()
 }finally{s.pending=false;dialog.oncancel=null;controls.forEach(el=>el.disabled=false)}
}

function authorView(){
 const s=author
 const hints=[['workflow','多步创作','先查阅人物资料和上章结尾，构思一场冲突，整理新增伏笔，再续写 500 字。'],['search','查设定','查一下资料库中「」的设定和相关人物，列出出处。'],['layers','整理资料','从选段或本章提取新增人物和设定，核对已有资料，分条补充，保留副链接。'],['pen-line','续写一段','帮我续写 500 字，紧接上文的最后一个动作，结尾留一个疑问。'],['messages-square','润色对白','帮我优化对白，保留口癖和人物之间的信息差，让说话更自然。'],['sun','补环境描写','在「」之后补一小段环境描写，从角色此刻最在意的声音或气味入手。'],['lightbulb','聊聊动机','这一章的动机和前文有矛盾吗？只讨论，不改稿。']]
 const welcome=`<div class="authorWelcome">${icon('sparkles')}<h3>想聊聊这章的哪个情节？</h3><p>默认讨论剧情。需要时我会查阅本书、整理资料或起草正文，改动由你确认。</p><div>${hints.map(([i,title,t])=>btn('authorHint',title,i,t)).join('')}</div></div>`
 modal('创作助手',`<div id="authorPanel">
 <div class="authorBar"><b>${esc(current.title)}</b>${s.preview?'':btn('newAuthor','新对话','plus')}</div>
  ${s.preview?'':sourceChooser()}
 <div id="authorLog" aria-live="polite">${s.rows.map(authorRow).join('')+authorPreview()+authorProposals(s)||welcome}</div>
 ${s.preview?`<div class="authorBar">${btn('dropAuthor','放弃改稿','x')}${btn('toggleDraftRows','全选 / 清空','check-check')}${btn('applyAuthor','应用勾选项','check','','solid')}</div><small id="authorStatus">勾选要保留的改动，也可以直接修改建议。</small>`:`<div class="authorBar authorOptions"><label class="check"><input type="checkbox" id="refOnly" ${s.library?'checked':''}>仅资料工具</label><label class="check"><input type="checkbox" id="planFirst" ${s.planFirst?'checked':''}>先构思</label><select id="authorMode" aria-label="执行方式"><option value="auto">直接改稿</option><option value="preview">逐条确认改稿</option><option value="ask">只问答</option><option value="direct" hidden>直接入库</option><option value="agent">对话 · 按需调用工具</option></select></div>
 <textarea rows="3" maxlength="3000" id="authorInput" placeholder="聊聊剧情，或交给我一个多步任务…"></textarea>
 <div class="authorBar"><small id="authorStatus" role="status"></small><button data-a="stopAuthor" hidden>${icon('pause')}暂停</button>${btn('askAuthor','发送','send','','solid')}</div>`}</div>`)
 const log=$('#authorLog')
 log.scrollTop=s.preview?$('.pendingEdits').offsetTop-log.offsetTop:log.scrollHeight
 if(s.preview){
  // HTML strips an initial newline in a textarea, including paragraph breaks on insertions.
  for(const el of dialog.querySelectorAll('[data-revision]')){
   el.value=s.preview.edits[+el.dataset.revision].text
   el.oninput=()=>el.closest('details').querySelector('summary span').textContent=el.value
  }
  const countPicked=()=>$('#authorStatus').textContent='已选 '+dialog.querySelectorAll('[data-pick]:checked').length+' / '+s.preview.edits.length+' 条 · 展开可编辑'
  for(const el of dialog.querySelectorAll('[data-pick]'))el.onchange=countPicked
  countPicked()
  return
 }
 wireSources()
 const picker=$('#refChooser')
 const refresh=picker.onchange
 for(const el of picker.querySelectorAll('[data-ref]'))el.checked=s.picks?.some(x=>x.key===el.dataset.ref)||false
 picker.onchange=e=>{
  refresh()
  s.picks=[...picker.querySelectorAll('[data-ref]:checked')].map(el=>({key:el.dataset.ref,rev:+el.dataset.rev}))
 }
 picker.onchange()
 $('#authorMode').value=s.mode
 const box=$('#authorInput')
 box.value=s.nextDraft||'';s.nextDraft=''
 function describe(){
  s.mode=$('#authorMode').value;s.planFirst=$('#planFirst').checked
  s.library=$('#refOnly').checked
  const options=$('#authorMode').options
  options[0].textContent=s.library?'确认后入库':'按指令直接改稿'
  options[1].hidden=s.library
  options[3].hidden=!s.library
  options[4].hidden=s.library
  if(s.library&&s.mode==='agent')s.mode=$('#authorMode').value='auto'
  if(!s.library&&s.wasLibrary)s.mode=$('#authorMode').value='agent'
  s.wasLibrary=s.library
  if(s.library&&s.mode==='preview'||!s.library&&s.mode==='direct')s.mode=$('#authorMode').value='auto'
  $('#planFirst').disabled=s.library
  if(s.library){
   $('#authorStatus').textContent=s.mode==='ask'?'仅检索 · 不改资料':s.mode==='direct'?'新增和修改直接入库 · 删除仍需确认':'仅处理资料 · 确认后入库'
   return
  }
  $('#authorStatus').textContent=[s.start===s.at?'本章':'选段 '+count(body.value.slice(s.start,s.at))+' 字',s.planFirst?'先构思':'自动识别',s.mode==='ask'?'不改原文':s.mode==='agent'?'改动待确认':s.mode==='preview'?'确认后写入':'改稿可撤销'].join(' · ')
 }
 $('#refOnly').onchange=$('#authorMode').onchange=$('#planFirst').onchange=describe
 describe()
 box.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.isComposing){e.preventDefault();$('#authorPanel [data-a=askAuthor]').click()}}
}
function retainAuthor(s,row){
 s.rows.push(row)
 if(s.rows.length>24)s.rows.shift()
 authorThreads.set(s.slot,s.rows)
 if(authorThreads.size>12)authorThreads.delete(authorThreads.keys().next().value)
 authorView()
}
async function saveAuthor(s,doc,row,edits){
 if(current!==doc||body.value!==doc.text||dirty||!writable())throw Error('原稿有变，请重新打开助手')
 let text=doc.text
 const changes=edits.map(e=>({...e,old:text.slice(e.start,e.end),text:paragraphText(e.text,e.start===0||text[e.start-1]==='\n')+(autoIndent()&&e.text.endsWith('\n')&&/\S/.test(text[e.end]||'')?'　　':'')}))
 for(const e of [...changes].reverse())text=text.slice(0,e.start)+e.text+text.slice(e.end)
 if(text===doc.text)throw Error('当前勾选内容没有变化')
 $('#authorStatus').textContent='正在保存改稿…'
 const close=dialog.querySelector('[data-a=close]')
 close.disabled=true;dialog.oncancel=e=>e.preventDefault()
 let saved
 try{saved=await put({...doc,text,_ai:true})}
 finally{close.disabled=false;dialog.oncancel=null}
 const last=edits.at(-1),end=text.length-(doc.text.length-last.end)
 body.value=saved.text
 recordEdit({inputType:'authorEdit'})
 row.range=[s.start,s.at];row.changes=changes
 current=saved;row.rev=saved.rev;s.last=row
 if(s.start!==s.at)s.at+=text.length-doc.text.length
 else s.start=s.at=end
 body.setSelectionRange(s.start,s.at)
 stats()
}
Object.assign(deskActions,{
 async authorChat(){
  if(current?.type!=='章节'||!closeRef())return
  finishProse();await flush()
  const slot=draftKey+':'+current.id
  author={slot,rows:authorThreads.get(slot)||[],mode:'agent',picks:[],start:body.selectionStart,at:body.selectionEnd}
  const s=author
  authorView()
  if(storage[s.slot+':library']){
   try{await loadAuthorLibrary(s)}catch(e){if(author===s&&$('#authorStatus'))$('#authorStatus').textContent=e.message}
  }
 },
 newAuthor(){
  if(author.pending||author.loading)return
  if(author.refs?.pending.length&&!confirm('未应用的方案将保留在设定 Agent 的历史对话中。继续新建？'))return
  delete storage[author.slot+':library']
  author.refs=null;author.library=false;author.last=null;author.picks=[];author.mode='agent';author.planFirst=false
  author.rows=[];authorThreads.delete(author.slot);authorView()
 },
 dropAuthorRef(i){return decideAuthorRefs(+i)},
 applyAuthorRefs(){return decideAuthorRefs()},
 authorHint(t){
  $('#refOnly').checked=/^(查一下资料库|从选段或本章)/.test(t)
  $('#refOnly').onchange()
  if(t.includes('只讨论')){$('#authorMode').value='ask';$('#authorMode').onchange()}
  const el=$('#authorInput');el.value=t;el.focus()
  if(t.includes('「」'))el.setSelectionRange(t.indexOf('」'),t.indexOf('」'))
 },
 toggleDraftRows(){
  const boxes=[...dialog.querySelectorAll('[data-pick]')],all=boxes.every(x=>x.checked)
  boxes.forEach(x=>x.checked=!all);boxes[0]?.onchange()
 },
 dropAuthor(){
  if(author.pending)return
  const question=author.preview.row.question
  author.preview=null;authorView();$('#authorInput').value=question
 },
 async applyAuthor(){
  const s=author
  if(!s.preview||s.pending)return
  const {doc,row,edits}=s.preview
  const picked=[...dialog.querySelectorAll('[data-pick]:checked')].map(el=>{
   const i=+el.dataset.pick
   return {...edits[i],text:dialog.querySelector('[data-revision="'+i+'"]').value}
  })
  if(!picked.length||picked.some(x=>!x.text.trim()))throw Error('请勾选建议并填写内容')
  s.pending=true
  try{
   await saveAuthor(s,doc,row,picked)
   row.answer='已根据你的确认写入 '+picked.length+' 处。'
   s.preview=null;retainAuthor(s,row)
  }finally{s.pending=false}
 },
 async undoAuthor(){
  const s=author
  if(s.pending||!s.last||s.last.rev!==current.rev||s.last.undone||!trails.get(current.id)?.undo.length)return
  s.pending=true
  try{
   replay('undo');s.last.undone=true
   s.start=s.last.range[0];s.at=s.last.range[1]
   body.setSelectionRange(s.start,s.at)
   await flush()
   if(dialog.open&&$('#authorPanel')&&author===s)authorView()
  }finally{s.pending=false}
 },
 stopAuthor(){author.stop?.()},
 async askAuthor(){
  const s=author,panel=$('#authorPanel'),doc=current,box=$('#authorInput'),question=box.value.trim()
  if(s.pending||s.loading||!question||!writable()||dirty||saving)return
  s.pending=true;s.mode=$('#authorMode').value
  $('#refChooser').open=false
  const controller=new AbortController()
  const stop=s.stop=()=>controller.abort()
  dialog.addEventListener('close',stop,{once:true})
  const controls=panel.querySelectorAll('textarea:not(#authorInput),button:not([data-a=stopAuthor]),select,input:not(:disabled)')
  controls.forEach(el=>el.disabled=true)
  const cancel=panel.querySelector('[data-a=stopAuthor]'),send=panel.querySelector('[data-a=askAuthor]')
  cancel.hidden=false;send.hidden=true
  $('#error')?.remove()
  const status=$('#authorStatus')
  const pending=outgoingChat(box,$('#authorLog'),question,status)
  box.oninput=()=>s.nextDraft=box.value
  const live=()=>dialog.open&&panel.isConnected&&!controller.signal.aborted
  try{
   const args={picks:s.picks,libraryTools:true,pendingTitles:s.refs?.pending.map(c=>c.title||c.old.title).join("、"),book:doc.book,source:doc.id,rev:doc.rev,start:s.start,at:s.at,mode:s.mode,request:question,history:s.rows.slice(-8).map(({question,answer,undone})=>({question,answer:undone?'改动已撤销':answer}))}
   if(!s.library&&(s.mode==='agent'||s.mode==='ask')){
    const steps=[],sources=new Set(),trace=[]
    const call=extra=>api('ideas','POST',{...args,steps,...extra},controller.signal)
    let edits=[],answer='',reasoning,proposal=''
    const labels={search:'检索本书',read:'阅读材料',plan:'构思方案',library:'整理资料',write:'撰写正文'}
    const advance=(name,task='')=>{
     status.textContent=name+(task?' · '+task.slice(0,32):'')
     status.title=task
    }
    const collect=r=>{for(const x of r.sources||[])sources.add(x)}
    if(s.planFirst){
     advance('构思方案')
     const p=await call({action:'blueprint',libraryTools:false})
     if(!live())return
     steps.push({tool:'plan',task:question,result:p.plan});collect(p);trace.push('构思方案')
    }
    try{
    for(let i=steps.length;i<=6;i++){
     advance(i?'已完成 '+i+' 步 · '+labels[steps.at(-1).tool]+'，正在继续…':'正在理解你的问题…')
     const r=await call({action:'assistant'})
     if(!live())return
     reasoning=r.reasoning;collect(r)
     if(!r.step){answer=r.answer;break}
     const step=r.step
     if(!Object.hasOwn(labels,step.tool)||s.mode==='ask'&&['write','library'].includes(step.tool))throw Error('当前模式不允许此操作')
     advance(labels[step.tool],step.task)
     if(step.tool==='library'){
      const j=await askAuthorLibrary(s,{...args,request:step.task,original:question,steps},controller.signal)
      if(!live())return
      s.refs=j
      const m=j.messages.at(-1)
      proposal=[m.text,m.warning].filter(Boolean).join('\n')
      collect({sources:m.sources?.map(x=>x.title)})
      step.result='尚未入库。'+proposal.slice(0,1700)+'\n'+j.pending.map(c=>[c.op,c.title||c.old?.title,c.text?.slice(0,1200)].join(' ')).join('\n').slice(0,2800)
     }else if(step.tool==='write'){
      const draft=await call({action:'compose',libraryTools:false,mode:'preview',original:question,request:step.task,plan:steps.find(x=>x.tool==='plan')?.result})
      if(!live())return
      edits=draft.edits;collect(draft)
      step.result='尚未改动正文。'+draft.answer+'\n'+edits.map(e=>e.text).join('\n').slice(0,4200)
     }else collect(step)
     trace.push(labels[step.tool]+(step.task?' · '+step.task.slice(0,90):''))
     steps.push(step)
    }
    }catch(err){
     if(!edits.length&&!proposal||!panel.isConnected||!dialog.open)throw err
     answer=(controller.signal.aborted?'已暂停。':'后续步骤未完成：'+err.message)+' 已保留前面生成的草案，尚未写入。'
    }
    const row={question,answer:answer||proposal||'已完成本轮处理。',sources:[...sources],reasoning,steps:trace,plan:steps.find(x=>x.tool==='plan')?.result}
    if(proposal&&proposal!==row.answer)row.proposal=proposal
    if(edits.length){
     s.preview={doc,row,edits}
     return authorView()
    }
    return retainAuthor(s,row)
   }
   const library=async()=>{
    status.textContent='正在检索本书资料、核对已有设定…'
    let j=await askAuthorLibrary(s,args,controller.signal)
    if(!live())return
    const m=j.messages.at(-1)
    let receipt=''
    if(s.library&&s.mode==='direct'){
     cancel.hidden=true;status.textContent='正在保存资料…'
     const proposal=j
     try{
      j=await fileNewProposals(args.book,s.refs,j)
      if(j!==proposal)receipt=j.messages.at(-1).text
     }catch(err){receipt='直接入库未确认，请同步后检查：'+err.message}
    }
    s.refs=j
    if(s.mode==='direct')s.mode='auto'
    if(!live())return
    retainAuthor(s,{question,answer:[m.text,m.warning,receipt].filter(Boolean).join('\n'),sources:m.sources?.map(x=>x.title),reasoning:j.reasoning})
   }
   const explicitLibrary=/^(?:请|帮我|麻烦|先|把|将|给|在)*(?:查阅|查找|搜索|检索|查询|整理|更新|新建|修改|移除|删除|新增|补充|完善).{0,24}(?:资料库|人物卡|资料卡|副链接|人物档案|设定卡)/u
   if(s.library||explicitLibrary.test(question)&&!/(续写|扩写|改写|润色|改稿|写进正文)/.test(question))return await library()
   let plan
   if(s.planFirst){
    status.textContent='1 / 2 · 正在核对前情，拟订写作提纲…'
    plan=await api('ideas','POST',{...args,action:'blueprint'},controller.signal)
    if(!live())return
    status.textContent='2 / 2 · 正在根据提纲'+(s.mode==='ask'?'回答…':'准备改稿…')
    const log=$('#authorLog')
    log.querySelector('.authorWelcome')?.remove()
    log.insertAdjacentHTML('beforeend',`<div class="planWorking"><b>写作提纲</b>${reasonBadge(plan.reasoning)}${esc(plan.plan)}</div>`)
    icons();log.scrollTop=log.scrollHeight
   }else status.textContent='正在结合原文与资料生成答复…'
   const r=await api('ideas','POST',{...args,action:'compose',plan:plan?.plan},controller.signal)
   if(!live())return
   if(r.library)return await library()
   const row={question,answer:r.answer||'已按要求调整正文。',sources:r.sources,reasoning:r.reasoning,plan:plan?.plan,planReason:plan?.reasoning}
   if(r.edits.length&&s.mode!=='ask'){
    if(s.mode==='preview'){
     s.preview={doc,row,edits:r.edits}
     return authorView()
    }
    cancel.hidden=true
    await saveAuthor(s,doc,row,r.edits)
   }
   retainAuthor(s,row)
  }catch(e){
   if(panel.isConnected&&dialog.open){
    status.textContent=controller.signal.aborted?'已暂停，可重新发送':e.status===409?'本章已在其他设备修改，请关闭后同步':e.message
    const note=panel.querySelector('.planWorking')
    note?.remove();pending.retry()
   }
  }finally{
   pending.finish()
   dialog.removeEventListener('close',stop)
   controls.forEach(el=>el.disabled=false);s.pending=false;s.stop=null
   cancel.hidden=true;send.hidden=false
  }
 }
})
const namingTypes=['人名','组织名','地名','道具名','功法秘籍名','等级体系名']
const ideaPage=(title,html)=>modal(title,`<div class="workshop ideas">${html}</div>`)
const ideaActions=rows=>`<div class="flowLinks">${rows}</div>`
function ideaSource(){
 const {source,rev,at}=ideas
 return {book:ideas.book,source,rev,at}
}
async function insertIdea(text,paragraph=false){
 const {source,rev,at}=ideas
 if(!text.trim())throw Error('没有可插入的文字')
 if(!source||current.id!==source||current.rev!==rev||body.value!==current.text||(await api('items/'+source)).rev!==rev)throw Error('原文已变动，请重新定位')
 if(current.id!==source||current.rev!==rev||!dialog.open)return
 if(paragraph)text=(at&&!body.value.slice(0,at).endsWith('\n')?'\n':'')+text.trim()+(at<body.value.length&&body.value[at]!=='\n'?'\n':'')
 dialog.close();body.focus();body.setSelectionRange(at,at);typingAt=0
 aiInsertion(()=>{if(!document.execCommand?.('insertText',false,text))replaceText(text,at,at)})
 typingAt=0
 if(paragraph)body.blur()
 const next=body.selectionEnd
 await flush();toast('已插入正文，可撤销');return next
}
async function beginIdea(id){
 if(!await readyFlow())return false
 const work=id||book?.id
 if(!data.get(work)||data.get(work).type!=='作品')throw Error('请先选择作品')
 const ch=current?.type==='章节'&&current.book===work&&shelfPage.hidden?current:null
 ideas={book:work,source:ch?.id,rev:ch?.rev,at:body.selectionEnd,exclude:[],rows:[]}
 return true
}
function nameForm(){
 const x=data.get(ideas.book)
 ideaPage('自动取名',`<h3>${esc(x.title)}</h3><div class="aiGrid"><label>类别<select id="nameKind">${options(namingTypes)}</select></label>${field('ideaGenre','题材',x.meta.genre||'')}</div>
 ${flowText('nameRequest','命名要求','例如：近未来科幻，给经营黑市的组织取两个字的名字，别太像反派。','','3')}
 <label>候选数量<select id="nameCount">${options(['3','6','9','12'],'6')}</select></label>
 <small>会参考本书简介、设定和近期章节，过滤已有标题与副链接。题材留空时由模型判断。</small>
 ${ideaActions(flowButton('getNames','生成名字'))}<div id="nameResults"></div>`)
}
async function getNames(){
 const kind=$('#nameKind').value
 await busyFlow('正在结合题材与资料取名…',async (box,signal)=>{
  const r=await api('ideas','POST',{action:'name',book:ideas.book,kind,genre:$('#ideaGenre').value,request:$('#nameRequest').value,count:+$('#nameCount').value,exclude:ideas.exclude},signal)
  if(!box.isConnected)return
  ideas.kind=kind;ideas.items=r.items;ideas.exclude.push(...r.items.map(x=>x.name))
  const group=['人物','世界观','地点','素材','素材','世界观'][namingTypes.indexOf(kind)]
  const custom=data.get(ideas.book).meta.libraries||[]
  const groups=[...new Set([group,...custom,...info.types.slice(2,-1)])]
  $('#nameResults').innerHTML=`${reasonBadge(r.reasoning)}<label>保存到资料库<select id="ideaGroup">${options(groups)}</select></label>${r.items.map((x,i)=>`<div class="proposal"><b>${esc(x.name)}</b>${x.levels.length?`<div>${esc(x.levels.join(' → '))}</div>`:''}<p>${esc(x.reason)}</p>
  ${ideaActions(btn('copyName','复制','copy',i)+(ideas.source?btn('insertName','插入正文','pen-line',i):'')+btn('saveName','存入资料库','book-plus',i))}</div>`).join('')}`
  $('#nameResults').scrollTop=0;$('#nameResults').scrollIntoView({block:'start'});icons()
 },true)
}
function nameValue(i){const x=ideas.items[i];return x.levels.length?x.name+'：'+x.levels.join(' → '):x.name}
async function saveIdea(type,title,text,aliases=''){
 if(list().some(x=>x.book===ideas.book&&x.title===title))throw Error('本书已有同名条目')
 const saved=await put({id:crypto.randomUUID(),rev:0,book:ideas.book,type,title,text,meta:{aliases}})
 if(book?.id===saved.book)draw()
 return saved
}
function anchorFields(){
 const values=ideas.anchors||['','']
 $('#anchorFields').innerHTML=values.map((value,i)=>`<div class="anchorRow"><small>${i+1}</small><textarea rows="2" maxlength="3000" aria-label="关键事件 ${i+1}" placeholder="输入关键事件，也可以粘贴 → 分隔的事件流">${esc(value)}</textarea><div>${i?btn('raiseAnchor','上移','arrow-up',i):''}${values.length>1?btn('dropAnchor','删除','x',i):''}</div></div>`).join('')
 icons()
}
function readAnchors(){
 ideas.anchors=[...dialog.querySelectorAll('.anchorRow textarea')].map(x=>x.value)
 return ideas.anchors.flatMap(t=>t.split(/→|->|⇒|\r?\n/)).map(t=>t.trim()).filter(Boolean)
}
function singleForm(index){
 const s=ideas
 readFlow();eventTexts()
 s.index=index;s.flowTop=$('.beatList')?.scrollTop||0
 const row=s.rows[index]
 ideaPage('AI 扩写 · 第 '+(index+1)+' 个事件',`<blockquote>${esc(row.text)}</blockquote>
 ${field('segmentLength','本段目标字数（50–5000）',row.words||400,'number')}
 ${flowText('segmentDetail','本段要求（可选）','例如：突出内心与实际动作的反差，停在对方开口前。',row.detail||'',3)}
 <small>仅展开这一项。已插入的文字会作为后续扩写的上文。</small>
 ${ideaActions(btn('backToFlow','返回事件流','arrow-left')+flowButton('draftSegment','生成本段','sparkles'))}
 <div id="singleOutput"></div>`)
 if(row.draft)segmentOutput(row)
}
function segmentOutput(row){
 $('#singleOutput').innerHTML=reasonBadge(row.reasoning)+flowText('singleDraft','本段草稿 · 可直接修改','',row.draft,9)+ideaActions(btn('draftSegment','换一版','refresh-cw')+flowButton('insertSegment','插入原文','pen-line'))+'<small id="actualLength"></small>'
 const field=$('#singleDraft')
 field.oninput=()=>{row.draft=field.value;$('#actualLength').textContent='实际 '+count(row.draft)+' 字'}
 field.oninput();icons()
}
function plotForm(){
 const s=ideas,doc=data.get(s.source),cs=chapters(),prev=cs.slice(0,cs.findIndex(x=>x.id===s.source)).reverse().find(x=>x.text.trim())
 const before=doc.text.slice(0,s.at)
 ideaPage('情节展开',`<h3>${esc(doc.title)}</h3><small>${prev?'承接 '+esc(prev.title)+' · ':''}插入点前文</small>
 <blockquote>${esc((before.trim()?before:prev?.text||'尚无前文，请补充场景背景').slice(-240))}</blockquote>
 <h4>关键事件 · 按发生顺序填写</h4><div id="anchorFields"></div>${btn('addAnchor','添加关键事件','plus')}
 ${flowText('plotHint','展开要求','希望的笑点、误会、人物禁忌或必须回收的细节…',s.hint||'',2)}
 <div class="aiGrid"><label>展开密度<select id="pace">${options(['紧凑 · 每段 1–2 个补充','适中 · 每段 2–4 个补充','细腻 · 每段 4–6 个补充'],s.pace||'适中 · 每段 2–4 个补充')}</select></label>${field('plotWords','正文目标字数（200–5000）',s.words||1200,'number')}</div>
 <small>发送上章末尾、光标附近正文、前情与相关资料。作者事件顺序固定，最后一个事件之后不再延伸。</small>
 ${ideaActions((s.rows.length?btn('backToFlow','返回事件流','arrow-left'):'')+flowButton('expandBeats','展开事件流'))}`)
 anchorFields()
}
function readFlow(){
 dialog.querySelectorAll('[data-beat]').forEach(el=>{const row=ideas.rows[+el.dataset.beat];if(row.text!==el.value.trim()){row.text=el.value.trim();delete row.draft}})
}
function showFlow(){
 const s=ideas
 ideaPage('情节展开 · 事件流',`<div class="flowLinks">${btn('editAnchors','修改关键事件','settings') }${btn('retryBeats','换一版','refresh-cw') }${s.previous?btn('undoBeats','上一版','undo'):''}</div>
 ${s.warning?`<p role="status">${esc(s.warning)}</p>`:''}
 ${reasonBadge(s.reasoning)}<small>作者事件已锁定。可修改 AI 补充的事件，或在两点之间添加自己的情节。</small>
 <div class="beatList">${s.rows.map((x,i)=>`<div class="beat ${x.locked?'locked':''}"><div class="beatLabel">${i+1} · ${x.locked?'作者事件':'补充事件'}<div class="grow"></div>
 ${!x.locked&&!x.written?btn('redoBeat','重写','refresh-cw',i)+(i?btn('upBeat','上移','arrow-up',i):'')+(i<s.rows.length-2?btn('downBeat','下移','arrow-down',i):'')+btn('delBeat','移除','x',i):''}</div>
 ${x.locked||x.written?`<strong>${esc(x.text)}</strong>`:`<textarea rows="2" maxlength="600" data-beat="${i}">${esc(x.text)}</textarea>`}
 <div class="beatTail">${x.written?'<small>已插入正文</small>':btn('singleBeat','AI 扩写','sparkles',i)}</div></div>`).join('')}</div>
 ${s.review?`<p>${esc(s.review)}</p>`:''}
 ${ideaActions(btn('addBeat','在终点前添加','plus')+btn('saveBeats','另存细纲','save')+(s.rows.some(x=>x.written)?btn('close','完成','check'):flowButton('writeBeats','按事件写正文','pen-line')))}`)
}
function eventTexts(){
 const events=ideas.rows.map(x=>x.text)
 if(events.some(t=>!t))throw Error('请填完空白事件或移除它')
 return events
}
function changeBeats(fn){
 readFlow();const y=$('.beatList').scrollTop
 ideas.previous=structuredClone(ideas.rows);fn(ideas.rows);showFlow();$('.beatList').scrollTop=y
}
async function generatePlot(action,index){
 const s=ideas
 if(action==='expand'&&$('#anchorFields')){
  s.input=readAnchors().join('→');s.hint=$('#plotHint').value;s.words=+$('#plotWords').value;s.pace=$('#pace').value
 }
 readFlow()
 const events=action==='expand'?s.input.split(/→|->|⇒|\r?\n/).map(t=>t.trim()).filter(Boolean):eventTexts()
 if(!events.length)throw Error('至少输入一个关键事件')
 if(!Number.isInteger(s.words)||s.words<200||s.words>5000)throw Error('目标字数应为 200–5000')
 await busyFlow(action==='prose'?'正在按事件流写正文…':'正在推演人物反应与因果…',async (box,signal)=>{
  const r=await api('ideas','POST',{...ideaSource(),action,index,events,request:s.hint,pace:s.pace,words:s.words,previous:s.rows.filter(x=>!x.locked).map(x=>x.text)},signal)
  if(!box.isConnected)return
  s.reasoning=r.reasoning
  if(action==='rewrite')return changeBeats(rows=>{rows[index].text=r.text;delete rows[index].draft})
  if(action==='prose'){
   ideaPage('正文草稿',reasonBadge(r.reasoning)+flowText('ideaProse','可直接修改，确认后插入原光标位置','',r.text,16)+ideaActions(btn('backToFlow','返回事件流','arrow-left')+btn('writeBeats','重新生成','refresh-cw')+flowButton('insertPlot','插入正文','pen-line')))
   return
  }
  const retry=s.rows.length&&!$('#anchorFields')
  if(retry&&r.warning&&r.rows.every(x=>x.locked)){
   s.warning='本次未能识别补充事件，已保留上一版。可以调整要求后再试。'
  }else{
   s.previous=retry?s.rows:null;s.rows=r.rows;s.warning=r.warning||''
   s.review=r.review?.slice(s.warning.length).trim()
  }
  showFlow()
 },true)
}
Object.assign(workshop,{
 async nameIdeas(id){if(await beginIdea(id))nameForm()},getNames,
 async copyName(i,el){await navigator.clipboard.writeText(nameValue(i));el.textContent='已复制'},
 insertName(i){return insertIdea(nameValue(i))},
 async saveName(i,el){
  const x=ideas.items[i]
  await saveIdea($('#ideaGroup').value,x.name,[x.levels.join(' → '),x.reason].filter(Boolean).join('\n\n')||x.name,x.levels.join('，'))
  el.textContent='已保存';el.disabled=true
 },
 async plotIdeas(){if(await beginIdea()){if(!ideas.source)throw Error('请打开要写的章节');plotForm()}},
 addAnchor(){readAnchors();ideas.anchors.push('');anchorFields();[...dialog.querySelectorAll('.anchorRow textarea')].at(-1).focus()},
 dropAnchor(i){readAnchors();ideas.anchors.splice(+i,1);anchorFields()},
 raiseAnchor(i){readAnchors();ideas.anchors.splice(i-1,0,...ideas.anchors.splice(+i,1));anchorFields()},
 singleBeat(i){singleForm(+i)},
 async draftSegment(){
  const s=ideas,row=s.rows[s.index]
  row.words=+$('#segmentLength').value;row.detail=$('#segmentDetail').value
  if(!Number.isInteger(row.words)||row.words<50||row.words>5000)throw Error('请输入 50–5000 的整数')
  return busyFlow('正在扩写当前小剧场…',async (box,signal)=>{
   const r=await api('ideas','POST',{...ideaSource(),action:'segment',events:eventTexts(),index:s.index,words:row.words,detail:row.detail,request:s.hint,written:s.rows.flatMap((x,i)=>x.written?[i]:[])},signal)
   if(!box.isConnected)return
   row.reasoning=r.reasoning;row.draft=r.text;segmentOutput(row);$('#singleOutput').scrollIntoView({block:'nearest'})
  },true)
 },
 async insertSegment(){
  const s=ideas,row=s.rows[s.index]
  if(row.written||s.inserting)return
  s.inserting=true
  try{
   const at=await insertIdea(row.draft,true)
   if(at===undefined)return
   s.at=at;s.rev=current.rev;row.written=true;s.previous=null
   for(const other of s.rows)if(!other.written)delete other.draft
   showFlow();$('.beatList').scrollTop=s.flowTop
  }finally{s.inserting=false}
 },
 editAnchors(){readFlow();plotForm()},backToFlow(){showFlow();$('.beatList').scrollTop=ideas.flowTop||0},
 expandBeats(){return generatePlot('expand')},retryBeats(){return generatePlot('expand')},
 redoBeat(i){return generatePlot('rewrite',+i)},writeBeats(){return generatePlot('prose')},
 undoBeats(){readFlow();[ideas.previous,ideas.rows]=[ideas.rows,ideas.previous];showFlow()},
 upBeat(i){changeBeats(rows=>rows.splice(i-1,0,...rows.splice(+i,1)))},
 downBeat(i){changeBeats(rows=>rows.splice(+i+1,0,...rows.splice(+i,1)))},
 delBeat(i){changeBeats(rows=>rows.splice(+i,1))},
 addBeat(){changeBeats(rows=>rows.splice(-1,0,{text:'',locked:false}));dialog.querySelector('[data-beat="'+(ideas.rows.length-2)+'"]')?.focus();$('.beatList').scrollTop=$('.beatList').scrollHeight},
 async saveBeats(id,el){
  readFlow()
  const title=data.get(ideas.source).title+' · 事件流 '+(list().filter(x=>x.book===ideas.book&&x.type==='细纲').length+1)
  await saveIdea('细纲',title,eventTexts().map((x,i)=>(i+1)+'. '+x).join('\n'))
  el.textContent='已存细纲'
 },
 insertPlot(){return insertIdea($('#ideaProse').value,true)}
})
