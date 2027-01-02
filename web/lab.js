// Per-book records are versioned with the book. Model output is always reviewed outside the manuscript.
(()=>{
 const val=k=>$('#lab_'+k)?.value?.trim()||''
 const number=k=>Number(val(k))
 const fieldOf=(key,label,value='',type='text')=>field('lab_'+key,label,value,type)
 const area=(key,label,value='',rows=4)=>flowText('lab_'+key,label,'',value,rows)
 const pick=(key,label,rows,value='')=>'<label>'+esc(label)+'<select id="lab_'+key+'">'+rows.map(x=>{
  const [id,t]=Array.isArray(x)?x:[x,x]
  return '<option value="'+esc(id)+'" '+(String(id)===String(value)?'selected':'')+'>'+esc(t)+'</option>'
 }).join('')+'</select></label>'
 const people=()=>docs().filter(x=>x.type==='人物').map(x=>[x.id,x.title])
 const chaptersPick=(v=current.id)=>pick('chapter','章节',chapters().map(x=>[x.id,x.title]),v)
 const lab=()=>book.meta.studio||{}
 const get=k=>lab()[k]||[]
 async function save(k,v){
  if(!writable())throw Error('只读账号')
  const work=book
  const x=await put({...work,meta:{...work.meta,studio:{...lab(),[k]:v}}})
  if(book.id===x.id){book=x;if(current.id===x.id)current=x}
 }
 const B=(a,t,i='',primary=false)=>'<button data-lab="'+a+'" data-value="'+esc(i)+'" '+(primary?'class="coMain"':'')+'>'+esc(t)+'</button>'
 const card=html=>'<div class="coCard">'+html+'</div>'
 const bar=(...a)=>'<div class="coTop">'+a.join('')+'</div>'
 const top=(...a)=>'<div class="coFields">'+a.join('')+'</div>'
 const pages={world:'人物背包',time:'世界日历',map:'故事地图',memory:'分层记忆',ai:'创作与校审',release:'发布与存稿',history:'审计与审批',backup:'离线与恢复'}
 const actions={}
 let page,session=0
 function view(k,html){
  page=k;session++
  const plot=a=>['world','time','map'].includes(a)
  modal((plot(k)?'剧情':'创作中心')+' · '+book.title,'<div class="co" id="lab"><div class="labTabs">'+Object.entries(pages).filter(([a])=>plot(a)===plot(k)).map(([a,t])=>B('page',t,a,k===a)).join('')+'</div>'+html+'</div>')
  const el=$('#lab')
  el.onclick=async e=>{
   const b=e.target.closest('[data-lab]')
   if(!b||b.disabled)return
   e.stopPropagation();b.disabled=true
   try{await actions[b.dataset.lab](b.dataset.value,b)}catch(err){error(err)}finally{b.disabled=false}
  }
  icons()
 }
 actions.page=k=>actions[k]()
 deskActions.lab=async k=>{if(!book)throw Error('请先打开作品');await savePane();await flush();await actions[pages[k]?k:'world']()}
 const name=id=>data.get(id)?.title||'已移除'
 const idx=id=>chapters().findIndex(x=>x.id===id)
 const resultBox='<div id="labResult" role="status"></div>'
 const parse=s=>JSON.parse(s.slice(s.indexOf('{'),s.lastIndexOf('}')+1)).items
 const run=async (task,selection='',extra='')=>{
  const host=$('#labResult'),n=session
  if(host)host.textContent='正在生成 · '+task
  const r=await api('ai','POST',{id:current.id,rev:current.rev,action:'创作中心',instruction:task+'\n'+extra,selection})
  if(n!==session||!host?.isConnected)throw Error('已离开原任务，结果未写入')
  if(host)host.textContent=''
  return r.output
 }
 const totals=(person,chapter)=>{
  const result=new Map()
  for(const x of get('assets')){
   if(idx(x.chapter)<0||idx(x.chapter)>idx(chapter))continue
   const delta=(x.to===person?x.qty:0)-(x.from===person?x.qty:0)
   if(delta)result.set(x.item,(result.get(x.item)||0)+delta)
  }
  return result
 }
 actions.world=()=>{
  const ps=people()
  if(!ps.length||!chapters().length)return view('world','请先创建人物资料和章节。')
  view('world',top(pick('person','查看人物',ps),chaptersPick())+'<div id="labInventory"></div>'+card(top(pick('from','来源',[['','获得 / 外部'],...ps]),pick('to','去向',[...ps,['','消耗 / 丢弃']],ps[0][0]))+top(fieldOf('asset','金钱、道具、技能或能源'),fieldOf('qty','数量',1,'number'))+bar(B('asset','记入本章','',true),B('detect','AI 提取本章资源变化'))+resultBox)+
   '<h3>变化记录</h3>'+get('assets').map((r,i)=>bar('<b>'+esc(name(r.chapter)+' · '+r.item+' × '+r.qty)+'</b>',esc((r.from?name(r.from):'外部')+' → '+(r.to?name(r.to):'消耗')),B('remove','删除','assets:'+i))).join(''))
  const draw=()=>$('#labInventory').innerHTML=card([...totals(val('person'),val('chapter'))].map(([t,n])=>esc(t)+' × '+n).join('　')||'本章尚无资源')
  $('#lab_person').onchange=$('#lab_chapter').onchange=draw;draw()
 }
 actions.remove=async s=>{
  const [k,i]=s.split(':')
  if(!confirm('确认移除这条记录？'))return
  await save(k,get(k).filter((_,j)=>j!==+i));actions[page]()
 }
 actions.asset=async()=>{
  const x={from:val('from'),to:val('to'),chapter:val('chapter'),qty:number('qty'),item:val('asset')}
  if(!x.item||!Number.isFinite(x.qty)||x.qty<=0||x.from===x.to)throw Error('请检查物品、数量及转移双方')
  if(x.from&&(totals(x.from,x.chapter).get(x.item)||0)<x.qty&&!confirm('当前持有量不足，仍要记录？'))return
  await save('assets',[...get('assets'),x]);actions.world()
 }
 let proposals=[]
 actions.detect=async()=>{
  const ch=data.get(val('chapter'))
  proposals=parse(await run('提取物品、技能和能源变化。只输出 JSON {"items":[{"from":"人物姓名或空","to":"人物姓名或空","item":"名称","qty":1}]}。人物：'+people().map(x=>x[1]).join('、'),ch.text.slice(0,23000)))
  $('#labResult').innerHTML=proposals.map((r,i)=>B('fillAsset',(r.from||'获得')+' → '+(r.to||'消耗')+' · '+r.item+' × '+r.qty,i)).join('')||'未发现资源变化'
 }
 actions.fillAsset=i=>{
  const r=proposals[i]
  for(const k of ['to','from'])$('#lab_'+k).value=people().find(x=>x[1]===r[k])?.[0]||''
  $('#lab_asset').value=r.item;$('#lab_qty').value=r.qty
 }
 actions.time=()=>{
  const c=lab().calendar||{}
  view('time',card(top(fieldOf('era','纪元',c.era||'公元'),fieldOf('months','各月天数 · 逗号分隔',c.months||'31,28,31,30,31,30,31,31,30,31,30,31'))+
   top(fieldOf('today','当前日期 · 年/月/日',c.today||'1/1/1'),fieldOf('ratio','本世界一天对应异界天数',c.ratio||1,'number'))+
   area('fest','生日 / 节日 · 每行 名称=年/月/日，节日用月/日',c.fest||'')+
   top(fieldOf('a','起始事件日期',c.a||'1/1/1'),fieldOf('b','结束事件日期',c.b||'1/1/2'))+B('calendar','计算并保存','',true))+resultBox)
  if(c.today)calendar(false)
 }
 function calendar(persist){
  const c=Object.fromEntries(['era','months','today','ratio','fest','a','b'].map(k=>[k,val(k)]))
  const months=c.months.split(/[,，]/).map(Number),year=months.reduce((a,b)=>a+b,0)
  if(!months.every(x=>Number.isInteger(x)&&x>0&&x<=10000)||!(+c.ratio>0))throw Error('请检查月份和时间比例')
  function days(s){
   const [y,m,d]=s.split('/').map(Number)
   if(!Number.isInteger(y)||!Number.isInteger(m)||!Number.isInteger(d)||!months[m-1]||d<1||d>months[m-1])throw Error('日期超出日历范围：'+s)
   return y*year+months.slice(0,m-1).reduce((a,b)=>a+b,0)+d-1
  }
  const now=days(c.today),interval=days(c.b)-days(c.a)
  const rows=c.fest.split('\n').filter(Boolean).map(line=>{
   const [n,s='']=line.split('='),birth=s.split('/').length===3
   const start=days(birth?s:'0/'+s),left=((start-now)%year+year)%year
   return {left,text:n+(birth?' · '+Math.floor((now-start)/year)+' 岁':'')+(left?' · 还有 '+left+' 天':' · 今天')}
  }).sort((a,b)=>a.left-b.left)
  $('#labResult').innerHTML=card(esc(c.era+' '+c.today+' · 相隔 '+interval+' 天，异界 '+(interval*c.ratio).toFixed(2)+' 天')+rows.map(x=>'<p>'+esc(x.text)+'</p>').join(''))
  if(persist)return save('calendar',c)
 }
 actions.calendar=()=>calendar(true)
 let mapNo=0,polygon=[]
 actions.map=()=>{
  const maps=book.meta.atlases||[]
  if(!maps.length)return view('map',B('maps','先添加地图与地点'))
  if(!maps[mapNo])mapNo=0
  polygon=[]
  const m=maps[mapNo],preset=mapPresets.find(x=>x.key===m.preset),pts=m.points
  const config=lab()['map'+mapNo]||{}
  view('map',top(pick('atlas','地图 · 切换图层',maps.map((x,i)=>[i,x.name]),mapNo),pick('layer','层级',['大陆','国家','城市'],config.layer))+
   '<div id="routeCanvas">'+(preset?'<img src="'+presetImage(preset)+'">':imgTag(m.pic))+'<svg viewBox="0 0 100 100" preserveAspectRatio="none"></svg><div></div></div>'+
   bar(B('play','按章节播放'),B('maps','地图与标记'),'<span id="routeLabel"></span>')+
   top(pick('actor','人物',people()),chaptersPick())+
   top(pick('origin','当前位置',pts.map((x,i)=>[i,x.name])),pick('dest','目的地',pts.map((x,i)=>[i,x.name])))+
   top(fieldOf('scale','地图宽度（公里）',config.scale||100,'number'),fieldOf('speed','交通时速 km/h',config.speed||5,'number'))+
   top(fieldOf('marker','当前地点图标',config.icons?.[0]||'●'),fieldOf('force','势力名称 · 点图圈定边界'))+
   bar(B('move','记录位置'),B('border','保存边界'),B('saveMap','保存设置并计算路程'))+resultBox+
   get('tracks').map((x,i)=>x.map===mapNo?bar(esc(name(x.actor)+' · '+name(x.chapter)+' · '+x.place),B('remove','删除','tracks:'+i)):'').join('')+
   get('borders').map((x,i)=>x.map===mapNo?bar(esc(x.name),B('remove','删除','borders:'+i)):'').join(''))
  $('#lab_atlas').onchange=()=>{mapNo=number('atlas');actions.map()}
  const canvas=$('#routeCanvas')
  const draw=()=>{
   const route=get('tracks').filter(x=>x.actor===val('actor')&&x.map===mapNo&&idx(x.chapter)>=0&&idx(x.chapter)<=idx(val('chapter'))).sort((a,b)=>idx(a.chapter)-idx(b.chapter))
   const point=x=>Number(x.x)+','+Number(x.y)
   canvas.querySelector('svg').innerHTML=get('borders').filter(x=>x.map===mapNo).map(x=>'<polygon points="'+x.points.map(point).join(' ')+'"><title>'+esc(x.name)+'</title></polygon>').join('')+
    '<polyline points="'+polygon.map(point).join(' ')+'"/><polyline class="travel" points="'+route.map(point).join(' ')+'"/>'
   canvas.querySelector('div').innerHTML=pts.map((x,i)=>'<span style="left:'+Number(x.x)+'%;top:'+Number(x.y)+'%">'+esc((config.icons?.[i]||'·')+x.name)+'</span>').join('')+
    (route.length?'<b style="left:'+Number(route.at(-1).x)+'%;top:'+Number(route.at(-1).y)+'%">◆</b>':'')
   $('#routeLabel').textContent=name(val('chapter'))+' · '+(route.at(-1)?.place||'无位置')+' · 边界点 '+polygon.length
  }
  canvas.onclick=e=>{const r=canvas.getBoundingClientRect();polygon.push({x:(e.clientX-r.left)*100/r.width,y:(e.clientY-r.top)*100/r.height});draw()}
  $('#lab_chapter').onchange=$('#lab_actor').onchange=draw
  $('#lab_origin').onchange=()=>$('#lab_marker').value=config.icons?.[number('origin')]||'●'
  draw()
 }
 actions.maps=()=>deskActions.toolsHub('2')
 actions.play=()=>{
  const n=session,cs=chapters();let i=0
  function frame(){if(session!==n||!$('#lab_chapter')||i===cs.length)return;$('#lab_chapter').value=cs[i++].id;$('#lab_chapter').onchange();setTimeout(frame,800)}
  frame()
 }
 actions.move=async()=>{
  const p=book.meta.atlases[mapNo].points[number('origin')]
  if(!p||!val('actor')||!val('chapter'))throw Error('需要地点、人物和章节')
  await save('tracks',[...get('tracks'),{actor:val('actor'),chapter:val('chapter'),map:mapNo,x:p.x,y:p.y,place:p.name}]);actions.map()
 }
 actions.border=async()=>{
  if(!val('force')||polygon.length<3)throw Error('请填写势力名，并在图上标出至少三点')
  await save('borders',[...get('borders'),{map:mapNo,name:val('force'),points:polygon}]);actions.map()
 }
 actions.saveMap=async()=>{
  const k='map'+mapNo,p=book.meta.atlases[mapNo].points,a=p[number('origin')],b=p[number('dest')],scale=number('scale'),speed=number('speed')
  if(!a||!b||scale<=0||speed<=0)throw Error('请选择地点并填写比例与速度')
  const el=$('#routeCanvas'),km=Math.hypot(a.x-b.x,(a.y-b.y)*el.clientHeight/el.clientWidth)*scale/100
  await save(k,{layer:val('layer'),scale,speed,icons:{...lab()[k]?.icons,[number('origin')]:val('marker')}})
  actions.map();$('#labResult').textContent='按平面直线估算 '+km.toFixed(2)+' 公里 · '+(km/speed).toFixed(2)+' 小时'
 }
 const levels=['永久','长期','短期']
 function memories(){
  const n=idx(current.id)
  return get('memory').filter(r=>!r.chapter||idx(r.chapter)>=0&&(n<0||idx(r.chapter)<=n)&&(r.level!=='短期'||n-idx(r.chapter)<=3))
 }
 function memoForm(i){
  const r=get('memory')[i]||{}
  view('memory',card(top(pick('level','记忆层级',levels,r.level),pick('source','从哪一章起生效',[['','全书'],...chapters().map(c=>[c.id,c.title])],r.chapter??current.id))+
   area('memo','记忆内容 · 短期记忆保留本章及之后三章',r.text)+bar(B('saveMemo','保存记忆',i,true),B('recap','从所选章节归纳'))+resultBox)+
   card(area('style','本书文风档案',book.meta.writingStyle||'',5)+bar(B('saveStyle','保存文风'),B('ai','从章节学习文风')))+
   get('memory').map((x,j)=>card('<b>'+esc(x.level+' · '+(x.chapter?name(x.chapter):'全书'))+'</b><p>'+esc(x.text)+'</p>'+
   bar(B('lockMemo',x.locked?'解锁':'锁定',j),x.locked?'':B('editMemo','修改',j),x.locked?'':B('remove','删除','memory:'+j)))).join(''))
 }
 actions.memory=()=>memoForm(-1);actions.editMemo=i=>memoForm(+i)
 actions.lockMemo=async i=>{const rows=structuredClone(get('memory'));rows[i].locked=!rows[i].locked;await save('memory',rows);actions.memory()}
 actions.recap=async()=>{$('#lab_memo').value=await run('总结该章的重要事实、人物成长、状态变化与未决矛盾，不加入猜测。',(data.get(val('source'))||current).text.slice(0,23000))}
 actions.saveMemo=async i=>{
  if(!val('memo'))throw Error('记忆不能为空')
  const rows=get('memory').slice()
  if(rows[i]?.locked)throw Error('请先解锁')
  rows[i<0?rows.length:i]={level:val('level'),chapter:val('source'),text:val('memo')}
  await save('memory',rows);actions.memory()
 }
 actions.saveStyle=async()=>{
  book=await put({...book,meta:{...book.meta,writingStyle:val('style')}})
  if(book.id===current.id)current=book
  toast('已保存本书文风')
 }
 const jobs={
  '文风学习':'分析句长、段落、标点、常用词、心理、对白、笑点与节奏，提炼可执行的作者文风规则。只输出档案。',
  '多方案创作':'同一要求给出三个不同方向的续写。只返回 JSON {"items":[{"title":"方向","text":"多段正文"}]}。',
  '自动修订':'按要求修订，保留剧情与风格，只输出本步完整修订稿。',
  '读者模拟':'按所选读者视角提供章评、引述原句的段评和读者疑问，区分主观感受和事实问题。',
  '剧情沙盘':'推演假设的短长期后果、每个人物反应、势力变化、原大纲影响、失效伏笔和新分支，标明推测。',
  '节奏曲线':'按原文顺序选择关键段落，给出爽点、笑点、冲突、情绪、信息揭露、悬念 0–10 分与平淡区间说明。仅输出 JSON {"items":[{"quote":"原文连续短句","scores":[1,2,3,4,5,6],"note":"节奏评价"}]}。',
  '机械感检查':'检查模板化、过度总结、重复心理、同质对白、解释过度、突兀转折、排比及文风偏离。仅返回 JSON {"items":[{"quote":"本章精确原句","note":"问题","text":"替换句"}]}。',
  '逻辑审计':'逐项检查知情条件、伤势、物品持有消耗、能源、时空可达性和信息来源。只列有具体证据的问题，附相关原文、资料依据、修复建议，区分疑点。',
  '伏笔设计':'从作者的未来揭示反推埋设节点，设计自然、不剧透、可回收的细节。仅返回 JSON {"items":[{"chapter":1,"quote":"建议插入处的原文短句","text":"拟插入正文","note":"回收原因"}]}。'
 }
 const revisionSteps=['生成正文','校正人物性格','检查世界观','检查前后剧情','优化对白','去掉冗余和套话','调整节奏并精修']
 function contextSources(){
  const c=idx(current.id)
  return [
   ...memories().map((r,i)=>({id:'memory:'+i,title:r.level+'记忆 · '+(r.chapter?name(r.chapter):'全书'),text:r.text,hit:true})),
   ...docs().filter(x=>x.id!==current.id&&(x.type!=='章节'||idx(x.id)>=0&&idx(x.id)<c)&&(!x.meta.chapter||idx(x.meta.chapter)<=c)).map(x=>({...x,hit:x.type==='章节'?idx(x.id)>=c-2:['大纲','世界观'].includes(x.type)||names(x).some(t=>current.text.includes(t))}))
  ]
 }
 let sources,results,preview,kind,requestText,original
 const checked=k=>[...document.querySelectorAll('#lab [name="'+k+'"]:checked')].map(x=>x.value)
 const selectMany=(name,items)=>items.map(([v,t,on])=>'<label><input type="checkbox" name="'+name+'" value="'+esc(v)+'" '+(on?'checked':'')+'> '+esc(t)+'</label>').join('')
 function buildContext(){
  const settings=lab().context||{},chosen=checked('context')
  const material=sources.filter(x=>chosen.includes(x.id)).map(x=>'【'+x.title+'】'+x.text).join('\n')
  const chapter=current.text
  return '文风：'+(book.meta.writingStyle||'')+'\n'+material+'\n【当前文稿】'+current.title+'\n'+chapter
 }
 deskActions.labTask=async task=>{
  if(!Object.hasOwn(jobs,task))throw Error('未知创作任务')
  kind=task;requestText=''
  await deskActions.lab('ai')
 }
 actions.ai=()=>{
  sources=contextSources()
  const settings=lab().context||{}
  const check=sources.map(x=>[x.id,x.title+' · '+Math.ceil(x.text.length*1.3)+' tokens',settings.pin?.includes(x.id)||x.hit&&!settings.exclude?.includes(x.id)])
  view('ai',top(pick('task','任务',Object.keys(jobs),kind||'多方案创作'),pick('persona','读者视角',['普通网文读者','老书虫','逻辑党','感情党','科幻爱好者','编辑','新读者']))+
   area('request','要求、假设或未来事件',requestText||'',3)+
   '<details id="revSteps"><summary>自动修订 · 按顺序勾选步骤</summary>'+selectMany('steps',revisionSteps.map((x,i)=>[x,x,i>0]))+fieldOf('custom','追加步骤 · 用分号分隔')+'</details>'+
   '<details open><summary>发送前检查 · '+esc(current.title)+'</summary><p>当前文稿与文风会发送。未来章节已排除，请取消可能剧透的设定。费用为输入估算，不含输出。</p>'+
   top(fieldOf('budget','输入预算 tokens',settings.budget||28000,'number'),fieldOf('rate','每百万输入 tokens 单价（元）',settings.rate||0,'number'))+
   '<div class="coChoices">'+selectMany('context',check)+'</div>'+bar(B('pinContext','固定勾选并记住排除'),B('seeContext','预览原文'))+
   '<pre id="labPreview" hidden></pre></details><p id="budgetNote"></p>'+
   bar(B('generate','开始生成','',true),B('inline','行内续写 · Alt + /'),B('memory','记忆管理'))+resultBox+
   '<h3>独立沙盘</h3>'+get('sand').map((r,i)=>card('<details><summary>'+esc(r.title)+'</summary><p>'+esc(r.text)+'</p></details>'+bar(B('adopt','确认存入大纲',i),B('remove','删除','sand:'+i)))).join(''))
  const update=()=>{
   const count=Math.ceil((buildContext().length+val('request').length)*1.3)
   $('#budgetNote').textContent='约 '+count+' tokens · '+(number('rate')?'¥'+(count*number('rate')/1e6).toFixed(4):'未填写单价')
   $('#revSteps').hidden=val('task')!=='自动修订'
   $('#lab_persona').parentElement.hidden=val('task')!=='读者模拟'
   $('#labPreview').textContent=buildContext()
  }
  $('#lab').oninput=update;update()
 }
 actions.seeContext=()=>$('#labPreview').hidden=!$('#labPreview').hidden
 actions.pinContext=async()=>{
  const pin=checked('context')
  await save('context',{pin,exclude:sources.filter(x=>!pin.includes(x.id)).map(x=>x.id),budget:number('budget'),rate:number('rate')});toast('已记住上下文选择')
 }
 actions.adopt=async i=>{
  const x=get('sand')[i]
  if(confirm('新增独立大纲条目？')){await put(make('大纲',x.title.slice(0,120),x.text));toast('已加入大纲')}
 }
 actions.generate=async()=>{
  kind=val('task');requestText=val('request')
  original=current
  const ctx=buildContext(),task=jobs[kind],host=$('#labResult')
  if(Math.ceil((ctx.length+requestText.length)*1.3)>number('budget')||ctx.length>24000)throw Error('上下文过长，请减少勾选或调整预算（正文和资料总计最多 24000 字符）')
  if(['剧情沙盘','伏笔设计'].includes(kind)&&!requestText)throw Error('请先指定假设或未来事件')
  if(kind==='自动修订'){
   const steps=checked('steps').concat(val('custom').split(/[；;]/).filter(Boolean))
   if(!steps.length||steps.length>10)throw Error('请选择 1–10 个步骤')
   preview=current.text
   for(const [i,s] of steps.entries())preview=await run((i+1)+'/'+steps.length+' '+s+' · '+task,ctx.slice(0,ctx.length-original.text.length)+preview,requestText)
  }else preview=await run(task,ctx,(kind==='读者模拟'?val('persona')+' · ':'')+requestText)
  if(kind==='剧情沙盘')await save('sand',[{title:requestText,text:preview},...get('sand')])
  if(['机械感检查','多方案创作','节奏曲线','伏笔设计'].includes(kind)){
   try{results=parse(preview);if(!Array.isArray(results))throw Error()}catch{host.textContent=preview;return}
   if(kind==='机械感检查'){
    if(original.type!=='章节')throw Error('请打开章节')
    const items=results.filter(x=>x.quote&&x.text&&original.text.includes(x.quote)).map(x=>({...x,label:kind,start:original.text.indexOf(x.quote),end:original.text.indexOf(x.quote)+x.quote.length}))
    return addSuggestions(original,{items})
   }
   if(kind==='多方案创作'){
    host.innerHTML=results.map((x,i)=>card('<h3>'+esc(x.title)+'</h3>'+selectMany('mix',String(x.text).split('\n').filter(Boolean).map(t=>[t,t,false])))).join('')+B('mix','融合所选段落')
    return
   }
   host.innerHTML=(kind==='节奏曲线'?chart(results):'')+results.map((x,i)=>card('<p>'+esc((x.chapter?'第 '+x.chapter+' 章 · ':'')+(x.quote||'')+'\n'+(x.note||'')+'\n'+(x.text||''))+'</p>'+B('jump',kind==='伏笔设计'?'定位并预览插入':'定位原文',i))).join('')||'暂无可用结果'
   return
  }
  output()
 }
 function chart(rows){
  const colors=['#228477','#ce912f','#cd5944','#4781d5','#8663bd','#419aa6']
  return '<svg viewBox="0 0 600 170" width="100%">'+colors.map((color,k)=>'<polyline fill="none" stroke="'+color+'" stroke-width="2.5" points="'+rows.map((r,i)=>(10+i*580/Math.max(1,rows.length-1))+','+(160-15*Math.max(0,Math.min(10,+r.scores?.[k]||0)))).join(' ')+'"/>').join('')+rows.map((x,i)=>'<circle data-lab="jump" data-value="'+i+'" cx="'+(10+i*580/Math.max(1,rows.length-1))+'" cy="'+(160-15*Math.max(0,Math.min(10,+x.scores?.[0]||0)))+'" r="6" fill="#228477"/>').join('')+'</svg>'+['爽点','笑点','冲突','情绪','揭露','悬念'].map((t,i)=>'<span style="color:'+colors[i]+'">'+t+'　</span>').join('')
 }
 function output(){
  $('#labResult').innerHTML=area('output','结果 · 可编辑',preview,10)+bar(B('storeResult','存为笔记'),kind==='文风学习'?B('profile','设为本书文风'):['自动修订','多方案创作'].includes(kind)?B('queue','提交审批'):'')
 }
 actions.profile=async()=>{book=await put({...book,meta:{...book.meta,writingStyle:val('output')}});if(current.id===book.id)current=book;toast('已应用文风')}
 actions.storeResult=async()=>{await put(make('笔记',kind+' · '+current.title.slice(0,120),val('output')));toast('已存入资料库')}
 actions.mix=async()=>{
  const parts=checked('mix').join('\n')
  if(!parts)throw Error('请勾选想保留的段落')
  preview=await run('融合所选段落为连贯的续写，只输出新增正文。',original.text.slice(-3000)+'\n【所选】'+parts,requestText);output()
 }
 actions.jump=async i=>{
  const x=results[i],doc=kind==='伏笔设计'?chapters()[+x.chapter-1]:[original,...sources.filter(r=>data.has(r.id))].find(d=>x.quote&&d.text.includes(x.quote))
  if(!doc)throw Error('没有匹配的原文或目标章节')
  const pos=x.quote?doc.text.indexOf(x.quote):-1
  if(doc.id!==current.id)await switchDoc(doc.id)
  if(kind==='伏笔设计'){
   const at=pos<0?doc.text.length:pos+x.quote.length
   if(!confirm('插入'+doc.title+(pos<0?'末尾':'引文后')+'？\n'+x.text))return
   dialog.close();aiInsertion(()=>insertProse('\n'+x.text,at,at));return
  }
  dialog.close();body.focus();body.setSelectionRange(pos,pos+x.quote.length);body.scrollTop=body.scrollHeight*pos/Math.max(1,doc.text.length)
 }
 let ghostText='',ghostAt,ghostRev=0
 const ghost=document.createElement('div');ghost.id='inlineDraft';sheet.append(ghost)
 function clearGhost(){ghostText='';ghost.replaceChildren();ghostRev++}
 function present(){
  ghost.innerHTML='<span>'+esc(ghostText)+'</span>'+bar(B('sentence','逐句'),B('accept','接受 Tab'),B('inline','刷新'),B('dismiss','放弃 Esc'))
  ghost.style.top=Math.min(sheet.clientHeight-ghost.offsetHeight,Math.max(0,ghostAt.y))+'px'
 }
 actions.inline=async()=>{
  if(current.type!=='章节'||!writable())throw Error('请在可编辑章节使用')
  dialog.close();dismissKit();clearGhost();body.focus()
  const token=ghostRev,at=body.selectionStart,text=body.value,id=current.id
  const probe=mirror.cloneNode(false);probe.removeAttribute('id')
  const css=getComputedStyle(body)
  for(const k of ['font','lineHeight','padding','whiteSpace','wordBreak','overflowWrap','letterSpacing'])probe.style[k]=css[k]
  Object.assign(probe.style,{position:'absolute',width:body.clientWidth+'px',visibility:'hidden'})
  const cursor=document.createElement('span');cursor.textContent='|';probe.append(text.slice(0,at),cursor);sheet.append(probe)
  ghostAt={at,id,y:cursor.offsetTop+parseFloat(css.lineHeight)-body.scrollTop};probe.remove()
  ghost.textContent='正在续写…'
  try{
   const j=await api('ai','POST',{action:'创作中心',id,instruction:'衔接光标前后，续写 1–3 句。只输出新增正文。',selection:memories().map(x=>x.text).join('\n').slice(0,4000)+'\n'+(book.meta.writingStyle||'').slice(0,2000)+'\n'+text.slice(Math.max(0,at-3000),at)+'【光标】'+text.slice(at,at+500)})
   if(token!==ghostRev||current.id!==id||text!==body.value||at!==body.selectionStart){if(token===ghostRev)clearGhost();return}
   ghostText=j.output;present()
  }catch(e){if(token===ghostRev)clearGhost();throw e}
 }
 function accept(one){
  if(!ghostText||current.id!==ghostAt.id||body.selectionStart!==ghostAt.at)return clearGhost()
  const part=one?ghostText.match(/^[\s\S]*?[。！？…\n]/)?.[0]||ghostText:ghostText,rest=ghostText.slice(part.length)
  clearGhost();aiInsertion(()=>replaceText(part));if(rest){ghostAt.at=body.selectionStart;ghostText=rest;present()}
 }
 actions.sentence=()=>accept(true);actions.accept=()=>accept(false);actions.dismiss=clearGhost
 ghost.onpointerdown=e=>e.preventDefault()
 ghost.onclick=e=>{const op=e.target.closest('button')?.dataset.lab;if(op)Promise.resolve(actions[op]()).catch(error)}
 body.addEventListener('input',clearGhost);body.addEventListener('blur',clearGhost);body.addEventListener('pointerdown',clearGhost)
 body.addEventListener('keydown',e=>{
  if(e.isComposing)return
  if(e.altKey&&e.code==='Slash'){e.preventDefault();actions.inline().catch(error)}
  else if(ghostText&&['Tab','Escape'].includes(e.key)){e.preventDefault();e.stopPropagation();if(e.key==='Tab')accept(e.shiftKey);else clearGhost()}
  else clearGhost()
 })
 const platformNames=()=>[...new Set(['起点','番茄','七猫','晋江',...get('posts').map(x=>x.platform)])]
 actions.release=()=>{
  const plan=lab().schedule||{}
  view('release',card(top(pick('platform','平台',[...platformNames(),'其他'],plan.platform),fieldOf('customSite','自定义平台'))+
   top(chaptersPick(),pick('state','发布状态',['存稿','待审核','已发布','退回修改']))+
   fieldOf('date','发布时间','','datetime-local')+area('edition','平台专用版本','',6)+
   bar(B('publish','记录版本','',true),B('copy','复制排版后正文')))+
   card(top(fieldOf('daily','每日更新章数',plan.daily||1,'number'),fieldOf('extra','爆更额外章数',plan.extra||0,'number'))+
    fieldOf('warn','预警天数',plan.warn??3,'number')+B('schedule','保存更新计划')+'<div id="stock"></div>')+'<div id="posts"></div>')
  const refresh=()=>{
   const platform=val('customSite')||val('platform'),rows=get('posts').filter(x=>x.platform===platform)
   const ch=val('chapter'),x=rows.find(x=>x.chapter===ch)
   $('#lab_edition').value=x?.text??data.get(ch)?.text??''
   $('#lab_date').value=x?.date||'';$('#lab_state').value=x?.state||'存稿'
   const stock=chapters().filter(x=>x.text.trim()&&!(rows.find(r=>r.chapter===x.id&&['已发布','待审核'].includes(r.state))))
   const days=Math.max(0,Math.floor((stock.length-number('extra'))/Math.max(1,number('daily'))))
   $('#stock').textContent=stock.length+' 章 · '+stock.reduce((n,c)=>n+count(c.text),0)+' 字 · 可更新 '+days+' 天 · 预计 '+new Date(Date.now()+days*86400000).toLocaleDateString()+' 断更'+(days<=number('warn')?' · 存稿不足':'')
   $('#posts').innerHTML=rows.map(r=>card(esc(name(r.chapter)+' · '+r.state+' · '+r.date)+'<details><summary>查看版本</summary><p>'+esc(r.text)+'</p></details>')).join('')
  }
  for(const k of ['platform','customSite','chapter','daily','extra','warn'])$('#lab_'+k).onchange=refresh
  refresh()
 }
 actions.copy=async()=>{await navigator.clipboard.writeText(val('edition').split('\n').filter(x=>x.trim()).map(x=>'　　'+x.trim()).join('\n'));toast('已复制')}
 actions.publish=async()=>{
  const platform=val('customSite')||val('platform'),chapter=val('chapter')
  if(!chapter||!val('edition')||platform==='其他')throw Error('请选择平台、章节并填写正文')
  await save('posts',[{platform,chapter,date:val('date')||new Date().toLocaleString(),state:val('state'),text:val('edition')},...get('posts')])
  actions.release()
 }
 actions.schedule=async()=>{
  await save('schedule',{platform:val('customSite')||val('platform'),daily:number('daily'),extra:number('extra'),warn:number('warn')});toast('更新计划已保存')
 }
 const audit=(action,extra={})=>api('audit','POST',{book:book.id,action,...extra})
 actions.queue=async()=>{
  const text=kind==='多方案创作'?original.text+'\n'+val('output'):val('output')
  await audit('suggest',{id:original.id,rev:original.rev,label:kind,text});await actions.history()
 }
 actions.history=async(before='')=>{
  const {rows,log,enabled}=await audit('log',{before})
  const suggestions=chapters().flatMap(x=>(x.meta.marks||[]).map((m,i)=>({...m,id:x.id,index:i})).filter(m=>m.ai&&!m.done))
  view('history',card('<h3>操作审批</h3><p>启用后，外部 API 写入文稿会进入待审批队列，其他批量写入接口将暂停。站内一键成书和作者手动编辑不经过此开关。</p>'+
   B('moderate',enabled?'关闭外部写入审批':'启用外部写入审批',enabled?'0':'1')+
   bar(...['待审批','已通过','已拒绝'].map(t=>t+' '+rows.filter(r=>r.status===t).length))+
   '<div class="labList">'+rows.map(r=>bar(r.status==='待审批'?'<input type="checkbox" name="pending" value="'+r.id+'">':'',esc(r.status+' · '+r.source+' · '+(r.deleted?'删除':r.rev?'修改':'新增')+' '+r.title),B('compare','对比','id:'+r.id))).join('')+'</div>'+
   bar(B('allChecks','全选'),B('approve','通过所选'),B('reject','拒绝所选')))+
   '<details><summary>尚未处理的 AI 批注 · '+suggestions.length+'</summary>'+suggestions.map(m=>B('showMark',name(m.id)+' · '+m.quote.slice(0,60),m.id+':'+m.index)).join('')+'</details>'+
   '<h3>操作日志</h3>'+log.map(r=>bar('<small>'+esc(new Date(r.stamp).toLocaleString()+' · '+r.source)+'</small><b>'+esc(r.title)+'</b>',B('compare','对比','seq:'+r.seq),B('revert','撤销',r.seq))).join('')+
   (log.length===50?B('history','更早记录',log.at(-1).seq):''))
 }
 actions.showMark=async s=>{const [id,i]=s.split(':');await switchDoc(id);showComments(+i)}
 actions.moderate=async v=>{await audit('toggle',{enabled:v==='1'});actions.history()}
 actions.allChecks=()=>document.querySelectorAll('#lab [name=pending]').forEach(c=>c.checked=true)
 async function decide(action){
  const ids=checked('pending').map(Number)
  if(!ids.length)throw Error('请先选择提案')
  if(!confirm('确认'+(action==='accept'?'应用':'拒绝')+' '+ids.length+' 项提案？'))return
  await audit(action,{ids});await refreshAll();await actions.history()
 }
 actions.approve=()=>decide('accept');actions.reject=()=>decide('reject')
 actions.compare=async s=>{
  const [k,id]=s.split(':'),r=await audit('diff',{[k]:+id})
  const show=x=>x?[x.deleted?'已删除':'',x.title,x.text,JSON.stringify(x.meta,null,2)].join('\n'):''
  const a=show(r.before),b=show(r.after),parts=Diff.diffChars(a,b,{timeout:200,maxEditLength:2000})||[{removed:true,value:a},{added:true,value:b}]
  view('history',B('history','返回列表')+'<div class="coChanges">'+parts.map(x=>x.added?'<ins>'+esc(x.value)+'</ins>':x.removed?'<del>'+esc(x.value)+'</del>':esc(x.value)).join('')+'</div>')
 }
 actions.revert=async seq=>{
  if(!confirm('恢复到这次操作之前的版本？如有后续修改将停止。'))return
  await audit('undo',{seq:+seq});await refreshAll();await actions.history()
 }
 const destinations=[['dav','WebDAV'],['r2','Cloudflare R2'],['onedrive','OneDrive']]
 let remote
 actions.backup=async()=>{
  const cache=await localBox(cacheId)
  const cfg=await archive('remoteList').catch(()=>null)
  view('backup',card('<h3>离线工作区</h3><p>本机缓存 '+(cache?.info?.items?.length||0)+' 条 · '+pendingDocs.size+' 条待上传。离线可编辑、新建与删除，重连自动同步。冲突时保留副本。</p>'+
   bar(B('cache','下载工作区到本机'),B('sync','立即同步'))+
   '<details><summary>待同步记录</summary>'+[...pendingDocs.values()].map(x=>'<p>'+esc((x.deleted?'删除':x.rev?'修改':'新增')+' · '+x.title)+'</p>').join('')+'</details>')+
   (cfg?card('<h3>第三方云备份</h3><p>开启加密后，新备份上传前由本站密钥加密。请另行备份服务器 models.key；解密下载的文件是明文。自动清理仅处理已登记且超出保留数量的备份。</p>'+
    '<label><input type="checkbox" id="lab_sealed" '+(cfg.sealed?'checked':'')+'> 上传前加密</label>'+
    pick('keep','每渠道保留份数',[[0,'不自动清理'],[7,'7 份'],[30,'30 份'],[90,'90 份']],cfg.keep)+
    bar(B('policy','保存策略'),B('cloud','配置渠道'),B('pushBackup','立即备份')))+
    '<p>历史记录从本版本上传起登记，旧备份可按日期查找。</p>'+
    top(pick('channel','渠道',destinations),fieldOf('day','日期','','date'))+B('fetchBackup','下载并校验')+
    cfg.files.map(x=>bar(esc(x.kind+' · '+x.day+' · '+(x.verified?'已校验':'待校验')),B('fetchBackup','查看',x.kind+':'+x.day))).join(''): '云端恢复需要联网和设备权限')+resultBox)
 }
 actions.cache=async()=>{
  if(!offline&&!pendingDocs.size)await syncFlow()
  await cacheDocs()
  const check=await localBox(cacheId)
  if(check?.info?.items?.length!==data.size)throw Error('本地缓存未完整写入')
  await navigator.storage?.persist?.().catch(()=>{})
  toast('已保存到本机')
 }
 actions.sync=async()=>{await drainQueue();await syncFlow();actions.backup()}
 actions.policy=async()=>{
  if(number('keep')&&!confirm('启用自动清理？上传校验成功后将永久删除保留数量以外的历史云备份。'))return
  await archive('remoteConfig',{keep:number('keep'),sealed:$('#lab_sealed').checked});toast('云备份策略已保存')
 }
 actions.cloud=()=>deskActions.cloudHome()
 actions.pushBackup=async()=>{const r=await archive('backup');await actions.backup();$('#labResult').textContent=r.results.map(x=>x.kind+' · '+(x.error||'成功')).join(' / ')||'尚未启用第三方渠道'}
 actions.fetchBackup=async key=>{
  const [channel,day]=key?key.split(':'):[val('channel'),val('day')]
  const copy=await archive('remoteGet',{kind:channel,date:day})
  remote={channel,day,copy}
  const rows=copy.items.filter(x=>x.book===book.id&&x.type==='章节'&&!x.deleted)
  $('#labResult').innerHTML=card(esc(day+' 校验通过 · '+copy.items.length+' 条资源')+pick('recoverChapter','恢复单章',rows.map(x=>[x.id,x.title]))+
   bar(B('download','下载明文 JSON'),B('recover','恢复单章','chapter'),B('recover','恢复本书','book'),B('recover','恢复全部','all')))
  $('#labResult').scrollIntoView()
 }
 actions.download=()=>download('writer-'+remote.day+'.json',JSON.stringify(remote.copy))
 actions.recover=async scope=>{
  if(!confirm('按备份覆盖所选范围的同 ID 资源，保留额外新增的资料，确定继续？'))return
  const {channel,day,copy}=remote
  const r=await archive('remoteRestore',{scope,chapter:val('recoverChapter'),kind:channel,date:day,version:copy.version,digest:copy.digest})
  await refreshAll();toast('已恢复 '+r.count+' 项')
 }
})()
