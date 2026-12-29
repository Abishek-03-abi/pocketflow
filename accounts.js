let books=[],batch=null,session=0
function bankRef(t){
 const text=(String(t.ref||'')+' '+t.n+' '+(t.sourceRow?.raw||'')).toUpperCase()
 const utr=text.match(/UTR(?:\s*(?:NO\.?|NUMBER))?\s*:?\s*(\d{12})\b/)
 if(utr)return utr[1]
 const narration=text.match(/UPI[/\-](?:DR|CR)?[/\-]?(\d{12})\b/)||text.match(/\b(\d{12})\b/)
 if(narration)return narration[1]
 const labelled=text.match(/(?:UPI REF(?:ERENCE)?(?: NO\.?)?|TRANSACTION ID|TXN ID|REFERENCE(?: NO\.?)?)\s*:?\s*([A-Z0-9]{8,})/)
 if(labelled)return labelled[1]
 const raw=String(t.ref||'').trim().toUpperCase()
 return /\d{6}/.test(raw)?raw:''
}
const keyOf=t=>[t.d,t.v,bankRef(t)||t.n.trim().toLowerCase().replace(/\s+/g,' ')].join('|')
function combine(){
 showHistory()
 let active=books.filter(b=>b.on)
 $('selection').textContent=active.length+' of '+books.length+' files selected · Use the same currency for all files'
 data=active.flatMap(b=>b.rows)
 verified=active.length===1?active[0].summary:null
 sourceName=active.length===1?active[0].name:active.length+' files combined · balances shown for single statements only'
 if(data.length)init()
 else $('dashboard').hidden=true,$('start').hidden=false
}
function selectors(){
 $('files').replaceChildren()
 for(let b of books){
 let l=add($('files'),'label',''),c=add(l,'input','');c.type='checkbox';c.checked=b.on
 reconcile(l.parentNode,b);let s=add(l,'span',b.name);add(s,'small',' · '+b.rows.length+' rows · '+(b.summary?'Balances matched':'Unverified'))
 c.onchange=()=>{
 if(!c.checked&&books.filter(x=>x.on).length===1){c.checked=true;return}
 b.on=c.checked;combine()
 }
 add(l,'button','Select only this file').onclick=e=>{e.preventDefault();books.forEach(a=>a.on=a===b);selectors();combine()}
 }
}
$('allFiles').onclick=()=>{books.forEach(b=>b.on=true);selectors();combine()}
function resetBatch(){
 session++;batch=null;$('batchUnit').disabled=false;$('review').replaceChildren();$('msg').textContent='';$('go').textContent='Review files'
}
$('file').onchange=$('order').onchange=resetBatch
$('pw').addEventListener('input',()=>{if(batch?.length)$('go').textContent=$('pw').value?'Review files again':'Add selected transactions'})
$('box').onclose=()=>{resetBatch();$('pw').value='';$('file').value=''}
async function extract(f,mapping){
 let bytes
 try{bytes=await f.arrayBuffer()}catch{throw Error('Cannot read this file on your device. Save it to Files or Downloads and select that copy.')}
 if(!bytes.byteLength)throw Error('Empty file. Download the original again.')
 let hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.')
 if([...books,...(batch||[])].some(b=>b.hash===hash))throw Error('Already added. Duplicate skipped.')
 let method,name=f.name,rows,summary,skipped=0,empty=0
 let suffix=1
 while([...books,...(batch||[])].some(b=>b.name===name))name=f.name+' ('+(++suffix)+')'
 if(/\.pdf$/i.test(f.name.trim())||f.type==='application/pdf'||new TextDecoder().decode(bytes.slice(0,5))==='%PDF-'){
 let {read}=await import('./statement.mjs?v=59').catch(()=>{throw Error('PDF reader failed to load. Save your workspace and reload Pocketflow.')})
 let result=await read(new Uint8Array(bytes),$('order').selectedIndex,$('pw').value,m=>$('msg').textContent=m)
 ;({method,summary,skipped,empty}=result)
 rows=result.rows.map(t=>({...t,...item(t.d,t.n,t.v),time:t.time,ref:t.ref}))
 }else if(/\.xlsx$/i.test(f.name)){rows=await workbook(bytes,mapping);skipped=rows.skipped||0}
 else if(/\.csv$/i.test(f.name)){rows=parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes),mapping);skipped=rows.skipped||0}
 else throw Error('Choose a PDF, CSV or .xlsx file.')
 const unit=$('batchUnit').value
 if(books.some(b=>b.unit!==unit)||rows.some(t=>unitConflict(t,unit)))throw Error('Different currency detected. Use one statement currency per workspace.')
 return {hash,name,rows,summary,skipped,empty,on:true,method,unit,parsed:rows.length,original:summary}
}
function updateReview(jump=false){
 const checks=Array.from($('actions').querySelectorAll('select,input[type=checkbox]'))
 const pending=checks.filter(c=>c.type==='checkbox'?!c.checked:!c.value)
 for(const c of checks)c.closest('.checkCard').classList.toggle('resolved',!pending.includes(c))
 const count=batch.reduce((n,b)=>n+b.rows.filter(t=>t.controls.keep.checked).length,0)
 $('progressText').textContent=pending.length?pending.length+(pending.length===1?' check':' checks')+' remaining · Review before adding':'Ready · '+count+' selected transactions'
 $('go').textContent=pending.length?'Review check ('+pending.length+' left)':'Add '+count+' selected transactions'
 if(jump&&pending.length){
 const target=pending[0]
 target.focus()
 $('box').scrollTop=Math.max(0,target.closest('.checkCard').offsetTop-84)
 }
 return pending.length
}
function showReview(){
 const section=add($('review'),'div','');section.id='actions'
 const status=add(section,'h3','');status.id='progressText';status.setAttribute('role','status')
 for(const b of batch){
 for(const t of b.rows.filter(t=>t.decision)){
 const card=add(section,'div','','checkCard')
 add(card,'strong',b.name+' · '+t.d+' · '+money(t.v))
 add(card,'p',t.n)
 const row=t.decision.parentNode
 for(const line of [...row.children])if(line.tagName==='SMALL')card.append(line)
 card.append(t.decision)
 add(row,'small','Choose how to handle this payment in the checklist below.')
 }
 if(b.confirm){
 const card=add(section,'div','','checkCard')
 add(card,'strong',b.name+' · '+b.rows.length+' rows')
 add(card,'p','Debits '+money(-sum(b.rows.filter(t=>t.v<0)))+' · Credits '+money(sum(b.rows.filter(t=>t.v>0))))
 card.append(b.confirm.parentNode)
 }
 }
 $('review').onchange=()=>updateReview()
 updateReview()
 $('box').scrollTop=Math.max(0,section.offsetTop-84)
}
function reviewBook(b,seen){
 let panel=add($('review'),'details',''),head=add(panel,'summary',b.name)
 if(!b.summary){
 let l=add(panel,'label','')
 b.confirm=add(l,'input','');b.confirm.type='checkbox'
 add(l,'span','Confirm this file: I compared the dates, signs, row count and totals with the original. Full balances could not be verified (unverified layout).')
 }
 let info=add(panel,'p',''),duplicates=0
 const prior=[...books,...batch].flatMap(x=>x.rows.map(t=>[x.name,t]))
 for(let t of b.rows){applyRule(t)
 let label=add(panel,'div','','reviewRow'),keep=add(label,'input',''),dup=seen.has(keyOf(t))
 keep.type='checkbox';keep.checked=true;keep.setAttribute('aria-label','Include '+t.n)
 const related=prior.filter(([file,x])=>file!==b.name&&candidateType(t,x))
 dup=dup||related.length>0
 prior.push([b.name,t])
 if(dup){
 const decision=add(label,'select','')
 decision.setAttribute('aria-label','Resolve overlap for '+t.n)
 decision.innerHTML='<option value="">Review overlap</option><option value="keep">Keep payment</option><option value="drop">Exclude duplicate</option><option value="own">Own transfer</option>'
 const opposites=related.filter(([,x])=>x.v===-t.v)
 if(opposites.length===1){
 const [file,x]=opposites[0]
 add(decision,'option','Own transfer · mark both sides with '+file).value='pair'
 t.pair=x
 }
 decision.onchange=()=>keep.checked=decision.value!=='drop'
 t.overlapKind=related.map(([,x])=>candidateType(t,x)).join('|')
 keep.disabled=true
 t.decision=decision
 for(const [file,x] of related)add(label,'small',candidateType(t,x)+' · '+file+' · '+x.d+' · '+x.n+' · '+money(x.v)+(bankRef(x)?' · ref '+bankRef(x):''))
 }
 if(dup)duplicates++
 let s=add(label,'span',t.n);add(s,'small',t.d+' · '+t.c+(dup?(bankRef(t)?' · Possible match. See checklist':' · Similar row. See checklist'):''))
 let wrap=add(label,'span','','amountWrap');add(wrap,'span','₹');let input=add(wrap,'input','');input.type='number';input.step='0.01';input.inputMode='decimal';input.value=(t.v/100).toFixed(2);input.setAttribute('aria-label','Signed amount in rupees')
 if(t.sourceRow)add(label,'small',t.sourceRow.page?'Page '+t.sourceRow.page+' · text row '+t.sourceRow.line:'Record '+t.sourceRow.line)
 t.controls={input,keep}
 }
 b.rows.forEach(t=>seen.add(keyOf(t)))
 if(duplicates){let bulk=add(panel,'button','Resolve all same-reference overlaps');bulk.type='button';bulk.onclick=()=>{let n=0;for(let t of b.rows){if(!t.decision||t.decision.value)continue;if(/Possible duplicate · same reference/.test(t.overlapKind||'')){t.decision.value='drop';n++}else if(/Possible own transfer · same reference/.test(t.overlapKind||'')){t.decision.value=[...t.decision.options].some(o=>o.value==='pair')?'pair':'own';n++}t.decision.dispatchEvent(new Event('change'))}info.textContent=n+' same-reference overlaps resolved. Similar rows still need your review.'}}
 head.textContent+=' · '+b.rows.length+' rows · '+(b.summary?'Matched':'Unverified')+' · '+duplicates+' possible overlaps · '+b.skipped+' skipped · '+b.empty+' blank pages'
 reconcile(panel,b);info.textContent='Debits '+money(-sum(b.rows.filter(t=>t.v<0)))+' · Credits '+money(sum(b.rows.filter(t=>t.v>0)))
}
function selectedBook(b){
 let changed=false,rows=[]
 for(let t of b.rows){
 let {input,keep}=t.controls
 if(t.decision&&!t.decision.value)throw Error('Resolve each possible overlap in '+b.name)
 
 if(!keep.checked){changed=true;continue}
 let v=Math.round(input.valueAsNumber*100)
 if(!input.validity.valid||!Number.isSafeInteger(v)||!v)throw Error('Check amounts in '+b.name)
 if(v!==t.v)changed=true
 const row={...t,...item(t.d,t.n,v),decision:undefined,pair:undefined,controls:undefined,file:b.name,source:b.hash,originalValue:t.v}
 applyRule(row)
 if(['own','pair'].includes(t.decision?.value))mark([row],true)
 if(t.decision?.value==='pair'&&t.pair.v!==-v)throw Error('Amounts changed. Review the pair again.')
 
 rows.push(row)
 }
 if(rows.length&&b.confirm&&!b.confirm.checked)throw Error('Review and confirm '+b.name+' first.')
 const {confirm,...book}=b
 return {...book,rows,summary:changed?null:b.summary}
}

function showMapping(f,headers,seen){
 const panel=add($('review'),'div','','checkCard')
 add(panel,'strong','Map columns for '+f.name)
 add(panel,'p','Pocketflow did not recognize these headers, so nothing was guessed. Choose which column is which, then review. Signed amount needs + for receipts and − for payments, or use Debit + Credit columns.')
 const roles=[['d','Date *'],['n','Description *'],['a','Signed amount'],['out','Debit'],['in','Credit'],['k','DR/CR flag'],['b','Balance'],['ref','Reference / UTR']]
 const selects={}
 for(const [role,label] of roles){
 const wrap=add(panel,'label',label+' ')
 const sel=add(wrap,'select','');sel.setAttribute('aria-label',label+' column')
 const none=add(sel,'option','(none)');none.value='-1'
 headers.forEach((h,i)=>{const o=add(sel,'option',String(h||('Column '+(i+1))));o.value=i;if(field(h)===role)sel.value=i})
 selects[role]=sel
 }
 const btn=add(panel,'button','Use this mapping and review','main')
 btn.onclick=async()=>{
 const mapping={}
 for(const [role] of roles){const v=+selects[role].value;if(v>=0)mapping[role]=v}
 if(mapping.d==null||mapping.n==null){$('msg').textContent='Mapping needs Date and Description.';return}
 if(mapping.a==null&&!(mapping.out!=null&&mapping.in!=null)){$('msg').textContent='Map either Signed amount, or both Debit and Credit.';return}
 btn.disabled=true;$('msg').textContent='Reading '+f.name+' with your mapping'
 try{
 const b=await extract(f,mapping)
 panel.remove();reviewBook(b,seen);batch.push(b);showReview()
 $('msg').textContent=batch.length+' file(s) ready. Expand each to check signs, missed entries and duplicates.'
 }catch(e){btn.disabled=false;$('msg').textContent=f.name+' · '+e.message}
 }
}
$('go').onclick=async()=>{
 const inputs=[$('file'),$('go'),$('pw'),$('order')],msg=$('msg'),files=Array.from($('file').files),token=session
 if(!files.length){msg.textContent='Choose one or more files.';return}
 if(!$('unitCheck').checked){msg.textContent='Confirm the statement currency first.';return}
 if(retryName&&files.length!==1){msg.textContent='Retry one file at a time.';return}
 if(retryName&&files[0].name!==retryName&&!batch&&!confirm('Replace failed '+retryName+' with '+files[0].name+'?'))return
 if(!books.length)$('cur').value=$('batchUnit').value
 $('batchUnit').disabled=true
 inputs.forEach(el=>el.disabled=true)
 try{
 if(batch?.length&&$('pw').value){
 if(!confirm('Review all selected files again with this password? This resets pending review choices. Cancel to keep them.'))return
 $('go').textContent='Review files'
 }
 if(batch?.length&&!$('pw').value){
 if(updateReview(true))return
 let ready=batch.map(selectedBook);for(const b of ready.filter(x=>!x.rows.length))recordFailure(b.name,'No rows selected during review.');ready=ready.filter(b=>b.rows.length)
 if(!ready.length)throw Error('Select at least one row to import.')
 const pairs=[]
 for(const b of batch)for(const t of b.rows)if(t.decision?.value==='pair'){
 const x=t.pair
 const other=books.flatMap(x=>x.rows).includes(x)?x:ready.flatMap(b=>b.rows).find(r=>r.sourceRow===x.sourceRow)
 if(!other||other.v!==-t.v)throw Error('Both sides must be included and match.')
 pairs.push(other)
 }
 mark(pairs,true)
 for(const b of ready)failures=failures.filter(x=>x.name!==b.name&&x.name!==retryName);retryName='';$('cur').value=ready[0].unit;books.push(...ready);dirty();for(const file of ready)if(file.name!=='Example only.csv')window.pfUsage?.('import_success');$('matches').replaceChildren();selectors();combine();tab(false);$('box').close();window.scrollTo(0,0);return
 }
 batch=[];let seen=new Set(books.flatMap(b=>b.rows.map(keyOf)))
 $('review').replaceChildren()
 for(let f of files){
 msg.textContent='Reading '+f.name
 try{
 let b=await extract(f)
 if(token!==session)return
 reviewBook(b,seen);batch.push(b)
 }catch(e){if(token!==session)return;const reason=e.name==='PasswordException'?'Check PDF password.':e.message
 if(e.headers?.length){showMapping(f,e.headers,seen);continue}
 if(!reason.startsWith('Already added')){recordFailure(retryName||f.name,reason);if(f.name!=='Example only.csv')window.pfUsage?.('import_failed')}
 add($('review'),'p',f.name+' · '+reason)}
 }
 $('pw').value=''
 msg.textContent=batch.length+' of '+files.length+' files ready. Expand each to check signs, missed entries and duplicates. Negative amounts are payments. Edited or partial files lose verification.'
 if(!batch.length){$('batchUnit').disabled=false;$('go').textContent='Retry files'}
 if(batch.length)showReview()
 }catch(e){msg.textContent=e.message}
 finally{inputs.forEach(el=>el.disabled=false)}
}
const cleanName=s=>s.toLowerCase().replace(/^(mr|mrs|ms|shri)\.?\s+/,'').replace(/[^\p{L}\p{N}@]/gu,'')
function candidates(all,query){
 const keys=query.split(/[,;\n]/).map(s=>cleanName(s.trim())).filter(Boolean)
 const hits=new Set(),credits=new Map()
 const ref=bankRef
 for(let t of all){
 let r=recipient(t.n)
 if([r.label,r.handle,...t.n.split(/[\/|:]/)].some(x=>x&&keys.includes(cleanName(x.trim()))))hits.add(t)
 if(t.v>0){let k=t.d+'|'+t.v;if(!credits.has(k))credits.set(k,[]);credits.get(k).push(t)}
 }
 for(let t of all.filter(t=>t.v<0)){
 // Posting dates can differ by a day or two between the two accounts.
 let matches=[-2,-1,0,1,2].flatMap(off=>{
 const d=new Date(Date.parse(t.d)+off*86400000).toISOString().slice(0,10)
 return credits.get(d+'|'+(-t.v))||[]
 }).filter(x=>x.source!==t.source)
 for(let x of matches){
 if((!query.trim()||hits.has(t)||hits.has(x))&&((ref(t)&&ref(t)===ref(x))||(matches.length===1&&(hits.has(t)||hits.has(x))))){hits.add(t);hits.add(x)}
 }
 }
 return [...hits].sort((a,b)=>b.d.localeCompare(a.d)||Math.abs(a.v)-Math.abs(b.v))
}
$('findOwn').onclick=()=>{
 let pane=$('matches');pane.replaceChildren()
 let hits=candidates(books.flatMap(b=>b.rows),$('aliases').value)
 add(pane,'p',hits.length+' matches across all files. Check both sides. Suggestions use names, shared references or same-day equal amounts. Uncheck a marked row to undo.')
 if(!hits.length)return
 let checks=[]
 let apply=add(pane,'button','Apply checked transfers','main')
 let bulk=add(pane,'button','Check all matches')
 bulk.onclick=()=>checks.forEach(([c])=>c.checked=true)
 for(let t of hits){
 let l=add(pane,'label',''),c=add(l,'input','');c.type='checkbox';c.checked=t.c==='Own account'
 let s=add(l,'span',money(t.v)+' · '+t.d+' · '+t.file);add(s,'small',' · '+t.n);checks.push([c,t])
 }
 apply.onclick=()=>{for(let [c,t] of checks)mark([t],c.checked);facets={};chosen=null;render();apply.textContent='Applied · '+checks.filter(([c])=>c.checked).length+' marked'}
}
$('aliases').oninput=()=>$('matches').replaceChildren()
$('aliases').onkeydown=e=>{if(e.key==='Enter')$('findOwn').click()}

const picked=new Map(),queryBox=$('personQuery')
function showHistory(){
 const out=$('historyResults'),terms=queryBox.value.toLowerCase().split(',').map(v=>v.trim()).filter(Boolean)
 out.replaceChildren()
 drawProfiles()
 $('clearPeople').hidden=!editing&&!picked.size&&!queryBox.value
 if(!terms.length&&!picked.size)return
 const all=books.flatMap(b=>b.rows),names=new Map(all.map(t=>[t,recipient(t.n)]))
 const matches=terms.length?all.filter(t=>{
  const r=names.get(t)
  return [t.n,r.label,r.handle,owners.get(r.key)?.name,t.ref,t.c,t.d,t.time].some(v=>v&&terms.some(q=>String(v).toLowerCase().includes(q)))
 }):[]
 const options=new Map(matches.map(t=>[names.get(t).key,names.get(t)]))
 const title=r=>r.label+(r.handle&&r.handle!==r.label?' · '+r.handle:'')
 if(picked.size||editing){
  let chips=add(out,'div','','chips')
  for(let [k,r] of picked)add(chips,'button',title(r)+'  ×').onclick=()=>{picked.delete(k);showHistory()}
  add(chips,'button','＋ Add another').onclick=()=>{queryBox.value='';showHistory();queryBox.focus()}
 }
 if(terms.length&&!matches.length)add(out,'small','No matches for this search.'+(picked.size?' Showing your existing selection.':''))
 if(options.size){
  const bar=add(out,'div','','ftop')
  add(bar,'small','Select one or more names. Separate searches with commas.')
  if(options.size>1)add(bar,'button','Add all '+options.size).onclick=()=>{options.forEach((r,k)=>picked.set(k,r));showHistory()}
  const list=add(out,'div','','options')
  for(let [k,r] of options){
   const btn=add(list,'button',''),active=picked.has(k)
   btn.setAttribute('aria-pressed',String(active))
   add(btn,'i',r.label.split(' ').slice(0,2).map(s=>s[0]).join('').toUpperCase())
   const label=add(btn,'div',r.label)
   if(r.handle)add(label,'small',r.handle)
   add(btn,'b',active?'✓':'＋')
   btn.onclick=()=>{let y=list.scrollTop;active?picked.delete(k):picked.set(k,r);showHistory();$('historyResults').querySelector('.options').scrollTop=y}
  }
 }
 const hits=(picked.size?all.filter(t=>picked.has(names.get(t).key)):matches).sort((a,b)=>b.d.localeCompare(a.d))
 if(!hits.length)return
 const totals=a=>[money(-sum(a.filter(t=>t.v<0))),money(sum(a.filter(t=>t.v>0)))]
 add(out,'small',(picked.size?picked.size+' selected':'Search results')+' · '+hits.length+' transactions · Identical names without IDs may be grouped.')
 let stats=add(out,'div','','stats')
 totals(hits).forEach((v,i)=>{let card=add(stats,'div','');add(card,'small',i?'↙ Received':'↗ Sent');add(card,'b',v)})
 const ledger=add(out,'div','','ledger'),months=new Map()
 for(let t of hits){let m=t.d.slice(0,7);if(!months.has(m))months.set(m,[]);months.get(m).push(t)}
 for(let [m,rows] of months){
  const bar=add(ledger,'div','','month')
  add(bar,'b',new Date(m+'-01T12:00:00').toLocaleDateString('en-IN',{month:'long',year:'numeric'}))
  add(bar,'small','Sent '+totals(rows).join(' · Received '))
  for(let t of rows){
   const line=add(ledger,'details',''),head=add(line,'summary',''),credit=t.v>0
   add(head,'i',credit?'↙':'↗',credit?'in':'')
   let name=add(head,'div',profileRecipient(t.n).label)
   add(name,'small',[t.d,t.time,t.c].filter(Boolean).join(' · '))
   add(head,'b',(credit?'+':'−')+money(Math.abs(t.v))+'  ⌄',credit?'in':'')
   let info=add(line,'div',t.n);trace(info,t)
   add(info,'small',[t.ref,t.file].filter(Boolean).join(' · '))
  }
 }
}
queryBox.oninput=showHistory
$('clearPeople').onclick=()=>{editing=null;draft='';relation='Friend';picked.clear();queryBox.value='';showHistory()}

const profileStore='pf.contacts.v1',relations=['Friend','Family','College','Colleague','Business','Partner','Roommate','Other']
let contacts=[],owners=new Map(),editing=null,draft='',relation='Friend',groupFilter='All',profileNotice=''
function reindex(){
 owners.clear()
 for(const c of contacts)for(const a of c.aliases)owners.set(a.key,c)
}
try{
 contacts=JSON.parse(localStorage.getItem(profileStore)||'[]')
 reindex()
}catch{contacts=[];owners.clear();profileNotice='Browser storage unavailable. Check storage settings before saving.'}
function profileRecipient(n){
 const r=recipient(n),c=owners.get(r.key)
 return c?{label:c.name,key:'profile:'+c.id,handle:c.type}:r
}
function openProfile(c){
 editing=c;draft=c.name;relation=c.type;profileNotice=''
 picked.clear();c.aliases.forEach(a=>picked.set(a.key,a))
 queryBox.value='';showHistory()
}
function commitProfiles(next,active){
 try{localStorage.setItem(profileStore,JSON.stringify(next))}
 catch{profileNotice='Could not save. Check this browser’s storage settings.';drawProfiles();return}
 contacts=next;reindex();chosen=null
 if(active)openProfile(active)
 else $('clearPeople').onclick()
 profileNotice=active?'Profile saved on this browser.':'Profile removed. Payments are unchanged.'
 render()
}
function savePerson(){
 const conflict=[...picked.keys()].map(k=>owners.get(k)).find(c=>c&&c!==editing)
 if(!draft.trim()||!picked.size||conflict){
 profileNotice=conflict?'Already linked to '+conflict.name+'. Unlink it there first.':'Enter a name and select at least one payment identity.'
 drawProfiles();return
 }
 const c={id:editing?.id||crypto.randomUUID(),name:draft.trim(),type:relation,aliases:[...picked.values()]}
 groupFilter='All'
 commitProfiles([c,...contacts.filter(x=>x!==editing)],c)
}
function drawProfiles(){
 const dir=$('directory'),panel=$('identity')
 dir.replaceChildren();panel.replaceChildren()
 function menu(root,items,current,change){
  const sel=add(root,'select','')
  sel.setAttribute('aria-label',items.includes('All')?'Filter relationships':'Relationship')
  for(const v of items)add(sel,'option',v==='All'?'All relationships':v).value=v
  sel.value=current;sel.onchange=()=>change(sel.value)
 }
 if(contacts.length){
  const top=add(dir,'div','','editrow')
  add(top,'b','Saved people · '+contacts.length)
  menu(top,['All',...relations],groupFilter,v=>{groupFilter=v;drawProfiles()})
  const list=add(dir,'div','','roster')
  for(let c of contacts.filter(c=>groupFilter==='All'||c.type===groupFilter)){
   let b=add(list,'button','',editing===c?'active':'')
   add(b,'i',c.name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase())
   const name=add(b,'div',c.name)
   add(name,'small',c.type+' · '+c.aliases.length+' linked')
   b.onclick=()=>openProfile(c)
  }
  if(!list.children.length)add(list,'small','No profiles in this group yet.')
 }
 document.querySelector('#finder .field').hidden=!contacts.length
 if(!contacts.length){let e=add(dir,'div','','emptyState');add(e,'strong','No saved people yet');add(e,'p','Import a statement, then select a name or UPI ID from your payments below to create a profile. Nothing to pick yet means no identities were found in the selected files.')}
 if(profileNotice)add(panel,'small',profileNotice)
 if(!picked.size&&!editing){
 add(panel,'small',contacts.length?'Select names or UPI IDs below to create a profile. You can link several spellings to one person.':'')
 return
 }
 const card=add(panel,'div','','editor'),bar=add(card,'div','','ftop')
 add(bar,'strong',editing?editing.name:'Create a profile')
 const rows=books.flatMap(b=>b.rows).filter(t=>picked.has(recipient(t.n).key))
 const net=sum(rows)
 add(bar,'b',rows.length?(net<0?'Net sent ':net>0?'Net received ':'Net ')+money(Math.abs(net)):'No linked payments in these files')
 const form=add(card,'div','','editrow'),field=add(form,'input','')
 field.placeholder='Display name';field.maxLength=60;field.setAttribute('aria-label','Display name')
 field.value=draft;field.oninput=()=>draft=field.value
 menu(form,relations,relation,v=>relation=v)
 add(form,'button',editing?'Save changes':'Save profile','commit').onclick=savePerson
 if(editing)add(form,'button','Delete','remove').onclick=()=>{if(confirm('Delete this profile and its links? All transactions will stay.'))commitProfiles(contacts.filter(c=>c!==editing),null)}
 add(card,'small','Save only names belonging to one person. Names, IDs and labels stay in this browser, visible to others using it. Transactions are saved only if you use Files → Save on device.')
 const stems=[...picked.values()].map(r=>r.label.toLowerCase().split(' ')[0]).filter(x=>x.length>=4)
 const similar=new Map()
 for(const b of books)for(const t of b.rows){
 const r=recipient(t.n)
 if(!picked.has(r.key)&&!owners.has(r.key)&&stems.includes(r.label.toLowerCase().split(' ')[0]))similar.set(r.key,r)
 }
 if(similar.size){
 add(card,'small','Same first name · Check before linking')
 for(const r of [...similar.values()].slice(0,5))add(card,'button','＋ '+r.label+(r.handle?' · '+r.handle:'')).onclick=()=>{picked.set(r.key,r);showHistory()}
 }
}
drawProfiles()
