const sublinks=(()=>{
 const split=value=>[...new Set(String(value||'').split(/[,，、;；|\r\n]+/).map(v=>v.trim()).filter(Boolean))]
 const cache=new WeakMap()
 const names=x=>{
  if(!cache.has(x))cache.set(x,split(merge(x.meta.aliases,x.meta.manualLinks?[]:inferred(x.text,x.title))))
  return [x.title,...cache.get(x)]
 }
 const merge=(...items)=>split(items.filter(Boolean).join('，')).join('，')
 function suggest(text,title=''){
  const candidates=new Set()
  const add=s=>{
   const word=s?.trim().replace(/^[「“【《]|[」”】》]$/g,'')
   if(word&&word!==title&&word.length<=32&&!/^[\d一二三四五六七八九十]+$|[。！？：:，、,；;|<>]/.test(word)&&!['名称','姓名','序号','编号','代号','备注','人物','身份','能力','背景','简介','名字','别名','设定'].includes(word))candidates.add(word)
  }
  let col=-1,code=false
  for(let row of text.split(/\r?\n/)){
   if(/^\s*(?:```|~~~)/.test(row)){code=!code;continue}
   row=row.trim().replace(/\\\./g,'.').replace(/\\$/,'').replace(/\*\*|__|`/g,'')
   if(code)continue
   if(row.includes('|')){
    const cells=row.replace(/^\||\|$/g,'').split('|').map(s=>s.trim())
    const k=cells.findIndex(s=>/^(?:姓名|代号|名称|人名|称号|角色|名字|成员|执政官|智械名|组织名)$/.test(s))
    if(k>=0){col=k;continue}
    if(cells.every(s=>/^:?-+:?$/.test(s)))continue
    if(col<0&&!row.startsWith('|'))continue
    row=cells[col>=0?col:/^\d+$/.test(cells[0])?1:0]||''
    add(row.split(/[（(]/)[0])
   }else{
    col=-1
    const m=row.match(/^(?:#{1,6}\s*)?(?:\d{1,3}\s*[.、)）．:：]|[-*+]\s+|#{2,6}\s+)\s*([^（(:：|，,。—]{1,32})(?=[（(:：|，,。—]|$)/)
    if(m)add(m[1].split(/\s+[-–]\s+/)[0])
   }
   for(const m of row.matchAll(/(?:后来的|又名|别名[为：:]?|昵称[为：:]?|也称|即为|原名)[“「]?([\p{Script=Han}A-Za-z0-9·]{2,14})(?=[”」），。；、,;) ]|$)/gu))add(m[1])
  }
  return [...candidates].slice(0,120)
 }
 const inferred=(text,title)=>/(名录|名单|图鉴|一览|成员表|角色表|人物表|清单|汇总|花名册|大全|执政官|执行官)/.test(title)||/\|\s*(?:名称|代号|姓名|成员|执政官)\s*\|/.test(text)?suggest(text,title):[]
 return {split,merge,suggest,inferred,names}
})()
if(typeof module!=='undefined')module.exports=sublinks
