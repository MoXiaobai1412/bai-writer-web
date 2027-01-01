(()=>{
 const guest=document.querySelector('#trial')
 const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const roles={read:'只读',comment:'批注',edit:'编辑'}
 const date=t=>new Date(t).toLocaleString('zh-CN',{hour12:false})
 const button=(a,label,id='',style='')=>`<button type="button" class="${style}" data-co="${a}" data-key="${escape(id)}">${escape(label)}</button>`
 const option=(id,title,selected=false)=>`<option value="${escape(id)}" ${selected?'selected':''}>${escape(title)}</option>`
 const empty=text=>'<p class="coEmpty">'+escape(text)+'</p>'
 const message='<div class="coNotice" role="status"></div>'
 function wiring(host,handlers){
  host.onclick=async e=>{
   const el=e.target.closest('button[data-co]')
   if(!el||el.disabled)return
   e.stopPropagation()
   const notice=host.querySelector('.coNotice')
   if(notice)notice.textContent=''
   el.disabled=true
   try{await handlers[el.dataset.co](el.dataset.key,el)}
   catch(err){
    if(notice){notice.textContent=err.message;notice.scrollIntoView({block:'nearest'})}
    else if(!guest)error(err)
   }finally{el.disabled=false}
  }
 }
 async function reader(host,request,back){
  const grant=await request({action:'open'})
  if(!host.isConnected)return
  const q=s=>host.querySelector(s)
  const list=grant.list
  let currentDoc,serial=0,expiry
  const changed=()=>!!currentDoc&&(q('.coBody')?.value!==currentDoc.text||q('.coNote')?.value.trim())
  const leave=()=>!changed()||confirm('还有未保存的编辑或反馈，确定放弃？')
  const warn=e=>{if(host.isConnected&&changed()){e.preventDefault();e.returnValue=true}}
  const cleanup=()=>{stop();clearTimeout(expiry);window.removeEventListener('beforeunload',warn);if(!guest){dialog.removeEventListener('cancel',guard);dialog.removeEventListener('click',guard,true)}}
  function guard(e){
   if(!host.isConnected){cleanup();return}
   if(e.type==='cancel'||e.target.closest?.('[data-a="close"]')){
    if(!leave()){e.preventDefault();e.stopImmediatePropagation()}else cleanup()
   }
  }
  function expire(){
   if(!host.isConnected||!guest&&!dialog.open)return cleanup()
   if(Date.now()>=grant.expires){
    if(!changed()){host.innerHTML=empty('分享已到期，请向作者申请新的邀请。');cleanup()}
    else q('.coNotice').textContent='分享已到期，请复制未提交的内容。'
   }else expiry=setTimeout(expire,Math.min(60000,grant.expires-Date.now()))
  }
  host.innerHTML=`<div class="coTop">${back?button('back','← 收到的邀请'):''}<span class="coBadge">${roles[grant.role]}</span><small>${date(grant.expires)} 到期</small></div>
   <h2>${escape(grant.title)}</h2>${message}
   ${list.length?`<div class="coTop coNav">${button('prev','上一篇')}<select aria-label="阅读目录" class="coSelect">${list.map(x=>option(x.id,x.type+' · '+x.title)).join('')}</select>${button('next','下一篇')}</div>
   <div class="coTextHost"></div>`:empty('作者已移除分享的文稿')}`
  let polling,board=[],editing=null,seq=0
  function stop(){clearTimeout(polling);seq++}
  function selection(){
   const t=q('.coBody'),pos=t.selectionStart,part=t.value.slice(pos,t.selectionEnd)
   if(!part||part.length>600)throw Error('请先选中 1–600 字原文')
   return {pos,part}
  }
  function quote(){
   if(editing)throw Error('请先保存修改或取消编辑')
   const {pos,part}=selection(),el=q('.coFeedback blockquote')
   el.textContent=part;el.dataset.pos=pos;el.hidden=false
   q('.coNote').focus()
  }
  function reset(){
   editing=null
   q('.coNote').value=''
   q('[data-co=submit]').textContent='发送批注'
   q('.coFeedback blockquote').hidden=true
   q('.coFeedback blockquote').textContent=''
  }
  const entry=id=>board?.find(r=>r.id===+id)
  function position(t,r){
   if(Number.isInteger(r.pos)&&t.value.startsWith(r.quote,r.pos))return r.pos
   const i=t.value.indexOf(r.quote)
   return i===t.value.lastIndexOf(r.quote)?i:-1
  }
  async function refresh(){
   stop()
   const n=seq,x=currentDoc
   if(!x||!host.isConnected||!guest&&!dialog.open||!q('.coNotes'))return
   try{
    if(document.hidden)return
    const res=await request({action:'notes',doc:x.id})
    if(seq!==n||!host.isConnected||!q('.coNotes'))return
    q('.coSync').textContent=(res.rev!==x.rev?'正文有更新，请刷新':res.more?'最近 200 条':'已同步 · '+res.items.length+' 条')
    if(JSON.stringify(res.items)===JSON.stringify(board))return
    board=res.items
    const list=q('.coNotes'),top=list.scrollTop
    list.innerHTML=board.map(r=>'<article><div class="coTop"><small>'+date(r.stamp)+'</small><b>'+(r.done?'已处理':'待处理')+'</b></div>'+
     (r.quote?'<button class="coJump" data-co="jump" data-key="'+r.id+'">'+escape(r.quote)+'</button>':'')+
     '<p>'+escape(r.note)+'</p>'+button('revise','编辑',r.id)+button('remove','删除',r.id,'coDanger')+'</article>').join('')||empty('选中左侧文字后右键添加批注，也可填写整篇反馈。')
    list.scrollTop=top
    if(editing&&!entry(editing.id)){reset();notify('这条批注已被删除')}
   }catch(err){
    if(n!==seq||!host.isConnected||!q('.coSync'))return
    if(err.status===403){stop();board=[];q('.coNotes').replaceChildren();q('.coSync').textContent=err.message;return}
    q('.coSync').textContent=err.message+' · 正在重试'
   }finally{if(n===seq)polling=setTimeout(refresh,2200)}
  }
  function bindNotes(){
   board=null;editing=null
   const t=q('.coBody'),menu=q('.coMenu')
   t.oncontextmenu=e=>{
    if(t.selectionEnd===t.selectionStart)return
    e.preventDefault()
    const bounds=q('.coReading').getBoundingClientRect()
    menu.hidden=false
    menu.style.left=Math.max(0,Math.min(e.clientX-bounds.left,bounds.width-menu.offsetWidth))+'px'
    menu.style.top=Math.max(0,Math.min(e.clientY-bounds.top,t.offsetHeight-menu.offsetHeight))+'px'
   }
   menu.onmousedown=e=>e.preventDefault()
   menu.onclick=()=>menu.hidden=true
   q('.coTextHost').onpointerdown=e=>{if(!menu.contains(e.target))menu.hidden=true}
   t.onkeydown=e=>{if(e.key==='Escape')menu.hidden=true}
   refresh()
  }
  async function read(id){
   if(!id)return
   if(!leave()){q('.coSelect').value=currentDoc.id;return}
   stop();const n=++serial
   q('.coTextHost').innerHTML=empty('正在读取…');currentDoc=null
   const x=await request({action:'read',doc:id})
   if(n!==serial||!host.isConnected)return
   currentDoc=x
   const index=list.findIndex(r=>r.id===id),edit=x.role==='edit'&&x.type==='章节'
   q('.coSelect').value=id
   q('[data-co=prev]').hidden=index===0;q('[data-co=next]').hidden=index===list.length-1
   q('.coBadge').textContent=roles[x.role]
   q('.coTextHost').innerHTML=`<div class="coTop"><h3>${escape(x.title)}</h3>${button('reload','刷新')}${edit?button('save','保存正文','','coMain'):''}</div>
   <div class="coReading"><textarea class="coBody" aria-label="分享正文" spellcheck="false" ${edit?'':'readonly'}></textarea>
   ${x.role==='read'?'':`<div class="coMenu" hidden>${button('quote','添加批注')}${button('copySelection','复制选段')}</div>
   <section class="coFeedback"><div class="coTop"><b>我的批注</b><small class="coSync" role="status">同步中…</small></div>
   <blockquote hidden></blockquote>
   ${guest?'<input class="coNickname" maxlength="24" placeholder="昵称（选填，作者可见）">':''}
   <textarea class="coNote" rows="3" maxlength="2000" placeholder="选中文字后右键批注，或写整篇反馈"></textarea>
   <div class="coTop">${button('quote','引用选段')}${button('clear','取消')}${button('submit','发送批注','','coMain')}</div>
   <div class="coNotes"></div></section>`}</div>`
   q('.coBody').value=x.text
   if(x.role!=='read')bindNotes()
   if(q('.coNickname'))q('.coNickname').value=host.dataset.nickname||''
  }
  const notify=text=>{q('.coNotice').textContent=text;q('.coNotice').scrollIntoView({block:'nearest'})}
  wiring(host,{
   back(){if(leave()){cleanup();back()}},
   prev:()=>read(list[list.findIndex(x=>x.id===currentDoc?.id)-1]?.id),
   next:()=>read(list[list.findIndex(x=>x.id===currentDoc?.id)+1]?.id),
   reload:()=>read(currentDoc.id),
   quote,
   async copySelection(){await navigator.clipboard.writeText(selection().part)},
   clear(){if(editing)return reset();q('.coFeedback blockquote').hidden=true;q('.coFeedback blockquote').textContent=''},
   jump(id){
    const r=entry(id),t=q('.coBody'),i=position(t,r)
    if(i<0)throw Error('原文已变动，无法准确定位')
    t.focus();t.setSelectionRange(i,i+r.quote.length)
    t.scrollTop=t.scrollHeight*i/Math.max(1,t.value.length)-t.clientHeight/3
   },
   revise(id){
    if(q('.coNote').value.trim()&&!confirm('放弃尚未提交的输入？'))return
    editing=entry(id)
    const el=q('.coFeedback blockquote')
    el.textContent=editing.quote;el.hidden=!editing.quote
    q('.coNote').value=editing.note;q('.coNote').focus()
    q('[data-co=submit]').textContent='保存修改'
   },
   async remove(id){
    const r=entry(id),x=currentDoc
    if(!confirm('删除后作者也将无法查看这条批注，确定删除？'))return
    await request({action:'removeNote',doc:x.id,event:r.id,version:r.version})
    if(x!==currentDoc)return
    if(editing?.id===r.id)reset()
    await refresh()
   },
   async submit(){
    const x=currentDoc,note=q('.coNote').value.trim(),el=q('.coFeedback blockquote'),old=editing
    if(!note)throw Error('请填写反馈')
    if(x.text!==q('.coBody').value)throw Error('请先保存正文，再提交批注')
    host.dataset.nickname=q('.coNickname')?.value||''
    await request(old?{action:'updateNote',doc:x.id,event:old.id,version:old.version,note}:
     {action:'comment',doc:x.id,rev:x.rev,quote:el.textContent,pos:Number(el.dataset.pos),note,nickname:host.dataset.nickname})
    if(x!==currentDoc)return
    if(q('.coNote').value.trim()===note&&editing===old)reset()
    await refresh()
    if(x===currentDoc)notify('已发送给作者')
   },
   async save(){
    const x=currentDoc,text=q('.coBody').value
    if(!confirm('将修改直接保存到作者的正文？已定稿章节将转为待修订。'))return
    const saved=await request({action:'edit',doc:x.id,rev:x.rev,text})
    x.rev=saved.rev;x.text=text
    if(currentDoc===x)notify('已保存到作者工作区 · 版本 '+saved.rev)
   }
  })
  if(!list.length)return
  window.addEventListener('beforeunload',warn)
  if(!guest){dialog.addEventListener('cancel',guard);dialog.addEventListener('click',guard,true)}
  q('.coSelect').onchange=e=>{q('.coNotice').textContent='';read(e.target.value).catch(err=>notify(err.message))}
  await read(list[0].id);expire()
 }
 if(guest){
  const token=location.hash.slice(1)
  let readerKey=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('')
  try{
   const key='bai-writer:reader'
   if(/^[a-f0-9]{64}$/.test(localStorage.getItem(key)))readerKey=localStorage.getItem(key)
   else localStorage.setItem(key,readerKey)
  }catch{}
  const request=async payload=>{
   if(!/^[0-9a-f]{64}$/.test(token))throw Error('请打开作者提供的完整试读链接')
   const res=await fetch('/api/trial',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,token,reader:readerKey}),credentials:'omit',redirect:'error',cache:'no-store'})
   const j=await res.json()
   if(!res.ok)throw Object.assign(Error(j.error||'暂时无法访问'),{status:res.status})
   return j
  }
  reader(guest,request).catch(err=>guest.innerHTML=empty(err.message))
  return
 }
 const call=b=>api('collab','POST',b)
 const rolesList=(role,canEdit)=>Object.entries(roles).filter(([r])=>canEdit||r!=='edit').map(([r,t])=>option(r,t,r===role)).join('')
 const scopeRow=(x,checked)=>`<label><input type="checkbox" name="sharedDoc" value="${escape(x.id)}" ${checked?'checked':''}><span>${escape(x.title)}</span><small>${escape(x.meta.volume||x.type)}</small></label>`
 let attempt=0
 async function hub(page='create',before=0){
  const ticket=++attempt
  if(!book)page='inbox'
  const work=book
  const request=(action,params={})=>call({action,book:work?.id,...params})
  const tabs=[['create','发起分享'],['list','管理权限'],['events','反馈与修改'],['inbox','收到的邀请']]
  const allDocs=work?docs():[],cs=work?chapters():[],refs=allDocs.filter(isRef)
  let renderEvents,records=page==='create'?[]:await request(page,{before})
  if(ticket!==attempt)return
  const row=(head,caption,body,actions)=>`<div class="coCard"><div class="coTop"><b>${escape(head)}</b><small>${escape(caption)}</small></div>${body}<div class="coTop">${actions}</div></div>`
  let content=''
  if(page==='create'){
   content=`<div class="coColumns"><div class="coCard">
    <h3>谁可以访问</h3>
    <select id="coMode" aria-label="分享方式">${option('link','限时链接 · 免登录')}${option('account','邀请本站账号')}</select>
    <label id="coLabelBox">链接备注<input id="coLabel" maxlength="50" placeholder="例如 · 第一卷试读组"></label>
    <label id="coNameBox" hidden>受邀账号<input id="coName" autocomplete="off" placeholder="对方在本站的登录账号"></label>
    <div class="coFields"><label>权限<select id="coRole">${rolesList('read',false)}</select></label><label>有效期<select id="coHours">${[[1,'1 小时'],[24,'1 天'],[72,'3 天'],[168,'7 天'],[720,'30 天'],[2160,'90 天']].map(([h,t])=>option(h,t,h===168)).join('')}</select></label></div>
    <p id="coHint"></p><p>只共享所选内容的最新版本。新章节、版本历史、私密批注和未选资料始终隐藏。已读内容可能被复制。</p></div>
    <div class="coCard"><h3>分享范围 <small id="coCount"></small></h3>
    <label>快速选择 · 从首章读到<select id="coUntil"><option value="">手动勾选</option>${cs.map((x,i)=>option(i+1,x.title)).join('')}</select></label>
    <div class="coChoices">${cs.map(x=>scopeRow(x,x.id===current?.id)).join('')||empty('作品暂无正文')}</div>
    <details><summary>可选资料 · 默认全部隐藏，只读正文</summary><div class="coChoices">${refs.map(x=>scopeRow(x,false)).join('')||empty('暂无资料')}</div></details>
    </div></div><div class="coTop">${button('create','生成试读链接','','coMain')}</div>`
  }else if(page==='inbox'){
   content=records.map(r=>row(r.title,'来自 '+r.from,'<p>'+roles[r.role]+' · '+date(r.expires)+' 到期</p>',button('open','打开作品',r.id,'coMain'))).join('')||empty('暂时没有有效的邀请。收到链接时，可直接用浏览器打开。')
  }else if(page==='list'){
   content=records.map(g=>{
    const state=g.revoked?'已撤销':g.expires<=Date.now()?'已过期':'生效中'
    return row(g.name?'账号 · '+g.name:'链接 · '+g.label,state+' · '+date(g.expires)+' 到期',
     '<details><summary>'+roles[g.role]+' · '+g.ids.length+' 项</summary>'+g.ids.map(id=>'<p>'+escape(data.get(id)?.title||'已移除')+'</p>').join('')+'</details>',
     state==='生效中'?'<select aria-label="变更权限">'+rolesList(g.role,!!g.name)+'</select>'+button('role','更新权限',g.id)+button('revoke','撤销',g.id,'coDanger'):'')
   }).join('')||empty('还没有发起分享。')
  }else{
   renderEvents=()=>'<div class="coTop"><select id="coKind" aria-label="筛选反馈"><option value="">全部记录</option><option value="edit">正文修改</option><option value="comment">读者反馈</option><option value="todo">待处理反馈</option></select><select id="coActor" aria-label="筛选协作者"><option value="">本页所有人</option>'+[...new Set(records.map(r=>r.actor))].map(a=>option(a,a)).join('')+'</select></div>'+
    (records.map(r=>`<div data-event="${r.id}">${row((r.guest?'访客 · ':'账号 · ')+r.actor+' ／ '+r.title,date(r.stamp),
     (r.guest?'<small>来自 '+escape(r.label)+' · 昵称未经验证</small>':'')+(r.quote?'<blockquote>'+escape(r.quote)+'</blockquote>':'')+'<p>'+escape(r.kind==='edit'?'修改了正文':r.note)+'</p>',
     (r.kind==='edit'?button('diff','查看差异',r.id,'coMain'):button('resolve',r.done?'已处理 · 撤回':'标为已处理',r.id))+button('locate','定位原文',r.id))}</div>`).join('')||empty('还没有反馈或修改。'))+
    (records.length===60?button('older','更早记录',records.at(-1).id):'')
   content=renderEvents()
  }
  modal('协作与试读',`<div class="co" id="coHub">
   <div class="coTabs">${tabs.filter(([id])=>work||id==='inbox').map(([id,label])=>button('page',label,id,id===page?'coSelected':'')).join('')}</div>
   ${page!=='inbox'?'<h2>'+escape(work.title)+'</h2>':''}${message}<div class="coContent">${content}</div></div>`)
  const host=$('#coHub'),q=s=>host.querySelector(s)
  const event=id=>records.find(r=>r.id===+id)
  wiring(host,{
   page:id=>hub(id),older:id=>hub('events',+id),
   async create(){
    const account=q('#coMode').value==='account',name=account?q('#coName').value.trim():''
    if(account&&!name)throw Error('请填写受邀账号')
    const ids=Array.from(host.querySelectorAll('[name=sharedDoc]:checked'),el=>el.value)
    if(!cs.some(x=>ids.includes(x.id)))throw Error('至少选择一章正文')
    const role=q('#coRole').value
    if(!confirm('向'+(account?'账号「'+name+'」':'持有链接的任何人')+'开放 '+ids.length+' 项内容的'+roles[role]+'权限？'+(role==='edit'?'编辑可直接修改所选章节。':'')))return
    const g=await request('create',{ids,role,name,label:q('#coLabel').value,hours:+q('#coHours').value})
    if(!host.isConnected)return
    q('.coContent').innerHTML=g.secret?`<div class="coCard"><h3>试读链接已生成</h3><p>链接仅在此处显示一次。请复制后私下发送，可在管理权限中随时撤销。</p><textarea readonly rows="4" id="coURL"></textarea>${button('copy','复制链接','','coMain')}</div>`:
     '<div class="coCard"><h3>已邀请 '+escape(name)+'</h3><p>对方登录本站后，进入「工具 → 协作与试读 → 收到的邀请」即可查看。</p></div>'
    if(g.secret)q('#coURL').value=new URL('/read.html#'+g.secret,base).href
   },
   async copy(_,el){
    const input=q('#coURL')
    try{await navigator.clipboard.writeText(input.value);el.textContent='已复制'}
    catch{input.focus();input.select();el.textContent='已选中，请手动复制'}
   },
   async open(id){
    modal('受邀作品','<div id="coRead" class="co">正在读取…</div>')
    await reader($('#coRead'),b=>call({...b,id}),()=>hub('inbox').catch(error))
   },
   async role(id,el){
    const role=el.parentElement.querySelector('select').value
    if(role==='edit'&&!confirm('允许此账号直接修改已分享章节的正文？'))return
    await request('role',{id,role});await hub('list');toast('权限已更新')
   },
   async revoke(id){
    if(!confirm('撤销后，对方将无法继续请求已分享的内容。确认撤销？'))return
    await request('revoke',{id});await hub('list')
   },
   async resolve(id){
    const r=event(id);await request('resolve',{event:r.id,done:!r.done});await hub('events',before)
   },
   async diff(id){
    const x=await request('diff',{event:+id})
    const chunks=Diff.diffChars(x.before,x.after,{timeout:450,maxEditLength:3000})||[{removed:true,value:x.before},{added:true,value:x.after}]
    modal('修改对比','<div id="coDiff" class="co">'+button('back','← 返回记录')+'<h3>'+escape(x.actor+' · '+x.title)+'</h3><p>红色删除 · 绿色新增</p><div class="coChanges">'+chunks.map(c=>c.added?'<ins>'+escape(c.value)+'</ins>':c.removed?'<del>'+escape(c.value)+'</del>':escape(c.value)).join('')+'</div></div>')
    wiring($('#coDiff'),{back:()=>hub('events',before)})
   },
   async locate(id){
    const r=event(id)
    if(!data.get(r.doc)||data.get(r.doc).deleted)throw Error('原文已删除')
    dialog.close();await switchDoc(r.doc)
    if(r.quote&&!isRef(current)){
     const i=body.value.indexOf(r.quote)
     const pos=Number.isInteger(r.pos)&&body.value.startsWith(r.quote,r.pos)?r.pos:i===body.value.lastIndexOf(r.quote)?i:-1
     if(pos<0)return toast('原文已修改，可在反馈中查看旧引文')
     body.focus();body.setSelectionRange(pos,pos+r.quote.length)
     body.scrollTop=body.scrollHeight*pos/Math.max(1,body.value.length)
    }
   }
  })
  if(page==='create'){
   const account=()=>q('#coMode').value==='account'
   const count=()=>{q('#coCount').textContent='已选 '+host.querySelectorAll('[name=sharedDoc]:checked').length+' 项'}
   const mode=()=>{
    const edit=account()
    q('#coNameBox').hidden=!edit;q('#coLabelBox').hidden=edit
    q('#coRole').innerHTML=rolesList('read',edit)
    q('[data-co=create]').textContent=edit?'发送站内邀请':'生成试读链接'
    q('#coHint').textContent=edit?'编辑可直接更改已分享的章节正文，资料不可改。':'任何持有链接的人都可访问。需要编辑时请选择邀请本站账号。'
   }
   q('#coMode').onchange=mode
   q('#coUntil').onchange=e=>{
    if(!e.target.value)return
    q('.coChoices').querySelectorAll('input').forEach((el,i)=>el.checked=i<+e.target.value)
    count()
   }
   host.onchange=e=>{if(e.target.name==='sharedDoc'){q('#coUntil').value='';count()}}
   mode();count()
  }
  if(page==='events'){
   const watch=async()=>{
    const active=()=>host.isConnected&&dialog.open&&ticket===attempt
    if(!active())return
    try{
     if(document.hidden)return
     const next=await request('events',{before})
     if(!active())return
     if(JSON.stringify(next)===JSON.stringify(records)){if(q('.coNotice').textContent.startsWith('反馈同步中断'))q('.coNotice').textContent='';return}
     const actor=q('#coActor').value,kind=q('#coKind').value,scroll=dialog.querySelector('.dialogContent'),y=scroll.scrollTop
     records=next
     q('.coContent').innerHTML=renderEvents()
     if(records.some(r=>r.actor===actor))q('#coActor').value=actor
     q('#coKind').value=kind
     filter();scroll.scrollTop=y
     q('.coNotice').textContent=''
    }catch{if(active())q('.coNotice').textContent='反馈同步中断，正在重试'}
    finally{if(active())setTimeout(watch,2200)}
   }
   setTimeout(watch,2200)
   q('.coContent').onchange=filter
   function filter(){
    const a=q('#coActor').value,k=q('#coKind').value
    host.querySelectorAll('[data-event]').forEach(el=>{
     const r=event(el.dataset.event)
     el.hidden=!!(a&&a!==r.actor||k&&(k==='todo'?r.kind!=='comment'||r.done:k!==r.kind))
    })
   }
  }
 }
 deskActions.collabHub=async()=>{
  if(mountDirty())throw Error('请先保存已挂载资料')
  await savePane();await flush()
  if(offline||pendingDocs.size||dirty)throw Error('请先联网并完成同步')
  await hub()
 }
})()
