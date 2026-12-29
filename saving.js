;(()=>{
const day=86400000,iso=t=>new Date(t).toISOString().slice(0,10),today=()=>{let d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())}
function schedule(p){
 let a=Date.parse(p.start),d=new Date(a),n=+p.length,total=Math.round(p.amount*100)
 if(!Number.isInteger(n)||n<1||n>(p.unit==='months'?60:1827)||!Number.isFinite(a)||!(total>=100&&total<=1e10))throw Error('Check the target, start and duration.')
 if(p.unit==='months'){
 let m=d.getUTCMonth()+n
 d.setUTCMonth(m)
 if(d.getUTCMonth()!==m%12)d.setUTCDate(1)
 n=(d-a)/day
 }
 if(total<n)throw Error('Allow at least one paise per day.')
 let rise=p.styleMode!=='equal'&&n>1
 let rows=Array.from({length:n},(_,i)=>({date:iso(a+i*day),v:rise?1+Math.floor((total-n)*(n-1+2*i)/(2*n*(n-1))):Math.floor(total/n)}))
 let rest=total-rows.reduce((s,r)=>s+r.v,0)
 for(let i=n-rest;i<n;i++)rows[i].v++
 const avg=total/n/100
 let step=p.rounding==='auto'?(avg<100?5:avg<500?10:avg<1000?50:avg<=5000?100:500):Number(p.rounding)
 if(step&&step>avg){
 if(p.rounding!=='auto')throw Error('This step exceeds the daily average. Choose Auto or a smaller step.')
 step=avg>=1?1:0
 }
 rows.step=step||0
 if(step){
 const unit=step*100,units=Math.floor(total/unit),extra=total%unit
 let prev=0
 rows.forEach((r,i)=>{
 const k=i+1
 const end=rise?k+Math.round((units-n)*k*(n+k-2)/(2*n*(n-1))):Math.round(units*k/n)
 r.v=(end-prev)*unit
 prev=end
 })
 if(rise)rows.sort((x,y)=>x.v-y.v)
 let adjust=rows.map(r=>r.v).lastIndexOf(Math.floor(units/n)*unit)
 rows[rise||adjust<0?n-1:adjust].v+=extra
 }
 if(p.styleMode==='shuffle'){
 let seed=(total^n^Math.floor(a/day))>>>0
 for(let i=n-1;i>0;i--){
 seed=(Math.imul(seed,1664525)+1013904223)>>>0
 let j=Math.floor(seed/4294967296*(i+1))
 let v=rows[i].v;rows[i].v=rows[j].v;rows[j].v=v
 }
 }
 return rows
}
const key='pf.daily.2',form=$('svForm'),field=k=>form.elements.namedItem(k),put=(k,v)=>$('sv'+k).textContent=v,
money=v=>'₹'+(v/100).toLocaleString('en-IN',{minimumFractionDigits:v%100?2:0,maximumFractionDigits:2}),
fmt=(date,opts={day:'numeric',month:'short',year:'numeric'})=>new Date(date).toLocaleDateString('en-IN',{...opts,timeZone:'UTC'}),
defaults=()=>({goal:'My savings goal',amount:'100000',unit:'months',length:'12',styleMode:'equal',rounding:'auto',start:iso(today())})
let p=defaults(),marked=new Set(),month,rows,months
const storage='This calendar saves automatically in this browser, unencrypted and separate from statement backups. Clearing site data removes it. Checkmarks record savings manually. No money moves.'
put('Storage',storage)
let goals=[],active=0,creating=false,locked={},storageOK=true
function current(){return {p,days:[...marked],locked}}
function selectGoal(i){
 active=i
 const g=goals[i]
 p=g.p;locked={...g.locked};marked=new Set(g.days)
 creating=false;form.hidden=true;put('Change','')
}
try{
 let x=JSON.parse(localStorage.getItem(key)),old=JSON.parse(localStorage.getItem('pf.daily.1'))
 if(x){goals=x.goals;selectGoal(x.active)}
 else if(old){
 p={rounding:'exact',...old.p};marked=new Set(old.days)
 for(let r of schedule(p))if(marked.has(r.date))locked[r.date]=r.v
 }
}catch{storageOK=false;put('Storage','Local goals could not be loaded. Changes are session only.')}
if(!goals.length)goals=[current()]
function save(){
 goals[active]=current()
 if(!storageOK)return
 try{localStorage.setItem(key,JSON.stringify({goals,active}));localStorage.removeItem('pf.daily.1');put('Storage',storage)}catch{put('Storage','Could not save changes. Keep this page open.')}
}
function plan(q,paid){
 const list=schedule(q),dates=new Set(list.map(r=>r.date)),free=list.filter(r=>!Object.hasOwn(paid,r.date))
 if(Object.keys(paid).some(d=>!dates.has(d)))throw Error('Keep all saved dates in the range or create a separate goal.')
 const rest=Math.round(q.amount*100)-Object.values(paid).reduce((a,b)=>a+b,0)
 if(rest<free.length||(!free.length&&rest))throw Error('Keep enough for the remaining days or create a new goal. Your marks are safe.')
 if(free.some(r=>!r.v))throw Error('Check the target amount.')
 if(sum(free)!==rest){
 let next
 try{next=schedule({...q,length:free.length,unit:'days',amount:rest/100})}catch{throw Error('Choose Auto or Exact for the remaining deposits.')}
 free.forEach((r,i)=>r.v=next[i].v);list.step=next.step
 }
 for(let r of list)if(Object.hasOwn(paid,r.date))r.v=paid[r.date]
 return list
}
function init(){
 $('svPick').replaceChildren(...goals.map((g,i)=>new Option((i+1)+' · '+g.p.goal,i)))
 $('svPick').value=active
 rows=plan(p,locked);months=[...new Set(rows.map(r=>r.date.slice(0,7)))]
 $('svMonth').replaceChildren(...months.map(m=>new Option(fmt(m+'-01',{month:'long',year:'numeric'}),m)))
 jump()
}
$('svPick').onchange=e=>{selectGoal(+e.target.value);save();init()}
$('svNew').onclick=()=>{creating=true;edit({...defaults(),goal:'Goal '+(goals.length+1)})}
function jump(){
 let now=iso(today()).slice(0,7)
 month=months.includes(now)?now:now<months[0]?months[0]:months.at(-1)
 render()
}
const sum=list=>list.reduce((s,r)=>s+r.v,0),done=r=>marked.has(r.date)
function config(q,list){
 let mode={equal:'Standard',rise:'Dynamic',shuffle:'Shuffle'}[q.styleMode]
 let step=list.step,adj=step&&list.find(r=>r.v%(step*100))
 return mode+' · '+(q.rounding==='auto'?'Auto · ':'')+(step?'₹'+step+' steps':'Exact to paise')+(adj?' · '+money(adj.v)+' on '+fmt(adj.date)+' to balance the total':'')
}
document.querySelector('.svHero')?.append(document.querySelector('div.svPace'))
function render(){
 let now=iso(today()),all=sum(rows),saved=sum(rows.filter(done)),left=all-saved,available=rows.filter(r=>r.date>=now&&!done(r)).length,
 delta=saved-sum(rows.filter(r=>r.date<now)),pct=saved/all*100,
 slice=rows.filter(r=>r.date.startsWith(month)),idx=months.indexOf(month)
 put('Title',p.goal);put('Goal','GOAL  ·  '+money(all));put('Saved',money(saved)+' saved')
 put('Pct',(left?Math.min(99.9,Math.round(saved*1000/all)/10):100)+'% complete');$('svFill').style.width=pct+'%'
 put('Left',money(left));put('Count',rows.filter(done).length+' / '+rows.length)
 put('Pace',!left?'Goal reached!':now>rows.at(-1).date?'Plan ended':now<rows[0].date?'Starts '+fmt(rows[0].date):delta<0?money(-delta)+' behind through yesterday':'On track')
 put('Note',!left?'Every day is marked.':available?'Aim for about '+money(rows.step&&left>=100*available?Math.ceil(left/available/100)*100:Math.ceil(left/available))+' over '+available+' unmarked days from '+fmt(now<rows[0].date?rows[0].date:now)+' to finish on time.':'Mark missed deposits or edit your goal.')
 put('Daily',config(p,rows)+' · '+fmt(rows[0].date)+' – '+fmt(rows.at(-1).date))
 $('svMonth').value=month;$('svPrev').disabled=!idx;$('svNext').disabled=idx===months.length-1
 put('MonthSum',money(sum(slice.filter(done)))+' of '+money(sum(slice))+' saved this month')
 let grid=$('svGrid');grid.replaceChildren()
 const firstDay=new Date(month+'-01T00:00:00Z'),lead=(firstDay.getUTCDay()+6)%7
 for(let i=0;i<lead;i++){let b=document.createElement('button');b.disabled=true;b.className='offMonth';b.setAttribute('aria-hidden','true');grid.append(b)}
 const startDay=slice.length?Number(slice[0].date.slice(-2)):1
 for(let d=1;d<startDay;d++){let b=document.createElement('button');b.disabled=true;b.className='offMonth';b.textContent=d;b.title='Before goal start';grid.append(b)}
 for(let r of slice){
 let b=document.createElement('button'),val=money(r.v),label=fmt(r.date)+' · '+val
  b.title=r.date>now?label+' · Future day, tap to mark saved early':label;if(r.date>now)b.classList.add('futureDay');b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',done(r))
 if(r.date===now)b.setAttribute('aria-current','date')
 b.textContent=(done(r)?'✓ ':'')+Number(r.date.slice(-2))
 let s=document.createElement('span')
 s.textContent=val.length>(grid.clientWidth<530?5:10)?'₹'+(r.v/100).toLocaleString('en-IN',{notation:'compact',maximumFractionDigits:1}):val
 b.append(s);grid.append(b)
 b.onclick=()=>{
 if(done(r)){marked.delete(r.date);delete locked[r.date]}else{marked.add(r.date);window.pfUsage?.('saving_mark');locked[r.date]=r.v}
 save();rows=plan(p,locked);render();put('Change',label+(done(r)?' saved':' undone')+' · '+money(sum(rows.filter(done)))+' saved in total')
 if(done(r)){let undo=document.createElement('button');undo.textContent='Undo';undo.onclick=()=>grid.children[[...grid.children].findIndex(x=>x.getAttribute('aria-label')===label)]?.click();$('svChange').append(undo)}
 grid.querySelector('[aria-label="'+label+'"]')?.focus({preventScroll:true})
 }
 }
 const dim=new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).getUTCDate(),endDay=slice.length?Number(slice.at(-1).date.slice(-2)):0
 for(let d=endDay+1;d<=dim;d++){let b=document.createElement('button');b.disabled=true;b.className='offMonth';b.textContent=d;b.title='After goal end';grid.append(b)}
}
function preview(){
 field('length').max=field('unit').value==='months'?60:1827
 try{
 if(!form.checkValidity())throw Error('Enter a valid amount, start date and duration.')
 let q=Object.fromEntries(new FormData(form)),list=plan(q,creating?{}:locked)
 let values=list.map(r=>r.v),low=Math.min(...values),high=Math.max(...values)
 put('Preview',config(q,list)+' · '+list.length+' days · '+money(low)+(low===high?' per day':' to '+money(high))+' · Total '+money(sum(list))+' · Ends '+fmt(list.at(-1).date))
 return q
 }catch(e){put('Preview',e.message)}
}
form.oninput=form.onchange=preview
function edit(g){for(let k of Object.keys(defaults()))field(k).value=g[k];form.hidden=false;preview();field('goal').focus()}
$('svEdit').onclick=()=>{creating=false;edit(p)}
$('svCancel').onclick=()=>{creating=false;form.hidden=true}
form.onsubmit=e=>{
 e.preventDefault();let q=preview();if(!q)return
 if(creating){window.pfUsage?.('goal_create');active=goals.length;marked=new Set();locked={}}
 creating=false;p=q;save();form.hidden=true;init();put('Change','Goal saved.')
}
$('svPrev').onclick=()=>{month=months[months.indexOf(month)-1];render()}
$('svNext').onclick=()=>{month=months[months.indexOf(month)+1];render()}
$('svMonth').onchange=e=>{month=e.target.value;render()}
$('svToday').onclick=jump
$('svClear').onclick=()=>{if(confirm('Clear all checkmarks?')){marked.clear();locked={};save();init();put('Change','Progress reset.')}}
$('svForget').onclick=()=>{if(confirm('Delete this goal and its checkmarks from this browser?')){
 goals.splice(active,1)
 if(!goals.length){goals=[{p:defaults(),days:[],locked:{}}];selectGoal(0);try{localStorage.removeItem(key);localStorage.removeItem('pf.daily.1')}catch{put('Storage','Could not delete local goal.')}}
 else{selectGoal(0);save()}
 init();put('Change','Goal deleted.')
}}
let hidden=[]
window.hideSavings=()=>{for(let [el,h] of hidden)el.hidden=h;hidden=[];$('saving').hidden=true;$('savingTab').className=''}
$('savingTab').onclick=$('openSavings').onclick=()=>{window.pfUsage?.('savings_open');
 if(!$('dashboard').hidden){
 tab(false);$('overview').hidden=true;$('home').className='';$('savingTab').className='main'
 hidden=[$('patternBox'),$('period').parentElement,$('status'),$('coverage'),$('title')].map(el=>[el,el.hidden])
 hidden.forEach(([el])=>el.hidden=true)
 }
 $('start').hidden=true;$('saving').hidden=false;init();window.scrollTo(0,0)
}
$('svExit').onclick=()=>{window.hideSavings();if($('dashboard').hidden)$('start').hidden=false;else tab(false)}
window.addEventListener('resize',()=>{if(!$('saving').hidden&&rows)render()})
})()
