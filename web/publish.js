function attachments(x){
 return (x.meta.pics||[]).map(imgTag).join('')+imgTag(x.meta.pic)+(/^data:audio\//.test(x.meta.recording)?`<audio controls src="${esc(x.meta.recording)}"></audio>`:'')
}
function exportPage(){
 return `<div class="extCard"><h2>出版与排版</h2><label>章节范围${chooseDoc('exportOne','',chapters()).replace('请选择','全部正文')}</label><label>排版预设<select id="pubStyle">${options(['原稿','起点 · 首行缩进','番茄 · 紧凑分段','七猫 · 段间留白'])}</select></label><p>只包含所选正文章节。平台预设为常用样式，可在投稿前复制或预览。</p><div class="flowLinks">${['TXT','Markdown','Word','EPUB','PDF','复制纯文本'].map(t=>btn('pubOut',t,t==='复制纯文本'?'copy':'download',t)).join('')}</div><pre id="pubSample"></pre></div>`
}
function exportParts(){
 const mode=$('#pubStyle').selectedIndex,id=$('#exportOne').value
 return chapters().filter(x=>!id||id===x.id).map(x=>({title:x.title,text:mode?x.text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map(s=>mode===1?'　　'+s:s).join(mode===3?'\n\n':'\n'):x.text}))
}
function sampleExport(){
 const x=exportParts()[0]
 $('#pubSample').textContent=x?x.title+'\n\n'+x.text.slice(0,300):'暂无可导出章节'
}
document.addEventListener('change',e=>{if(['pubStyle','exportOne'].includes(e.target.id))sampleExport()})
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
 const cs=exportParts()
 if(!cs.length)throw Error('请先添加章节')
 const name=($('#exportOne').value?cs[0].title:book.title).replace(/[\\/:*?"<>|]/g,'_')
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

