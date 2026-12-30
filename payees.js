function likelyPerson(n){
 const {label}=recipient(n)
 // Merchant / eatery / stay names are never people, even when the bank
 // truncates them (e.g. "TVK CASU" for casual dining, "HOUSE OF ...").
 if(/\b(?:p2m|health|healthcare|hotels?|lodge|lodging|inn|suites?|resorts?|homestays?|restaurants?|cafe|cafes|cafeteria|tiffins?|bakery|bakeries|bakers|foods?|kitchens?|biryani|pizzeria|pizza|burgers?|mess|canteen|dhaba|eatery|eateries|grills?|sweets?|juices?|coffee|tea|chai|dosa|idli|meals?|snacks?|casual|dining|bistro|diner|trattoria|kebab|shawarma|momos?|catering|caterers|confectionery|desserts?|gelato|kulfi|chaat|milano|italiano|italia|agoda|district|booking|oyo|merchant|stores?|shop|enterprises|traders|mart|limited|pvt|ltd|private|services|solutions|online|bank|paytm|phonepe|gpay|google pay|bhim|amazon pay|cred|mobikwik|whatsapp|navi|super\.money|super money|technologies|payments?|recharge|unknown|india|com|retail|station|centre|center|medical|agency|bill|auto|cash|atm|fee|market|industries|company|sons|textiles|jewellers|jewelers|travels|tours|digital|motors|sales|silks|kirana|hardware|electronics|hostel|bhavan|subway|barbeque|zostel|marriott|hilton|hyatt|radisson|fabhotel|self)\b/i.test(label)||/\bp2m\b/i.test(n))return false
 if(/\bhouse\s+of\b/i.test(label)||/^(?:shree|shri|sri)\s+\p{L}{1,2}$/iu.test(label))return false
 // Truncated merchant keywords: a token of 4+ letters that is a strict
 // prefix of a merchant word (casu<casual, restau<restaurant, hote<hotel).
 const merchantWords=['restaurant','casual','cafeteria','tiffin','biryani','pizzeria','eatery','canteen','kitchen','hotel','lodging','resort','homestay','coffee','burger','dining','hostel','dhaba','bakery','sweets','juice','grill','mess','cafe','pizza']
 if(label.toLowerCase().split(/[^a-z]+/).some(w=>w.length>=4&&merchantWords.some(k=>k.length>w.length&&k.startsWith(w))))return false
 if(/\bp2p\b/i.test(n))return true
 if(!/^[\p{L}\p{M}.'’-]+(?:\s+[\p{L}\p{M}.'’-]+){0,5}$/u.test(label))return false
 return /\b(?:mr|mrs|ms|shri|smt)\.?\s+\p{L}/iu.test(n)||/^(?:paid to|sent to|transferred to|money sent to)\s/i.test(n.trim())||(/\b(?:upi|imps|neft|rtgs)\b/i.test(n)&&label.includes(' '))
}
function recipient(n){
 const original=n
 n=n.replace(/\s+/g,' ').trim()
 const fallback=n.match(/[\w.-]+@[\w.-]+/i)?.[0].toLowerCase()
 n=n.replace(/[\s(/-]*value\s*date\b.*$/i,'').trim().replace(/^(?:to|by)\s+transfer\s*[-/]\s*/i,'')
 n=n.trim().replace(/^(?:paid to|sent to|money sent to|transferred to|received from)\s+/i,'').replace(/\s+via\s+(?:phonepe|google pay|gpay|paytm|bhim|amazon\s*pay|cred|mobikwik|whatsapp(?: pay)?|navi|super\.money)\s*$/i,'').replace(/^(?:phonepe|google pay|gpay|paytm|bhim|amazon\s*pay|cred|mobikwik|whatsapp(?: pay)?|navi|super\.money)\s*[\/:]\s*/i,'')
 const handle=n.match(/[\w.-]+@[\w.-]+/i)?.[0].toLowerCase()||fallback
 const parts=n.trim().split(/[\/|:]+|\s*-\s*(?=\d{7,}\b)|(?<=\d{7})-\s*/).map(s=>s.trim())
 let label=parts.find(s=>s&&!/^(?:upi|dr|cr|p2[amp]|neft|imps|rtgs|utr|payment|to|from|transfer|[a-z]{0,6}\d{6,})$/i.test(s)&&!s.includes('@'))
 label=(label||handle||n||original).replace(/^(?:mr|mrs|ms|shri|smt)\.?\s+/i,'').replace(/\s+/g,' ').trim()
 if(/^(mr|mrs|ms|shri|smt|upi|dr|cr)\.?$/i.test(label))label=handle||"Unknown UPI"
 return {label,key:handle||label.toLowerCase(),handle}
}
function groupBy(rows,key){
 const groups=new Map()
 for(const x of rows){let k=key(x);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)}
 return [...groups]
}
function rank(rows){return groupBy(rows,x=>profileRecipient(x.n).key).sort((a,b)=>sum(a[1])-sum(b[1]))}
function mark(rows,own){
 for(let x of rows){
 if(own&&x.c!=='Own account'){x.before=x.c;x.c='Own account'}
 else if(!own&&x.c==='Own account'){x.c=x.before||item(x.d,x.n,x.v).c;delete x.before}
 }
}
function add(parent,tag,text,cls=''){
 let el=document.createElement(tag);el.className=cls;el.textContent=text;parent.append(el);return el
}
function amountRow(parent,tag,title,value){
 let line=add(parent,tag,'','row payline')
 add(line,'span',title);add(line,'b',money(value));return line
}
let chosen=null
function focusPeople(){
 $('people').scrollIntoView({block:'start'})
}
function showPeople(){
 let panel=$('breakdown'),kind=$('scope').value,own=kind==='Own account'
 panel.replaceChildren()
 let rows=view.filter(x=>x.v<0&&(kind==='All spending'?!excluded(x):x.c===kind))
 let groups=rank(rows),a=groups.find(([key])=>key===chosen)?.[1]
 if(!a)chosen=null
 let total=-sum(rows)
 if(!a){
 add(panel,'h2',kind+' · '+money(total))
 if(kind==='People')add(panel,'p','Suggested personal payments, largest first. Names can overlap. Review Other for unidentified recipients.')
 if(kind==='Other')add(panel,'p','Unclassified payments. Select a recipient to move checked payments to People, Travel or another category.')
 add(panel,'p',own?'Outgoing transfers excluded from spending. Select a recipient to undo.':'Select a total for monthly and daily details. Names may be shortened or shared. Check references before marking your own account.')
 if(!rows.length)add(panel,'p','No outgoing payments for this selection.')
 for(let [key,list] of groups){
 let {label,handle}=profileRecipient(list[0].n),v=-sum(list)
 let btn=amountRow(panel,'button',label,v)
 add(btn.firstChild,'small',[(handle&&handle!==label?handle:''),list.length+' payment'+(list.length===1?'':'s'),Math.round(100*v/total)+'%'].filter(Boolean).join(' · '))
 btn.style.setProperty('--share',100*v/total+'%')
 btn.onclick=()=>{chosen=key;showPeople();focusPeople()}
 }
 return
 }
 let back=add(panel,'button','← All recipients','back')
 back.onclick=()=>{chosen=null;showPeople();focusPeople()}
 let {label,handle}=profileRecipient(a[0].n)
 amountRow(panel,'h2',label,-sum(a))
 if(handle)add(panel,'small',handle)
 add(panel,'p',a.length+' payments · '+kind+' · '+$('period').value)
 let action=add(panel,'button',own?'Undo own account':'Mark as my own account','main')
 add(panel,'p','Applies to checked payments in this view only. Own transfers are excluded from spending. Use Files → Save on device to keep changes.')
 let checks=[]
 if(!own){
 let tools=add(panel,'nav',''),category=add(tools,'select','')
 category.setAttribute('aria-label','Category for checked transactions')
 category.innerHTML=opts(['Choose category',...names])
 let assign=add(tools,'button','Categorize checked')
 assign.disabled=true
 category.onchange=()=>assign.disabled=!category.selectedIndex
 assign.onclick=()=>{
 if(!category.selectedIndex)return
 rememberCategory(checks.filter(([check])=>check.checked).map(([,x])=>x))
 for(let [check,x] of checks)if(check.checked){x.c=category.value;x.manualCategory=true;delete x.before}
 chosen=null;render();focusPeople()
 }
 }
 function refresh(){
 let selected=checks.filter(([box])=>box.checked).map(([,x])=>x)
 action.disabled=!selected.length
 action.textContent=(own?'Undo own account':'Mark as my own account')+' · '+money(-sum(selected))
 }
 for(let [month,entries] of groupBy(a,x=>x.d.slice(0,7))){
 let section=add(panel,'details','');section.open=true
 amountRow(section,'summary',new Date(month+'-01T12:00').toLocaleDateString('en-IN',{month:'long',year:'numeric'}),-sum(entries))
 for(let [d,day] of groupBy(entries,x=>x.d)){
 amountRow(section,'div',new Date(d+'T12:00').toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'}),-sum(day))
 for(let x of day){
 let row=add(section,'label','','row ref'),box=add(row,'input','')
 box.type='checkbox';box.checked=true;checks.push([box,x]);box.onchange=refresh
 add(row,'span',x.n+(x.file?' · '+x.file:''));add(row,'b',money(-x.v));trace(section,x)
 }
 }
 }
 refresh()
 action.onclick=()=>{
 let selected=checks.filter(([box])=>box.checked).map(([,x])=>x)
 rememberCategory(selected);mark(selected,!own);chosen=null
 $('scope').value=own?'All spending':'Own account'
 $('filter').value=own?'All categories':'Own account';$('query').value=''
 render();focusPeople()
 }
}
function selectScope(k){
 chosen=null;$('scope').value=k;$('filter').value=k==='All spending'?'All categories':k
 $('query').value='';showPeople();list()
}
