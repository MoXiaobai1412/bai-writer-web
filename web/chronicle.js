function chronEvidence(r){
 if(!r.ai&&!r.historyEvent)return ''
 const stale=!data.get(r.outline||r.chapter)?.text.includes(r.quote)
 return `<details class="chronProof"><summary>${r.auto?'自动更新':r.ai?'AI 归纳':'原文提取'} · ${stale?'原文已变更，请复核':'查看原文依据'}</summary>${esc(r.quote)}</details>`
}
function chronBar(){
 const report=book.meta.autoReport
 const label=report?esc(data.get(report.chapter)?.title)+' · '+new Date(report.at).toLocaleString()+' · '+(report.failed?'归纳失败，请检查模型或手动重试':'更新 '+num(report.changed)+' 项'+(report.skipped?'，过滤 '+num(report.skipped)+' 项':'')):'章节定稿后自动归纳人物状态并保存回档'
 return `<div class="chronBar">${btn('summarizePlot','AI 归纳','sparkles','','solid')}${plotKind===0?btn('historyChron','历史时间线','history'):''}${btn('stateHistory','状态回档','history')}${btn('autoPanel','状态自动更新 · '+(book.meta.autoStates===false?'关':info.ai?'开':'待配置'),book.meta.autoStates!==false?'toggle-right':'toggle-left')}${book.meta.autoStates!==false?'<small>'+label+'</small>':''}</div>`
}
;(()=>{
 let result,selected,ctrl,work,defaults
 const people=()=>docs().filter(x=>x.type==='人物')
 const categories=['剧情','关系','','状态']
 const modes=['剧情','关系','状态']


 function rawHistory(range){
  const items=[],seen=new Set()
  for(const x of range){
   let section='',columns=[],period=''
   for(const raw of x.text.split(/\r?\n/)){
    const quote=raw.trim()
    if(!quote)continue
    if(/^#{1,6}\s/.test(quote)){section=quote.replace(/^#+\s*/,'');columns=[];period='';continue}
    const text=quote.replace(/^(?:[-+*>]\s+|\d+[.、]\s*)/,'').replaceAll('**','').trim()
    if(!text||/已删除|已废弃|已作废|待定|[？?]$/.test(text)||/待定|后续规划|废案/.test(section))continue
    let title='',date='',note=text
    if(text.startsWith('|')){
     const cells=text.replace(/^\||\|$/g,'').split('|').map(v=>v.trim())
     if(cells.every(v=>/^:?-+:?$/.test(v)))continue
     if(!columns.length){columns=cells;continue}
     const time=columns.findIndex(v=>/时间|年代|纪年|日期|年份|时代/.test(v))
     const event=columns.findIndex(v=>/^(战争|事件|名称|标题|大事|历史事件)$/.test(v))
     title=cells[event>=0?event:time===0?1:0];date=cells[time]||''
     note=cells.map((v,i)=>v&&i!==event&&i!==time?(columns[i]||'说明')+'：'+v:'').filter(Boolean).join('；')||text
    }else{
     const hit=text.match(/^((?:公元前?|纪元前?)?\s*\d{2,4}年(?:\d{1,2}月)?(?:\d{1,2}日)?|[^，。；：]{1,18}(?:年前|年后|年间|世纪|纪元|时期|年代|时代))[：:，、\s]+(.+)$/)
     if(hit){date=hit[1];note=hit[2]}
     if(/^(?:持续时间|时长|Duration)[：:]/i.test(text)){period=text.split(/[：:]/).slice(1).join('');continue}
     if(!date&&/战争|战役|之战|纪元|世纪|时代|年间|年表/.test(section))date=[section,period].filter(Boolean).join(' · ')
     title=note.split(/[，。；：]/).find(v=>v.length>3)||note
    }
    if(!title||seen.has(quote))continue
    seen.add(quote)
    const era=section+' '+text
    const line=/上一世|前世|旧时间线/.test(era)?'上一世':/本世|这一世|今生|重生后/.test(era)?'本世':'共同历史'
    items.push({id:crypto.randomUUID(),kind:0,historyEvent:true,outline:x.id,link:x.id,chapter:'',sourceRev:x.rev,title:title.slice(0,55),text:note,quote,stage:'前史',line,date,order:-10000+items.length*10})
   }
  }
  return {items:items.slice(0,100),skipped:Math.max(0,items.length-100),raw:true}
 }
 function setupMode(){
  const history=$('#chronMode').value==='history',outline=$('#chronMode').value!=='chapter'
  $('#rawPast').hidden=!history
  for(const el of dialog.querySelectorAll('[data-chapter-source]'))el.hidden=!history
  $('#outlineFields b').textContent=history?'历史来源 · 可同时勾选资料和章节':'要归纳的资料'
  $('#outlineFields').hidden=!outline
  $('#chapterFields').hidden=outline
  $('#chronRange').hidden=outline
  $('#categoryFields').hidden=outline
  $('#personHint').hidden=outline
  $('#rangeHint').textContent=history?'勾选包含历史事件的原文。AI 按故事年代排序，区分前世与本世。原文提取按材料顺序列出候选，不调用模型。':outline?'按故事时间排序，提取已写和规划事件。不会改动人物当前状态。':'选择章节范围。要从大纲本身提取剧情，请切换至「大纲时间线」。'
  $('#refChooser summary').firstChild.textContent=outline?'补充参考（可选） ':'勾选参考章节与资料 '
  const targets=new Set([...dialog.querySelectorAll('[data-outline]:checked')].map(x=>'doc:'+x.value))
  $('#refChooser').querySelectorAll('[data-ref]').forEach(el=>{
   const chosen=outline&&targets.has(el.dataset.ref)
   el.disabled=chosen
   if(chosen)el.checked=false
  })
  $('#refChooser').onchange()
  return readRange()
 }
 function outlineInputs(){
  const choices=docs().filter(isRef).sort((a,b)=>Number(['大纲','细纲'].includes(b.type))-Number(['大纲','细纲'].includes(a.type)))
  const first=choices.find(x=>x.id===current.id)||choices.find(x=>/历史|年表|战争史|年代记/.test(x.title))||choices[0]||chapters().find(x=>x.id===current.id)||chapters()[0]
  choices.push(...chapters())
  return `<div id="outlineFields" hidden><b>要归纳的资料</b><div class="sourcePool">${choices.map(x=>`<label class="check" ${x.type==="章节"?"data-chapter-source":""}><input type="checkbox" data-outline value="${esc(x.id)}" ${x===first?'checked':''}><small>${esc(x.type)}</small><span>${esc(x.title)}</span></label>`).join('')||'请先在资料库中添加大纲'}</div></div>`
 }
 function outlineMeta(r,i){
  return `<div class="chronFields">${field('threadLine'+i,r.historyEvent?'世界线':'剧情线',r.line)}${field('when'+i,'时间 / 章节',r.date)}</div><div class="chronFields"><label>进度<select id="stage${i}">${options(['前史','已写','规划','待定'],r.stage)}</select></label>${field('seq'+i,'时间排序值',r.order,'number')}</div>`
 }
 function readRange(){
  if($('#chronMode').value!=='chapter'){
   const range=[...dialog.querySelectorAll('[data-outline]:checked')].map(el=>data.get(el.value)).filter(x=>x&&($('#chronMode').value==='history'||x.type!=='章节'))
   const size=range.reduce((n,x)=>n+x.text.length,0)
   const issue=!range.length?'请勾选要归纳的来源':!size?'所选资料没有内容':range.length>12||size>48000?'单次最多 12 份、48,000 字符':''
   $('#chronIssue').textContent=issue
   $('#rawPast button').disabled=!!issue
   dialog.querySelector('[data-a=runSummary]').disabled=!!issue
   return {range,kinds:['剧情'],issue}
  }
  const cs=chapters(),a=$('#chronStart').value,b=$('#chronEnd').value||a
  const first=cs.findIndex(x=>x.id===a),last=cs.findIndex(x=>x.id===b)
  const range=first<0||last<0?[]:cs.slice(Math.min(first,last),Math.max(first,last)+1)
  const kinds=modes.filter((k,i)=>$('#pickMode'+i).checked)
  const size=range.reduce((n,x)=>n+x.text.length,0)
  let issue=''
  if(!range.length)issue='所选章节已变更，请重新打开 AI 归纳'
  else if(!kinds.length)issue='请至少勾选一项归纳内容（剧情时间线、人物关系或人物状态）'
  else if(range.length>12||size>48000)issue='单次最多归纳 12 章、48,000 字符，请缩小范围'
  const label=range.length>1?range[0].title+' 至 '+range.at(-1).title:range[0]?.title
  $('#chronRange').textContent=[label,range.length+' 章 · '+size.toLocaleString()+' 字符',first>last?'已按目录顺序排列':''].filter(Boolean).join('　')
  $('#chronIssue').textContent=issue
  dialog.querySelector('[data-a=runSummary]').disabled=!!issue
  return {a,b:$('#chronEnd').value,range,kinds,issue}
 }
 function form(force=""){
  const cs=chapters(),id=cs.find(x=>x.id===($('.plotPage')&&plotAt||current.id))?.id||cs.at(-1)?.id
  const outline=!cs.length||['大纲','细纲'].includes(current.type)
  modal('AI 归纳',`<div class="chron"><label>归纳对象<select id="chronMode"><option value="chapter" ${cs.length?'':'disabled'}>章节正文</option><option value="outline">大纲时间线</option><option value="history">历史时间线</option></select></label><p id="rangeHint"></p>${outlineInputs()}<div class="chronFields" id="chapterFields"><label>起始章节${chooseDoc('chronStart',id,cs).replace('<option value="">请选择</option>','')}</label><label>结束章节${chooseDoc('chronEnd','',cs).replace('请选择','跟随起始章（单章）')}</label></div>
  <small id="chronRange" aria-live="polite"></small><div id="categoryFields" class="chronBar">${modes.map((x,i)=>checkBox('pickMode'+i,['剧情时间线','人物关系','人物状态'][i],true)).join('')}</div>
  <div id="chronIssue" role="alert" style="color:var(--accent)"></div>${sourceChooser()}${field('chronFocus','关注点（可选）')}<p>单次最多 12 份、48,000 字符。<span id="personHint">${people().length?'将匹配人物名和副链接。':'请先在资料库建立人物卡，才能关联关系和状态。'}</span></p>
  ${btn('runSummary','开始归纳','sparkles','','primary')}<div id="rawPast" hidden>${btn('rawHistory','原文提取 · 不调用 AI','list')}</div></div>`)
  wireSources()
  $('#chronMode').value=defaults?.mode||force||(isRef(current)&&/历史|年表|战争史|年代记/.test(current.title)?'history':outline?'outline':'chapter')
  $('#chronMode').onchange=setupMode
  for(const el of dialog.querySelectorAll('[data-outline]')){
   el.onchange=setupMode
   if(defaults&&defaults.mode!=='chapter')el.checked=defaults.targets.includes(el.value)
  }
  if(defaults){
   if(cs.some(x=>x.id===defaults.start))$('#chronStart').value=defaults.start
   if(cs.some(x=>x.id===defaults.end))$('#chronEnd').value=defaults.end
   $('#chronFocus').value=defaults.focus
   modes.forEach((x,i)=>$('#pickMode'+i).checked=defaults.kinds.includes(x))
   for(const el of dialog.querySelectorAll('[data-ref]'))el.checked=defaults.refs.has(el.dataset.ref)
   $('#refChooser').onchange()
  }
  for(const el of dialog.querySelectorAll('#chronStart,#chronEnd,[id^=pickMode]'))el.onchange=readRange
  setupMode()
 }
 function preview(){
  const cast=people()
  modal('核对归纳结果',`<div class="chron">${reasonBadge(result.reasoning)}<p>${selected.length} 份来源 · ${result.items.length} 条候选 · 已过滤 ${result.skipped} 条缺少依据或重复的结果</p>
  ${result.raw?'<p>按材料顺序列出候选，可能含重复事件和背景说明。请勾选要保存的事件，可编辑世界线、时间及排序值。</p>':''}
  ${result.items.length?btn('toggleCandidates','全选 / 取消全选','list-checks'):''}
  ${result.items.map((r,i)=>{
   const ok=!r.kind||r.person&&(r.kind!==1||r.other&&r.person!==r.other)
   return `<section class="chronItem">${checkBox('take'+i,(r.historyEvent?'历史时间线':r.outline?'大纲时间线':categories[r.kind])+' · '+esc(data.get(r.outline||r.chapter)?.title),ok&&!result.raw)}
   <blockquote>${esc(r.quote)}</blockquote>${r.outline?outlineMeta(r,i):''}
   ${r.kind||r.who?`<div class="chronFields"><label>人物 · ${esc(r.who)}${chooseDoc('who'+i,r.person,cast)}</label>${r.kind===1?`<label>关联 · ${esc(r.whom)}${chooseDoc('whom'+i,r.other,cast)}</label>`:''}</div>`:''}
   ${r.kind===1?checkBox('both'+i,'双向关系',r.both):''}
   ${!ok?'<small>未匹配到人物，请选择后勾选此条。</small>':''}
   ${field('event'+i,['事件','关系名称','','状态属性'][r.kind],r.title)}
   ${flowText('note'+i,r.kind===3?'章末状态':'说明','',r.text,2)}</section>`
  }).join('')||'<p>没有可核实的新记录。请重新选择来源，历史资料也可使用原文提取。</p>'}
  <div class="chronBar chronSave">${btn('reselectChron','重新选择','arrow-left')}${result.items.length?btn('commitChron','保存勾选项','check','','solid'):''}</div></div>`)
 }
 Object.assign(deskActions,{
  toggleCandidates(){
   const boxes=[...dialog.querySelectorAll('.chronItem input[id^=take]')]
   const checked=!boxes.every(el=>el.checked)
   for(const el of boxes)el.checked=checked
  },
  historyChron(){return deskActions.summarizePlot('history')},
  rawHistory(){return deskActions.runSummary('raw')},
  outlineChron(){return deskActions.summarizePlot('outline')},
  async summarizePlot(mode){
   if(!closeRef())return
   await savePane();await flush()
   work=book.id;defaults=null;form(['outline','history'].includes(mode)?mode:'')
  },
  async runSummary(method){
   const {a,b,range,kinds,issue}=readRange(),focus=$('#chronFocus').value
   if(issue)return
   selected=range.map(({id,rev})=>({id,rev}))
   const references=[...dialog.querySelectorAll('[data-ref]:checked')].map(el=>({key:el.dataset.ref,rev:+el.dataset.rev}))
   const mode=$('#chronMode').value
   defaults={mode,targets:selected.map(x=>x.id),start:a,end:b,focus,kinds,refs:new Set(references.map(x=>x.key))}
   if(method==='raw'&&mode==='history'){result=rawHistory(range);return preview()}
   const c=ctrl=new AbortController()
   modal('正在归纳',`<div id="chronWait"><p>对照 ${selected.length} 份材料，核对原文依据…</p><progress></progress>${btn('stopChron','停止','circle-stop')}</div>`)
   const wait=$('#chronWait'),stop=()=>c.abort()
   dialog.addEventListener('close',stop,{once:true})
   try{
    const response=await api('ideas','POST',{action:'chronicle',mode,book:work,selected,references,kinds,focus},c.signal)
    if(!wait.isConnected||!dialog.open||c.signal.aborted)return
    result=response;preview()
   }catch(e){if(wait.isConnected&&dialog.open){form();if(!c.signal.aborted)error(e)}}
   finally{dialog.removeEventListener('close',stop)}
  },
  reselectChron(){form()},
  stopChron(){ctrl.abort();form()},
  async commitChron(){
   if(book.id!==work)throw Error('作品已切换，请重新归纳')
   const add=[]
   for(const [i,item] of result.items.entries()){
    if(!$('#take'+i).checked)continue
    const r={...item,person:$('#who'+i)?.value||'',other:$('#whom'+i)?.value||'',both:!!$('#both'+i)?.checked,title:$('#event'+i).value.trim(),text:$('#note'+i).value.trim()}
    if(r.outline)Object.assign(r,{line:$('#threadLine'+i).value.trim(),date:$('#when'+i).value.trim(),stage:$('#stage'+i).value,order:Number($('#seq'+i).value)})
    if(!r.title||!r.text||r.kind&&!r.person||r.kind===1&&(!r.other||r.person===r.other))throw Error('请补齐勾选项的内容与关联人物')
    add.push(r)
   }
   if(!add.length)throw Error('请勾选要保存的记录')
   const fresh=await api('items/'+work)
   const check=await Promise.all(selected.map(x=>api('items/'+x.id)))
   if(check.some((x,i)=>x.rev!==selected[i].rev)||fresh.deleted||work!==book.id)throw Error('来源已修改，请重新归纳')
   const plot=[...(fresh.meta.plot||[])]
   let kept=0
   for(const r of add){
    const index=plot.findIndex(x=>x.kind===r.kind&&x.outline===r.outline&&x.chapter===r.chapter&&(!r.outline||x.quote===r.quote)&&x.title===r.title&&(r.kind===0||x.person===r.person)&&(r.kind!==1||x.other===r.other))
    if(index<0)plot.push(r)
    else if(plot[index].auto)plot[index]=r
    else kept++
   }
   if(kept===add.length)throw Error('这些记录已经存在，原记录已保留')
   if(add[0].outline)realOrder=false
   historyOnly=add.every(r=>r.stage==='前史')
   book=fresh;plotKind=add[0].kind;plotAt=plotLine=plotPerson=faction=''
   await plotCommit(plot)
   await deskActions.plotHub()
   toast('已保存 '+(add.length-kept)+' 条'+(kept?'，保留原记录 '+kept+' 条':''))
  },
  autoPanel(){
   modal('人物状态自动更新',checkBox('autoOn','本章定稿后自动更新',book.meta.autoStates!==false)+checkBox('idleOn','写作中停笔 90 秒也更新',book.meta.idleStates)+`<p>完成本章或标记定稿时，先保存回档，再调用云端 AI，可能产生费用。关闭自动更新仍会保存定稿回档。关闭客户端后仍会执行。</p><p>仅更新已建档人物。每条状态都保留原文依据。手动编辑后，同章同名属性将受到保护。删除或改写原文后，旧记录会提示复核。</p>${btn('saveAuto','保存设置','check','','primary')}`)
  },
  async saveAuto(){
   const on=$('#autoOn').checked
   if(on&&!info.ai)throw Error('请先在设置中配置云端 AI')
   if(on&&!people().length)throw Error('请先在资料库建立人物卡')
   book=await put({...book,meta:{...book.meta,autoStates:on,idleStates:on&&$("#idleOn").checked,autoSince:Date.now(),autoReport:null}})
   if(current.id===book.id)current=book
   dialog.close();plotView()
  }
 })
})()
