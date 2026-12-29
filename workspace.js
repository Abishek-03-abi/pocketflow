const workspaceKey='pf.save.1'
let spendingLimit=0
function normalTabs(){
 if(window.hideSavings)window.hideSavings()
 if(typeof leavePlan==='function')leavePlan()
 for(const id of ['sources','contactView'])$(id).hidden=true
 for(const id of ['contactsTab','filesTab'])$(id).className=''
 $('period').hidden=false;$('status').hidden=false
}
function switchPanel(files){
 tab(false)
 $('overview').hidden=true;$('home').className=''
 $(files?'sources':'contactView').hidden=false
 $(files?'filesTab':'contactsTab').className='main'
 $('title').textContent=files?'Files & transfers':'People'
 $('period').hidden=true;$('status').hidden=true
}
$('contactsTab').onclick=()=>switchPanel(false)
$('filesTab').onclick=()=>switchPanel(true)
function refreshPace(){
 const m=view[0].d.slice(0,7)
 const spent=-sum(view.filter(t=>t.d.startsWith(m)&&t.v<0&&!excluded(t)))
 $('checkTitle').textContent=(verified?'Balances matched':'Unchecked totals')+' · View bank breakdown'
 $('track').hidden=!spendingLimit
 $('targetBtn').textContent=spendingLimit?'Edit spending limit':'Set spending limit'
 $('paceTitle').textContent=monthLabel(m)+' · Monthly spending limit'
 $('paceText').textContent='Based on expenses in your selected files, excluding marked transfers. This limit is separate from purchase savings.'
 const tiles=$('limitBreakdown');tiles.replaceChildren()
 for(const [label,v] of [['Spent',spent],...(spendingLimit?[['Limit',spendingLimit],[spent>spendingLimit?'Over limit':'Left to spend',Math.abs(spendingLimit-spent)]]:[])]){
  const tile=add(tiles,'div','');add(tile,'small',label);add(tile,'strong',money(v))
  if(label==='Over limit')tile.style.color='#a72745'
 }
 if(spendingLimit){
 $('track').value=Math.min(100,100*spent/spendingLimit)
 $('track').style.accentColor=spent>spendingLimit?'#bd405e':'#694ae3'
 }
}
$('targetBtn').onclick=()=>{$('limitInput').value=spendingLimit/100||'';$('goalBox').showModal()}
$('applyLimit').onclick=()=>{
 const input=$('limitInput')
 if(!input.reportValidity()||!Number.isSafeInteger(Math.round(input.valueAsNumber*100)))return
 spendingLimit=Math.round(input.valueAsNumber*100);refreshPace();if(typeof drawHome==='function')drawHome();$('goalBox').close()
}
$('zeroLimit').onclick=()=>{spendingLimit=0;refreshPace();if(typeof drawHome==='function')drawHome();$('goalBox').close()}
const pack=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.slice(i,i+8192));return btoa(s)}
const unpack=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
async function derive(pass,salt){
 const raw=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function seal(snapshot,pass){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await derive(pass,salt),new TextEncoder().encode(JSON.stringify(snapshot)))
 return JSON.stringify({when:Date.now(),salt:pack(salt),iv:pack(iv),cipher:pack(new Uint8Array(data))})
}
async function unseal(text,pass){
 const record=JSON.parse(text)
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:unpack(record.iv)},await derive(pass,unpack(record.salt)),unpack(record.cipher))
 return JSON.parse(new TextDecoder().decode(raw))
}
function returnCard(){
 try{
 let record=JSON.parse(localStorage.getItem(workspaceKey))
 $('returning').hidden=!record
 if(record)$('stamp').textContent='Saved on this device · '+new Date(record.when).toLocaleString()
 }catch{$('returning').hidden=false}
}
function lockDialog(save,backup=null){
 const dialog=$('locker')
 $('secret').value=$('repeat').value=$('feedback').textContent=''
 $('repeat').hidden=!save
 $('lockTitle').textContent=save?'Save workspace':'Welcome back'
 $('lockCopy').textContent=save?'Encrypt transactions, file names, edits, purchase plan, budget inputs, goals and your target in this browser. This replaces any previous save. Use a separate password of at least 12 characters. There is no password recovery. People profiles are stored separately without this password.':'Enter your workspace password to restore your last save.'
 $('proceed').textContent=save?'Save encrypted copy':'Open workspace'
 $('proceed').onclick=async()=>{
 const pass=$('secret').value
 if(save&&(pass.length<12||pass!==$('repeat').value)){$('feedback').textContent='Use at least 12 characters and match both passwords.';return}
 $('proceed').disabled=true
 try{
 if(save){
 if(localStorage.getItem(workspaceKey)&&!confirm('Replace the previously saved workspace on this device?'))return
 const text=await seal({schema:2,failures,localRules,purchase,books,goals:targets,customPool,inputs:[$("method").selectedIndex,...["salary","reserve","amount","rate"].map(id=>$(id).value)],spendingLimit,period:$('period').value,currency:$('cur').value},pass)
 if(!dialog.open)return
 localStorage.setItem(workspaceKey,text)
 unsaved=false;coverage();returnCard()
 $('exportCopy').hidden=false
 $('savedDownload').hidden=false
 $('saveLocal').textContent='Last saved '+new Date().toLocaleTimeString()+' · Save again'
 }else{
 const snap=await unseal(backup||localStorage.getItem(workspaceKey),pass)
 if(![undefined,2].includes(snap.schema)||!snap.books?.some(b=>b.on&&b.rows?.length)||!Array.from($('cur').options).some(o=>o.value===snap.currency))throw Error()
 for(const b of snap.books){
 if(!b.rows.length||b.unit&&b.unit!==snap.currency)throw Error()
 if(!snap.schema)b.legacy=true
 b.unit=snap.currency
 for(const t of b.rows){
 if(!/^\d{4}-\d\d-\d\d$/.test(t.d)||new Date(t.d).toISOString().slice(0,10)!==t.d||typeof t.n!=='string'||!Number.isSafeInteger(t.v)||![...names,'Credit','Transfer','Own account'].includes(t.c))throw Error()
 }
 }
 if((books.length||failures.length)&&!confirm('Replace the current session? Unsaved changes will be lost. Your saved copy remains unchanged.'))return
 
 if(!dialog.open)return
 failures=snap.failures||[];localRules=snap.localRules||[];undoEdit=null;$('undoCat').hidden=true
 unsaved=!!backup; $('batchUnit').value=snap.currency
 if(snap.inputs){$('method').selectedIndex=snap.inputs[0];['salary','reserve','amount','rate'].forEach((id,i)=>$(id).value=snap.inputs[i+1])}
 customPool=snap.customPool??null;targets=snap.goals||[];buildGoals();restorePurchase(snap.purchase);books=snap.books;books.forEach(b=>b.rows.forEach(correctDining));spendingLimit=snap.spendingLimit;$('cur').value=snap.currency
 selectors();combine();choose(Array.from($('period').options).some(o=>o.value===snap.period)?snap.period:'all');tab(false);coverage()
 }
 dialog.close()
 }catch{$('feedback').textContent=save?'Save failed. Check browser storage space and permissions.':'Could not open this copy. Check your password or re-import the originals.'}
 finally{$('proceed').disabled=false}
 }
 dialog.showModal()
}
$('locker').onclose=()=>{$('secret').value=$('repeat').value=''}
$('saveLocal').onclick=()=>lockDialog(true)
$('unlock').onclick=()=>lockDialog(false)
$('forget').onclick=()=>{if(confirm('Delete the saved workspace from this browser? Saved people remain.')){localStorage.removeItem(workspaceKey);returnCard()}}
returnCard()
const symbols=['M3 10L12 3L21 10V21H14V14H10V21H3Z','M4 20V12M12 20V4M20 20V8','M16 20V18Q16 14 9 14T2 18V20M9 10A4 4 0 1 0 9 2A4 4 0 1 0 9 10M17 4Q23 7 17 10M18 14Q22 15 22 20','M4 5H20V21H4ZM8 3V7M16 3V7M4 10H20M9 15L11 17L16 13','M3 18L10 11L14 15L21 5M14 5H21V12']
symbols.push('M12 2A10 10 0 1 0 12 22A10 10 0 1 0 12 2M8 12L11 15L16 9')
document.querySelectorAll('.tabs button').forEach((b,i)=>{
 b.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" fill="none"><path d="'+symbols[i]+'"/></svg>')
 b.addEventListener('click',()=>window.scrollTo(0,0))
})

const purchaseFields=[['item','Purchase name'],['price','Full price'],['cash','Cash on hand'],['reserve','Emergency reserve (optional)'],['bills','Upcoming bills (optional)'],['monthly','Monthly savings (optional)']]
let purchase={cuts:{}},opportunities=[]
for(const [key,label] of purchaseFields){
 const el=add(add($('buyFields'),'label',label),'input','')
 el.id='buy_'+key
 if(key==='item'){el.maxLength=60;el.placeholder='Phone, bike, holiday…'}
 else{el.type='number';el.step='0.01';el.max=100000000000;el.min=key==='monthly'?-100000000000:0;el.placeholder=['price','cash'].includes(key)?'Required':'0'}
 el.oninput=()=>{purchase[key]=el.value;drawPurchase()}
}
function restorePurchase(state){
 purchase=state||{cuts:{}}
 for(const [k] of purchaseFields)$('buy_'+k).value=purchase[k]||''
}
function purchaseMath(price,cash,reserve,bills,monthly,extra){
 const free=cash-reserve-bills,gap=Math.max(0,price-free)
 const wait=v=>!gap?0:v>0?Math.ceil(gap/v):Infinity
 return {free,gap,base:wait(monthly),better:wait(monthly+extra)}
}
function refreshPurchase(){
 const rows=view||[],count=new Set(rows.map(t=>t.d.slice(0,7))).size
 const root=$('trims');root.replaceChildren()
 opportunities=[]
 if(!count)return
 for(const k of ['Dining','Shopping','Entertainment','Gaming','Travel','Groceries']){
  const avg=Math.floor(-sum(rows.filter(t=>t.c===k&&t.v<0&&!excluded(t)))/count)
  if(!avg)continue
  const label=add(root,'label',''),head=add(label,'div','','row')
  add(head,'b',k);const caption=add(head,'small','')
  const range=add(label,'input','')
  range.type='range';range.min=0;range.max=100;range.step=1;range.value=purchase.cuts[k]||0
  const hint=add(label,'small','')
  opportunities.push({k,avg,caption,hint})
  range.oninput=()=>{purchase.cuts[k]=Number(range.value);drawPurchase()}
 }
 $('averages').textContent=opportunities.length?'Try reducing optional purchases. Monthly averages use '+count+' imported month(s) in the selected view, including partial months. Only include cuts beyond your monthly savings.':'No eligible spending in this view. Select another period or review categories in Overview.'
 drawPurchase()
}
$('resetCuts').onclick=()=>{purchase.cuts={};refreshPurchase()}
function drawPurchase(){
 let extra=0
 for(const {k,avg,caption,hint} of opportunities){
  const pct=purchase.cuts[k]||0,cut=Math.floor(avg*pct/100)
  extra+=cut;caption.textContent='−'+pct+'% · '+money(cut)+' saved'
  hint.textContent=money(avg)+' → '+money(avg-cut)+' / month'
 }
 const years=$('yearsOut');years.replaceChildren()
 add(years,'strong',money(extra)+' extra each month')
 for(const y of [1,3,5]){
  const line=add(years,'div','','growthLine')
  add(line,'span',y+' yr');const rail=add(line,'div','','rail')
  add(rail,'div','','up').style.width=(extra?20*y:0)+'%'
  add(line,'b',money(extra*12*y))
 }
 const box=$('buyResult');box.replaceChildren()
 add(box,'small',purchase.item||'Purchase check')
 const recap=$('cutOutcome');recap.replaceChildren()
 let values=[]
 for(const [k,label] of purchaseFields.slice(1)){
  const v=purchase[k]||(['price','cash'].includes(k)?'':'0'),n=Number(v)
  if(v==null||v===''||!Number.isFinite(n)||n>1e11||n<(k==='monthly'?-1e11:0)||k==='price'&&n<0.01||$('buy_'+k).validity?.valid===false){
   add(box,'strong','Enter '+label.toLowerCase())
   add(box,'p','Enter the price and your cash on hand to see the result. Blank optional amounts count as zero.');return
  }
  values.push(Math.round(n*100))
 }
 const [price,cash,reserve,bills,monthly]=values
 const {free,gap,base,better}=purchaseMath(...values,extra)
 const eta=n=>Number.isFinite(n)?n+' month'+(n===1?'':'s')+' · '+(goalDate(n)||'Beyond 1,000 years'):'No finish date'
 add(box,'strong',!gap?'Within budget today':Number.isFinite(better)?'Ready in '+eta(better):money(gap)+' still needed')
 add(box,'p',money(cash)+' cash − '+money(reserve)+' reserve − '+money(bills)+' bills')
 add(box,'b','Available today · '+money(Math.max(0,free)))
 add(box,'p',gap?'Still needed · '+money(gap)+(free<0?' including '+money(-free)+' to cover bills and reserve':''):'Left after purchase · '+money(free-price))
 if(gap){
  for(const [title,n,v] of [['Current plan',base,monthly],['With spending cuts',better,monthly+extra]]){
   if(!extra&&title==='With spending cuts')continue
   const tile=add(box,'div','','buyTile')
   add(tile,'small',title+' · '+money(v)+'/mo')
   add(tile,'b',eta(n))
   if(Number.isFinite(n))add(tile,'small','Final deposit · '+money(gap-(n-1)*v))
  }
  if(!monthly)add(box,'p','Enter monthly savings to compare your usual timeline.')
  add(recap,'strong',(purchase.item||'Purchase')+' · '+(extra?'With cuts':'Current plan')+' · '+eta(better))
  add(recap,'p',money(monthly)+' monthly savings + '+money(extra)+' cuts = '+money(monthly+extra)+' per month')
  if(Number.isFinite(better)){
   const last=gap-(better-1)*(monthly+extra)
   add(recap,'b',(better===base?'Same finish month':Number.isFinite(base)?(base-better)+' months sooner':'New plan')+' · Final deposit '+money(last))
   if(better>1)add(recap,'p','To finish in '+(better-1)+' month'+(better===2?'':'s')+', save another '+money(Math.ceil(gap/(better-1))-monthly-extra)+' per month.')
  }
  if(better<base)add(box,'strong',Number.isFinite(base)?(base-better)+' months sooner':'Now within reach')
  add(box,'p','To buy in 12 months, set aside '+money(Math.ceil(gap/12))+' monthly.')
 }else if(monthly<0)add(box,'p','Your monthly savings are negative. This check covers today only.')
}

$('seeOutcome').onclick=()=>{
 drawPurchase()
 $('buyResult').focus({preventScroll:true})
 $('buyResult').scrollIntoView({block:'center'})
}
