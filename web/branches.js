// One session per open dialog. Only the explicit insertion commits a version.
;(()=>{
 let session
 const button=(a,t,i,id='')=>btn(a,t,i,id,'solid')
 const controls=html=>'<div class="forkControls">'+html+'</div>'
 const badge=state=>state?'<small class="forkBadge">'+esc(window.reasonLabel(state))+'</small>':''
 function show(step,content){
  const steps=['构思','选方向','看正文']
  modal('剧情分岔',`<div id="forks"><div class="forkSteps">${steps.map((name,i)=>`<span class="${i<=step?'reached':''}" ${i===step?'aria-current="step"':''}>${i+1}　${name}</span>`).join('')}</div>
   <div id="forkStatus" role="status" hidden></div>${content}</div>`)
  $('.dialogContent').scrollTop=0
 }
 function setup(){
  const {doc,at,previous,request,constraints}=session
  const left=doc.text.slice(0,at),right=doc.text.slice(at)
  show(0,`<b>${esc(doc.title)}</b>
   <div class="forkExcerpt">${esc(left.slice(-130))}<mark>插入点</mark>${esc(right.slice(0,90))}</div>
   ${!left.trim()&&previous?`<details><summary>承接上章 · ${esc(previous.title)}</summary><div class="forkExcerpt">${esc(previous.text.slice(-180))}</div></details>`:''}
   <label>接下来想写什么？<textarea id="forkRequest" maxlength="2000" rows="3" placeholder="例如，让她发现有人在假冒父亲。留空可根据前文推演。">${esc(request)}</textarea></label>
   <label>必须保留或避开的情节<textarea id="forkRules" maxlength="1000" rows="2" placeholder="例如，不揭露真凶，保持女主视角。">${esc(constraints)}</textarea></label>
   <small>结合光标前后文、上章结尾和相关资料。构思与起草各调用一次模型。</small>
   ${controls((session.plans?btn('forkCompare','返回备选','arrow-left'):'')+button('forkGenerate','构思三个方向','git-fork'))}`)
 }
 function compare(){
  const {plans,state}=session
  show(1,`<div class="forkLine"><b>同一场景，不同选择</b>${badge(state)}</div>
   ${plans.length<3?'<p>本次仅返回 '+plans.length+' 个完整方向，可重新构思。</p>':''}
   <div class="forkCards">${plans.map((p,i)=>`<div class="forkCard">
    <strong>${String.fromCharCode(65+i)}　${esc(p.title)}</strong>
    <div>${esc(p.choice)}</div>
    <dl>${[['代价',p.cost],['伏笔',p.clue],['悬念',p.hook]].map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${btn('forkSelect',p.draft?'查看草稿':'选择并调整','arrow-right',i)}
   </div>`).join('')}</div>
   ${controls(btn('forkSetup','改要求','settings')+btn('forkGenerate','换一组','refresh-cw'))}`)
 }
 function chosen(){
  const p=session.plans[session.index]
  const draft=p.draft
  show(draft?2:1,`<div class="forkLine"><b>${esc(p.title)}</b>${badge(p.state||session.state)}</div>
   <details ${draft?'':'open'}><summary>编辑走向与篇幅</summary>
   <label>剧情走向<textarea id="forkPlan" rows="6" maxlength="3000">${esc(p.plan)}</textarea></label>
   <label>目标字数（100–4000）<input id="forkWords" type="number" min="100" max="4000" value="${esc(p.words??600)}"></label>
   </details>
   ${draft?`<label>正文草稿 · <span id="forkCount"></span><textarea id="forkDraft" rows="11" maxlength="30000">${esc(draft)}</textarea></label>`:''}
   ${controls(btn('forkCompare','对比方向','arrow-left')+(draft?btn('forkWrite','重新起草','refresh-cw')+button('forkInsert','插入原文','pen-line'):button('forkWrite','生成正文','sparkles')))}`)
  $('#forkPlan').oninput=e=>p.plan=e.target.value
  $('#forkWords').oninput=e=>p.words=e.target.value
  if(draft){
   const update=()=>{p.draft=$('#forkDraft').value;$('#forkCount').textContent=count(p.draft)+' 字'}
   $('#forkDraft').oninput=update;update()
  }
 }
 async function generate(writing){
  const s=session
  if(s.pending)return
  const op=writing?'branchDraft':'branches'
  const payload={action:op,book:s.doc.book,source:s.doc.id,rev:s.doc.rev,at:s.at,request:s.request,constraints:s.constraints}
  const selected=s.plans?.[s.index]
  if(writing){
   const words=Number($('#forkWords').value)
   if(!Number.isInteger(words)||words<100||words>4000||!selected.plan.trim())throw Error('请填写走向并指定 100–4000 字的整数篇幅')
   Object.assign(payload,{plan:selected.plan,words})
  }else{
   if($('#forkRequest')){
    payload.request=$('#forkRequest').value
    payload.constraints=$('#forkRules').value
   }
   payload.previous=s.plans?.map(p=>p.choice)
  }
  const panel=$('#forks'),status=$('#forkStatus'),controller=new AbortController()
  s.pending=controller
  $('#error')?.remove()
  const busy=dialog.querySelectorAll('input,button:not([data-a=close]),textarea')
  busy.forEach(el=>el.disabled=true)
  const cancel=()=>controller.abort()
  dialog.addEventListener('close',cancel,{once:true})
  status.hidden=false
  status.innerHTML=`<progress aria-label="等待生成"></progress>${writing?'正在根据选定走向起草…':'正在结合前情和资料构思…'}${btn('forkCancel','取消','square')}`
  icons();$('.dialogContent').scrollTop=0
  try{
   const r=await api('ideas','POST',payload,controller.signal)
   if(controller.signal.aborted||!panel.isConnected||!dialog.open||s!==session)return
   if(writing){selected.draft=r.text;selected.state=r.reasoning;chosen()}
   else{
    Object.assign(s,{plans:r.branches,state:r.reasoning,request:payload.request,constraints:payload.constraints})
    compare()
   }
  }catch(e){
   if(!controller.signal.aborted&&panel.isConnected&&dialog.open)throw e
  }finally{
   dialog.removeEventListener('close',cancel)
   s.pending=null;status.hidden=true;busy.forEach(el=>el.disabled=false)
  }
 }
 async function insert(){
  const s=session,{doc,at}=s
  if(s.pending||s.saving)return
  if(!writable()||current.id!==doc.id||current.rev!==doc.rev||body.value!==doc.text||dirty||saving)throw Error('原文已变化，请复制草稿后重新定位')
  const draft=$('#forkDraft').value.trim()
  if(!draft)throw Error('草稿为空')
  const left=doc.text.slice(0,at),right=doc.text.slice(at)
  const middle=(left&&!left.endsWith('\n')?'\n':'')+draft+(right&&!right.startsWith('\n')?'\n':'')
  const controls=dialog.querySelectorAll('button,textarea,input')
  s.saving=true;controls.forEach(el=>el.disabled=true);dialog.oncancel=e=>e.preventDefault()
  try{
   const content=paragraphText(left+middle+right)
   const saved=await put({...doc,text:content})
   body.value=saved.text;recordEdit({inputType:'branchInsert'});current=saved
   dialog.close();body.focus();const caret=paragraphText(left+middle).length;body.setSelectionRange(caret,caret)
   draw();toast('已插入正文，可撤销')
  }catch(e){
   if(e.status===409)throw Error('其他设备已改稿，请复制草稿后重新定位。未覆盖原文')
   throw e
  }finally{
   s.saving=false;dialog.oncancel=null;controls.forEach(el=>el.disabled=false)
  }
 }
 Object.assign(deskActions,{
  async branches(){
   if(current?.type!=='章节')throw Error('请先打开章节')
   finishProse()
   if(!await readyFlow())return
   const all=chapters(),previous=all.slice(0,all.findIndex(x=>x.id===current.id)).reverse().find(x=>x.text.trim())
   session={doc:current,at:body.selectionEnd,previous,request:'',constraints:''}
   setup()
  },
  forkSetup:setup,forkCompare:compare,forkSelect(i){session.index=+i;chosen()},
  forkGenerate(){return generate(false)},forkWrite(){return generate(true)},
  forkCancel(){session.pending?.abort()},forkInsert:insert
 })
})()
