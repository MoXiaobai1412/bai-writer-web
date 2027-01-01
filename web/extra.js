const extraPages=[['灵感箱','lightbulb'],['资料模板','notebook-pen'],['地图','map'],['更新日历','calendar'],['投稿管理','send'],['导出','download'],['专注与番茄钟','timer']]
let extraIndex=0,templateIndex=-1,mapIndex=0,monthKey=new Date().toISOString().slice(0,7)
const num=(v,a=0)=>Number(v)||a
const extraBook=()=>book?.meta||{}
const extraList=k=>extraBook()[k]||[]
const dateNow=()=>new Date(Date.now()+28800000).toISOString().slice(0,10)
const plusDay=n=>new Date(Date.parse(dateNow())+86400000*n).toISOString().slice(0,10)
async function saveExtra(k,v){
 if(!book)throw Error('请先打开作品')
 book=await put({...book,meta:{...book.meta,[k]:v}})
 if(current?.id===book.id)current=book
 dialog.close();extraShow()
}
function extraShow(){
 const tabs=extraPages.map(([n,i],j)=>btn('extraTab',n,i,j,j===extraIndex?'active':'')).join('')
 pages.innerHTML=`<div class="pageWrap extPage"><header><div><small>小白写作</small><h1>创作工具</h1></div><div class="grow"></div><select id="toolBook" aria-label="切换作品">${rankList(books(),'books',x=>x.id).map(x=>'<option value="'+esc(x.id)+'" '+(x.id===book?.id?'selected':'')+'>'+esc(x.title)+'</option>').join('')}</select></header><div class="extNav">${tabs}${['owner','full'].includes(info.scope)?btn('collabHub','协作与试读','users'):''}</div><div id="extBody"></div></div>`
 $('#extBody').innerHTML=(!book&&extraIndex!==0)?'请先从书架打开作品。':[inbox,templatesPage,mapsPage,calendarPage,submitPage,exportPage,zenPage][extraIndex]()
 bindManagedCards()
 icons()
 $('#toolBook').onchange=async e=>{
  const id=e.target.value
  if(id===book?.id)return
  try{
   await flush()
   gateBook(id);if(openGate)await openGate
   const doc=list().find(x=>x.book===id&&x.type==='章节'&&!x.meta.parent&&!x.meta.conflictOf)||data.get(id)
   select(doc,false);mapIndex=0;templateIndex=-1;extraShow()
  }catch(err){error(err)}
 }
 if(extraIndex===5&&book)sampleExport()
 if(extraIndex===2&&$('#mapArt'))mapListeners()
 if(extraIndex===3&&$('#monthKey'))$('#monthKey').onchange=e=>{if(e.target.value){monthKey=e.target.value;extraShow()}}
}
const pickFile=(id,label)=>`<label>${label}<input id="${id}" type="file" accept="image/*"></label>`
async function picture(id){
 const f=$('#'+id).files[0];if(!f)return ''
 const bitmap=await createImageBitmap(f)
 const c=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height))
 c.width=bitmap.width*scale;c.height=bitmap.height*scale;c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);bitmap.close()
 return c.toDataURL('image/jpeg',.82)
}
const imgTag=s=>/^data:image\/(png|jpeg|webp);base64,/.test(s)?`<img src="${esc(s)}" alt="插图">`:''
const clips=()=>list().filter(x=>x.type==='偏好'&&x.meta.inbox)
function inbox(){
 return `<div class="extBar"><h2>随手记</h2>${btn('organize','批量管理','list-checks','clips')}${btn('clipNew','记录灵感','plus','','solid')}</div><input id="clipQuery" placeholder="按标题、标签或内容筛选"><div class="extCards">${rankList(clips().reverse(),'clips',x=>x.id).map(x=>`<div class="extCard" data-clip="${esc(x.id)}"><small>${esc(x.meta.tags)}</small><h3>${esc(x.title)}</h3>${imgTag(x.meta.pic)}<p>${esc(x.text)}</p>${/^data:audio\//.test(x.meta.recording)?`<audio controls src="${esc(x.meta.recording)}"></audio>`:''}<div class="flowLinks">${btn('clipNew','编辑','pen',x.id)+btn('fileClip','归入作品','folder-input',x.id)+btn('clipDelete','删除','trash',x.id)}</div></div>`).join('')||'<p>还没有灵感。文字、图片和录音可稍后整理进作品。</p>'}</div>`
}
let recording='',rec
document.addEventListener('input',e=>{if(e.target.id==='clipQuery')for(const el of document.querySelectorAll('.extCards .extCard'))el.hidden=!el.textContent.includes(e.target.value)})
function recordAudio(blob){
 const reader=new FileReader()
 reader.onload=()=>{if($('#audioHere')){recording=reader.result;$('#audioHere').src=recording}}
 reader.readAsDataURL(blob)
}
Object.assign(deskActions,{
 async toolsHub(id){
  if(!closeRef())return
  await savePane();await flush();dialog.close()
  document.body.classList.remove("showleft","showright");routeShelf(false,false);pages.hidden=false;$('main').classList.add('inPage')
  $('nav .on')?.classList.remove('on');$('nav [data-a=toolsHub]').classList.add('on')
  if(location.hash!=='#tools')history.pushState(null,'','#tools')
  document.title='创作工具 · 小白写作'
  extraIndex=extraPages[+id]?+id:0;extraShow()
 },
 extraTab(id){extraIndex=extraPages[+id]?+id:0;extraShow()},
 clipNew(id){
  const x=data.get(id);recording=x?.meta.recording||''
  modal('记录灵感',field('clipName','标题',x?.title)+flowText('clipBody','内容','想到什么就记下来',x?.text,5)+field('tagText','标签',x?.meta.tags)+pickFile('clipPic','插图')+btn('captureVoice',window.BaiWriterFiles?'选择录音':'录音 / 停止','mic')+'<input type="file" id="soundFile" accept="audio/*" capture><audio controls id="audioHere"></audio>'+btn('saveClip','保存灵感','check',id,'primary'))
  if(recording)$('#audioHere').src=recording
  $('#soundFile').onchange=e=>{if(e.target.files[0])recordAudio(e.target.files[0])}
  dialog.addEventListener('close',()=>{if(rec?.state==='recording')rec.stop()},{once:true})
 },
 async captureVoice(id,el){
  if(rec?.state==='recording'){rec.stop();return}
  if(!navigator.mediaDevices?.getUserMedia)throw Error('可用下方文件框选择录音')
  if(window.BaiWriterFiles){$("#soundFile").click();return}
  const stream=await navigator.mediaDevices.getUserMedia({audio:true})
  if(!el.isConnected||!dialog.open){stream.getTracks().forEach(t=>t.stop());return}
  const recorder=rec=new MediaRecorder(stream),chunks=[]
  recorder.ondataavailable=e=>chunks.push(e.data)
  recorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());el.textContent='重新录音';if(el.isConnected)recordAudio(new Blob(chunks,{type:recorder.mimeType}))}
  recorder.start();el.textContent='录音中 · 点此停止'
  setTimeout(()=>{if(recorder.state==='recording')recorder.stop()},60000)
 },
 async saveClip(id){
  if(rec?.state==='recording')throw Error('请先停止录音')
  const x=data.get(id),text=$('#clipBody').value
  const meta={inbox:true,pic:await picture('clipPic')||x?.meta.pic,recording,tags:$('#tagText').value}
  if(JSON.stringify(meta).length>7500000)throw Error('附件过大，请缩短录音')
  await put({id:id||crypto.randomUUID(),type:'偏好',rev:x?.rev||0,title:$('#clipName').value||text.slice(0,30)||'灵感 '+dateNow(),text,meta})
  dialog.close();extraShow()
 },
 async clipDelete(id){if(confirm('移入回收站？')){await put({...data.get(id),deleted:true});extraShow()}},
 fileClip(id){modal('归入作品',chooseDoc('targetWork',book?.id,books())+btn('fileConfirm','复制为素材','check',id,'primary'))},
 async fileConfirm(id){const x=data.get(id),target=$('#targetWork').value;if(!target)return;await put({...x,id:crypto.randomUUID(),rev:0,type:'素材',book:target,meta:{...x.meta,inbox:false}});dialog.close();toast('已复制到素材库')},
})
const kinds=['短文本','长文本','数字','图片','下拉','标签','关联资料']
const formById=i=>String(i).startsWith('builtin-')?formPresets[+i.slice(8)]:extraList('forms')[i]
function templatesPage(){
 const starters=formPresets.map((x,i)=>{
  const key='builtin-'+i
  return `<section class="formStarter"><small>${icon(x.icon)}${x.type}</small><h3>${x.name}</h3><p>${x.fields.slice(0,3).map(f=>f.label).join(' · ')} 等 ${x.fields.length} 项</p><div>${btn('useForm','直接填写','plus',key)}${btn('templateEdit','复制编辑','copy',key)}</div></section>`
 }).join('')
 return `<div class="extBar"><h2>资料模板</h2>${btn('organize','管理模板','list-checks','forms')}${btn('templateEdit','新建模板','plus','','solid')}</div>${extraList('forms').length?'<h3>我的模板</h3>':''}<div class="extCards">${extraList('forms').map((x,i)=>`<div class="extCard" data-form-index="${i}"><small>${esc(x.type)}</small><h3>${esc(x.name)}</h3><p>${esc(x.fields.map(f=>f.label).join(' · '))}</p><div class="flowLinks">${btn('useForm','填写资料','plus',i)+btn('templateEdit','编辑','pen',i)}</div></div>`).join('')}</div><h3>内置模板</h3><div class="presetGrid">${starters}</div>`
}
function formLine(f={}){
 return `<div class="lineField"><input placeholder="字段名" value="${esc(f.label)}"><select>${options(kinds,f.kind)}</select><input placeholder="下拉选项用逗号分隔" value="${esc(f.values)}">${btn('lineDel','','x')}</div>`
}
function backLinks(x){
 return docs().filter(y=>y.id!==x.id&&(names(x).some(n=>n&&y.text.includes(n))||y.meta.links?.includes(x.id))).map(y=>{
 const hits=names(x).filter(Boolean).reduce((a,n)=>a+y.text.split(n).length-1,0)
 return btn('backToText',y.title+' · '+hits+' 次','link',y.id,'row')
 }).join('')
}
Object.assign(deskActions,{
 async backToText(id){
  const match=names(current).map(n=>data.get(id).text.indexOf(n)).filter(n=>n>=0)
  await switchDoc(id)
  if(match.length&&!mdReading){const pos=Math.min(...match);body.focus();body.setSelectionRange(pos,pos);body.scrollTop=body.scrollHeight*pos/Math.max(1,body.value.length)}
 },
 templateEdit(i){
  const t=formById(i)
  modal('模板设计',`<div class="workshop">${field('formName','模板名',t?.name||'人物小传')}<label>所属资料库<select id="formKind">${options([...info.types.slice(2,-1),...libraries()],t?.type||'人物')}</select></label><div id="formLines">${(t?.fields||['身份','性格','秘密'].map(label=>({label}))).map(formLine).join('')}</div>${btn('newField','添加字段','plus')+btn('saveForm','保存模板','check',String(i).startsWith('builtin-')?'':i,'primary')}</div>`)
 },
 newField(){$('#formLines').insertAdjacentHTML('beforeend',formLine());icons()},
 lineDel(i,el){el.parentElement.remove()},
 saveForm(i){
  const fields=[...dialog.querySelectorAll('.lineField')].map(r=>({label:r.children[0].value,kind:r.children[1].value,values:r.children[2].value})).filter(f=>f.label)
  const arr=[...extraList('forms')]
  if(!fields.length)throw Error('请填写字段')
  arr[i===''?arr.length:+i]={name:$('#formName').value,type:$('#formKind').value,fields}
  return saveExtra('forms',arr)
 },
 useForm(i){
  const t=formById(i)
  modal(t.name,'<div class="recordFields">'+field('cardName','标题')+field('cardAliases','副链接 · 多个名称用逗号分隔')+t.fields.map((f,n)=>{
   const id='custom'+n,label=esc(f.label)
   if(f.kind==='长文本')return flowText(id,label,'','',3)
   if(f.kind==='关联资料')return '<label>'+label+chooseDoc(id,'',docs().filter(isRef))+'</label>'
   if(f.kind==='图片')return pickFile(id,label)
   if(f.kind==='下拉')return `<label>${label}<select id="${id}">${options(f.values.split(/[,，]/))}</select></label>`
   return field(id,label,'',f.kind==='数字'?'number':'text')
  }).join('')+'</div>'+btn('createCard','存入资料库','check',i,'primary'))
 },
 async createCard(i){
  const t=formById(i),parts=[],links=[],pics=[]
  for(const [n,f] of t.fields.entries()){
   let v=$('#custom'+n).value
   if(f.kind==='关联资料'&&v){links.push(v);v=data.get(v).title}
   if(f.kind==='图片'){const p=await picture('custom'+n);if(p)pics.push(p);v=p?'见资料附件':''}
   parts.push('### '+f.label+'\n'+v)
  }
  const title=$('#cardName').value.trim()
  if(!title)throw Error('请填写标题')
  const aliases=sublinks.merge($('#cardAliases').value)
  const x=await put(make(t.type,title,parts.join('\n\n'),{links,pics,aliases}))
  dialog.close();select(x)
 }
})

let markAt
function mapGallery(maps){
 return `<div class="mapGallery">${mapPresets.map(m=>{
  const exists=maps.some(x=>x.preset===m.key)
  return `<button data-a="useMapPreset" data-id="${m.key}"><img alt="" src="${presetImage(m)}"><strong>${m.name}</strong><small>${exists?'打开已有地图':m.hint}</small></button>`
 }).join('')}</div><small>地理底图来自 Natural Earth，采用简化边界，仅供创作参考。</small>`
}
let mapSaving=false
function mapsPage(){
 const maps=extraList('atlases')
 if(!maps[mapIndex])mapIndex=0
 const m=maps[mapIndex],preset=mapPresets.find(x=>x.key===m?.preset)
 const gallery=m?`<details class="moreMaps"><summary>从模板添加地图</summary>${mapGallery(maps)}</details>`:mapGallery(maps)
 return `<div class="extBar"><h2>故事地图</h2>${btn('organize','管理地图','list-checks','maps')}${btn('newMap','上传地图','image','','solid')}</div>${gallery}<div class="flowLinks">${maps.map((x,i)=>btn('pickMap',x.name,'map',i,i===mapIndex?'active':'')).join('')}</div>${m?`<div class="extBar mapScale">${btn('organize','管理标记','list-checks','points')}<small>点击放置地点，同名路线按顺序连线。</small>${btn('mapScale','缩小','minus','-1')}<span id="mapPercent">100%</span>${btn('mapScale','放大','plus','1')}</div><div class="mapWindow"><div id="mapArt">${preset?'<img alt="'+preset.name+'" src="'+presetImage(preset)+'">':imgTag(m.pic)}<svg viewBox="0 0 100 100" preserveAspectRatio="none">${[...new Set(m.points.map(p=>p.route).filter(Boolean))].map(route=>`<polyline points="${m.points.filter(p=>p.route===route).map(p=>Number(p.x)+','+Number(p.y)).join(' ')}" stroke="#d97725" fill="none" stroke-width=".65"/>`).join('')}</svg>${m.points.map((p,i)=>`<button data-a="editPin" data-id="${i}" style="left:${+p.x}%;top:${+p.y}%">${esc(p.name)}</button>`).join('')}</div></div>${m.points.map((p,i)=>`<div class="extCard"><b>${esc(p.name)}</b> · ${esc(p.route)}<div class="flowLinks">${btn('editPin','编辑','pen',i)}${p.links.filter(id=>data.get(id)).map(id=>btn('switchDoc',data.get(id).title,'link',id)).join('')}</div></div>`).join('')}${btn('delMap','删除地图','trash')}`:'<p>点击模板即可使用，也可以上传自己的底图。</p>'}`
}
function mapListeners(){
 const img=$('#mapArt')
 img.onclick=e=>{
  if(e.target.closest('button'))return
  const r=img.getBoundingClientRect()
  markAt={x:(e.clientX-r.left)*100/r.width,y:(e.clientY-r.top)*100/r.height}
  deskActions.editPin('')
 }
}
Object.assign(deskActions,{
 async useMapPreset(key){
  if(mapSaving)return
  const m=mapPresets.find(x=>x.key===key),maps=extraList('atlases')
  if(!m)return
  const index=maps.findIndex(x=>x.preset===key)
  if(index>=0)return deskActions.pickMap(index)
  mapSaving=true
  const previous=mapIndex
  mapIndex=maps.length
  try{await saveExtra('atlases',[...maps,{name:m.name,preset:key,points:[]}])}
  catch(e){mapIndex=previous;throw e}
  finally{mapSaving=false}
 },
 mapScale(step){
  const art=$('#mapArt'),box=art.parentElement
  const scale=parseFloat(art.style.width)||100
  const next=Math.min(500,Math.max(100,scale+50*Number(step)))
  const x=(box.scrollLeft+box.clientWidth/2)/art.offsetWidth
  const y=(box.scrollTop+box.clientHeight/2)/art.offsetHeight
  art.style.width=next+'%'
  $('#mapPercent').textContent=next+'%'
  box.scrollLeft=x*art.offsetWidth-box.clientWidth/2
  box.scrollTop=y*art.offsetHeight-box.clientHeight/2
 },
 pickMap(i){mapIndex=+i;extraShow()},
 newMap(){modal('上传地图',field('atlasName','地图名称')+pickFile('atlasFile','选择图片')+btn('uploadMap','保存','check','','primary'))},
 async uploadMap(){
  const pic=await picture('atlasFile');if(!pic)throw Error('请选择图片')
  const maps=[...extraList('atlases'),{pic,name:$('#atlasName').value||'地图',points:[]}]
  mapIndex=maps.length-1;await saveExtra('atlases',maps)
 },
 delMap(){return manageOne('maps','map:'+mapIndex)},
 editPin(i){
  const p=extraList('atlases')[mapIndex].points[i]
  modal('地图标记',field('pinName','地点',p?.name)+field('pinRoute','路线名 · 相同名称自动连线',p?.route)+'<h3>关联章节、人物与势力</h3><div class="pinList">'+docs().map(x=>checkBox('loc'+x.id,esc(x.title),p?.links.includes(x.id))).join('')+'</div>'+btn('savePin','保存','check',i,'primary')+(p?btn('delPin','移除','trash',i):''))
 },
 delPin(i){return manageOne('points',String(i))},
 savePin(i){
  const maps=structuredClone(extraList('atlases')),points=maps[mapIndex].points
  points[i===''?points.length:+i]={...(points[i]||markAt),name:$('#pinName').value||'地点',route:$('#pinRoute').value,links:docs().filter(x=>document.getElementById('loc'+x.id).checked).map(x=>x.id)}
  return saveExtra('atlases',maps)
 }
})
const chapterStates=['草稿','待修改','已定稿','已发布']
const stageOf=x=>x.meta.phase||({'定稿':'已定稿','待修订':'待修改'}[x.meta.status]||'草稿')
const pubRow=(c,i)=>`<div class="pubRow"><b>${esc(c.title)}</b><select data-phase="${i}">${options(chapterStates,stageOf(c))}</select><input type="date" data-due="${i}" value="${esc(c.meta.due)}"></div>`
function calendarPage(){
 const cs=chapters(),stock=cs.filter(c=>stageOf(c)==='已定稿'),rate=+book.meta.frequency||1
 const days=new Date(+monthKey.slice(0,4),+monthKey.slice(5),0).getDate()
 return `<div class="extBar"><h2>更新日历</h2>${btn('frequency','日更 '+rate+' 章','settings')}</div>
 <div class="extCards stock">${[['存稿',stock.length+' 章'],['预计可更',Math.floor(stock.length/rate)+' 天'],['预计用完',plusDay(Math.floor(stock.length/rate))]].map(([k,v])=>`<div class="extCard"><small>${k}</small><h2>${v}</h2></div>`).join('')}</div>
 <input type="month" id="monthKey" value="${monthKey}"><div class="pubMonth">${[...'日一二三四五六'].map(t=>'<small>'+t+'</small>').join('')}${Array.from({length:days},(_,i)=>{
 const d=monthKey+'-'+String(i+1).padStart(2,'0'),arr=cs.filter(c=>c.meta.due===d)
 return `<button data-a="dayPick" data-id="${d}" class="${d===dateNow()?'active':''}" ${i===0?'style="grid-column:'+ (new Date(d+'T12:00').getDay()+1)+'"':''}>${i+1}<small>${arr.length?arr.length+'章':''}</small></button>`
 }).join('')}</div><h3>章节安排 · 修改后自动保存</h3>${cs.map(pubRow).join('')}`
}
const platforms=()=>extraBook().platforms||['起点','番茄','七猫']
function submitPage(){
 const p=platforms(),deals=extraList('deals')
 return `<div class="extBar"><h2>投稿与收入</h2>${btn('platformEdit','平台','settings')+btn('dealEdit','新增记录','plus','','solid')}</div><div class="extCard">累计稿费 <b>¥ ${deals.reduce((s,x)=>s+num(x.fee),0).toFixed(2)}</b>${deals.map((x,i)=>btn('dealEdit',x.date+' · '+x.platform+' · '+x.contract+' · ¥'+x.fee,'pen',i,'row')).join('')}</div><h3>各平台发布进度 · 手动记录</h3><div class="pubTable"><table><thead><tr><th>章节</th>${p.map(t=>'<th>'+esc(t)+'</th>').join('')}</tr></thead>${chapters().map((x,i)=>`<tr><td>${esc(x.title)}</td>${p.map((t,j)=>`<td><select data-post="${i}" data-platform="${j}">${options(['待发布','已投稿','已发布','退回'],x.meta.post?.[t])}</select></td>`).join('')}</tr>`).join('')}</table></div>`
}
document.addEventListener('change',async e=>{
 const d=e.target.dataset,v=e.target.value,i=d.phase??d.due??d.post
 if(i===undefined)return
 const x=chapters()[+i],meta={...x.meta}
 if(d.phase!=null){meta.phase=v;meta.status={'草稿':'写作中','待修改':'待修订','已发布':'定稿','已定稿':'定稿'}[v]}
 else if(d.due!=null)meta.due=v
 else meta.post={...meta.post,[platforms()[+d.platform]]:v}
 try{const saved=await put({...x,meta});if(x.id===current?.id)current=saved;extraShow()}catch(e){error(e)}
})
Object.assign(deskActions,{
 dayPick(d){modal(d,chapters().filter(c=>c.meta.due===d).map(x=>btn('switchDoc',x.title,'file-text',x.id,'row')).join('')||'没有排期')},
 frequency(){modal('更新计划',field('frequency','每日章数',book.meta.frequency||1,'number')+btn('saveFreq','保存','check','','primary'))},
 saveFreq(){return saveExtra('frequency',Math.max(1,Math.floor(num($('#frequency').value,1))))},
 platformEdit(){modal('平台',field('platforms','用逗号分隔',platforms().join('，'))+btn('savePlatforms','保存','check','','primary'))},
 savePlatforms(){return saveExtra('platforms',[...new Set($('#platforms').value.split(/[,，]/).map(t=>t.trim()).filter(Boolean))])},
 dealEdit(i){
  const x=extraList('deals')[i]
  modal('投稿与收入',field('dealDate','日期',x?.date||dateNow(),'date')+field('dealPlatform','平台',x?.platform)+field('contract','签约信息',x?.contract)+field('fee','稿费',x?.fee||0,'number')+btn('saveDeal','保存','check',i,'primary'))
 },
 saveDeal(i){const a=[...extraList('deals')];a[i===''?a.length:+i]={date:$('#dealDate').value,platform:$('#dealPlatform').value,contract:$('#contract').value,fee:$('#fee').value};return saveExtra('deals',a)}
})
let lastStroke=0,spree=[]
body.addEventListener('input',e=>{
 if(current?.type!=='章节')return
 const now=Date.now(),k=draftKey+':time:'+current.book
 if(lastStroke&&now-lastStroke<45000)storage[k]=num(storage[k])+now-lastStroke
 lastStroke=now
 if(e.inputType!=='insertFromPaste'&&e.data)spree.push([now,count(e.data)])
 spree=spree.filter(x=>now-x[0]<60000)
})
function extendedStats(id,cs,days){
 const size=cs.reduce((s,x)=>s+count(x.text),0),text=cs.map(x=>x.text).join('\n')
 const speech=[...text.matchAll(/“([^”]*)”/g)].reduce((a,m)=>a+count(m[1]),0)
 const ratio=Math.round(100*speech/Math.max(1,size))
 const cast=list().filter(x=>x.type==='人物'&&x.book===id).map(x=>[x.title,names(x).filter(Boolean).reduce((a,t)=>a+text.split(t).length-1,0)]).sort((a,b)=>b[1]-a[1])
 const max=Math.max(1,...cs.map(x=>count(x.text)))
 return `<div class="extCard"><h3>近一年码字热力图</h3><div class="heat">${days.map(d=>`<i title="${d.date} · ${d.delta} 字" style="opacity:${d.delta<=0?.08:Math.min(1,.25+d.delta/3000)}"></i>`).join('')}</div>
 <p>近一分钟 ${spree.filter(x=>Date.now()-x[0]<60000).reduce((a,x)=>a+x[1],0)} 字 · 本机有效写作 ${Math.round(num(storage[draftKey+':time:'+id])/60000)} 分钟 · 平均每章 ${Math.round(size/Math.max(1,cs.length))} 字</p><p>引号内对白约 ${ratio}% · 其余 ${100-ratio}%</p>
 <h3>里程碑</h3>${[1000,10000,50000,100000,500000,1000000].map(n=>'<span class="medal">'+(size>=n?'✓ ':'')+n+' 字</span>').join('')}
 <h3>人物提及次数</h3>${cast.map(([k,v])=>esc(k)+' '+v).join('　')}<h3>章节字数</h3>${cs.map(x=>`<p>${esc(x.title)} · ${count(x.text)}<progress value="${count(x.text)}" max="${max}"></progress></p>`).join('')}</div>`
}
