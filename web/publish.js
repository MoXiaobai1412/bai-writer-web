function attachments(x){
 return (x.meta.pics||[]).map(imgTag).join('')+imgTag(x.meta.pic)+(/^data:audio\//.test(x.meta.recording)?`<audio controls src="${esc(x.meta.recording)}"></audio>`:'')
}
const readerThemes=[
 ['宣纸 · 古典','#faf5e7','#342c20','#925337','serif'],
 ['松林 · 护眼','#eaf3eb','#213b31','#22684d','sans-serif'],
 ['深海 · 夜读','#151e2b','#d9e5f1','#8ccada','sans-serif'],
 ['雾蓝 · 清晨','#eef4fa','#233955','#285c91','sans-serif'],
 ['杏粉 · 花笺','#fff2f0','#4a3035','#95424e','serif'],
 ['紫藤 · 暮色','#f3effa','#3c3055','#6a4e96','serif'],
 ['暖棕 · 旧书','#e7d5b5','#3d3024','#753f1d','serif'],
 ['石墨 · 暗色','#242525','#ece9e2','#efc994','sans-serif'],
 ['墨黑 · 低光','#090a0b','#d0d0cf','#abd5c3','serif'],
 ['书页 · 黑白','#ffffff','#252525','#444444','serif']
]
let exportSpecial=new Map()
function pubDoc(id){return exportSpecial.get(id)||data.get(id)}
function exportPage(){
 const groups=new Map()
 for(const x of chapters()){
  const v='章节 · '+(x.meta.volume||'未分卷')
  if(!groups.has(v))groups.set(v,[])
  groups.get(v).push(x)
 }
 const refs=docs().filter(isRef)
 for(const t of refGroups()){
  const rows=rankList(refs.filter(x=>x.type===t),refKey(t),x=>x.id)
  if(rows.length)groups.set('资料 · '+t,rows)
 }
 exportSpecial=new Map(specialLibrary(book,docs()).map(x=>[x.key,{...x,id:x.key,book:book.id}]))
 for(const row of exportSpecial.values()){
  const group='特殊资料 · '+row.type
  if(!groups.has(group))groups.set(group,[])
  groups.get(group).push(row)
 }
 return `<div class="extCard pubGrid"><div><h2>选择导出内容</h2>
 <div class="flowLinks">${['全部正文','全部资料','全选','清空'].map((n,i)=>btn('pubPick',n,'',i)).join('')}</div>
 <div class="pubChecklist">${[...groups].map(([name,rows])=>'<details '+(groups.size===1?'open':'')+'><summary><input type="checkbox" aria-label="选择整组" class="pubGroup">'+esc(name)+' · '+rows.length+'</summary>'+rows.map(x=>'<label><input type="checkbox" name="pubDoc" value="'+esc(x.id)+'" '+(x.type==='章节'?'checked':'')+'>'+esc(x.title)+'</label>').join('')+'</details>').join('')}</div></div>
 <div><h2 id="pubCount"></h2><label>正文排版<select id="pubStyle">${options(['原稿','起点 · 首行缩进','番茄 · 紧凑分段','七猫 · 段间留白'])}</select></label>
 <div id="plainSample"></div>
 <div class="flowLinks">${['HTML','TXT','Markdown','Word','EPUB','PDF','复制纯文本'].map(t=>btn('pubOut',t,t==='复制纯文本'?'copy':'download',t)).join('')}</div></div></div>`
}
function readerEditor(){
 return `<div id="readerEditor" class="extCard pubGrid">
 <div class="readerToolbar">${btn('leaveReader','返回选择','arrow-left')}<h2>HTML 阅读设置</h2><div class="grow"></div>
 ${btn('previewReader','完整预览','eye')}${btn('saveReader','下载 HTML','download','','solid')}</div>
 <div class="readerSettings">
  <div class="readerFields">
 <h3 class="wide">目录与导航</h3>
 <label>目录位置<select id="pubToc">${options(['顶部','左侧','悬浮窗'])}</select></label>
 <label class="check"><input id="pubHide" type="checkbox">目录自动隐藏</label>
 <small class="wide">开启后，选择章节、点击正文或向下阅读时收起目录。</small>
 <label class="check"><input type="checkbox" id="pubProgress" checked>阅读进度条</label>
 <label class="check"><input type="checkbox" id="pubWords">显示每篇字数</label>
 <h3 class="wide">配色与排版</h3>
 <label>阅读字体<select id="pubFont">${options(['跟随配色','宋体','楷体','仿宋','黑体','系统字体'])}</select></label>
 <label>正文字号<select id="pubSize">${options(['15px','17px','19px','21px','23px','26px'],'19px')}</select></label>
 <label>行距<select id="pubLeading">${options(['1.5','1.75','2','2.25','2.5'],'2')}</select></label>
 <label>阅读宽度<select id="pubWidth">${options(['窄栏 · 620px','标准 · 800px','宽栏 · 1000px','铺满窗口'],'标准 · 800px')}</select></label>
 <label>背景配色<select id="pubTheme">${options(readerThemes.map(t=>t[0]))}</select></label>
 <label>纸面纹理<select id="pubTexture">${options(['纯色','横格','方格','点阵','柔光'])}</select></label>
 <h3 class="wide">扉页与留言</h3>
 <label class="wide">导出书名<input id="pubTitle" maxlength="300" placeholder="${esc(book.title)}"></label>
 <label class="check"><input id="pubSigned"  type="checkbox">标题右侧显示作者</label>
 <label>作者署名<input id="pubAuthor" placeholder="填写笔名" maxlength="100" disabled></label>
 <label class="wide">作者留言<select id="pubMessage">${options(['不添加','正文前','正文后','悬浮窗'])}</select></label>
 <label class="wide" id="pubNoteBox" hidden>留言内容<textarea id="pubNote" rows="4" placeholder="写给读者的话，可分段"></textarea></label>

 </div></div>
 <div class="readerAside"><div class="extBar"><h2>排版预览</h2><small id="readerCount"></small></div>
 <div id="pubSample"></div><small>仅展示首篇节选。点击完整预览查看目录、阅读宽度和留言位置。</small></div></div>`
}
deskActions.leaveReader=()=>{
 $('#readerEditor').hidden=true
 const grid=$('#plainSample').closest('.pubGrid')
 grid.hidden=false
 grid.querySelector('[data-id=HTML]').focus({preventScroll:true})
 grid.scrollIntoView({block:'nearest'})
}
deskActions.saveReader=()=>{
 const cs=exportParts()
 if(!cs.length)throw Error('请先勾选章节或资料')
 const name=readerTitle().replace(/[\\/:*?"<>|]/g,'_')
 return download(name+'.html',readerHtml(cs))
}
const readerTitle=()=>$('#pubTitle').value.trim()||book.title
function exportSelection(){
 return [...document.querySelectorAll('[name=pubDoc]:checked')].map(el=>pubDoc(el.value)).filter(x=>x&&!x.deleted&&x.book===book.id)
}
function sampleExport(){
 const selection=exportSelection(),x=selection[0],n=selection.filter(isRef).length
 $('#pubCount').textContent='已选 '+(selection.length-n)+' 章 · '+n+' 条资料'
 for(const el of document.querySelectorAll('.pubGroup')){
  const parent=el.closest('details'),all=parent.querySelectorAll('label input').length,num=parent.querySelectorAll('label input:checked').length
  el.checked=all===num;el.indeterminate=num>0&&num<all
 }
 $('#plainSample').textContent=x?x.title+'\n\n'+formatExport({...x,text:x.text.slice(0,300)}).text:'请勾选章节或资料'
 if($('#readerEditor')&&!$('#readerEditor').hidden){
  $('#readerCount').textContent=$('#pubCount').textContent
  readerSample(x)
 }
}
deskActions.pubPick=id=>{
 for(const el of document.querySelectorAll('[name=pubDoc]'))el.checked=[pubDoc(el.value)?.type==='章节',isRef(pubDoc(el.value)),true,false][+id]
 sampleExport()
}
document.addEventListener('change',e=>{
 if(!e.target.closest('.pubGrid'))return
 if(e.target.matches('.pubGroup'))e.target.closest('details').querySelectorAll('label input').forEach(x=>x.checked=e.target.checked)
 sampleExport()
})
const readerTextures=[
 'none',
 'repeating-linear-gradient(transparent 0 35px,var(--rule) 35px 36px)',
 'linear-gradient(var(--rule) 1px,transparent 1px),linear-gradient(90deg,var(--rule) 1px,transparent 1px)',
 'radial-gradient(var(--rule) 1px,transparent 1px)',
 'radial-gradient(ellipse at top left,var(--glow),transparent 70%)'
]
function readerSettings(strict=false){
 const [,bg,fg,accent,baseFont]=readerThemes[$('#pubTheme').selectedIndex]
 const texture=$('#pubTexture').selectedIndex,position=$('#pubMessage').selectedIndex
 const author=$('#pubSigned').checked?$('#pubAuthor').value.trim():''
 const note=position?$('#pubNote').value.trim():''
 if(strict&&$('#pubSigned').checked&&!author)throw Error('请填写署名，或取消显示作者')
 if(strict&&position&&!note)throw Error('请填写留言，或选择不添加')
 const font=[baseFont,'SimSun,"宋体",serif','KaiTi,"楷体",serif','FangSong,"仿宋",serif','SimHei,"黑体",sans-serif','system-ui,sans-serif'][$('#pubFont').selectedIndex]
 const size=[15,17,19,21,23,26][$('#pubSize').selectedIndex],leading=[1.5,1.75,2,2.25,2.5][$('#pubLeading').selectedIndex]
 const width=['620px','800px','1000px','none'][$('#pubWidth').selectedIndex]
 return {size,leading,width,progress:$('#pubProgress').checked,words:$('#pubWords').checked,bg,fg,accent,font,author,note,position,auto:$('#pubHide').checked,toc:['top','left','float'][$('#pubToc').selectedIndex],
 paper:'--rule:'+accent+'18;--glow:'+accent+'28;background-color:'+bg+';background-image:'+readerTextures[texture]+';background-size:'+['auto','auto','26px 26px','16px 16px','100% 100vh'][texture]}
}
function readerHeading(author){
 return '<header><h1>'+esc(readerTitle())+'</h1>'+(author?'<span>'+esc(author)+' 著</span>':'')+'</header>'
}
function readerNote(note){
 return note?'<aside><b>作者留言</b><div>'+esc(note)+'</div></aside>':''
}
function readerSample(first){
 $('#pubAuthor').disabled=!$('#pubSigned').checked
 $('#pubNoteBox').hidden=!$('#pubMessage').selectedIndex
 const {size,leading,paper,fg,accent,font,author,position,note}=readerSettings(),sample=$('#pubSample')
 sample.style.cssText=paper+';color:'+fg+';font-family:'+font+';font-size:'+size+'px;line-height:'+leading+';--ink:'+accent
 sample.innerHTML=first?readerHeading(author)+(position===1?readerNote(note):'')+'<b>'+esc(first.title)+'</b><div>'+esc(formatExport({...first,text:first.text.slice(0,300)}).text)+'</div>'+(position===2?readerNote(note):'')+(position===3&&note?'<small>作者留言 · 悬浮窗</small>':''):'请勾选章节或资料'
}
document.addEventListener('input',e=>{
 if(e.target.matches('#pubAuthor,#pubNote,#pubTitle'))readerSample(exportSelection()[0])
})
deskActions.previewReader=()=>{
 const cs=exportParts()
 if(!cs.length)throw Error('请先勾选章节或资料')
 const html=readerHtml(cs,true)
 modal('HTML 预览','<iframe title="阅读预览" id="readerFrame" sandbox="allow-same-origin"></iframe>')
 const frame=$('#readerFrame')
 frame.onload=()=>{if(frame.contentDocument?.getElementById('toc'))bindReader(frame.contentDocument)}
 frame.srcdoc=html
}
function bindReader(doc){
 const toc=doc.getElementById('toc'),note=doc.getElementById('message'),win=doc.defaultView
 const bar=doc.getElementById('progress')
 if(bar){
  const update=()=>{bar.style.transform='scaleX('+Math.min(1,win.scrollY/Math.max(1,doc.documentElement.scrollHeight-win.innerHeight))+')'}
  win.addEventListener('scroll',update,{passive:true});win.addEventListener('resize',update)
  toc.addEventListener('toggle',update);update()
 }
 const auto=toc.hasAttribute('data-auto')
 const close=()=>{if(auto)toc.open=false}
 const mobile=()=>win.innerWidth<=760
 if(mobile()&&toc.classList.contains('left'))toc.open=false
 doc.addEventListener('click',e=>{
  const link=e.target.closest('a')
  if(link){
   const target=doc.getElementById(link.hash.slice(1))
   if(target){
    e.preventDefault()
    if(target===toc){
     toc.open=true
     if(toc.classList.contains('top'))win.scrollTo(0,0)
     toc.querySelector('summary').focus({preventScroll:true})
     return
    }
    close()
    target.scrollIntoView()
    target.focus({preventScroll:true})
    return
   }
  }
  if(!toc.contains(e.target))close()
  if(note&&!note.contains(e.target))note.open=false
 })
 doc.addEventListener('keydown',e=>{if(e.key==='Escape'){toc.open=false;if(note)note.open=false}})
 if(note)note.addEventListener('toggle',()=>{if(note.open&&(mobile()||toc.classList.contains('float')))toc.open=false})
 toc.addEventListener('toggle',()=>{if(toc.open&&note)note.open=false})
 if(auto){
  let y=win.scrollY
  win.addEventListener('scroll',()=>{
   if(win.scrollY>y+60){if(!toc.classList.contains('top')||toc.getBoundingClientRect().bottom<0)close();y=win.scrollY}
   else if(win.scrollY<y)y=win.scrollY
  },{passive:true})
 }
}
function readerHtml(cs,preview=false){
 const {size,leading,width,progress,words,bg,fg,accent,font,author,note,position,auto,toc,paper}=readerSettings(true)
 const message=readerNote(note)
 const directory='<details id="toc" class="'+toc+'" '+(auto?'data-auto':'')+(toc==='float'?'':' open')+'><summary>目录 · '+cs.length+'</summary><nav>'+cs.map((c,i)=>'<a href="#p'+i+'">'+(i+1)+'　'+esc(c.title)+'</a>').join('')+'</nav></details>'
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(readerTitle())}</title>
 <style>
 *{box-sizing:border-box}
 body{margin:0;${paper};background-attachment:fixed;color:${fg};font:${size}px/${leading} ${font};overflow-wrap:anywhere}
 main{max-width:${width};margin:auto;padding:6vh 32px 15vh}
 #progress{position:fixed;inset:0 0 auto;height:3px;background:${accent};transform:scaleX(0);transform-origin:left;z-index:4}
 header,footer{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:8px 20px}
 header{border-bottom:1px solid var(--glow);padding-bottom:1em;margin-bottom:1.6em}
 h1,h2{line-height:1.45;margin:.25em 0}h1{font-size:clamp(26px,5vw,40px);min-width:0}h2{font-size:1.45em;margin-bottom:1em}
 header span,small,footer,details,aside{font-size:16px}
 header span,summary,b,a{color:${accent}}
 a{text-decoration:none}a:hover{text-decoration:underline}
 details{border-radius:14px;background:${bg};border:1px solid var(--glow);overflow:hidden}
 summary{cursor:pointer;font-weight:bold;padding:8px 16px;user-select:none}
 nav{max-height:45vh;overflow:auto;padding:4px 12px 12px;overscroll-behavior:contain}
 nav a{display:block;padding:5px 9px;border-radius:7px;color:inherit}nav a:hover{background:var(--rule)}
 section{margin:3em 0;scroll-margin-top:32px;outline:none}
 article,aside div{white-space:pre-wrap}
 aside{margin:2em 0;padding:16px 22px;border-left:3px solid ${accent};background:var(--rule);border-radius:0 12px 12px 0}
 footer{margin-top:2em;border-top:1px solid var(--glow);padding-top:1em}
 .left,.float,#message{position:fixed;z-index:2;box-shadow:0 6px 28px #0002}
 .left{left:14px;top:14px}.left[open]{width:min(25vw,300px)}.left nav{max-height:calc(100vh - 100px)}
 .float,#message{right:16px;bottom:18px}.float[open],#message[open]{width:min(355px,calc(100vw - 32px))}
 #message{left:16px;right:auto}#message[open],.float[open]{bottom:78px}.float nav{max-height:min(48vh,calc(100vh - 160px))}#message aside{max-height:min(50vh,calc(100vh - 160px));overflow:auto;margin:0;border:0}#message b{display:none}
 .left[open]~main{margin-left:max(min(27vw,330px),calc(50% - 14em))}
 @media(max-width:760px){
 main{padding:72px 6vw 142px}.left[open]~main{margin:auto}
 .left[open]{width:min(320px,90vw)}.left nav{max-height:60vh}section{scroll-margin-top:72px}
 }
 @media print{body{background:white;color:black}details,footer{display:none}.left[open]~main,main{margin:0;padding:0}section{break-before:page}}
 </style></head><body>${progress?'<div id="progress"></div>':''}
 ${toc==='top'?'':directory}<main id="top">${readerHeading(author)}${toc==='top'?directory:''}
 ${position===1?message:''}
 ${cs.map((c,i)=>'<section id="p'+i+'" tabindex="-1"><small>'+esc(c.type)+(words?' · '+count(c.text)+' 字':'')+'</small><h2>'+esc(c.title)+'</h2><article>'+esc(c.text)+'</article><footer><a href="#toc">返回目录</a>'+(i+1<cs.length?'<a href="#p'+(i+1)+'">下一篇 →</a>':'')+'</footer></section>').join('')}
 ${position===2?message:''}</main>
 ${position===3?'<details id="message"><summary>作者留言</summary>'+message+'</details>':''}
 ${preview?'':'<script>('+bindReader.toString()+')(document)</script>'}</body></html>`
}
function exportParts(){return exportSelection().map(formatExport)}
function formatExport(x){
 const mode=isRef(x)?0:$('#pubStyle').selectedIndex
 return {type:x.type,title:x.title,text:mode?x.text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map(s=>mode===1?'　　'+s:s).join(mode===3?'\n\n':'\n'):x.text}
}
function sendBytes(name,b){
 if(window.BaiWriterFiles)return BaiWriterFiles.saveBinary(name,to64(b))
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([b]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function to64(b){
 let s=''
 for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192))
 return btoa(s)
}
const from64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0))
function xmlText(s){return esc(s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,''))}
function publication(format,cs){
 const pack={},add=(p,s)=>pack[p]=fflate.strToU8(s)
 if(format==='Word'){
 add('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
 add('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
 add('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+cs.map((c,i)=>[c.title,...c.text.split('\n')].map((v,k)=>'<w:p>'+(!k&&i?'<w:pPr><w:pageBreakBefore/></w:pPr>':'')+'<w:r>'+(!k?'<w:rPr><w:b/><w:sz w:val="32"/></w:rPr>':'')+'<w:t xml:space="preserve">'+xmlText(v)+'</w:t></w:r></w:p>').join('')).join('')+'</w:body></w:document>')
 }else{
 add('mimetype','application/epub+zip')
 add('META-INF/container.xml','<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
 const html=(title,content)=>`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh"><head><title>${xmlText(title)}</title></head><body>${content}</body></html>`
 add('nav.xhtml',html('目录','<nav epub:type="toc"><h1>目录</h1><ol>'+cs.map((c,i)=>`<li><a href="c${i}.xhtml">${xmlText(c.title)}</a></li>`).join('')+'</ol></nav>'))
 cs.forEach((c,i)=>add('c'+i+'.xhtml',html(c.title,'<h1>'+xmlText(c.title)+'</h1>'+c.text.split('\n').map(v=>'<p>'+xmlText(v)+'</p>').join(''))))
 add('book.opf',`<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xmlText(book.title)}</dc:title><dc:identifier id="uid">urn:uuid:${crypto.randomUUID()}</dc:identifier><dc:language>zh</dc:language><meta property="dcterms:modified">${new Date().toISOString().split('.')[0]}Z</meta></metadata><manifest><item id="nav" properties="nav" href="nav.xhtml" media-type="application/xhtml+xml"/>${cs.map((_,i)=>`<item id="c${i}" href="c${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${cs.map((_,i)=>`<itemref idref="c${i}"/>`).join('')}</spine></package>`)
 }
 return fflate.zipSync(pack,{level:0})
}
Object.assign(deskActions,{
 async pubOut(format){
 if(format==='HTML'){
  if(!exportSelection().length)throw Error('请先勾选章节或资料')
  const grid=$('#plainSample').closest('.pubGrid')
  if(!$('#readerEditor'))grid.insertAdjacentHTML('afterend',readerEditor())
  grid.hidden=true;$('#readerEditor').hidden=false
  sampleExport();icons()
  $('#readerEditor').scrollIntoView({block:'start'})
  return
 }
 const cs=exportParts()
 if(!cs.length)throw Error('请先勾选章节或资料')
 const name=(cs.length===1?cs[0].title:book.title).replace(/[\\/:*?"<>|]/g,'_')
 const plain=cs.map(c=>(format==='Markdown'?'## ':'')+c.title+'\n\n'+c.text).join('\n\n')
 if(format==='复制纯文本'){await navigator.clipboard.writeText(plain);return toast('已复制')}
 if(format==='PDF'){
 $('#paperPrint')?.remove()
 const el=document.createElement('div');el.id='paperPrint';el.innerHTML=cs.map(c=>'<h1>'+esc(c.title)+'</h1>'+esc(c.text)).join('');document.body.append(el)
 if(window.BaiWriterFiles)return BaiWriterFiles.printBook(name)
 return window.print()
 }
 if(['Word','EPUB'].includes(format))return sendBytes(name+(format==='Word'?'.docx':'.epub'),publication(format,cs))
 download(name+(format==='TXT'?'.txt':'.md'),plain)
 }
})

const lockKey=id=>draftKey+':privacy:'+(id||'')
let lastActivity=Date.now(),openGate=null,openVolume=''
const randomBytes=n=>crypto.getRandomValues(new Uint8Array(n))
async function derive(pass,salt){
 const raw=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveBits'])
 return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},raw,256))
}
async function cipherKey(pass,salt){
 return crypto.subtle.importKey('raw',await derive(pass,salt),'AES-GCM',false,['encrypt','decrypt'])
}
async function checkLocal(id,p){
 const [salt,value]=storage[lockKey(id)].split('.')
 return to64(await derive(p,from64(salt)))===value
}
function gateStart(){openVolume='';return askLock('')}
function gateBook(id){
 if(openVolume===id)return
 openVolume=id
 askLock(id)
}
function askLock(id){
 if(!storage[lockKey(id)])return
 if(openGate)return openGate.then(()=>askLock(id))
 openGate=new Promise(resolve=>{
 const gate=document.createElement('dialog')
 gate.id='gate';document.body.append(gate)
 gate.innerHTML='<h2>小白写作 · '+(id?'作品已锁定':'已锁定')+'</h2>'+field('unlockValue','输入本机密码','','password')+'<button class="primary">解锁</button><p></p>'
 gate.oncancel=e=>e.preventDefault()
 const done=()=>{gate.close();gate.remove();lastActivity=Date.now();openGate=null;resolve()}
 if(window.BaiWriterFiles?.biometric&&storage[lockKey(id)+':bio']==='1'){
 const b=document.createElement('button');b.textContent='系统生物识别';b.onclick=()=>BaiWriterFiles.biometric();gate.append(b);gate.onverified=done
 }
 const verify=async()=>{if(await checkLocal(id,$('#unlockValue').value))done();else gate.querySelector('p').textContent='密码不正确'}
 gate.querySelector('button').onclick=verify
 gate.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();verify()}}
 gate.showModal()
 })
 return openGate
}
for(const e of ['pointerdown','keydown','input','wheel'])window.addEventListener(e,()=>{if(!openGate)lastActivity=Date.now()},true)
setInterval(()=>{
 if(!draftKey||openGate||$('main').hidden)return
 const delay=Number(storage[lockKey('')+':minutes']||5)
 if(Date.now()-lastActivity>delay*60000)askLock(storage[lockKey('')]?'':book?.id)
},2000)
function privacyPage(){
 return `<div class="extCards"><div class="extCard"><h3>本机界面锁</h3><p>启动或闲置时锁屏。作品锁在切换进入该作品时触发。跨书搜索和备份仍可能包含正文。</p>${['',...(book?[book.id]:[])].map(id=>btn('setupLock',(id?'当前作品':'启动密码')+(storage[lockKey(id)]?' · 已开启':' · 未开启'),'lock',id,'row')).join('')}${btn('lockNow','立即锁定','key-round')}<p>Windows 客户端可按 Alt + Shift + W 隐藏或显示窗口。</p></div>
 <div class="extCard"><h3>加密副本</h3><p>使用独立密码保护导出的作品和资料。云端原件、历史版本、自动备份和缓存仍为明文。请妥善保存密码。</p>${field('archivePass','副本密码（至少 10 位）','','password')}${book?btn('encryptWork','导出加密副本','download'):''}<label>选择加密副本<input id="sealedWork" type="file" accept=".xbw"></label>${btn('decryptWork','解密为 JSON 文件','key-round')}</div>
 <div class="extCard"><h3>登录设备</h3><p>撤销后，对方下次连接服务器时会失去访问权限。无法擦除离线副本。</p>${info.scope==='owner'?btn('deviceList','管理其他会话','monitor'):'请在网页端用账号密码登录后管理。'}</div></div>`
}
Object.assign(deskActions,{
 lockNow(){const id=storage[lockKey('')]?'':book?.id;if(!storage[lockKey(id)])throw Error('请先设置密码');return askLock(id)},
 setupLock(id){
 const k=lockKey(id)
 modal(id?'作品密码':'启动密码',(id?'<p>当前作品 · '+esc(book.title)+'</p>':'')+(storage[k]?field('priorPass','当前密码','','password'):'')+field('newPass','新密码（至少 6 位，取消密码无需填写）','','password')+field('idleTime','本机闲置锁定分钟数',storage[lockKey('')+':minutes']||5,'number')+(window.BaiWriterFiles?.biometric?checkBox('useBio','允许系统生物识别解锁（Android 9+）',storage[k+':bio']==='1'):'')+(storage[k]?btn('removeLock',id?'取消作品密码':'取消启动密码','lock-open',id):'')+btn('saveLock','保存','check',id,'primary'))
 if($('#priorPass'))$('#priorPass').autocomplete='current-password'
 $('#newPass').autocomplete='new-password'
 },
 async removeLock(id){
 const k=lockKey(id),old=storage[k],input=$('#priorPass')
 if(!old||!input?.value)throw Error('请输入当前密码以确认取消')
 if(!await checkLocal(id,input.value))throw Error('当前密码错误，未取消')
 if(!input.isConnected||storage[k]!==old)return
 storage.removeItem(k);storage.removeItem(k+':bio')
 deskActions.settingsPrivacy();toast(id?'已取消本机当前作品密码':'已取消本机启动密码')
 },
 async saveLock(id){
 const k=lockKey(id),input=$('#newPass'),p=input.value,old=storage[k]
 if(!p&&old)return deskActions.removeLock(id)
 if(old&&!await checkLocal(id,$('#priorPass').value))throw Error('当前密码错误')
 if(!p)throw Error('请输入新密码')
 if(p.length<6)throw Error('密码至少 6 位')
 const salt=randomBytes(16)
 const next=to64(salt)+'.'+to64(await derive(p,salt))
 if(!input.isConnected||storage[k]!==old)return
 storage[k]=next
 storage[k+':bio']=$('#useBio')?.checked?'1':'0'
 storage[lockKey('')+':minutes']=Math.max(1,num($('#idleTime').value,5))
 deskActions.settingsPrivacy();toast('本机锁设置已保存')
 },
 async deviceList(){
 const origin=$('#settingsPage'),devices=(await api('keys')).filter(x=>x.scope==='owner'||x.scope==='full'&&/^(桌面设备|Android 设备)/.test(x.name))
 if(origin&&!origin.isConnected)return
 modal('其他登录会话',devices.map(x=>btn('kickDevice',x.name+' · 退出','log-out',x.id,'row')).join('')||'没有其他登录设备')
 },
 async kickDevice(id){if(confirm('让该设备退出登录？')){await api('keys','DELETE',{id});await deskActions.deviceList()}},
 async encryptWork(){
 const p=$('#archivePass').value
 if(p.length<10)throw Error('副本密码至少 10 位')
 const salt=randomBytes(16),iv=randomBytes(12),raw=JSON.stringify([book,...docs()]),name=book.title
 const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},await cipherKey(p,salt),new TextEncoder().encode(raw))
 download(name+'.xbw',JSON.stringify({version:1,salt:to64(salt),iv:to64(iv),body:to64(new Uint8Array(bytes))}))
 },
 async decryptWork(){
 try{
 const file=$('#sealedWork').files[0],p=$('#archivePass').value,x=JSON.parse(await file.text())
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(x.iv)},await cipherKey(p,from64(x.salt)),from64(x.body))
 download(file.name+'.json',new TextDecoder().decode(raw))
 }catch{throw Error('请选择有效副本并检查密码')}
 }
})

