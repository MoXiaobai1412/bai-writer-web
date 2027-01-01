const libraries=()=>Array.isArray(book?.meta.libraries)?book.meta.libraries.filter(t=>typeof t==='string'):[]
const isRef=x=>x&&!['作品','章节','偏好'].includes(x.type)
const names=sublinks.names
const mirror=document.createElement('div'),sheet=document.createElement('div')
sheet.id='sheet';mirror.id='mirror';mirror.setAttribute('aria-hidden','true')
body.before(sheet);sheet.append(body,mirror)
function referenceTerms(doc){
 const refs=docs().filter(x=>isRef(x)&&x.id!==doc.id)
 const lookup=new Map()
 for(const x of refs)for(const n of names(x))if(!lookup.has(n))lookup.set(n,x)
 for(const x of refs)lookup.set(x.title,x)
 const terms=[...lookup.keys()].sort((a,b)=>b.length-a.length).map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))
 return {lookup,terms}
}
function highlight(){
 if(!current)return
 displayDoc()
 if(mdReading)return
 body.classList.toggle('autoParagraph',autoIndent())
 const {lookup,terms}=referenceTerms(current)
 let html='',pos=0
 if(terms.length)for(const m of body.value.matchAll(new RegExp(terms.join('|'),'gu'))){
  const x=lookup.get(m[0])
  html+=esc(body.value.slice(pos,m.index))+`<span class="mention" title="${esc(x.type+' · '+x.title)}" data-a="ref" data-id="${x.id}">${esc(m[0])}</span>`
  pos=m.index+m[0].length
 }
 mirror.innerHTML=html+esc(body.value.slice(pos))+'\n'
 if(current.type==='章节'&&marks().length)paintComments()
 align()
}
function align(){
 mirror.style.fontSize=body.style.fontSize;mirror.style.lineHeight=body.style.lineHeight
 mirror.style.width=body.clientWidth+'px';mirror.scrollTop=body.scrollTop
}
new ResizeObserver(align).observe(body)
body.addEventListener('scroll',align)
mirror.onwheel=e=>{body.scrollTop+=e.deltaY;e.preventDefault()}
let touchY
mirror.ontouchstart=e=>touchY=e.touches[0].clientY
mirror.ontouchmove=e=>{const y=e.touches[0].clientY;body.scrollTop+=touchY-y;touchY=y;e.preventDefault()}
const mdParser=window.markdownit({html:false,breaks:true})
// Keep untrusted notes local. Resource links are generated only from this book.
mdParser.renderer.rules.image=(tokens,i)=>esc(tokens[i].content)
mdParser.renderer.rules.link_open=()=>'<span>'
mdParser.renderer.rules.link_close=()=>'</span>'
mdParser.renderer.rules.table_open=()=>'<div class="mdTable" tabindex="0"><table>'
mdParser.renderer.rules.table_close=()=>'</table></div>'
mdParser.renderer.rules.text=(tokens,i,options,env)=>{
 const value=tokens[i].content
 if(!env.terms)return esc(value)
 let html='',pos=0
 for(const m of value.matchAll(env.terms)){
  const x=env.lookup.get(m[0])
  html+=esc(value.slice(pos,m.index))+`<button class="mention" data-a="ref" data-id="${esc(x.id)}">${esc(m[0])}</button>`
  pos=m.index+m[0].length
 }
 return html+esc(value.slice(pos))
}
function markdown(text,doc){
 const {lookup,terms}=referenceTerms(doc)
 return mdParser.render(text,{lookup,terms:terms.length?new RegExp(terms.join('|'),'gu'):null})
}
const readingPane=document.createElement('div')
readingPane.id='mdPage';readingPane.className='mdView';readingPane.hidden=true
sheet.append(readingPane)
let mdReading=false,noteEditor,panelEditor
function mountNote(el,x,change){
 return LiveNotes.mount(el,x.text,{editable:writable(),links:()=>referenceTerms(x),render:text=>markdown(text,x),change})
}
function displayDoc(reset=false){
 if(!reset)return
 noteEditor?.destroy();noteEditor=null
 mdReading=!!isRef(current)
 body.hidden=mirror.hidden=mdReading
 readingPane.hidden=!mdReading
 if(mdReading)noteEditor=mountNote(readingPane,current,text=>{body.value=text;edit();trailButtons()})
}
let ref,original
function refFields(){return [$('#refName').value,$('#aliases').value,panelEditor.value()]}
function mountDirty(){return !!$('#refPanel')&&JSON.stringify(refFields())!==original}
function keepMount(x){return !!$('#refPanel')&&x&&x.book===ref.book&&x.id!==ref.id&&!x.deleted}
function refreshMount(changed){
 if(!$('#refPanel')||!changed.some(x=>x.id===ref.id))return
 if(mountDirty()){ $('#refMsg').textContent='其他设备已修改，请先复制本地修改再重新打开。';return }
 const x=data.get(ref.id),hidden=$('#refPanel').hidden,top=$('#render').scrollTop
 closeRef(true)
 if(!x.deleted){openRef(x);$('#render').scrollTop=top;if(hidden)toggleMount()}
}
function toggleMount(){
 const panel=$('#refPanel')
 if(!panel)return
 panel.hidden=!panel.hidden
 document.body.classList.toggle('reading',!panel.hidden)
 $('#mountToggle').hidden=!panel.hidden
 requestAnimationFrame(align)
}
function closeRef(force=false){
 if(!$('#refPanel'))return true
 if(!force&&mountDirty()&&!confirm('放弃未保存的资料修改？'))return false
 panelEditor?.destroy();panelEditor=null
 $('#mountToggle')?.remove();$('#refPanel').remove();document.body.classList.remove('reading');return true
}
function openRef(x){
 ref=x
 const panel=document.createElement('aside');panel.id='refPanel'
 panel.innerHTML=`<header><b>${esc(x.type)} · ${esc(x.title)}</b><div class="grow"></div>${btn('toggleMount','收起','panel-right-close')}${btn('closeRef','关闭','x')}</header>
 <div class="refScroll">${field('refName','资料标题',x.title)}${field('aliases','副链接 · 名称、昵称用逗号分隔',names(x).slice(1).join('，'))}
 <div class="linkStrip">${btn('detectLinks','识别名录','scan-text')}<small id="linkCount"></small></div>
 <div id="render"></div><small id="refMsg">点击正文直接编辑</small></div>
 <div class="bar">${btn('formatMd','AI 优化排版','sparkles') }${btn('saveRef','保存资料','check','','primary')}</div>`
 $('article').insertAdjacentHTML('beforeend',`<button hidden id="mountToggle" data-a="toggleMount" title="展开挂载的资料">${icon('panel-right-open')}${esc(x.title)}</button>`)
 $('main').append(panel);panelEditor=mountNote($('#render'),x,()=>{});original=JSON.stringify(refFields());document.body.classList.add('reading');icons()
 $('#aliases').oninput=showLinkCount;showLinkCount()
}
const selected=()=>body.value.slice(body.selectionStart,body.selectionEnd)
function replaceText(text,start=body.selectionStart,end=body.selectionEnd){
 if(!writable())throw Error('没有写入权限')
 body.focus();body.setRangeText(text,start,end,'end');edit({inputType:'insertProse'})
}
// Explicit paste cleanup and end-of-edit cleanup share paragraph rules.
function cleanProse(raw,left='',right=''){
 const normalized=raw.replace(/\r\n?|\u2028|\u2029/g,'\n').replace(/[\u200B\u2060\uFEFF]/g,'')
 const lines=[]
 for(const line of normalized.split('\n')){
  const trimmed=line.trim()
  if(!trimmed)continue
  const indent=(!lines.length&&left)?'':/^[ \t\u00a0]*　{2}/.test(line)?'　　':''
  const content=trimmed.replace(/[\s　]+/gu,' ')
   .replace(/([\p{Script=Han}，。！？、；：…、“”‘’（）《》【】]) (?=[\p{Script=Han}，。！？、；：…、“”‘’（）《》【】])/gu,'$1')
  lines.push(indent+content)
 }
 if(!lines.length)return ''
 let value=lines.join('\n')
 // Keep a word boundary when pasting a fragment into an English sentence.
 if(/[a-z0-9]$/i.test(left)&&/^\s+[a-z0-9]/i.test(normalized))value=' '+value
 if(/^[a-z0-9]/i.test(right)&&/[a-z0-9]\s+$/i.test(normalized))value+=' '
 return value
}
function insertProse(raw,start=body.selectionStart,end=body.selectionEnd,clean=storage.cleanPaste!=='off'){
 if(!writable()||body.readOnly||!raw)return
 const text=clean&&current.type==='章节'?cleanProse(raw,body.value.slice(0,start).split('\n').pop(),body.value.slice(end,end+1)):raw
 if(!text)return
 body.focus()
 body.setSelectionRange(start,end)
 typingAt=0
 if(!document.execCommand?.('insertText',false,text))replaceText(text,start,end)
 typingAt=0
}
body.addEventListener('paste',e=>{
 if(!writable()||current?.type!=='章节'||storage.cleanPaste==='off'||!e.clipboardData)return
 const text=e.clipboardData.getData('text/plain')
 if(!text)return
 e.preventDefault()
 insertProse(text)
})
body.addEventListener('beforeinput',e=>{
 if(e.inputType!=='insertFromPaste'||!e.cancelable||!e.data||!writable()||current?.type!=='章节'||storage.cleanPaste==='off')return
 e.preventDefault()
 insertProse(e.data)
})
const rules=[
 ['错别字','按步就班','按部就班'],['错别字','迫不急待','迫不及待'],['错别字','一愁莫展','一筹莫展'],['错别字','川流不息息','川流不息'],['错别字','穿流不息','川流不息'],['错别字','再接再励','再接再厉'],['错别字','不径而走','不胫而走'],['错别字','莫明其妙','莫名其妙'],['错别字','毫不尤豫','毫不犹豫'],['错别字','不知所错','不知所措'],['错别字','震憾','震撼'],['错别字','既使','即使'],['错别字','必竟','毕竟'],['错别字','一瞬间间','一瞬间'],['错别字','鬼鬼崇崇','鬼鬼祟祟'],['错别字','以经','已经'],['错别字','因该','应该'],['错别字','在见了','再见了'],
 ['语义重复','忍不住不禁','忍不住'],['语义重复','不禁忍不住','不禁'],['语义重复','亲眼目睹','目睹'],['语义重复','大约有近','约有'],['语义重复','突然之间忽然','忽然'],['语义重复','再次重新','重新'],['语义重复','十分非常','非常'],['语义重复','大概可能','可能'],['语义重复','首先第一','首先'],['语义重复','凯旋归来','凯旋'],['搭配不当','提高了速度水平','提高了速度'],['搭配不当','增强了水平','提高了水平'],['关联词','尽管如此，但是','尽管如此，']
]
let fixes=[],snapshot
function review(){
 modal('错别字与病句校对',`<p>校对结果 · ${fixes.length} 处建议。勾选要修改的内容，人物口吻和专名请自行判断。</p>
 ${btn('aiProof','AI 深度校对选段或全文','sparkles','','row')}<small>将所选内容发给配置的模型，未选择时发送本文。长文按段落拆分，每批最多 6000 字符。</small>
 ${fixes.map((f,i)=>`<div class="decisionRow diff"><input type="checkbox" aria-label="采纳第 ${i+1} 条" value="${i}" checked><details name="proofRows" ${i===0?'open':''}><summary><b>第 ${snapshot.slice(0,f.start).split('\n').length} 行 · ${esc(f.reason)}</b><span>${esc(f.before)} → ${esc(f.after)}</span></summary><div class="compareEdit"><section><small>原文</small><p><del>${esc(f.before)}</del></p></section><section><small>建议</small><p><ins>${esc(f.after)}</ins></p></section></div></details></div>`).join('')}
 ${fixes.length?btn('fix','应用勾选项','check','','primary'):''}`)
}
function menu(context=false){
 const groups=[
 ['写作工具',[['notesList','批注与书签','bookmark'],['foreshadow','标为伏笔','scan-search'],['batchText','全书替换','replace'],['writingPrefs','智能排版','keyboard'],['vault','版本与备份','archive'],['splitPick','分屏阅读','columns-2'],['plotHub','剧情管理','network']]],
 ...(current?.type==='章节'?[['构思与试读',[['optimize','优化建议','message-square-plus'],['branches','剧情分岔','git-fork'],['styleGuide','本书文风','feather'],['reader','读者试读','book-open-check'],['knowledge','人物知情检查','user-round-search']]]]:[]),
 ['创作与资料',[['nameIdeas','自动取名','tags'],['plotIdeas','情节展开','route'],['scene','模拟对话','messages-square'],['extractAI','AI 选段提取','scan-text'],['excerpt','选段建资料','book-plus'],['noteText','选段存笔记','notebook']]],
 ['编辑与排版',[['clip','复制选段','copy'],['cutText','剪切选段','scissors'],['pasteText','粘贴','clipboard'],['quote','添加引号','quote'],['replace','查找替换','replace'],['indent','首行缩进','align-left'],['cleanText','清理空格和空行','eraser'],['proof','错别字与病句','spell-check']]],
 ['文稿',[['read','朗读 / 停止','volume-2'],['history','历史版本','history'],['delete','移至回收站','trash-2']]]]
 if(context&&prefs().kit?.menu?.length)return kitMenu(groups)
 modal('写作工具',groups.map(([name,items])=>`<h3>${name}</h3><div class="toolGroup">${items.map(([a,t,i])=>btn(a,t,i)).join('')}</div>`).join(''))
}
body.oncontextmenu=e=>{
 // Keep the system paste action on touch devices whose WebView blocks clipboard reads.
 if(mobile||matchMedia('(pointer:coarse)').matches)return
 e.preventDefault();menu(true)
}
function showLinkCount(){
 const items=sublinks.split($('#aliases').value)
 const repeated=items.filter(t=>docs().some(y=>isRef(y)&&y.id!==ref.id&&names(y).includes(t)))
 $('#linkCount').textContent=items.length+' 个副链接'+(repeated.length?' · 重名 '+repeated.slice(0,4).join('、')+'，独立标题优先':'')
}

function showActiveModel(name,available){
 info.ai=available;info.activeModel=name
 const label=$('#activeProfile')
 if(label)label.textContent=name||(available?'服务器默认':'配置模型')
}
function modelPanel(m,id=m.activeId,copy=false,back=''){
 const x=m.profiles.find(t=>t.id===id),editing=x&&!copy
 const providers=[...Object.keys(m.providers),'自定义']
 const selected=x?.provider||providers[0]
 const active=m.profiles.find(t=>t.active)
 const cards=m.profiles.map(t=>`<div class="profileCard ${t.id===id&&!copy?'editing':''}">
  <button class="profilePick" data-a="profilePick" data-id="${esc(t.id)}"><b>${esc(t.label)}</b><small>${esc(t.provider+' · '+t.model)}</small></button>
  ${t.active?'<span class="currentModel">使用中</span>':btn('activateModel','切换','arrow-right-left',t.id)}</div>`).join('')
 modal('云端 AI 配置',`<div id="modelManager"><div class="modelHeader"><small>当前使用 · ${esc(active?.label||(m.available?'服务器默认':'尚未配置'))}</small>${btn('newModel','新增配置','plus')}</div>
 ${cards?'<div class="profileCards">'+cards+'</div>':''}
 <div class="modelEditor"><div class="modelHeader"><b>${editing?'编辑配置':copy?'复制为新配置':'新增配置'}</b>${editing?btn('cloneModel','复制配置','copy',x.id):''}</div>
 <div class="modelPair">${field('profileLabel','配置名称',copy?x.label+' 副本':x?.label||'')}<label>服务商<select id="provider">${options(providers,selected)}</select></label></div>
 <small id="endpoint"></small><div id="customEndpoint">${field('modelBase','Base URL',selected==='自定义'?x.base:'','url')}<small>使用公网 HTTPS 的 OpenAI 兼容接口。请确认服务可信，调用时会发送选中的文稿和密钥。</small></div>
 <label>API Key<input id="modelKey" type="password" autocomplete="new-password" placeholder="${x?'留空沿用原地址的密钥':'输入本配置的 API Key'}"></label>
 <div class="modelPair"><label>模型 ID<input id="modelName" list="modelOptions" value="${esc(x?.model||'deepseek-v4.1-flash-1214')}" placeholder="手填或读取模型"><datalist id="modelOptions"></datalist></label>
 <label>思考模式<select id="modelReasoning"><option value="auto">自动适配</option><option value="deep">深度思考</option><option value="default">跟随模型默认</option></select></label></div>
 <small id="reasoningHelp"></small>
 <div class="modelHeader">${btn('listModels','读取模型','list')+btn('testModel','测试连接','zap')}</div><div id="modelState" role="status"></div></div>
 <small>三端共用。切换后新请求生效，已开始的任务沿用原配置。</small>
 <div class="modelButtons">${editing?btn('clearModel','删除','trash-2',id):''}<div class="grow"></div>
 ${active&&(!editing||!x.active)?btn('saveModel','仅保存','save','save'):''}
 ${btn('saveModel',editing&&x.active?'保存更改':'保存并启用','cloud','use','solid')}</div></div>`)
 const root=$('#modelManager'),p=$('#provider'),thinking=$('#modelReasoning'),base=$('#modelBase'),k=$('#modelKey'),n=$('#modelName')
 root.session=m
 root.profile={id:editing?x.id:'',rev:editing?x.rev:undefined,copyFrom:copy?x.id:undefined}
 root.dirty=false
 root.oninput=()=>{root.dirty=true}
 if(back)k.dataset.returnTo=back
 $('#profileLabel').placeholder='例如 日常续写（可选）'
 base.placeholder='https://api.example.com/v1'
 thinking.value=x?.reasoning||'auto'
 const reset=()=>{$('#modelState').textContent=''}
 const help=()=>{
  $('#reasoningHelp').textContent=p.value==='自定义'?'自定义接口使用模型默认推理设置。':({auto:'自动适配已支持的模型。',deep:'优先使用高推理强度，可能增加费用。',default:'由服务商决定是否使用思考。'})[thinking.value]
  reset()
 }
 thinking.onchange=help
 n.oninput=k.oninput=reset
 base.oninput=()=>{if(k.value){k.value='';k.placeholder='地址已变更，请重新输入密钥'}reset();$('#modelOptions').innerHTML=''}
 const update=()=>{
  const custom=p.value==='自定义'
  $('#customEndpoint').hidden=!custom
  $('#endpoint').textContent=m.providers[p.value]||''
  thinking.parentElement.hidden=custom
  help()
 }
 p.onchange=()=>{update();k.value='';n.value=p.value===x?.provider?x.model:p.value==='蚂蚁数科'?'deepseek-v4.1-flash-1214':'';$('#modelOptions').innerHTML=''}
 update()
}
function modelValues(){
 const provider=$('#provider').value
 return {...$('#modelManager').profile,label:$('#profileLabel').value.trim(),provider,base:$('#modelBase').value.trim(),model:$('#modelName').value.trim(),reasoning:provider==='自定义'?'default':$('#modelReasoning').value,key:$('#modelKey').value.trim()}
}
function changeProfile(id,copy=false){
 const root=$('#modelManager')
 if(root.dirty&&!confirm('放弃未保存的配置修改？'))return
 modelPanel(root.session,id,copy,$('#modelKey').dataset.returnTo)
}
async function modelMutation(method,value,leave=false){
 const root=$('#modelManager'),back=$('#modelKey').dataset.returnTo
 if(root.saving)return
 root.saving=true
 try{
  const m=await api('model',method,value)
  showActiveModel(m.profiles.find(t=>t.active)?.label,m.available)
  if(!root.isConnected)return
  if(leave&&back)composer(writing.doc,writing)
  else modelPanel(m,m.id||m.activeId,false,back)
  toast(method==='DELETE'?'已删除配置':method==='POST'?'已切换模型':'云端配置已保存')
 }catch(e){if(root.isConnected)$('#modelState').textContent=e.message}
 finally{root.saving=false}
}

const studio={
 detectLinks(){
  const a=$('#aliases'),found=sublinks.suggest(panelEditor.value(),$('#refName').value)
  a.value=sublinks.merge(a.value,found)
  showLinkCount();a.focus()
  if(!found.length)toast('没有识别到列表名称，可手动输入')
 },
 more:menu,
 async libraryAdd(){await flush();modal('新建资料库',field('libName','分类名称，例如 门派、道具、功法')+btn('addLib','创建','plus','','primary'))},
 async addLib(){
  const name=$('#libName').value.trim()
  if(!name||name.length>24||[...info.types,...libraries()].includes(name))throw Error('请输入 1–24 字且未使用的分类名')
  book=await put({...book,meta:{...book.meta,libraries:[...libraries(),name]}})
  if(current.id===book.id)current=book
  category=name;expandedRefs().add(name);dialog.close();draw();$('#tree').scrollTop=$('#tree').scrollHeight
 },
 toggleMount,
 async mountRef(id){
  const doc=data.get(id)
  if(!isRef(doc)||doc.deleted||doc.book!==book.id)throw Error('资料已移除')
  if($('#refPanel')&&ref.id===id){if($('#refPanel').hidden)toggleMount();return}
  if(!closeRef())return
  finishProse();await savePane();await flush()
  if(!pages.hidden)routeShelf(false)
  if(current.id===id){
   const ch=tabSource()||chapters()[0]
   if(ch)await switchDoc(ch.id)
  }
  document.body.classList.remove('focus','showleft','showright')
  if(!$('#refPanel')&&book.id===doc.book)openRef(data.get(id))
 },
 ref(id){return studio.mountRef(id)},
 closeRef:()=>closeRef(),
 async saveRef(){
  const [name,aliases,text]=refFields()
  if(!name.trim())throw Error('标题不能为空')
  if(!writable())throw Error('只读权限')
  if(ref.id===current.id&&body.value!==ref.text)throw Error('主编辑区有更新，请先保留修改再重新打开资料')
  const y=await put({...ref,title:name.trim(),text,meta:{...ref.meta,aliases:sublinks.merge(aliases),manualLinks:true}})
  closeRef(true)
  if(y.id===current.id)select(y);else draw()
  toast('资料已保存')
 },
 async formatMd(id,el){
  const t=panelEditor,v=t.value()
  if(!v||v.length>18000)throw Error('请填写 1–18000 字的资料')
  if(!confirm('将资料正文提交给配置的模型优化 Markdown 排版？'))return
  el.disabled=true
  try{
   const r=await api('ai','POST',{action:'资料排版',id:ref.id,selection:v})
   if(t!==panelEditor||v!==t.value())return
   t.replace(r.output)
   $('#refMsg').textContent='请核对结果，关闭不保存可放弃本次修改'
  }finally{el.disabled=false}
 },
 async models(){const origin=$('#settingsPage'),m=await api('model');if(origin&&!origin.isConnected)return;showActiveModel(m.profiles.find(t=>t.active)?.label,m.available);modelPanel(m)},
 newModel(){changeProfile('')},
 cloneModel(id){changeProfile(id,true)},
 profilePick(id){changeProfile(id)},
 activateModel(id){
  if($('#modelManager').dirty&&!confirm('放弃未保存的配置修改并切换模型？'))return
  return modelMutation('POST',{id},true)
 },
 listModels(id,el){return studio.testModel('list',el)},
 async testModel(id,el){
  const mode=id==='list'?'list':'test',state=$('#modelState'),n=$('#modelName')
  const fields=[...dialog.querySelectorAll('input,select,button:not([data-a=close])')]
  fields.forEach(x=>x.disabled=true)
  state.textContent='连接中…'
  try{
   const j=await api('model/preview','POST',{...modelValues(),mode})
   if(!state.isConnected)return
   if(mode==='list'){
    $('#modelOptions').innerHTML=options(j.ids)
    state.innerHTML=`<label>可用模型（${j.ids.length}）<select id="available"><option value="">选择模型…</option>${options(j.ids)}</select></label>`
    $('#available').onchange=e=>{if(e.target.value)n.value=e.target.value}
   }else{
    const status={observed:'检测到模型推理',requested:'已发送思考请求，服务未确认是否执行',fallback:'接口不兼容思考参数，已按模型默认设置重试',default:'使用模型默认设置，未检测到推理信号'}
    state.textContent='连接成功 · '+(status[j.reasoning]||'模型已响应')
   }
  }catch(e){state.textContent=e.message}
  finally{fields.forEach(x=>x.disabled=false)}
 },
 saveModel(id){return modelMutation('PUT',{...modelValues(),activate:id==='use'},id==='use')},
 clearModel(id){
  const m=$('#modelManager').session,x=m.profiles.find(p=>p.id===id)
  if(confirm('删除「'+x.label+'」？'+(x.active&&m.profiles.length>1?'将切换到「'+m.profiles[1].label+'」。':'')))return modelMutation('DELETE',{id,rev:x.rev})
 },
 proof(){
  snapshot=body.value;fixes=[]
  for(const [reason,before,after] of rules)for(const m of snapshot.matchAll(new RegExp(before,'g')))fixes.push({reason,before,after,start:m.index})
  for(const m of snapshot.matchAll(/(已经|突然|然后|所以|因为|的|了|，|。)\1/g))fixes.push({reason:'疑似重复',before:m[0],after:m[1],start:m.index})
  fixes.sort((a,b)=>a.start-b.start);review()
 },
 async aiProof(id,el){
  await flush()
  const text=selected()||snapshot,offset=selected()?body.selectionStart:0
  if(!text.trim())throw Error('请先输入正文')
  const chunks=[]
  for(let i=0;i<text.length;){
   let end=Math.min(i+6000,text.length)
   if(end<text.length){
    const cut=Math.max(text.lastIndexOf('\n',end-1),text.lastIndexOf('。',end-1))
    if(cut>i+3200)end=cut+1
    if(/[\uD800-\uDBFF]/.test(text[end-1]))end--
   }
   chunks.push({part:text.slice(i,end),base:offset+i});i=end
  }
  if(chunks.length>1&&!confirm('将分 '+chunks.length+' 次调用模型校对，可能按用量计费。继续吗？'))return
  const controller=new AbortController(),doc=current
  activeRun=controller
  modal('AI 深度校对','<p id="proofStatus"></p>'+btn('stopAI','停止并保留已有建议','square'),true)
  let done=0,notice=''
  const changes=[]
  try{
   for(const {part,base:start} of chunks){
    $('#proofStatus').textContent='正在校对第 '+(done+1)+' / '+chunks.length+' 批'
    const {output}=await api('ai','POST',{id:doc.id,rev:doc.rev,action:'智能校对',selection:part},controller.signal)
    let items
    try{items=JSON.parse(output.slice(output.indexOf('['),output.lastIndexOf(']')+1));if(!Array.isArray(items))throw Error()}catch{throw Error('模型未返回有效校对列表，请缩短选段或更换模型再试')}
    for(const x of items){
     if(typeof x?.before!=='string'||!x.before||typeof x.after!=='string'||x.before===x.after)continue
     const pos=part.indexOf(x.before)
     if(pos>=0&&pos===part.lastIndexOf(x.before))changes.push({...x,start:start+pos})
    }
    done++
   }
  }catch(e){notice=controller.signal.aborted?'已停止':e.message}
  finally{activeRun=null}
  if(done)fixes=changes
  review()
  if(notice)error(Error(notice+' · 完成 '+done+' / '+chunks.length+' 批'+(done?'':'，仍显示原建议')))
 },
 fix(){
  if(body.value!==snapshot)throw Error('原文已改变，请重新校对')
  let t=snapshot,last=t.length
  for(const x of [...dialog.querySelectorAll('.diff input:checked')].map(n=>fixes[n.value]).sort((a,b)=>b.start-a.start)){
   if(x.start+x.before.length>last)throw Error('建议有重叠，请取消其中一项')
   t=t.slice(0,x.start)+x.after+t.slice(x.start+x.before.length);last=x.start
  }
  dialog.close();replaceText(t,0,snapshot.length)
 },
 quote(){dialog.close();replaceText('“'+selected()+'”')},
 async clip(){await navigator.clipboard.writeText(selected());dialog.close()},
 async cutText(){await studio.clip();replaceText('')},
 async pasteText(){const text=await navigator.clipboard.readText();dialog.close();insertProse(text)},
 cleanText(){
  dialog.close()
  if(current.type!=='章节')return toast('请在章节正文中使用，Markdown 资料保留原排版')
  if(!writable())return toast('当前密钥只允许阅读')
  const hasSelection=body.selectionStart!==body.selectionEnd
  const start=hasSelection?body.selectionStart:0,end=hasSelection?body.selectionEnd:body.value.length
  const raw=body.value.slice(start,end),scroll=body.scrollTop
  if(!raw.trim())return toast('没有可清理的文字')
  insertProse(raw,start,end,true)
  if(!hasSelection){body.setSelectionRange(0,0);body.scrollTop=scroll}
 },
 read(){
  if(!window.speechSynthesis)throw Error('当前设备不支持朗读')
  dialog.close()
  if(speechSynthesis.speaking)return speechSynthesis.cancel()
  const s=new SpeechSynthesisUtterance(selected()||body.value);s.lang='zh-CN';speechSynthesis.speak(s)
 },
 async noteText(){if(!selected())throw Error('请先选中正文');await put(make('笔记',selected().slice(0,24),selected()));dialog.close();toast('已存为笔记')},
 excerpt(){modal('从选段创建资料',field('entry','标题',selected().slice(0,100))+`<select id="group">${options([...info.types.slice(2,-1),...libraries()],'人物')}</select>`+btn('makeRef','创建并编辑','plus','','primary'))},
 async makeRef(){const y=await put(make($('#group').value,$('#entry').value.trim()));dialog.close();draw();await studio.ref(y.id)}
}
