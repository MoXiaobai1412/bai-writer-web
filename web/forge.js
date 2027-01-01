// Additional panes use the same revisioned save queue and local draft keys as the second pane.
function pickLayout(){
 const available=docs().filter(x=>x.id!==current.id)
 modal('标签与分屏',`<div class="kit">
 ${btn('pinDoc',dock.pins.includes(current.id)?'取消固定':'固定当前标签','pin')}
 <h3>主窗 · ${esc(current.title)}</h3><label>第二窗${chooseDoc('pairDoc',dock.pair,available)}</label>
 <details ${dock.axis==='quad'?'open':''}><summary>四宫格 · 另外两篇文稿</summary>
 ${[0,1].map(i=>'<label>第'+(i+3)+'窗'+chooseDoc('extra'+i,dock.extra?.[i],available)+'</label>').join('')}</details>
 <label><input type="checkbox" id="syncPanes" ${dock.sync?'checked':''}> 按滚动比例同步</label>
 <p>布局按作品记住。拖动文稿标签到正文左右或上下边缘可以快速分屏。</p>
 <div class="kitRow">${btn('split','左右','columns-2','across')}${btn('split','上下','rows-2','stack')}${btn('split','四宫格','grid-2x2','quad')}${btn('unsplit','关闭分屏','x')}</div>
 <h3>本机常用布局</h3>${field('layoutName','保存当前已应用的布局为')}
 ${btn('rememberLayout','保存当前布局','bookmark')}
 ${(dock.layouts||[]).map((x,i)=>'<div class="kitRow">'+btn('recallLayout',x.name,'layout-grid',i)+btn('forgetLayout','删除','x',i)+'</div>').join('')}</div>`)
}
async function useLayout(axis,drop){
 let ids=drop?[drop]:[$('#pairDoc').value]
 if(axis==='quad'){
  for(let i=0;i<2;i++)ids.push($('#extra'+i).value||docs().find(x=>x.id!==current.id&&!ids.includes(x.id))?.id)
 }
 if(ids.some(id=>!id||id===current.id||data.get(id)?.book!==book.id)||new Set(ids).size!==ids.length)throw Error('请为每个窗口选择不同的文稿')
 const sync=$('#syncPanes')?.checked??dock.sync
 await savePane();Object.assign(dock,{axis,pair:ids[0],extra:ids.slice(1),sync})
 dialog.close();draw()
}
function renderExtraPanes(panes){
 if(dock.axis==='quad'&&current.id===dock.pair)panes.classList.add('mainPair')
 const used=new Set([current.id,dock.pair])
 for(let i=0;i<2;i++){
  const doc=data.get(dock.extra?.[i]),old=panes.querySelector('[data-slot="'+i+'"]')
  const active=dock.axis==='quad'&&doc&&!doc.deleted&&doc.book===book.id&&!used.has(doc.id)
  if(active)used.add(doc.id)
  if(active&&old?.source.id===doc.id&&(old.classList.contains('modified')||old.source.rev===doc.rev))continue
  old?.remove()
  if(!active)continue
  const pane=document.createElement('div')
  pane.className='extraPane';pane.dataset.slot=i;pane.source=doc
  pane.innerHTML='<strong>'+esc(doc.title)+'</strong><textarea aria-label="分屏 '+(i+3)+'" '+(writable()?'':'readonly')+'></textarea>'+btn('savePane','保存分屏','check')
  panes.append(pane)
  const box=pane.querySelector('textarea'),key=dockId+':aux:'+doc.id
  const draft=JSON.parse(storage[key]||'null')
  box.value=draft?.value??doc.text
  if(draft){pane.source={...doc,rev:draft.rev};pane.classList.add('modified')}
  box.oninput=()=>{pane.classList.add('modified');storage[key]=JSON.stringify({value:box.value,rev:pane.source.rev})}
 }
}

document.addEventListener('scroll',e=>{
 const el=e.target
 if(!dock?.sync||!el.matches?.('#aux textarea,.extraPane textarea,#body')||el.dataset.scrollTarget===String(el.scrollTop))return
 const ratio=el.scrollTop/Math.max(1,el.scrollHeight-el.clientHeight)
 for(const box of document.querySelectorAll('#aux textarea,.extraPane textarea,#body'))if(box!==el){
  box.scrollTop=ratio*(box.scrollHeight-box.clientHeight);box.dataset.scrollTarget=String(box.scrollTop)
 }
 delete el.dataset.scrollTarget
},true)
function dropEdge(e){
 const p=$('#panes')
 if(!p||!dragTab||dragTab===current.id)return
 const r=p.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height
 return Math.min(x,1-x)<.18?'across':Math.min(y,1-y)<.18?'stack':''
}
document.addEventListener('dragover',e=>{
 if(!dragTab||!e.target.closest('#panes'))return
 e.preventDefault();$('#panes').dataset.drop=dropEdge(e)||''
})
document.addEventListener('drop',e=>{
 if(!dragTab||!e.target.closest('#panes'))return
 e.preventDefault();const axis=dropEdge(e)
 if(axis)useLayout(axis,dragTab).catch(error)
 dragTab=null;delete $('#panes').dataset.drop
},true)
document.addEventListener('dragend',()=>{dragTab=null;if($('#panes'))delete $('#panes').dataset.drop})
const kitCommands=[
 ['lab','创作中心','boxes'],['collabHub','协作与试读','users'],['quickBox','快捷操作','search'],['knowledgeMap','资料图谱','network'],['qualityKit','资料检查','list-checks'],['renameKit','全书改名','replace'],['splitPick','分屏','columns-2'],['typeKit','打字机','keyboard'],['editorKit','编辑器设置','sliders-horizontal'],['writingPrefs','智能排版','type'],['history','历史版本','history'],['notesList','批注','bookmark'],['proof','校对','spell-check'],['vault','版本与备份','archive'],['replace','查找替换','replace'],['cleanText','清理空行','eraser'],['clip','复制选段','copy'],['cutText','剪切选段','scissors'],['pasteText','粘贴','clipboard'],['authorChat','创作助手','sparkles'],['writeAI','AI 写作','pen-line'],['plotIdeas','情节展开','route'],['scene','模拟对话','messages-square']
]
function kitMenu(groups){
 const rows=[...kitCommands,...groups.flatMap(g=>g[1])]
 modal('常用操作','<div class="toolGroup">'+prefs().kit.menu.map(id=>rows.find(r=>r[0]===id)).filter(Boolean).map(r=>btn(...r)).join('')+btn('fullMenu','全部工具','ellipsis')+'</div>')
}
function quickBox(){
 const ai=document.createElement('div');ai.innerHTML=authorTools()
 const rows=[...kitCommands,...Array.from(ai.querySelectorAll('[data-a]'),el=>[el.dataset.a,'AI · '+el.textContent,'sparkles',el.dataset.id]),...settingsGroups().flatMap(g=>g[1].map(r=>[r[0],'设置 · '+r[1],r[2]])),...docs().map(x=>['switchDoc',x.type+' · '+x.title,isRef(x)?'layers':'file-text',x.id,names(x).join(' ')])]
 const recent=JSON.parse(storage[draftKey+':recent']||'[]')
 const key=r=>r[0]+'|'+(r[3]||'')
 const rank=r=>recent.includes(key(r))?recent.indexOf(key(r)):100
 const list=[...new Map(rows.reverse().map(r=>[key(r),r])).values()].reverse().sort((a,b)=>rank(a)-rank(b))
 modal('快捷操作 · Ctrl K','<input id="fastSearch" placeholder="查章节、资料、AI、设置或命令" autocomplete="off"><div class="kitList" id="fastRows"></div>')
 const input=$('#fastSearch'),host=$('#fastRows')
 let index=0
 function render(){
  const q=input.value.toLowerCase().trim()
  host.innerHTML=list.map((r,i)=>[r,i]).filter(([r])=>(r[1]+' '+(r[4]||'')).toLowerCase().includes(q)).slice(0,100).map(([r,i])=>btn('fastGo',(rank(r)<100?'最近 · ':'')+r[1],r[2],i,'row')).join('')||'<p>没有匹配项</p>'
  index=0;host.firstElementChild.classList.add('active');icons()
 }
 host.onclick=e=>{
  const el=e.target.closest('button');if(!el)return
  e.stopPropagation();const r=list[+el.dataset.id]
  storage[draftKey+':recent']=JSON.stringify([...new Set([key(r),...recent])].slice(0,7))
  dialog.close();actions(r[0],r[3]||'',el).catch(error)
 }
 input.oninput=render
 input.onkeydown=e=>{
  if(e.isComposing)return
  if(e.key==='Enter'){e.preventDefault();host.querySelector('button.active')?.click()}
  if(!['ArrowDown','ArrowUp'].includes(e.key))return
  e.preventDefault();host.children[index].classList.remove('active')
  index=(index+(e.key==='ArrowDown'?1:-1)+host.children.length)%host.children.length
  host.children[index].classList.add('active');host.children[index].scrollIntoView({block:'nearest'})
 }
 render();input.focus()
}
const kitDefaults={font:'宋体',fontWeight:'400',slant:'常规',limit:840,margin:12,tracking:0.5,space:0,caret:'#218764',weight:2,blink:'闪烁',complete:'开启',trigger:1,words:'',fade:'开启',bar:[],menu:[],writer:false}
function kitPrefs(input=prefs().kit){
 const v={...kitDefaults}
 for(const [k,d] of Object.entries(v)){
  const x=input?.[k]
  if(Array.isArray(d))v[k]=Array.isArray(x)?x.filter(id=>kitCommands.some(r=>r[0]===id)):[]
  else if(typeof x===typeof d)v[k]=x
 }
 for(const [k,min,max] of [['limit',360,2400],['margin',0,100],['tracking',0,9],['space',0,30],['weight',1,8],['trigger',1,10]])v[k]=Math.max(min,Math.min(max,v[k]))
 return v
}
function editorKit(source){
 const p=kitPrefs(source)
 const choices=(k,label,optionsList)=>'<label>'+label+'<select id="kit_'+k+'">'+options(optionsList,p[k])+'</select></label>'
 const inputs=(k,label,t='number')=>field('kit_'+k,label,p[k],t)
 const picks=(k,label)=>'<details><summary>'+label+' · 留空使用默认</summary><div class="kitRow">'+kitCommands.map(([id,t])=>'<label><input type="checkbox" name="kit_'+k+'" value="'+id+'" '+(p[k].includes(id)?'checked':'')+'> '+t+'</label>').join('')+'</div></details>'
 modal('编辑器与补全',`<div class="kit">
 <h3>版面 · 像素</h3><div class="kitGrid">${inputs('font','字体名称','text')}${inputs('limit','最大宽度')}${inputs('margin','左右页边距')}${inputs('tracking','字间距')}${inputs('space','段落附加行距')}${inputs('caret','光标颜色','color')}</div>
 <div class="kitGrid"><label>常用字体<select id="fontPreset">${options(['自定义或导入','宋体','新宋体','楷体','仿宋','微软雅黑','黑体','等线','思源宋体','思源黑体','Noto Serif CJK SC','Noto Sans CJK SC','Microsoft YaHei','Georgia','serif','sans-serif','monospace'],p.font)}</select></label>${choices('fontWeight','正文字重',['300','400','500','600','700','800'])}${choices('slant','字形',['常规','斜体'])}</div><div id="fontDemo">月光穿过窗棂，照见信纸上的字。<br>Chapter 01 · 0123456789</div><small>预设使用设备已有字体，缺少时使用系统替代字体。可导入本地文件。</small>
 <label>导入本机字体 · 仅保存在此设备<input id="fontFile" type="file" accept=".ttf,.otf,.woff,.woff2"></label>
 <h3>打字机</h3><div class="kitGrid"><label><input type="checkbox" id="kit_writer" ${p.writer?'checked':''}> 当前行居中</label>${choices('fade','淡化其他段落',['开启','关闭'])}${inputs('weight','光标宽度')}${choices('blink','光标动画',['闪烁','呼吸','常亮'])}</div>
 <h3>资料补全</h3><div class="kitGrid">${choices('complete','输入时提示',['开启','关闭'])}${inputs('trigger','最少输入字符')}</div>
 <label>自定义词库 · 每行一个词，或写成「缩写=完整词」<textarea id="kit_words" rows="3">${esc(p.words)}</textarea></label>
 ${picks('bar','顶部工具栏')}${picks('menu','右键菜单')}
 <details><summary>主题文件</summary><input type="file" accept=".json" id="themeFile">${btn('exportKit','导出当前配置','download')}</details></div>
 ${btn('saveKit','保存设置','check','','primary')}`)
 const previewFont=()=>{
  const el=$('#fontDemo')
  el.style.fontFamily=kitFamily($('#kit_font').value)
  el.style.fontWeight=$('#kit_fontWeight').value
  el.style.fontStyle=$('#kit_slant').value==='斜体'?'italic':'normal'
  el.style.letterSpacing=Math.min(9,+$('#kit_tracking').value)+'px'
 }
 $('#fontPreset').onchange=e=>{if(e.target.selectedIndex)$('#kit_font').value=e.target.value;previewFont()}
 for(const k of ['font','fontWeight','slant','tracking'])$('#kit_'+k).oninput=previewFont
 previewFont()
 $('#themeFile').onchange=async e=>{
  try{
   const f=e.target.files[0];if(!f)return
   if(f.size>500000)throw Error()
   const x=JSON.parse(await f.text())
   if(x.format!=='bai-writer-theme')throw Error()
   editorKit(x.kit);$('#kit_font').appearance=x.appearance;toast('已载入配置，保存后生效')
  }catch{error(Error('请选择小白写作主题 JSON'))}
 }
}
let loadedFont='',kitState=kitPrefs(null)
async function useFont(name){
 if(!name.startsWith('本地-')||name===loadedFont)return
 const slot='font:'+draftKey+':'+name
 const raw=await localBox(slot)
 if(raw){const font=await new FontFace(name,raw).load();document.fonts.add(font);loadedFont=name;align()}
}
function kitFamily(name){
 return ['serif','sans-serif','monospace'].includes(name)?name:'"'+name.replaceAll('"','')+'",serif'
}
function applyKit(){
 dismissKit()
 const p=kitState=kitPrefs()
 useFont(p.font).catch(()=>{})
 for(const box of [mirror,body]){
  box.style.fontFamily=kitFamily(p.font)
  box.style.fontWeight=p.fontWeight
  box.style.fontStyle=p.slant==='斜体'?'italic':'normal'
  box.style.letterSpacing=p.tracking+'px'
  box.style.paddingInline='min('+p.margin+'px,15%)'
 }
 $('#panes section').style.maxWidth=p.limit+'px'
 sheet.classList.toggle('typeKit',p.writer&&current.type==='章节')
 body.style.lineHeight=p.space?'calc('+Number(storage.line||2)+'em + '+p.space+'px)':String(+storage.line||2)
 const tools=$('#tools')
 if(p.bar.length)tools.innerHTML=p.bar.map(id=>btn(...kitCommands.find(r=>r[0]===id))).join('')+btn('fullMenu','更多','ellipsis')
 if(!tools.querySelector('[data-a=lab]'))tools.insertAdjacentHTML('afterbegin',btn('lab','创作中心','boxes'))
 if(!tools.querySelector('[data-a=quickBox]'))tools.insertAdjacentHTML('afterbegin',btn('quickBox','','search'))
 tools.querySelector('[data-a=quickBox]').title='快捷操作 · Ctrl K'
 align();scheduleCaret()
}
const kitCursor=document.createElement('i'),suggestBox=document.createElement('div')
kitCursor.hidden=true;suggestBox.hidden=true;kitCursor.id='kitCursor';suggestBox.id='kitSuggestions';sheet.append(kitCursor,suggestBox)
let choicesKit=[],chosen=0,typed='',inIME=false,caretFrame
function dismissKit(){choicesKit=[];suggestBox.replaceChildren();suggestBox.hidden=true}
function suggestKit(){
 dismissKit()
 const pos=body.selectionStart
 if(inIME||document.activeElement!==body||kitState.complete==='关闭'||current?.type!=='章节'||body.readOnly||body.selectionEnd!==pos)return
 const prior=body.value.slice(Math.max(0,pos-48),pos)
 const pool=new Map()
 for(const line of kitState.words.split(/[\n，,]/)){
  const [k,v]=line.trim().split('=')
  if(k)pool.set(k,[v||k,'词库'])
 }
 for(const doc of docs().filter(isRef))for(const name of names(doc))if(!pool.has(name))pool.set(name,[name,doc.type])
 let length=0
 for(const [k,[word,type]] of pool){
  for(let n=Math.min(k.length,prior.length);n>=Math.max(kitState.trigger,length);n--){
   if(!prior.endsWith(k.slice(0,n))||word===k.slice(0,n))continue
   if(n>length){length=n;choicesKit=[]}
   if(choicesKit.length<7)choicesKit.push([word,type])
   break
  }
 }
 if(!length)return
 typed=prior.slice(-length);chosen=0
 suggestBox.innerHTML=choicesKit.map(([word,type],i)=>'<button type="button" data-choice="'+i+'">'+esc(word)+'<small>'+esc(type)+'</small></button>').join('')
 suggestBox.firstChild.classList.add('active');suggestBox.hidden=false;scheduleCaret()
}
function insertKit(i){
 const pos=body.selectionStart,word=choicesKit[i]?.[0]
 dismissKit()
 if(!word||!body.value.slice(0,pos).endsWith(typed))return
 body.focus();body.setRangeText(word,pos-typed.length,pos,'end');edit({target:body,inputType:'insertText'});scheduleCaret()
}
suggestBox.onpointerdown=e=>{const el=e.target.closest('button');if(el){e.preventDefault();insertKit(+el.dataset.choice)}}
function scheduleCaret(center=true){
 cancelAnimationFrame(caretFrame)
 caretFrame=requestAnimationFrame(()=>{
  const p=kitState,focus=document.activeElement===body&&body.selectionStart===body.selectionEnd&&!inIME
  const writer=sheet.classList.contains('typeKit')
  kitCursor.hidden=!focus||!writer
  if(!focus||!writer||p.fade!=='开启'){body.style.maskImage='';mirror.style.maskImage=''}
  body.style.caretColor=focus&&writer?'transparent':p.caret
  if(!focus||!writer&&!choicesKit.length)return
  const text=body.value,pos=body.selectionStart,from=pos?text.lastIndexOf('\n',pos-1)+1:0,to=text.indexOf('\n',pos)
  const probe=mirror.cloneNode(false);probe.removeAttribute('id')
  const css=getComputedStyle(body)
  for(const k of ['padding','font','lineHeight','letterSpacing','whiteSpace','overflowWrap','wordBreak','tabSize','textIndent'])probe.style[k]=css[k]
  Object.assign(probe.style,{position:'absolute',top:'0',left:'0',width:body.clientWidth+'px',visibility:'hidden',height:'auto'})
  const a=document.createElement('span'),b=document.createElement('span'),c=document.createElement('span')
  for(const m of [a,b,c])m.textContent='\u200b'
  probe.append(text.slice(0,from),a,text.slice(from,pos),b,text.slice(pos,to<0?undefined:to),c);sheet.append(probe)
  const line=parseFloat(css.lineHeight),x=b.offsetLeft,y=b.offsetTop,start=a.offsetTop,end=c.offsetTop+line
  probe.remove()
  if(writer&&center)body.scrollTo({top:y+line/2-body.clientHeight/2,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
  const top=y-body.scrollTop
  if(writer){
   Object.assign(kitCursor.style,{top:top+'px',left:x+'px',height:css.fontSize,width:p.weight+'px',background:p.caret,animation:p.blink==='常亮'?'none':'kitBlink 1.1s '+(p.blink==='呼吸'?'ease-in-out':'steps(2)')+' infinite alternate'})
   if(p.fade==='开启')mirror.style.maskImage=body.style.maskImage='linear-gradient(#0006 '+(start-body.scrollTop-6)+'px,#000 '+(start-body.scrollTop)+'px,#000 '+(end-body.scrollTop-8)+'px,#0006 '+(end-body.scrollTop)+'px)'
  }
  if(choicesKit.length){
   suggestBox.style.left=Math.max(0,Math.min(x,sheet.clientWidth-suggestBox.offsetWidth))+'px'
   suggestBox.style.top=Math.max(0,top+line+suggestBox.offsetHeight>sheet.clientHeight?top-suggestBox.offsetHeight:top+line)+'px'
  }
 })
}
body.addEventListener('input',e=>{if(!e.isComposing&&e.inputType==='insertText')suggestKit();else dismissKit();scheduleCaret()})
body.addEventListener('compositionstart',()=>{inIME=true;dismissKit();scheduleCaret()})
body.addEventListener('compositionend',()=>{inIME=false;requestAnimationFrame(suggestKit)})
body.addEventListener('blur',()=>{dismissKit();scheduleCaret(false)})
body.addEventListener('focus',()=>scheduleCaret())
body.addEventListener('scroll',()=>scheduleCaret(false))
body.addEventListener('pointerdown',dismissKit)
document.addEventListener('selectionchange',()=>{if(document.activeElement===body)scheduleCaret()})
document.addEventListener('keydown',e=>{
 if(e.isComposing||inIME||dialog.open)return
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&current&&shelfPage.hidden&&pages.hidden&&!$('#gate')){
  e.preventDefault();e.stopImmediatePropagation();quickBox();return
 }
 if(e.target!==body||!choicesKit.length)return
 if(!['Tab','ArrowDown','ArrowUp','Escape'].includes(e.key)){dismissKit();return}
 e.preventDefault();e.stopImmediatePropagation()
 if(e.key==='Escape')return dismissKit()
 if(e.key==='Tab')return insertKit(chosen)
 suggestBox.children[chosen].classList.remove('active')
 chosen=(chosen+(e.key==='ArrowDown'?1:-1)+choicesKit.length)%choicesKit.length
 suggestBox.children[chosen].classList.add('active');suggestBox.children[chosen].scrollIntoView({block:'nearest'})
},true)
Object.assign(deskActions,{
 fullMenu:()=>menu(),quickBox,editorKit:()=>editorKit(),
 async typeKit(){await setAppearance({kit:{...kitState,writer:!kitState.writer}});dialog.close();draw();body.focus()},
 async saveKit(){
  const o={}
  for(const [k,v] of Object.entries(kitDefaults)){
   const field=$('#kit_'+k)
   o[k]=Array.isArray(v)?Array.from(document.querySelectorAll('[name=kit_'+k+']:checked'),x=>x.value):typeof v==='number'?+field.value:typeof v==='boolean'?field.checked:field.value
  }
  const file=$('#fontFile').files[0]
  if(file){
   if(file.size>32*1024*1024)throw Error('字体上限 32 MiB')
   const raw=await file.arrayBuffer()
   o.font='本地-'+crypto.randomUUID()
   await new FontFace(o.font,raw).load();await localBox('font:'+draftKey+':'+o.font,raw)
  }
  const appearance=$('#kit_font').appearance,extra={}
  if(appearance){
   if(['素纸','松竹','暖杏','雾蓝','紫藤'].includes(appearance.skin))extra.skin=appearance.skin
   if(['纯色','横线','点阵','远山'].includes(appearance.paper))extra.paper=appearance.paper
   if(typeof appearance.dark==='boolean')extra.dark=appearance.dark
  }
  await setAppearance({...extra,kit:kitPrefs(o)})
  if(appearance){
   if(+appearance.size>=14&&+appearance.size<=32)storage.size=+appearance.size
   if(+appearance.line>=1&&+appearance.line<=3)storage.line=+appearance.line
   style()
  }
  dialog.close();if(current)draw();toast('已保存编辑器设置')
 },
 exportKit(){download('bai-writer-theme.json',JSON.stringify({format:'bai-writer-theme',kit:kitPrefs(),appearance:{skin:document.body.dataset.skin,paper:document.body.dataset.paper,dark:document.body.classList.contains('dark'),size:storage.size||19,line:storage.line||2}},null,2))},
 rememberLayout(){
  const name=$('#layoutName').value.trim()
  if(!name||!dock.pair||current.id===dock.pair||dock.extra?.includes(current.id))throw Error('请先应用分屏，并填写名称')
  dock.layouts=[{name,main:current.id,axis:dock.axis,pair:dock.pair,extra:dock.extra,sync:dock.sync,size:dock.size},...(dock.layouts||[]).filter(r=>r.name!==name)].slice(0,20)
  storeDock();pickLayout()
 },
 forgetLayout(i){dock.layouts.splice(+i,1);storeDock();pickLayout()},
 async recallLayout(i){
  const {main,name,...layout}=dock.layouts[i]
  if([main,layout.pair,...(layout.extra||[])].some(id=>!data.get(id)||data.get(id).deleted))throw Error('布局内有文稿已删除')
  await savePane();await flush();Object.assign(dock,layout);dialog.close();select(data.get(main))
 }
})
function referenceIndex(){
 const docsHere=docs(),refs=docsHere.filter(isRef),nodes=new Map(),words=new Map(),edges=new Map(),issues=[],exact=new Map()
 for(const x of [...docsHere,...specialLibrary(book,docsHere).map(r=>({...r,special:r.kind+':'+r.id,id:r.key}))]){
  nodes.set(x.id,x);edges.set(x.id,new Map())
 }
 function link(a,b){
  if(a===b||!nodes.has(a)||!nodes.has(b))return
  edges.get(a).set(b,edges.get(a).has(b)&&edges.get(a).get(b)!=='引用'?'互引':'引用')
  edges.get(b).set(a,edges.get(b).has(a)&&edges.get(b).get(a)!=='被引用'?'互引':'被引用')
 }
 for(const r of refs){
  for(const w of new Set(names(r))){
   if(!w)continue
   const other=words.get(w)
   if(other)issues.push([other.title===w&&r.title===w?'同名资料':'副链接冲突',r.id,w+' · 与「'+other.title+'」重合'])
   if(!other||w===r.title)words.set(w,r)
  }
  const key=r.text.replace(/\s+/g,'')
  if(key&&exact.has(key))issues.push(['内容重复',r.id,'同「'+exact.get(key)+'」'])
  if(key)exact.set(key,r.title)
  if(r.type==='人物'){
   const missing=['身份|职业|阵营','性格|个性','目标|欲望|动机'].filter(re=>!new RegExp(re).test(r.text))
   if(missing.length)issues.push(['人物卡待补充',r.id,'未找到：'+missing.map(x=>x.split('|')[0]).join('、')])
  }
 }
 const sorted=[...words.keys()].sort((a,b)=>b.length-a.length)
 const pattern=sorted.length?new RegExp(sorted.map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'gu'):null
 for(const x of nodes.values()){
  const text=(x.special?x.title+' ':'')+x.text+' '+(x.meta?.summary||'')
  if(pattern)for(const m of text.matchAll(pattern))link(x.id,words.get(m[0]).id)
  for(const m of text.matchAll(/\[\[([^\]\n]+)\]\]/g))if(!words.has(m[1]))issues.push(['失效链接',x.id,m[1]])
 }
 for(const [i,map] of (book.meta.atlases||[]).entries())for(const point of map.points||[])for(const target of point.links||[])link('map:'+i,target)
 for(const row of book.meta.plot||[]){
  for(const k of ['person','other','link','chapter','end'])if(row[k]){
   if(nodes.has(row[k]))link('plot:'+row.id,row[k])
   else if(['person','other','chapter'].includes(k))issues.push(['失效链接','plot:'+row.id,'关联目标不存在 · '+k])
  }
 }
 for(const x of refs)if(![...edges.get(x.id).values()].some(t=>t!=='引用')){
  const days=Math.floor((Date.now()-x.updated)/86400000)
  issues.push([days>=30?'长期无引用':'暂无引用',x.id,'距更新 '+Math.max(0,days||0)+' 天'])
 }
 return {nodes,refs,edges,issues}
}
function graphPreview(focus,near,far,nodes){
 const left=[...near.keys()].slice(0,5),right=[...far].slice(0,5)
 if(!left.length)return ''
 const height=Math.max(left.length,right.length,2)*54
 const middle=height/2
 const ypos=(i,n)=>middle+(i-(n-1)/2)*54
 const line=(x,y,u,v,indirect=false)=>'<path d="M '+x+' '+y+' C '+(x+u)/2+' '+y+' '+(x+u)/2+' '+v+' '+u+' '+v+'" '+(indirect?'stroke-dasharray="5 4"':'')+'/>'
 const node=(x,y,r)=>'<button class="mapNode" style="left:'+x+'px;top:'+(y-20)+'px" title="'+esc(r.title)+'" data-a="knowledgeMap" data-id="'+esc(r.id)+'">'+esc(r.title)+'</button>'
 const edges=[],buttons=[node(8,middle,focus)]
 left.forEach((id,i)=>{
  const y=ypos(i,left.length)
  buttons.push(node(220,y,nodes.get(id)));edges.push(line(156,middle,220,y))
 })
 right.forEach(([id,label],i)=>{
  const mid=left.findIndex(k=>'经 '+nodes.get(k).title===label)
  if(mid<0)return
  const y=ypos(i,right.length)
  buttons.push(node(432,y,nodes.get(id)));edges.push(line(368,ypos(mid,left.length),432,y,true))
 })
 return '<div class="mapCanvas"><div style="height:'+height+'px;width:590px"><svg width="590" height="'+height+'" fill="none" stroke="currentColor" stroke-width="1.4">'+edges.join('')+'</svg>'+buttons.join('')+'</div></div><small>实线为直接关联，虚线为二级关联。每层预览最多 5 项，点击切换中心，下方可检索全部。</small>'
}
const kitNav=()=>'<div class="kitRow">'+btn('knowledgeMap','引用图谱','network')+btn('qualityKit','资料检查','list-checks')+btn('renameKit','全书改名','replace')+'</div>'
async function prepareKit(){
 if(!book||mountDirty())throw Error('请先保存并关闭右侧编辑')
 closeRef(true)
 await savePane();await flush()
}
async function knowledgeMap(id){
 await prepareKit()
 const {nodes,edges,refs}=referenceIndex()
 const focus=nodes.get(id)||nodes.get(current.id)||refs[0]
 if(!focus)throw Error('请先创建章节或资料')
 const near=edges.get(focus.id),far=new Map()
 for(const mid of near.keys())for(const other of edges.get(mid).keys())if(other!==focus.id&&!near.has(other)&&!far.has(other))far.set(other,'经 '+nodes.get(mid).title)
 const rows=[...near,...far]
 modal('双向链接与知识图谱',`${kitNav()}<div class="kit"><label>中心节点<select id="graphRoot">${[...nodes.values()].map(x=>'<option value="'+esc(x.id)+'" '+(x.id===focus.id?'selected':'')+'>'+esc(x.type+' · '+x.title)+'</option>').join('')}</select></label>
 <div class="kitHub">${btn('kitJump',focus.title,'book-open',focus.id,'primary')}<small>直接关联 ${near.size} · 二级关联 ${far.size}</small></div>
 ${graphPreview(focus,near,far,nodes)}<div class="kitRow"><input id="nodeSearch" placeholder="筛选人物、时间线、伏笔、资料…"><select id="nodeType">${options(['全部',...new Set(rows.map(([k])=>nodes.get(k).type))],'全部')}</select></div>
 <div id="graphList" class="kitList"></div></div>`)
 $('#graphRoot').onchange=e=>knowledgeMap(e.target.value).catch(error)
 const render=()=>{
  const type=$('#nodeType').value,q=$('#nodeSearch').value.trim()
  $('#graphList').innerHTML=rows.map(([k,label])=>{
   const x=nodes.get(k)
   if(type!=='全部'&&x.type!==type||!(x.title+' '+label+' '+x.type).includes(q))return ''
   return '<div class="kitBranch"><small>'+esc(label)+' · '+esc(x.type)+'</small>'+btn('kitJump',x.title,'file-text',k)+btn('knowledgeMap','展开','network',k)+'</div>'
  }).join('')||'<p>没有匹配的关联。使用资料标题或副链接即可建立引用。</p>'
  icons()
 }
 $('#nodeSearch').oninput=$('#nodeType').onchange=render;render()
}
async function qualityKit(){
 await prepareKit()
 const {nodes,refs,issues}=referenceIndex()
 modal('资料质量检查',`${kitNav()}<div class="kit"><h3>${refs.length} 份资料 · ${issues.length} 条提示</h3><p>按名称、正文、引用及人物关键词检查。无引用和缺字段仅供核对。</p>
 ${[...new Set(issues.map(r=>r[0]))].map(t=>'<details><summary>'+esc(t)+' · '+issues.filter(r=>r[0]===t).length+'</summary>'+issues.filter(r=>r[0]===t).map(([,id,msg])=>btn('kitJump',nodes.get(id)?.title+' · '+msg,'arrow-up-right',id,'row')).join('')+'</details>').join('')}
 <h3>AI 设定矛盾检查</h3><small>选择 2–20 份资料。将发送选中内容至当前模型，合计最多 24000 字符。</small>
 <div class="kitList">${refs.map(x=>'<label><input type="checkbox" name="checkRef" value="'+esc(x.id)+'"> '+esc(x.title)+'</label>').join('')}</div>
 ${btn('checkRefs','检查选中资料','sparkles')}<div id="checkReport"></div></div>`)
}
let renamePlan
async function renameKit(){
 await prepareKit()
 const old=isRef(current)?current.title:''
 const last=await api('rename','POST',{action:'status',book:book.id})
 modal('全书重命名',`${kitNav()}<div class="kit"><div class="kitGrid">${field('oldTerm','原名',old)}${field('newTerm','新名称')}</div>
 <label><input type="checkbox" id="keepTerm" checked> 将资料旧名保留为副链接</label>
 <p>精确匹配文字，含词中匹配。请逐项排除误匹配。只保留最近一批撤销记录。</p>
 <div class="kitRow">${btn('previewNames','查找并预览','search')}${last.count?btn('undoNames','撤销上批 · '+last.count+' 篇','undo'):''}</div>
 <div id="renameRows"></div></div>${btn('commitNames','应用勾选项','check','','primary')}`)
 renamePlan=null
 $('#oldTerm').oninput=$('#newTerm').oninput=()=>{renamePlan=null;$('#renameRows').replaceChildren()}
}
function previewNames(){
 const from=$('#oldTerm').value.trim(),to=$('#newTerm').value.trim()
 if(!from||!to||from===to||Math.max(from.length,to.length)>100)throw Error('请填写两个不同的名称（最多 100 字）')
 const rows=[data.get(book.id),...docs()].filter(x=>x.type!=='偏好').map(x=>({id:x.id,rev:x.rev,title:x.title,type:x.type,hits:renameMatches(x,from,to).hits})).filter(x=>x.hits.length)
 renamePlan={from,to,rows}
 const host=$('#renameRows')
 host.innerHTML='<h3>'+rows.length+' 篇 · '+rows.reduce((n,x)=>n+x.hits.length,0)+' 处</h3>'+rows.map((x,i)=>`<details><summary><input type="checkbox" checked data-group="${i}"> ${esc(x.type+' · '+x.title)} （${x.hits.length}）</summary><div class="kitList">${x.hits.map((h,j)=>`<label><input type="checkbox" checked name="hit${i}" value="${j}"> <small>${esc(h.label)}</small> ${esc(h.before)}<del>${esc(from)}</del> → <mark>${esc(to)}</mark>${esc(h.after)}</label>`).join('')}</div></details>`).join('')
 host.onchange=e=>{
  const g=e.target.dataset.group
  if(g!=null)for(const el of host.querySelectorAll('[name=hit'+g+']'))el.checked=e.target.checked
  else{
   const group=e.target.closest('details'),check=group.querySelector('summary input'),n=group.querySelectorAll('label input:checked').length
   check.checked=n>0;check.indeterminate=n>0&&n<group.querySelectorAll('label input').length
  }
 }
}
async function applyNames(undo,el){
 if(el.disabled)return
 if(offline||pendingDocs.size||dirty)throw Error('请先联网并同步全部修改')
 const payload={book:book.id,action:undo?'undo':'apply'}
 if(!undo){
  if(!renamePlan)throw Error('请先预览修改')
  const {from,to,rows}=renamePlan
  const chosen=rows.map(({id,rev,hits},i)=>({id,rev,skip:[...document.querySelectorAll('[name=hit'+i+']:not(:checked)')].map(c=>+c.value),total:hits.length})).filter(x=>x.total>x.skip.length)
  if(!chosen.length)throw Error('请选择至少一项')
  Object.assign(payload,{from,to,rows:chosen,keep:$('#keepTerm').checked})
 }
 if(!confirm(undo?'撤销上次整批改名？':'确认修改 '+payload.rows.length+' 篇文稿与资料？'))return
 el.disabled=true
 try{
  const res=await api('rename','POST',payload)
  await refreshAll();toast((undo?'已撤销':'已更新')+' · '+res.count+' 篇')
 }finally{el.disabled=false}
}
Object.assign(deskActions,{
 knowledgeMap,qualityKit,renameKit,previewNames,
 commitNames:(id,el)=>applyNames(false,el),undoNames:(id,el)=>applyNames(true,el),
 async kitJump(id){
  const x=referenceIndex().nodes.get(id)
  if(!x)throw Error('关联已失效')
  dialog.close()
  if(x.special)return actions('pickSpecial',x.special)
  return switchDoc(x.id)
 },
 async checkRefs(id,el){
  const refs=[...document.querySelectorAll('[name=checkRef]:checked')].map(c=>data.get(c.value))
  const selection=refs.map(x=>'【'+x.title+'】\n'+x.text).join('\n\n')
  if(refs.length<2||refs.length>20||selection.length>24000)throw Error('请选择 2–20 份资料，合计不超过 24000 字符')
  const report=$('#checkReport')
  el.disabled=true;report.textContent='正在对照设定…'
  try{const j=await api('ai','POST',{id:refs[0].id,action:'资料矛盾检查',selection});report.textContent=j.output}
  catch(e){report.textContent='检查未完成';throw e}
  finally{el.disabled=false}
 }
})
