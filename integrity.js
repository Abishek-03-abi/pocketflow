let failures=[],retryName='',localRules=[],undoEdit=null,unsaved=false
try{localRules=JSON.parse(localStorage.getItem('pf.rules.v1')||'[]')}catch{}
function unitConflict(t,u){
 const tokens=(t.sourceRow?.raw||'').match(/₹|€|£|\$|\b(?:USD|INR|EUR|GBP|AED|CAD|AUD|SGD|JPY|CHF|NZD|MYR|ZAR|PHP)\b/g)||[]
 return !!(t.unit&&t.unit!==u)||tokens.some(x=>x==='$'?!['USD','CAD','AUD','SGD','NZD'].includes(u):({'₹':'INR','€':'EUR','£':'GBP'}[x]||x)!==u)
}
function dayGap(a,b){return Math.abs((Date.parse(a)-Date.parse(b))/86400000)}
function candidateType(t,x){
 // A shared reference decides: same direction is a duplicate copy (even when
 // posting dates differ by a day or two), opposite direction is one own
 // transfer seen from both accounts. Opposite amounts alone prove nothing
 // and are no longer flagged. Without a reference, only a same-direction,
 // same-amount, same-recipient row within two days is a possible duplicate.
 const gap=dayGap(t.d,x.d),match=bankRef(t)&&bankRef(t)===bankRef(x)
 if(match){
 if(t.v===x.v)return gap<=2?'Possible duplicate · same reference':'Same reference · check dates'
 if(t.v===-x.v)return 'Possible own transfer · same reference'
 return 'Same reference · amounts differ, check'
 }
 if(gap>2||t.v!==x.v)return ''
 if(recipient(t.n).key===recipient(x.n).key)return 'Possible duplicate'
 return ''
}
function coverageText(){
 return books.length+' of '+(books.length+failures.length)+' files imported · '+books.filter(b=>b.on).length+' selected · '+failures.length+' failed · '+books.reduce((s,b)=>s+((b.parsed||b.rows.length)-b.rows.length),0)+' omitted rows'
}
function coverage(){
 $('backupNow').hidden=!books.length
 $('coverage').textContent=coverageText()+' · '+$('cur').value+' · '+($('period').selectedOptions[0]?.textContent||'All months')
 if(books.some(b=>b.legacy))$('coverage').textContent+=' · Older save. Missing files and source locations unknown. Reimport originals for a complete check.'
 $('coverage').className=failures.length?'warning':''
 $('exceptions').replaceChildren()
 if(!$('contactView').hidden)$('coverage').textContent=books.length+' imported · '+failures.length+' failed · All files and months · '+$('cur').value
 if(!$('sources').hidden)$('coverage').textContent=coverageText()+' · Whole-file checks · '+$('cur').value
 
 for(const f of failures){
 const panel=add($('exceptions'),'div','','warning')
 add(panel,'strong','Incomplete coverage · '+f.name)
 add(panel,'p',f.reason)
 add(panel,'button','Retry this file').onclick=()=>{retryName=f.name;$('box').showModal()}
 add(panel,'button','Remove from scope').onclick=()=>{
 if(confirm('Stop tracking this missing file? Its payments will remain absent.')){failures=failures.filter(x=>x!==f);dirty();coverage();if(data.length)render()}
 }
 }
 $('saveState').textContent=unsaved?'Unsaved changes · Refreshing or closing loses edits. Save or export first.':books.length?'Last snapshot loaded or saved · Save again after changes.':''
}
function rememberCategory(rows){
 const old=rows.map(t=>[t,t.c,t.manualCategory,t.before])
 undoEdit=()=>{for(const [t,c,m,b] of old){t.c=c;t.manualCategory=m;t.before=b}}
 $('undoCat').hidden=false;dirty()
}
function dirty(){
 if(!unsaved){unsaved=true;coverage()}
}
function recordFailure(name,reason){
 failures=failures.filter(x=>x.name!==name);failures.push({name,reason});dirty();coverage()
 if(data.length)drawHome()
}
function trace(parent,t){
 const r=t.sourceRow,box=add(parent,'details','','proof')
 add(box,'summary',r?(r.page?'PDF page '+r.page+' · text row ':(r.sheet||'Table')+' · record ')+r.line:'Source unavailable · reimport to trace')
 if(r)add(box,'p',r.raw)
 if(t.file)add(box,'small',t.file)
 if(t.bal!=null)add(box,'p','Running balance '+money(t.bal))
 if(t.originalValue!=null&&t.originalValue!==t.v)add(box,'p','Original signed amount '+money(t.originalValue))
 return box
}
function reconcile(parent,b){
 const box=add(parent,'details','','proof')
 const dates=b.rows.map(t=>t.d).sort()
 add(box,'summary','Reconcile · '+b.name)
 add(box,'p','Source rows detected '+(b.parsed||b.rows.length)+' · Included '+b.rows.length+' · Skipped '+(b.skipped||0)+' · '+dates[0]+' – '+dates.at(-1))
 const a=b.original||b.summary
 add(box,'p',a?'Source opening '+money(a[0])+' · Debits '+money(a[1])+' · Credits '+money(a[2])+' · Closing '+money(a[3]):'Opening and closing totals not confirmed')
 add(box,'p','Included debits '+money(-sum(b.rows.filter(t=>t.v<0)))+' · Credits '+money(sum(b.rows.filter(t=>t.v>0))))
 add(box,'p',(b.method||'Full source comparison unavailable.')+' '+(b.summary?'Arithmetic matched. Categories and individual descriptions still require review.':'Included totals unverified.'))
 const rows=add(box,'div','')
 box.ontoggle=()=>{
 rows.replaceChildren()
 if(box.open)for(const t of b.rows){
 let d=trace(rows,t)
 d.firstChild.textContent=t.d+' · '+money(t.v)+' · '+t.n+' · '+d.firstChild.textContent
 }
 }
}
function applyRule(t){
 const rule=localRules.find(r=>r.key===recipient(t.n).key)
 if(rule&&t.v<0&&!excluded(t)){t.c=rule.category;t.manualCategory=true}
}
function correction(parent,t){
 const detail=trace(parent,t)
 if(t.v>=0||excluded(t))return
 const key=recipient(t.n).key
 detail.addEventListener('toggle',()=>{
 if(!detail.open)return
 const targets=books.flatMap(b=>b.rows).filter(x=>x.v<0&&!excluded(x)&&recipient(x.n).key===key)


 add(detail,'p','Exact recipient match · '+key+' · '+targets.length+' outgoing payments across all files')
 const cat=add(detail,'select','');cat.innerHTML=opts(names);cat.value=t.c;cat.setAttribute('aria-label','Bulk category')
 const label=add(detail,'label','Remember for future imports on this device ')
 const remember=add(label,'input','');remember.type='checkbox'
 add(detail,'button','Apply to matching payments').onclick=()=>{
 if(!confirm('Change '+targets.length+' payments matching '+key+' to '+cat.value+'?'))return
 const previous=targets.map(x=>[x,x.c,x.manualCategory]),old=localRules.slice()
 undoEdit=()=>{for(const [x,c,m] of previous){x.c=c;x.manualCategory=m}localRules=old}
 $('undoCat').hidden=false
 localRules=localRules.filter(r=>r.key!==key)
 if(remember.checked)localRules.push({key,category:cat.value})
 try{localStorage.setItem('pf.rules.v1',JSON.stringify(localRules))}catch{}
 for(const x of targets){x.c=cat.value;x.manualCategory=true}
 dirty();render()
 }
 },{once:true})
 add(parent,'small',t.manualCategory?'Reviewed':/health|tiffin/i.test(t.n)||['Other','People'].includes(t.c)?'Low confidence · review':'Merchant keyword · suggested')
}
$('undoCat').onclick=()=>{undoEdit?.();undoEdit=null;$('undoCat').hidden=true;dirty();render()}
$('batchUnit').innerHTML=$('cur').innerHTML
$('cur').onchange=()=>{
 if(books.length&&$('cur').value!==books[0].unit){$('cur').value=books[0].unit;alert('Currency is locked to the imported files. No conversion is performed.');return}
 render()
}
$('box').addEventListener('close',()=>{retryName='';$('batchUnit').disabled=false;$('unitCheck').checked=false})
window.addEventListener('beforeunload',e=>{if(unsaved){e.preventDefault();e.returnValue=true}})
document.addEventListener('input',e=>{if(books.length&&e.target.closest('#dashboard,#goalBox')&&!e.target.matches('[type=search]'))dirty()})
document.addEventListener('click',e=>{
 if(books.length&&e.target.closest('#planner button,#planPage button,#matches button,#goalBox button,#files button'))dirty()
},true)
$('backupNow').onclick=()=>lockDialog(true)
$('restoreNow').onclick=()=>$('restoreFile').click()
$('restoreFile').onchange=async e=>{
 const f=e.target.files[0];e.target.value=''
 if(!f)return
 if(f.size>24000000)return alert('Backup exceeds the 24 MB restore limit.')
 try{const text=await f.text();if(!JSON.parse(text).cipher)throw Error();lockDialog(false,text)}
 catch{alert('Choose an encrypted Pocketflow backup.')}
}
$('exportCopy').onclick=$('savedDownload').onclick=()=>{
 const text=localStorage.getItem(workspaceKey)
 if(!text)return alert('Save a workspace first.')
 if(unsaved&&!confirm('Export the last saved version without your newer edits?'))return
 const a=document.createElement('a')
 a.download='Pocketflow-'+new Date(JSON.parse(text).when).toISOString().replace(/[:.]/g,'-')+'.pflow'
 a.href=URL.createObjectURL(new Blob([text],{type:'application/octet-stream'}))
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
try{$('savedDownload').hidden=$('exportCopy').hidden=!localStorage.getItem(workspaceKey)}catch{}
function reviewPatterns(){
 const root=$('patterns');root.replaceChildren()
 const spend=view.filter(t=>t.v<0&&!excluded(t))
 add(root,'p','Imported payments only · Partial months and missing files can change these comparisons. Review suggestions before budgeting.')
 const calendar=add(root,'details','')
 add(calendar,'summary','Cash-flow calendar · '+view.length+' entries')
 for(const [day,rows] of groupBy(view.filter(t=>!excluded(t)),t=>t.d)){
 const m=homeTotals(rows)
 const line=add(calendar,'details','')
 add(line,'summary',day+' · In '+money(m.income)+' · Out '+money(m.spent))
 for(const t of rows)trace(line,t).firstChild.prepend(t.n+' · '+money(t.v)+' · ')
 }
 const compare=add(root,'details','')
 add(compare,'summary','Compare months')
 add(compare,'p','Only mark periods complete after checking every account and date. Transfers are excluded.')
 const keys=[...new Set(view.map(t=>t.d.slice(0,7)))]
 const picks=keys.map(k=>{
 const label=add(compare,'label',''),c=add(label,'input','');c.type='checkbox'
 const spent=homeTotals(view.filter(t=>t.d.startsWith(k))).spent
 add(label,'span',monthLabel(k)+' · '+money(spent)+' · I checked this month')
 return {c,k,spent}
 })
 const out=add(compare,'p','Select two checked months.')
 compare.onchange=()=>{
 const pair=picks.filter(p=>p.c.checked)
 out.textContent=pair.length===2&&!failures.length?monthLabel(pair[0].k)+' minus '+monthLabel(pair[1].k)+' · '+money(pair[0].spent-pair[1].spent):failures.length?'Resolve missing imports first.':'Choose two complete months.'
 }
 const hints=add(root,'details','')
 add(hints,'summary','Possible recurring bills and unusual payments')
 let count=0
 for(const [,rows] of groupBy(spend,t=>recipient(t.n).key)){
 if(rows.length<3)continue
 const amounts=rows.map(t=>-t.v).sort((a,b)=>a-b),median=amounts[Math.floor(amounts.length/2)]
 const regular=rows.filter(t=>Math.abs(-t.v-median)<=median*.1)
 const keys=[...new Set(regular.map(t=>t.d.slice(0,7)))]
 const rare=rows.filter(t=>-t.v>=median*3)
 if(keys.length<3&&!rare.length)continue
 const d=add(hints,'details','')
 add(d,'summary',recipient(rows[0].n).label+' · Median '+money(median))
 if(keys.length>=3)add(d,'p','Possible repeat · Within 10% of median in '+keys.length+' months. No bill has been scheduled.')
 if(rare.length)add(d,'p',rare.length+' payments at least three times the median. Check the source.')
 for(const t of rows)trace(d,t).firstChild.prepend(t.d+' · '+money(t.v)+' · ')
 count++
 }
 if(!count)add(hints,'p','No patterns met the threshold of three payments to one recipient.')
}
$('patternBox').ontoggle=()=>{if($('patternBox').open)reviewPatterns()}

for(const el of document.querySelectorAll('.tabs button,#filesTab'))el.addEventListener('click',()=>queueMicrotask(coverage))
