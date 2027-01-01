const specialLibrary=(book,docs)=>{
 const byId=new Map(docs.map(x=>[x.id,x.title])),label=id=>byId.get(id)||''
 const rows=(Array.isArray(book.meta.plot)?book.meta.plot:[]).map((r,i)=>{
  const type=['时间线','人物关系','伏笔','人物状态'][r.kind]
  const title=[label(r.person),r.kind===1?(r.both?'↔':'→')+label(r.other):'',r.title].filter(Boolean).join(' · ')
  const text=[label(r.chapter),r.stage,r.line,r.date,r.faction,r.secret?'隐藏关系':'',r.status,r.end?'预计回收 '+label(r.end):'',label(r.link),r.text,r.quote].filter(Boolean).join('\n')
  return {key:'plot:'+r.id,type,title,text,rev:book.rev,kind:r.kind,id:r.id}
 })
 const maps=(Array.isArray(book.meta.atlases)?book.meta.atlases:[]).map((m,i)=>({
  key:'map:'+i,type:'地图',title:m.name,rev:book.rev,kind:4,id:i,
  text:m.points.map(p=>[p.name,'坐标 '+Math.round(p.x)+'%, '+Math.round(p.y)+'%',p.route?'路线 '+p.route:'',...(p.links||[]).map(label)].filter(Boolean).join(' · ')).join('\n')||'未标记地点'
 }))
 return [...rows,...maps]
}
if(typeof module!=='undefined')module.exports=specialLibrary
