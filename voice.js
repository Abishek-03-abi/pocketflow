// Pocketflow voice/text commands (v75).
// Speech uses the browser's built-in SpeechRecognition when available.
// A bundled TinyASR-style model was deliberately not shipped: model weights
// are heavy for a phone web app and there is no guaranteed stable CDN for
// them, so text commands are the always-available fallback. Command parsing
// and totals below are pure/local and unit-tested.
const VOICE_CATEGORY_ALIASES={
 housing:['housing','rent','home rent'],
 groceries:['groceries','grocery','supermarket'],
 dining:['dining','food','restaurant','restaurants','eating out','meals','tiffin'],
 shopping:['shopping','shop'],
 transport:['transport','fuel','petrol'],
 bills:['bills','bill','utilities','utility','recharge'],
 entertainment:['entertainment','movies','movie','cinema'],
 health:['health','medical','pharmacy','hospital'],
 gaming:['gaming','games','game'],
 education:['education','tuition','school','college'],
 'hotel & stays':['hotel & stays','hotel and stays','hotels','hotel','stays','stay','lodging','rooms','room'],
 travel:['travel','trip','trips','cab','cabs','taxi','flight','flights','train','bus'],
 people:['people','person','persons','friends'],
 other:['other','others','miscellaneous','misc']
}
function voiceClean(text){
 return String(text||'').toLowerCase().replace(/[?!.]+$/,'').replace(/\s+/g,' ').trim()
}
function voiceCategoryAt(text,categories){
 // Longest alias first so "hotel & stays" beats "hotel"/"stays".
 const entries=[]
 for(const cat of categories||[]){
  const aliases=VOICE_CATEGORY_ALIASES[cat.toLowerCase()]||[cat.toLowerCase()]
  for(const alias of aliases)entries.push([alias,cat])
 }
 entries.sort((a,b)=>b[0].length-a[0].length)
 const found=[]
 for(const [alias,cat] of entries){
  const re=new RegExp('(^|[^a-z&])'+alias.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?=$|[^a-z&])')
  const m=text.match(re)
  if(m&&!found.some(f=>f.category===cat))found.push({category:cat,index:m.index+m[1].length,alias})
 }
 return found.sort((a,b)=>a.index-b.index)
}
function parseVoiceCommand(raw,categories){
 const text=voiceClean(raw)
 if(!text)return {type:'empty'}
 const cats=voiceCategoryAt(text,categories)
 // Corrections first: "X is Dining", "move X to Dining",
 // "X should be/go to Dining", "change X category to Dining",
 // Tanglish: "X dining poganum", "X dining la podu".
 if(cats.length){
  const cat=cats[cats.length-1]
  const before=text.slice(0,cat.index).trim()
  const after=text.slice(cat.index+cat.alias.length).trim()
  let target=null
  let m=before.match(/^(?:please\s+)?(?:move|change|put|shift|set)\s+(.+?)(?:\s+category)?\s+(?:to|under|in|into)$/)
  if(m)target=m[1]
  if(!target&&(m=before.match(/^(.+?)\s+(?:is|are|was|should be|should go to|belongs to|belongs in|goes to|go to)$/)))target=m[1]
  if(!target&&/^(?:poganum|pogum|la podu|la podanum|ku podu|category)$/.test(after))target=before
  if(target){
   target=target.replace(/^(?:ok(?:ay)?\s+)?(?:by mistake\s+)?(?:you have put|you put|this is|it is)\s+/,'')
    .replace(/\s+(?:category|under people|in people)$/,'').trim()
   if(target&&!['this','it','that','this category','this one'].includes(target))
    return {type:'correction',target,category:cat.category}
   return {type:'correction-needs-name',category:cat.category}
  }
 }
 if(/\b(?:total\s+)?(?:income|money in|credits?|received|earnings?)\b/.test(text)&&!cats.length)
  return {type:'income'}
 if(/\b(?:total\s+)?(?:expenses?|spending|spent|money out|debits?)\b/.test(text)&&!cats.length)
  return {type:'expense'}
 if(cats.length)return {type:'categories',categories:cats.map(c=>c.category)}
 if(/\blargest payment\b/.test(text))return {type:'largest'}
 // Fallback: treat the words as a person/merchant search (previous Ask Pocket).
 const query=text.replace(/^(?:how much (?:did i |have i )?(?:spend|spent|pay|paid|send|sent|receive|received)(?: on| to| from)?|show me|show)\s*/,'').trim()
 return query?{type:'search',query}:{type:'empty'}
}
function voiceTotals(rows,categories){
 const clean=(rows||[]).filter(t=>!['Transfer','Own account'].includes(t.c))
 const parts=(categories||[]).map(category=>{
  const matched=clean.filter(t=>t.v<0&&t.c===category)
  return {category,count:matched.length,total:-matched.reduce((s,t)=>s+t.v,0)}
 })
 return {parts,total:parts.reduce((s,p)=>s+p.total,0),
  expense:-clean.filter(t=>t.v<0).reduce((s,t)=>s+t.v,0),
  income:clean.filter(t=>t.v>0).reduce((s,t)=>s+t.v,0)}
}
