let nickname=''
try{nickname=localStorage.getItem('pf.nickname')||''}catch{}
const homePanel=$('welcome'),planPage=$('planPage')
const goalAnchor=document.createComment('goal position'),purchaseAnchor=document.createComment('purchase position')
$('goals').before(goalAnchor);$('decision').before(purchaseAnchor)
function leavePlan(){
 if(!planPage.hidden){
 goalAnchor.after($('goals'));purchaseAnchor.after($('decision'));planPage.hidden=true
 }
 $('planning').className=''
}
function showPlan(){
 tab(false);$('overview').hidden=true;$('home').className=''
 $('planning').className='main';$('title').textContent='Plan'
 planPage.hidden=false;planPage.append($('goals'),$('decision'))
 plan()
 window.scrollTo(0,0)
}
$('planning').onclick=showPlan
$('quickGoals').onclick=showPlan

$('allTx').onclick=()=>{$('filter').selectedIndex=0;$('query').value='';list();$('activity').scrollIntoView()}
function popup(title){
 $('popupTitle').textContent=title
 const area=$('answers');area.replaceChildren();$('pocket').showModal();return area
}
$('hello').onclick=()=>{
 const area=popup('Personalise your greeting')
 const input=add(add(area,'label','First name'),'input','')
 input.value=nickname;input.maxLength=30
 add(area,'p','Saved in this browser. Clear the name to remove it.')
 add(area,'button','Save','main').onclick=()=>{
 nickname=input.value.trim()
 try{localStorage.setItem('pf.nickname',nickname)}catch{}
 $('pocket').close();drawHome()
 }
}
function homeTotals(rows){
 const clean=rows.filter(t=>!excluded(t)),income=sum(clean.filter(t=>t.v>0)),spent=-sum(clean.filter(t=>t.v<0))
 return {income,spent:spent||0,net:income-spent}
}
function drawHome(){
 if(!view?.length)return
 $('filesTab').hidden=false
 if(!planPage.hidden){plan();return}
 if($('overview').hidden)return
 const now=new Date(),hour=now.getHours(),m=view[0].d.slice(0,7),monthRows=view.filter(t=>t.d.startsWith(m))
 const {income,spent,net}=homeTotals(view),current=homeTotals(monthRows)
 const [year,month]=m.split('-').map(Number)
 const days=new Date(year,month,0).getDate(),live=year===now.getFullYear()&&month===now.getMonth()+1
 const budget=spendingLimit||current.income
 const available=Math.max(0,budget-current.spent)
 const daily=Math.floor(available/(live?days-now.getDate()+1:days))
 $('title').textContent='Home'
 $('hello').textContent='Good '+(hour<12?'morning':hour<17?'afternoon':'evening')+(nickname?', '+nickname:'')+'  ✎'
 const wallet=$('wallet'),vit=$('vitals'),nudges=$('nudges'),recent=$('latestRows')
 for(const el of [wallet,vit,nudges,recent])el.replaceChildren()
 const gap=current.spent-budget
 const headline=available?'Estimated available to spend':gap>0&&budget?(spendingLimit?'Over monthly limit':'Expenses above imported credits'):'Monthly expenses'
 const note=available?(daily?money(daily)+(live?' per remaining day':' per day averaged over the month'):'Less than '+money(1)+' per day'):!budget?'No credits imported · Set a spending limit':gap>0?money(current.spent)+' spent against '+money(budget)+(spendingLimit?' limit':' in credits'):(spendingLimit?'Monthly limit reached':'Expenses equal imported credits')
 add(wallet,'small',monthLabel(m)+' · '+headline)
 add(wallet,'strong',money(available||(budget&&gap>0?gap:current.spent)))
 const detailLine=add(wallet,'b',note)
 if(!available)detailLine.style.color='#ffe1b7'
 add(wallet,'small',(failures.length?'Incomplete imports · ':'')+'Imported activity only. Bank balance and unpaid bills are excluded.')
 const details=add(wallet,'details','')
 add(details,'summary',spendingLimit?'Based on spending limit':'Based on imported cash flow')
 add(details,'p',money(budget)+(spendingLimit?' limit':' in credits')+' less '+money(current.spent)+' spent in the latest selected month. Excludes marked transfers. This estimate cannot verify your bank balance or unpaid bills.')
 add(details,'button','Edit spending limit').onclick=()=>$('targetBtn').click()
 const stats=add(wallet,'div','','homeStats')
 for(const [k,v] of [['Money in',income],['Expenses',spent],[net<0?'Deficit':'Net saved',net]]){
 let cell=add(stats,'div','');add(cell,'small',k);add(cell,'b',money(v))
 }
 add(wallet,'small','Totals for '+($('period').selectedOptions[0]?.textContent||'selection'))
 add(vit,'h2','Cash-flow score')
 const score=income?Math.max(0,Math.min(100,Math.round(100*net/income))):null
 add(vit,'small',coverageText()+' · '+view.filter(excluded).length+' transfers excluded · Partial months possible')
 const ring=add(vit,'div','','scoreRing')
 ring.style.setProperty('--fill',(score||0)+'%')
 add(ring,'b',score===null?'—':score+' / 100')
 let why=add(vit,'details','')
 add(why,'summary','Cash flow score · How it works')
 add(why,'p','Share of imported credits left after expenses in the selected period, rounded and floored at zero. No score without credits. This simple indicator excludes marked transfers and does not assess debt, assets or creditworthiness.')
 const alerts=[]
 const prev=new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7)
 const food=rows=>-sum(rows.filter(t=>t.v<0&&t.c==='Dining'))
 const dining=food(monthRows),before=food(data.filter(t=>t.d.startsWith(prev)))
 function tip(icon,msg,fn){alerts.push(msg);let b=add(nudges,'button','');add(b,'span',msg);add(b,'span','›','chev');b.onclick=fn}
 if(dining||before)tip('',monthLabel(m)+' dining · '+money(dining)+(before?' ('+Math.round((dining-before)*100/before)+'% vs '+monthLabel(prev)+')':''),()=>{choose(m);selectScope('Dining');focusPeople()})
 const optional=monthRows.filter(t=>['Dining','Shopping','Entertainment','Gaming'].includes(t.c)&&t.v<0)
 if(optional.length)tip('','A 10% cut in optional purchases could free '+money(Math.round(-sum(optional)/10))+' in '+monthLabel(m),()=>{$('decision').open=true;$('decision').scrollIntoView()})
 const g=targets.find(t=>t.cost>t.saved)||targets.find(t=>t.cost)
 tip('',g?g.name+' · '+Math.min(100,Math.floor(g.saved*100/g.cost))+'% saved':'Set your first savings goal',showPlan)
 tip('',spendingLimit?(current.spent>budget?money(current.spent-budget)+' over your limit':money(available)+' left in your limit'):'Set a monthly spending limit',()=>$('targetBtn').click())
 add(nudges,'small','Based on imported dates only. Months may be incomplete.')
 $('bell').onclick=()=>{const a=popup('Your updates');for(let msg of alerts)add(a,'p',msg);add(a,'small','Last transaction · '+view[0].d)}
 for(const t of view.slice(0,4)){
 const btn=add(recent,'button','','homeTx'),name=add(btn,'div',profileRecipient(t.n).label)
 add(name,'small',t.d+' · '+t.c)
 add(btn,'b',(t.v>0?'+':'')+money(t.v),t.v>0?'incoming':'')
 btn.onclick=()=>{const a=popup('Transaction details');trace(a,t);add(a,'strong',money(t.v));for(const s of [t.n,t.d,t.time,t.c,t.ref,t.file])if(s)add(a,'p',s)}
 }
}
$('quickAsk').onclick=()=>{
 const area=popup('Ask Pocket')
 add(area,'p','Ask by voice or type. Totals use the selected period and exclude marked transfers.')
 const bar=add(area,'div','','voiceBar')
 const mic=add(bar,'button','','voiceMic');mic.type='button';mic.setAttribute('aria-label','Speak a command')
 mic.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>'
 const lang=add(bar,'select','','voiceLang');lang.setAttribute('aria-label','Voice language')
 lang.innerHTML='<option value="en-IN">English (India)</option><option value="ta-IN">Tamil</option>'
 const status=add(area,'p','','voiceStatus');status.setAttribute('role','status')
 let form=add(area,'form','','voiceForm'),input=add(form,'input','')
 input.placeholder='Travel and dining evlo?';input.setAttribute('aria-label','Ask Pocket command')
 add(form,'button','Ask','main')
 const chips=add(area,'div','','pills'),answer=add(area,'div','','voiceAnswer')
 add(area,'small','Voice uses your browser speech recognition (English/Tamil if supported); depending on the browser, audio may be processed by its speech service. No TinyASR model is bundled — it is too heavy for this web app with no guaranteed download source — so typing always works and stays on this device.')
 function line(label,value){const r=add(answer,'div','','voiceRow');add(r,'span',label);add(r,'b',money(value))}
 function ask(){
  answer.replaceChildren()
  const cmd=parseVoiceCommand(input.value,names)
  const rows=(view||[]).filter(t=>!excluded(t))
  if(cmd.type==='empty'){add(answer,'p','Try “travel and dining”, “total expense”, or “Milano is Dining”.');return}
  if(cmd.type==='correction-needs-name'){add(answer,'p','Which payment? Say the name too — for example, “Milano is Dining”.');return}
  if(cmd.type==='correction'){
   const all=books.flatMap(b=>b.rows).filter(t=>t.v<0&&!excluded(t))
   const q=cmd.target.toLowerCase()
   let hits=all.filter(t=>recipient(t.n).label.toLowerCase()===q||recipient(t.n).key===q)
   if(!hits.length)hits=all.filter(t=>recipient(t.n).label.toLowerCase().includes(q)||t.n.toLowerCase().includes(q))
   if(!hits.length){add(answer,'p','No payment matching “'+cmd.target+'” found. Check the name and try again.');return}
   const keys=[...new Set(hits.map(t=>recipient(t.n).key))]
   const targets=all.filter(t=>keys.includes(recipient(t.n).key))
   const previous=targets.map(t=>[t,t.c,t.manualCategory,t.before]),oldRules=localRules.slice()
   undoEdit=()=>{for(const [t,c,m,b] of previous){t.c=c;t.manualCategory=m;t.before=b}
    localRules=oldRules;try{localStorage.setItem('pf.rules.v1',JSON.stringify(localRules))}catch{}}
   $('undoCat').hidden=false
   for(const t of targets){t.c=cmd.category;t.manualCategory=true;delete t.before}
   localRules=localRules.filter(r=>!keys.includes(r.key))
   for(const key of keys)localRules.push({key,category:cmd.category})
   try{localStorage.setItem('pf.rules.v1',JSON.stringify(localRules))}catch{}
   dirty();render()
   add(answer,'strong','Done · '+targets.length+' payment'+(targets.length===1?'':'s')+' moved to '+cmd.category)
   add(answer,'p','Remembered on this device for future imports. Undo is available above the dashboard.')
   return
  }
  if(cmd.type==='categories'){
   const result=voiceTotals(rows,cmd.categories)
   for(const part of result.parts)line(part.category+' · '+part.count+' payment'+(part.count===1?'':'s'),part.total)
   if(result.parts.length>1)line('Combined total',result.total)
   return
  }
  if(cmd.type==='expense'){line('Total expense',voiceTotals(rows,[]).expense);return}
  if(cmd.type==='income'){line('Total income',voiceTotals(rows,[]).income);return}
  if(cmd.type==='largest'){
   const t=rows.filter(x=>x.v<0).slice().sort((a,b)=>a.v-b.v)[0]
   add(answer,'p',t?t.n+' · '+money(-t.v)+' · '+t.d:'No payments');return
  }
  const matches=rows.filter(t=>[t.n,t.c,profileRecipient(t.n).label].some(x=>x.toLowerCase().includes(cmd.query)))
  if(!matches.length){add(answer,'p','No matches. Try a name or category.');return}
  const totals=homeTotals(matches)
  add(answer,'strong',matches.length+' matches · Sent '+money(totals.spent)+' · Received '+money(totals.income))
  for(const t of matches.slice(0,30))add(answer,'p',t.d+' · '+t.n+' · '+money(t.v))
  if(matches.length>30)add(answer,'small','Showing first 30 of '+matches.length+' matches.')
 }
 form.onsubmit=e=>{e.preventDefault();ask()}
 for(const q of ['Travel and dining','Total expense','Total income','Dining'])
  add(chips,'button',q).onclick=()=>{input.value=q;ask()}
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
 if(!Recognition){
  mic.disabled=true;status.textContent='Voice is not supported in this browser — type your command instead.'
 }else{
  let rec=null,listening=false
  mic.onclick=()=>{
   if(listening){rec?.stop();return}
   rec=new Recognition();rec.lang=lang.value;rec.interimResults=true;rec.maxAlternatives=1
   rec.onstart=()=>{listening=true;mic.classList.add('listening');mic.setAttribute('aria-label','Stop listening');status.textContent='Listening… speak now'}
   rec.onresult=e=>{
    let text='';for(const r of e.results)text+=r[0].transcript
    input.value=text
    if(e.results[e.results.length-1].isFinal)ask()
   }
   rec.onerror=e=>{status.textContent=e.error==='not-allowed'?'Microphone permission was denied — type instead.':'Voice did not catch that — try again or type.'}
   rec.onend=()=>{listening=false;mic.classList.remove('listening');mic.setAttribute('aria-label','Speak a command');if(status.textContent.startsWith('Listening'))status.textContent=''}
   try{rec.start()}catch{status.textContent='Voice could not start — type instead.'}
  }
 }
 input.focus()
}
$('firstName').value=nickname
$('firstName').oninput=()=>{
 nickname=$('firstName').value.trim()
 try{localStorage.setItem('pf.nickname',nickname)}catch{}
}
function greetingPreview(){
 $('namePreview').textContent=nickname?'Welcome, '+nickname+'!':''
}
greetingPreview()
const updateName=$('firstName').oninput
$('firstName').oninput=()=>{updateName();greetingPreview()}
