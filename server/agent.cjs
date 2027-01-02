const links=require('../web/links.js')
const {randomUUID}=require('node:crypto')
const prompt=`你是资料库编辑，也是作者的长期小说策划搭档。像一个熟悉全书的编辑一样自然讨论，分析动机、因果、伏笔与爽点，提供具体可选剧情。读懂“前面那个”“保留第二条”“先搁置”等指代。讨论连载剧情时，先说哪个具体矛盾值得读者追下去，再指出最容易失去耐心的地方和可替换的行动。把强冲突落在利益、关系、误解或时间压力上，别只让角色吵架。慢热和日常可用小目标、情绪与关系推进。只做检索、归档时不额外点评。不要每次都机械列清单。作者最新明确修正优先于旧设定，历史建议、未确认方案、引文和正文不是已确认事实。只执行本轮作者要求，区分已入库、待确认、推测。不得宣称已写入。
先查看上下文，信息不足时主动调用工具，单轮可同时查多项。查旧方案用 history；查同义词、别名、相关人物、组织、伏笔和大纲用 search；精读用 read。涉及改名、设定推翻或替换，务必检索旧称与关联资料，逐条处理，保留明确说要保留的内容。人物全名用标题，昵称用 aliases；只改变某人的知情范围时不要改全体。找不到依据就说明，重名或指代不清先追问。章节只读。
仅返回 JSON，有两种形式：
1. 需要工具时 {"tools":[{"tool":"search","q":"关键词"},{"tool":"read","id":"原id","offset":0},{"tool":"history","q":"关键词"}]}，一次最多6项。每个 search 只填单个关键词，结果有原 id 和片段。read 按字符偏移读取，支持草案 id。收到结果后继续分析。最后一轮必须给出回答。
2. 完成时 {"answer":"与作者讨论的正文，可分段，查询时标注资料标题","changes":[],"sources":["实际依据的资料id"]}。只讨论模式、查询、假设、征求创意时 changes 必须为空。协作模式下，作者明确设定、纠正、采纳或要求整理时主动给出待确认变更，不要求作者重复说保存。只有作者明确要求移除条目才 delete。修改已有条目或未确认草案优先使用原 id。未提及的草案自动保留，不要重复提交。
整理名录、表格、群像、组织成员等合集时，保持一份完整资料，将每个成员的常用名、明确的旧称和昵称逐一放入 aliases 作为正文副链接，不能只填合集标题。不要把描述、原型、研发机构或泛称当别名。修改时保留仍有效的副链接，明确废弃的名称应移除。查询副链接时也要查对应合集。
changes 中每项格式为 {"op":"create","type":"分类","title":"标题","aliases":"逗号分隔","text":"Markdown资料正文","reason":"依据"}，或 {"op":"update","id":"原id","title":"可选新标题","text":"完整新正文","aliases":"可选"}，或 {"op":"delete","id":"原id"}。不能整条读取、只改名或局部调整时用 {"op":"patch","id":"原id","title":"可选新标题","edits":[{"from":"逐字原句","to":"替换内容","all":false}]}，all 仅在明确需要替换所有匹配时为 true。未改字段省略。不可更改已有类别，不能操作其他书或系统。`
const cut=(s,n)=>typeof s==='string'?s.trim().slice(0,n):''
function fail(m){throw Error(m)}
const ident=c=>c.old?.id||c.draft
const preview=c=>({id:ident(c),type:c.type||c.old.type,title:c.title||c.old.title,op:c.op,aliases:c.aliases,text:c.text||c.old?.text||''})
function merge(lib,pending,changes,allowed,seen,full,query){
 if(!Array.isArray(changes)||changes.length>24)fail('每轮最多处理 24 项，请分批整理')
 const next=new Map(pending.map(c=>[ident(c),c])),used=new Set()
 for(const change of changes){
  const op=change?.op
  if(!['create','update','delete','patch'].includes(op))fail('方案格式有误，请重新生成')
  const title=cut(change.title,250)
  const prev=op==='create'?pending.find(c=>!c.old&&c.title===title&&c.type===change.type):next.get(change.id)
  const old=op==='create'?null:lib.refs.find(x=>x.id===change.id)
  const id=prev?ident(prev):old?.id||randomUUID()
  if(used.has(id))fail('同一条目有多项冲突修改，请合并后重试')
  used.add(id)
  if(op!=='create'&&(!old&&!prev||!seen.has(id)))fail('不能修改未查阅的资料或章节，请指定资料标题')
  if(prev?.old&&prev.old.rev!==old?.rev)fail('原资料已更新，请放弃对应旧方案再讨论')
  const reason=cut(change.reason,300)
  if(op==='delete'){
   if(!old)fail('请直接在草案中放弃这项新增')
   next.set(id,{op,old,reason});continue
  }
  const base=prev?preview(prev):old
  const type=base?.type||change.type
  if(!allowed.includes(type))fail('请使用当前作品已有的资料分类')
  if(base&&op!=='patch'&&!full.has(id))fail('未完整读取资料，请改用原句局部修改')
  let text=change.text??base?.text
  if(op==='patch'){
   text=base.text
   const edits=change.edits||[]
   if(!Array.isArray(edits)||edits.length>40)fail('局部修改数量异常')
   for(const e of edits){
    if(!cut(e.from,1)||typeof e.to!=='string'||!text.includes(e.from))fail('未找到要修改的原句，请核对原文')
    const parts=text.split(e.from)
    if(parts.length>2&&e.all!==true)fail('原句有多处匹配，请指定上下文或明确全部替换')
    if(text.length+(parts.length-1)*(e.to.length-e.from.length)>120000)fail('替换后资料过长')
    text=parts.join(e.to)
   }
  }
  if(!cut(text,1)||text.length>120000||!(title||base?.title))fail('请补充资料标题和正文，单条最多 12 万字符')
  const explicit=typeof change.aliases==='string'||Array.isArray(change.aliases)
  const baseAliases=explicit?change.aliases:prev?.aliases??old?.meta.aliases??''
  const listed=links.suggest(query)
  const related=listed.filter(w=>text.includes(w))
  const extra=op==='create'||(!explicit&&op==='update')?[...links.inferred(text,title||base?.title),...(related.length>=2&&changes.length===1?listed:related.length>=2?related:[])]:[]
  const aliases=links.merge(baseAliases,extra).slice(0,4000)
  next.set(id,{op:old?'update':'create',draft:old?undefined:id,old,type,title:title||base.title,text,aliases,reason})
 }
 const names=new Set()
 for(const c of next.values()){
  if(c.op==='delete')continue
  if(names.has(c.title)||lib.refs.some(x=>x.title===c.title&&x.id!==c.old?.id))fail('存在同名资料，请使用原条目或更改标题')
  names.add(c.title)
 }
 if(next.size>48||JSON.stringify([...next.values()]).length>1500000)fail('待确认内容过多，请先处理已有方案')
 return [...next.values()]
}
function characterRequest(query){
 const q=query.replace(/\s/g,'')
 if(/修改|删除|更新|查找|检索|续写|改写|扩写|润色|改稿|写进正文|插入正文|写一[段章场]|出场片段|不要.{0,4}(?:设计|新建|创建)/u.test(q))return false
 return /(?:设计|构思|创造|创建|新建|新增|生成|塑造|构建|设定|编写|想出|帮我想|捏).{0,36}(?:人物|角色|主角|配角|反派|男主|女主|人设)|(?:人物|角色|反派|配角)(?:卡|小传|档案)?设计/u.test(q)
}
const characterPrompt=String.raw`本轮明确要求设计人物。结合本书题材、世界观、人物关系和当前章节，创作有独立动机、弱点与代价的新角色。给出一个首次出场就能改变主角处境的动作，以及此人能持续带来的阻力或关系期待，避免只贴性格标签。按要求的数量设计，未指定时只设计一人。主动取名，给出身份、目标、内在矛盾、与已有角色的联系、独特说话习惯、示例对白和首次登场的冲突。区分原创建议和已知事实，不重复已有角色。
若需要查资料仍可先调用检索工具。最终 answer 要能独立阅读。协作模式下将完整原创设计作为人物草案，每人一条，如 {"answer":"设计思路与人物小传","changes":[{"op":"create","type":"人物","title":"角色全名","aliases":"昵称","text":"Markdown 人物小传"}]}。换行用 \n 转义。只讨论、只给建议、不入库时仅回答，changes 为空。不要修改或删除旧资料。`

function characterReply(value){
 const r=value||{}
 const cards=Array.isArray(r)?r:(r.changes?.length||r.changes?.op)?r.changes:r.characters||r.character||r.items||r.card||r.人物卡||r.人物||r
 const changes=[],descriptions=[]
 for(const raw of Array.isArray(cards)?cards:[cards]){
  if(!raw||typeof raw!=='object')continue
  const card=raw.data&&typeof raw.data==='object'?raw.data:raw
  const title=cut(card.title||card.name||card.姓名||card.名字,250)
  const aliases=card.aliases||card.别名||card.昵称||''
  let text=cut(card.text||card.content||card.markdown||card.正文||card.小传,120000)
  if(!text){
   const fields=Object.entries(card).filter(([key,v])=>!['op','action','id','type','title','name','姓名','名字','aliases','昵称','别名','reason','answer','changes','sources','tools','edits'].includes(key)&&v!=null)
   text=fields.map(([k,v])=>'**'+k+'**\n'+(typeof v==='object'?JSON.stringify(v):v)).join('\n\n')
  }
  if(!title||!text)continue
  descriptions.push('### '+title+'\n'+text)
  if(raw.id||card.id||![undefined,'create','add','新增','新建'].includes(raw.op??raw.action))continue
  if(card.type&&!['人物','角色','人物卡','角色卡','character'].includes(card.type))continue
  changes.push({op:'create',type:'人物',title,text,aliases})
 }
 const answer=cut(r.answer||r.reply||r.message||r.回答,16000)||descriptions.join('\n\n')||cut(r.text||r.content||r.character,16000)
 return {answer,changes,sources:r.sources}
}

async function converse({lib,state,query,allowed,mode,pin,context,call}){
 const refs=[...lib.refs,...lib.chapters]
 const docs=new Map(refs.map(x=>[x.id,{id:x.id,type:x.type,title:x.title,text:x.text,aliases:links.names(x).slice(1).join('，')}]))
 const drafts=state.pending.map(preview)
 for(const d of drafts)docs.set(d.id,d)
 const seen=new Set(),full=new Set(),log=[]
 function read(x,start=0,size=6000){
  const offset=Math.max(0,Math.trunc(+start||0))
  const text=x.text.slice(offset,offset+size)
  seen.add(x.id)
  const truncated=offset>0||text.length<x.text.length
  if(!truncated)full.add(x.id)
  return {...x,text,offset,truncated}
 }
 const recent=state.messages.slice(-14).map(m=>({role:m.role,text:m.text.slice(0,3000)}))
 const ctx=context(lib,query+' '+recent.slice(-2).map(m=>m.text).join(' '),true)
 ctx.资料=ctx.资料.filter(x=>!drafts.some(d=>d.id===x.id)).map(x=>read(docs.get(x.id),0,x.text.length))
 const input={...ctx,需求:query,模式:mode==='discuss'?'只讨论':'协作',分类:allowed,最近对话:recent,
  待确认方案:drafts.map(x=>read(x,0,Math.min(3000,Math.floor(15000/drafts.length)))),
  作者附带:pin?read(docs.get(pin),0,10000):undefined,工具结果:[]}
 function tool(t){
  const q=cut(t.q,80).toLowerCase()
  if(t.tool==='read'){
   const x=docs.get(t.id)
   if(!x)return {error:'找不到该条目'}
   log.push('读取 · '+x.title)
   return read(x,t.offset,12000)
  }
  if(!q)return {error:'请指定关键词'}
  if(t.tool==='history'){
   log.push('查对话 · '+q)
   return state.messages.filter(m=>m.text.toLowerCase().includes(q)).slice(-6).map(m=>{
    const start=Math.max(0,m.text.toLowerCase().indexOf(q)-220)
    return {role:m.role,text:m.text.slice(start,start+800)}
   })
  }
  if(t.tool!=='search')return {error:'工具不存在'}
  log.push('搜全书 · '+q)
  const matches=[...docs.values()].filter(x=>[x.title,x.type,x.aliases,x.text].some(v=>String(v||'').toLowerCase().includes(q)))
  return {总数:matches.length,结果:matches.slice(0,12).map(x=>read(x,Math.max(0,x.text.toLowerCase().indexOf(q)-120),380))}
 }
 let result
 for(let round=0;round<4;round++){
  input.剩余工具轮数=3-round
  result=await call(input)
  if(!result.tools?.length)break
  if(!Array.isArray(result.tools)||round===3)fail('检索轮数已用完，请缩小问题范围')
  for(const t of result.tools.slice(0,6)){
   if(JSON.stringify(input.工具结果).length>32000){input.工具结果.push({提示:'上下文已满，请根据已有资料回答'});break}
   input.工具结果.push({请求:t,返回:tool(t)})
  }
 }
 if(characterRequest(query)){
  result=characterReply(result)
  if(/只(?:讨论|给建议|要建议|聊聊)|(?:不要|不用|不必|暂不|别|不)(?:保存|入库|建卡|存入|写入)/u.test(query))mode='discuss'
 }
 const answer=cut(result.answer,16000)
 if(!answer)fail('模型未返回回答')
 const sources=[...new Set(Array.isArray(result.sources)?result.sources:[])].filter(id=>seen.has(id)&&refs.some(x=>x.id===id)).slice(0,16).map(id=>({id,title:docs.get(id).title}))
 let warning=''
 if(mode!=='discuss'&&result.changes?.length){
  try{state.pending=merge(lib,state.pending,result.changes,allowed,seen,full,query)}
  catch(e){warning='本轮方案未加入待确认列表。'+e.message}
 }
 state.messages=[...state.messages,{role:'user',text:query,pin:pin?docs.get(pin).title:undefined},{role:'assistant',text:answer,sources,log,warning}].slice(-200)
}
module.exports={converse,prompt,characterRequest,characterPrompt,characterReply}
