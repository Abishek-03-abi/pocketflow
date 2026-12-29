const planner=$('planner')
planner.innerHTML='<div class="quick pills"><button id="jumpGoals">My goals</button><button id="jumpStocks">Compare stocks</button><button id="jumpFunds">Indices &amp; funds</button></div><div class="grid"><section><h2>Monthly investment budget</h2><select id="method" aria-label="Budget method"><option>Calculate from spending</option><option>Enter my amount</option></select><div id="auto"><label>Monthly take-home pay<input id="salary" type="number" min="0" step="0.01" placeholder="Use salary credits"></label><label>Reserve and expenses outside these files<input id="reserve" type="number" min="0" placeholder="Enter monthly amount"></label></div><label id="manual" hidden>Monthly investment<input id="amount" type="number" min="0" placeholder="Enter your amount"></label><div id="calc"></div></section><section><h2>Your monthly SIP</h2><label>Assumed annual return (%)<input id="rate" type="number" min="-99" max="100" step="0.1" value="0"></label><div id="basis"></div><div id="projection"></div><p>Month-end deposits, constant annual return, before taxes and charges. A scenario only. Investments can lose value.</p><a href="https://investor.sebi.gov.in/calculators/sip_calculator.html" target="_blank" rel="noreferrer">SEBI SIP calculator ↗</a></section></div><section id="mix"></section><section id="save"><h2>Where could you save?</h2><label>Try reducing selected spending by <b id="percent">10%</b><input type="range" min="0" max="30" step="1" value="10" id="cut"></label><div id="tips"></div></section><section id="goals"></section><section id="stocks"></section><section id="market"><h2>Index performance · India</h2><p>Historical total returns through 30 November 2026 · 1 year absolute, 3 and 5 years annualised. These are index figures, separate from your monthly SIP.</p><div id="bench"></div><p>Research idea · Compare a broad Nifty 50 tracker with growth or oil and gas exposure. The sector index had higher one-year volatility than the Nifty 50 (17.45% versus 14.88%). Review risk and costs before choosing.</p><strong>Optional research only. You can skip these ideas. No return is guaranteed and you may lose money.</strong><p><a href="https://www.niftyindices.com/Index_Dashboard/Index_Dashboard_NOV2026.pdf" target="_blank" rel="noreferrer">Source · NSE Indices, November 2026 ↗</a></p></section><section><h2>Explore Indian investments</h2><p>Search mutual funds for the latest available NAV and trailing annualised returns. Check the date and risk level before making a decision. Past performance cannot predict future returns.</p><form id="lookup"><input type="search" id="fundName" placeholder="Fund name or index" required minlength="3" maxlength="90"> <button class="main">Search funds</button></form><small>Searches send only the fund query or scheme code to MFapi.in. Your account data stays in this tab.</small><div id="results" aria-live="polite"></div><p><a href="https://data.nseindia.com/market-radar" target="_blank" rel="noreferrer">NSE stock market radar ↗</a> · <a href="https://investor.sebi.gov.in/riskometer.html" target="_blank" rel="noreferrer">SEBI fund risk guide ↗</a> · <a href="https://www.mfapi.in/" target="_blank" rel="noreferrer">MFapi.in ↗</a></p></section>'
$('planTab').onclick=()=>{
 tab(false);$('overview').hidden=true;planner.hidden=false;$('title').textContent='Wealth'
 $('home').className='';$('planTab').className='main';plan();if(typeof studio!=='undefined')studio.refresh()
}
function budget(rows,salary,reserve){
 const active=rows.filter(t=>!excluded(t)),months=new Set(rows.map(t=>t.d.slice(0,7))).size
 let wages=sum(active.filter(t=>t.v>0&&/\b(salary|payroll|sal credit|wages)\b/i.test(t.n)))
 let expenses=Math.round(-sum(active.filter(t=>t.v<0))/months)
 let income=salary??Math.round(wages/months)
 return {months,expenses,income,surplus:income-expenses-reserve}
}
function future(payment,rate,years){
 const r=Math.pow(1+rate/100,1/12)-1
 return Math.round(payment*(r?Math.expm1(years*12*Math.log1p(r))/r:years*12))
}
const indexRows=[
 ['Nifty 50',0.82,10.36,10.29],
 ['Nifty Growth Sectors 15',-0.20,8.18,11.84],
 ['Nifty Oil & Gas',-3.83,11.67,10.36],
 ['Nifty Energy',6.75,10,12.05],
 ['Nifty Next 50',7.98,16.45,13.08]]
for(let row of [['Index','1 yr','3 yrs','5 yrs'],...indexRows]){
 let box=add($('bench'),'div','','bench')
 for(let x of row)add(box,'span',typeof x==='string'?x:x.toFixed(2)+'%',x<0?'loss':'')
}
let saving=''
function suggestions(months){
 const pct=+$('cut').value,el=$('tips')
 $('percent').textContent=pct+'%';el.replaceChildren()
 let groups=groupBy(view.filter(t=>t.v<0&&['Dining','Groceries','Shopping','Gaming','Entertainment'].includes(t.c)),t=>['Dining','Groceries'].includes(t.c)?'Food & groceries':t.c)
 if(!groups.some(([k])=>k===saving))saving=''
 let extra=0
 add(el,'p','Average per month over the selected period. Only trim optional purchases. Choose one change to model it, then tap again to undo.')
 for(let [k,rows] of groups.sort((a,b)=>sum(a[1])-sum(b[1]))){
 let avg=Math.round(-sum(rows)/months),v=Math.round(avg*pct/100)
 let btn=add(el,'button','',saving===k?'tip active':'tip')
 add(btn,'b',k+' · '+money(avg)+'/mo')
 add(btn,'small','Try '+money(avg-v)+'/mo · Free up '+money(v)+' monthly or '+money(v*12)+' yearly')
 add(btn,'span',saving===k?'Included ✓':'Try this change →')
 btn.onclick=()=>{saving=saving===k?'':k;plan()}
 if(saving===k)extra=v
 }
 if(!groups.length)add(el,'p','No eligible discretionary categories found. Check uncategorised transactions in Overview.')
 return extra
}
$('cut').oninput=plan
function plan(){

 if(!view?.length)return
 updateMix(0);goalBudget(0)
 let manual=$('method').selectedIndex===1
 $('manual').hidden=!manual;$('auto').hidden=manual
 let calc=$('calc'),p=$('projection');calc.replaceChildren();p.replaceChildren();$('basis').replaceChildren();$('tips').replaceChildren()
 let readMoney=id=>Math.round(Number($(id).value)*100)
 let reserve=readMoney('reserve'),salary=$('salary').value===''?null:readMoney('salary')
 let {months,income,expenses,surplus}=budget(view,salary,reserve)
 let payment=manual?readMoney('amount'):Math.max(0,surplus)
 if((manual?['amount']:['salary','reserve']).some(id=>$(id).validity.badInput||readMoney(id)<0||!Number.isSafeInteger(readMoney(id)))){add(calc,'p','Enter valid non-negative amounts.');return}
 let extra=suggestions(months)
 if(!manual){
 add(calc,'p',months+' months with transactions. Partial months count as full months. Check that all expenses are covered.')
 amountRow(calc,'div',salary===null?'Average salary credits':'Take-home pay',income)
 amountRow(calc,'div','Average spending',expenses)
 amountRow(calc,'div','Additional reserve',reserve)
 if(!income){add(calc,'p','Enter your take-home pay. Other incoming credits are ignored.');return}
 if(surplus<0)amountRow(calc,'div','Monthly shortfall',-surplus)
 }
 add(calc,'small',manual?'Chosen monthly amount':'Estimated monthly amount left')
 add(calc,'h3',money(payment))
 if(!manual)add(calc,'p','Review partial months, emergency savings and missed bills before committing this amount.')
 if(extra){
 payment=manual?payment+extra:Math.max(0,surplus+extra)
 add(calc,'p','If you save '+money(extra)+' more each month, the illustration uses '+money(payment)+' after covering any shortfall.')
 }
 updateMix(payment);goalBudget(payment)
 const basis=$('basis')
 add(basis,'small',manual?'Monthly amount you chose'+(extra?' plus savings':''):'Illustration using all available surplus'+(extra?' after savings':''))
 add(basis,'h3',money(payment)+' / month')
 add(basis,'small','Choose Enter my amount to model a different deposit. Changing the rate affects growth only.')
 let rate=Number($('rate').value)
 if(!$('rate').value||rate<=-100||rate>100){add(p,'p','Use an annual assumption from −99% to 100%.');return}
 for(let years of [3,4,5]){
 let paid=payment*years*12,total=future(payment,rate,years)
 let card=add(p,'div','','scenario')
 amountRow(card,'div',years+' years · projected value',total)
 add(card,'small',money(payment)+' × '+years*12+' deposits = '+money(paid))
 let delta=total-paid
 add(card,'b',(delta<0?'Projected loss ':'Projected gain ')+money(Math.abs(delta)),delta<0?'loss':'profit')
 let bar=add(card,'div','','split')
 bar.style.background='linear-gradient(90deg,#7252df '+(100*Math.min(total,paid)/(Math.max(total,paid)||1))+'%, '+(delta<0?'#de6464':'#22af93')+' 0)'
 
 }
}
for(let id of ['method','salary','reserve','amount','rate'])$(id).oninput=plan
function historyValues(data){
 let points=data.map(t=>({date:t.date,time:Date.parse(t.date.split('-').reverse().join('-')),nav:Number(t.nav)})).filter(t=>Number.isFinite(t.time)&&t.nav>0&&Number.isFinite(t.nav)).sort((a,b)=>b.time-a.time)
 if(!points.length)throw Error()
 let now=points[0]
 return {now,returns:[3,4,5].map(years=>{
 let then=new Date(now.time);then.setUTCFullYear(then.getUTCFullYear()-years)
 let old=points.find(t=>t.time<=+then)
 if(!old||then-old.time>10*86400000)return 'Unavailable'
 return ((Math.pow(now.nav/old.nav,365.25*86400000/(now.time-old.time))-1)*100).toFixed(2)+'%'
 })}
}
let request=0
const ideas=add(planner,'section','')
add(ideas,'h2','Research by fund type')
add(ideas,'p','Choose a search to explore Indian mutual funds. Compare the scheme risk, fees and investment horizon. These searches are independent of your account balance.')
for(let [label,q] of [['Broad equity · Nifty 50','Nifty 50 Index Fund Direct Growth'],['Hybrid · balanced advantage','Balanced Advantage Direct Growth'],['Debt · short duration','Short Duration Direct Growth']]){
 add(ideas,'button',label,'bar').onclick=()=>{$('fundName').value=q;funds();$('lookup').scrollIntoView()}
}
async function funds(code){
 if(!confirm('Send this fund name or code to api.mfapi.in for public data? Statement rows stay on this device.'))return
 let key=++request,area=$('results'),q=$('fundName').value.trim()
 area.replaceChildren();add(area,'p','Checking public fund data…')
 try{
 let response=await fetch('https://api.mfapi.in/mf/'+(code?code:'search?q='+encodeURIComponent(q)),{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)})
 if(!response.ok)throw Error()
 let result=await response.json()
 if(key!==request)return
 area.replaceChildren()
 if(!code){
 let matches=result.filter(x=>/^\d+$/.test(String(x.schemeCode))).slice(0,15)
 add(area,'p',matches.length?'First '+matches.length+' results in provider order. Select a fund to check its history.':'No results. Try a different fund name.')
 for(let x of matches)add(area,'button',x.schemeName,'bar').onclick=()=>funds(String(x.schemeCode))
 }else{
 let {now,returns}=historyValues(result.data)
 add(area,'h2',result.meta.scheme_name)
 add(area,'button','Compare NAV in What if?').onclick=()=>studio.loadFund(result.meta.scheme_name,result.data)
 add(area,'p','NAV ₹'+now.nav+' · '+now.date+' · MFapi.in')
 if(Date.now()-now.time>7*86400000)add(area,'p','Latest available price is more than a week old.')
 returns.forEach((v,i)=>{let row=add(area,'div','','row payline');add(row,'span',(i+3)+'-year annualised NAV change');add(row,'b',v)})
 add(area,'small','Based on NAV only. Cash distributions are excluded. These are historical changes, not SIP returns.')
 }
 }catch{if(key===request){area.replaceChildren();add(area,'p','Live prices could not load. See the dated index comparison above for historical performance.');add(area,'button','Show index comparison').onclick=()=>$('market').scrollIntoView();add(area,'small','Individual fund results may differ from the index.')}}
}
$('lookup').onsubmit=e=>{e.preventDefault();funds()}

const buckets=[
 ['Indian shares','Compare earnings, debt and valuation before choosing individual companies.'],
 ['Index fund SIP','Compare Nifty 50 trackers by cost and tracking difference.'],
 ['Hybrid mutual fund','Check equity exposure and overlap with your other funds.'],
 ['US shares','Compare a broad US fund with individual shares. Currency moves affect returns.'],
 ['Medical reserve','Keep accessible for deductibles, medicines and appointments. Exclude amounts already reserved above.'],
 ['Emergency cash','Set aside funds for unexpected bills or lost income.'],
 ['Insurance premiums','Divide upcoming annual premiums by the months until renewal.'],
 ['Bank deposits','Compare maturity dates and early withdrawal terms.'],
 ['Debt mutual funds','Check credit quality and duration. Values can fall.'],
 ['Gold ETF','Compare costs and tracking error. Gold prices fluctuate.'],
 ['Education','Match the saving period to your fee deadline.'],
 ['Near-term goals','Set aside a monthly amount for known expenses.']
]
const mix=$('mix')
add(mix,'h2','Split your monthly amount')
add(mix,'p','An alternative to the full SIP above. Start with five equal shares or enter your own percentages. A SIP is a recurring contribution method. Both fund rows use monthly deposits.')
const buttons=add(mix,'nav','')
const equal=add(buttons,'button','Five equal shares','main'),clearMix=add(buttons,'button','Clear percentages')
const notice=add(mix,'div','','note'),ribbon=add(mix,'div','','ribbon')
let pool=0
const controls=buckets.map(([name,tip],i)=>{
 let row=add(mix,'div','','bucket'),label=add(row,'span',name+' (%)')
 const color='hsl('+((251+i*133)%360)+' 59% 48%)'
 label.style.borderLeft='4px solid '+color;label.style.paddingLeft='8px'
 let input=add(row,'input','');input.type='number';input.min=0;input.max=100;input.step='0.01';input.value=i<5?'20':'0';input.setAttribute('aria-label',name+' percent');input.oninput=()=>updateMix(pool)
 let output=add(row,'b','');let hint=add(row,'small',tip);hint.style.gridColumn='1/-1'
 return {input,output,color}
})
const outlook=add(mix,'div','')
function splitAmounts(total,weights){
 let used=0,prev=0
 return weights.map(w=>{used+=w;let next=Math.round(total*used/10000),share=next-prev;prev=next;return share})
}
function updateMix(total){
 pool=total;ribbon.replaceChildren();outlook.replaceChildren()
 let weights=controls.map(c=>Math.round(+c.input.value*100)),used=weights.reduce((s,v)=>s+v,0)
 let invalid=controls.some(c=>c.input.validity?.valid===false)||weights.some(v=>!Number.isFinite(v)||v<0||v>10000)
 let amounts=splitAmounts(total,weights),left=total-amounts.reduce((s,v)=>s+v,0)
 notice.className='note'+(invalid||used>10000?' warn':'')
 notice.textContent=invalid?'Use percentages from 0 to 100 with up to two decimals.':money(total)+' monthly · '+used/100+'% assigned · '+(used>10000?'Over budget by '+money(-left)+'. Reduce the percentages to continue.':money(left)+' unassigned')
 controls.forEach(({output,color},i)=>{
 output.textContent=invalid?'—':money(amounts[i])
 if(!invalid&&used<=10000)add(ribbon,'div','').style.cssText='background:'+color+';width:'+weights[i]/100+'%'
 })
 if(invalid||used>10000||!total)return
 add(outlook,'h2','Your fund contributions')
 let rate=+$('rate').value
 for(let i of [1,2]){
 let a=amounts[i]
 amountRow(outlook,'div',buckets[i][0]+' per month',a)
 if(a&&$('rate').value!==''&&rate>=-99&&rate<=100)add(outlook,'p','At the '+rate+'% assumption above · 3 years '+money(future(a,rate,3))+' · 5 years '+money(future(a,rate,5)))
 }
 amountRow(outlook,'div','Medical savings in 12 months',amounts[4]*12)
 add(outlook,'small','Medical savings assume no withdrawals or growth. Fund illustrations are hypothetical. No trade or transfer is made.')
}
for(let btn of [equal,clearMix])btn.onclick=()=>{controls.forEach(({input},i)=>input.value=btn===equal&&i<5?'20':'0');updateMix(pool)}
const stocks=$('stocks')
const screens=[]
function listStocks(title,period,rows,source,url){screens.push({rows,source,url})}
listStocks('India · Nifty constituents','Calendar 2025 price change · rounded',[['Shriram Finance',72],['Maruti Suzuki',54],['Eicher Motors',52],['Hindalco',47],['SBI Life',46],['Bajaj Finance',45],['Bharat Electronics',36],['Bharti Airtel',33],['Tata Steel',30],['Tata Consumer',30],['TCS',-22],['Trent',-40]],'Motilal Oswal · Eagle Eye','https://invest.motilaloswal.com/CMSFile/577837f2-2336-4092-9b0b-8b776a70784b_EAGLE-EYE-20260104-MOSL-EE-PG040.pdf#page=20')
listStocks('US · S&P 500 screen','5-year annualised return through 16 Dec 2026 · 1-year change alongside',[['Comfort Systems · FIX',64.46,19.32],['Palantir · PLTR',57.12,-2.55],['Micron · MU',56.93,245.23],['Bloom Energy · BE',51.74,119.18],['Western Digital · WDC',51.48,99.54],['Howmet · HWM',50.28,20.64],['Vertiv · VRT',47.62,12.88],['Vistra · VST',46.31,-24.46],['Flex · FLEX',44.76,25.38],['Seagate · STX',44.27,98.14]],'Redstone · updated rankings','https://redstonemarkets.com/learn/best-performing-sp-500-stocks-5-years')
const insights=[
 ['Lending','Can vehicle loans grow without a rise in bad loans?','Compare overdue loans and funding costs with loan growth.'],
 ['Cars','Can a richer mix of cars lift profit per vehicle?','Check discounts, dealer inventory and market share.'],
 ['Motorcycles','Are premium bike sales expanding abroad?','Watch export volume and operating margins as competition rises.'],
 ['Metals','Can lower production costs cushion falling metal prices?','Compare aluminium spreads with energy bills and debt.'],
 ['Insurance','Are customers renewing their policies?','Review persistency and new business margins together.'],
 ['Lending','Is growth in consumer credit translating into earnings?','Check credit losses and funding costs per loan.'],
 ['Defence','Can orders convert into profitable deliveries?','Compare receivables with cash collected and order growth.'],
 ['Telecom','Can higher revenue per user fund network expansion?','Track subscriber losses, capital spending and debt.'],
 ['Steel','Can demand support pricing through the next cycle?','Compare profit per tonne with raw material costs.'],
 ['Consumer goods','Are sales rising because customers buy more?','Separate volume growth from price hikes and watch input costs.'],
 ['IT services','Can new contracts turn into revenue growth?','Compare deal wins with client spending and margins.'],
 ['Retail','Are established stores growing alongside new locations?','Check same-store sales and inventory turnover.'],
 ['Building systems','Is the project backlog converting into cash?','Look for rising labour costs and delays.'],
 ['Software','Can recurring contracts support the current valuation?','Check customer concentration and share dilution.'],
 ['Memory chips','Can memory demand support stronger pricing?','Look for rising inventory and excess production capacity.'],
 ['Power systems','Can installations turn into positive cash flow?','Check financing needs, service costs and project delays.'],
 ['Data storage','Can cloud demand lift drive shipments?','Watch pricing pressure and dependence on large buyers.'],
 ['Aerospace','Can aircraft deliveries support parts demand?','Check production bottlenecks and customer concentration.'],
 ['Cooling & power','Can data centre projects sustain demand?','Compare new orders with cancellations and investment needs.'],
 ['Electricity','Will power demand improve generation earnings?','Review hedges, outages and exposure to power prices.'],
 ['Manufacturing','Is higher-value work improving profitability?','Check margins, customer reliance and working capital.'],
 ['Data storage','Is demand for higher-capacity drives expanding?','Check pricing, inventories and debt through the cycle.']
]
let universe=0,horizon=1,pair=[0,1],slot=0
function pctText(v){return (v>0?'+':'')+Number(v.toFixed(2))+'%'}
function compareStocks(){
 stocks.replaceChildren()
 const s=screens[universe],rows=s.rows
 add(stocks,'small','RESEARCH   /   EQUITIES','eyebrow')
 add(stocks,'h2','Compare two companies')
 const controls=add(stocks,'div','','pills')
 for(const [i,label] of ['India · 2025','US · 5 years','US · 1 year'].entries()){
  add(controls,'button',label,(i===0&&!universe||universe&&i===horizon)?'main':'').onclick=()=>{
   if(universe!==Number(i>0))pair=[0,1]
   universe=Number(i>0);horizon=i||1;compareStocks()
  }
 }
 add(stocks,'p',universe?(horizon===1?'Annualised five-year return':'One-year change')+' through 16 Dec 2026 · USD · Selected five-year winners. INR returns can differ with exchange rates.':'Calendar 2025 · Rounded price changes in INR · Selected Nifty stocks. Nifty rose 11% over this period.')
 const cards=add(stocks,'div','','duo')
 pair.forEach((idx,i)=>{
  const card=add(cards,'div','','thesis'),r=rows[idx],v=r[horizon]
  const [sector,why,risk]=insights[idx+(universe?12:0)]
  add(card,'small',(i?'B':'A')+'   /   '+sector)
  const sel=add(card,'select','')
  sel.setAttribute('aria-label','Company '+(i?'B':'A'))
  rows.forEach(([n],j)=>{let o=add(sel,'option',n);o.value=j;o.disabled=pair[1-i]===j})
  sel.value=idx;sel.onchange=()=>{pair[i]=+sel.value;compareStocks()}
  add(card,'strong',pctText(v),v<0?'negative':'positive')
  add(card,'small',universe?(horizon===1?'1 year  ':'5 years annualised  ')+pctText(r[3-horizon]):pctText(v-11).replace('%','')+' percentage points vs Nifty')
  add(card,'b','Investment case to test');add(card,'div',why)
  add(card,'b','What could go wrong?');add(card,'div',risk)
 })
 const delta=rows[pair[0]][horizon]-rows[pair[1]][horizon]
 add(stocks,'p',delta?rows[pair[delta>0?0:1]][0]+' led by '+Number(Math.abs(delta).toFixed(2))+' percentage points over this period.':'Both had the same reported return.','spread')
 const buttons=add(stocks,'div','','pills')
 for(let i of [0,1])add(buttons,'button','Replace '+(i?'B':'A'),slot===i?'main':'').onclick=()=>chooseCompany(i)
 add(stocks,'small','Or tap a chart row to change company '+(slot?'B':'A')+'.')
 const chart=add(stocks,'div','','leaders')
 const max=Math.max(...rows.map(r=>Math.abs(r[horizon])))
 rows.map((r,i)=>[i,r[horizon]]).sort((a,b)=>b[1]-a[1]).forEach(([i,v])=>{
  const b=add(chart,'button','',pair.includes(i)?'selected':'')
  add(b,'span',(pair.includes(i)?(pair[0]===i?'A · ':'B · '):'')+rows[i][0])
  const track=add(b,'div','','rail')
  const fill=add(track,'div','',v<0?'down':'up')
  fill.style.width=Math.abs(v)/max*100+'%'
  add(b,'b',pctText(v))
  b.onclick=()=>{if(pair[1-slot]===i)pair.reverse();else pair[slot]=i;slot=1-slot;compareStocks();stocks.scrollIntoView?.({block:'start'})}
 })
 add(stocks,'p','Historical examples only. Bar length shows magnitude. Red indicates a loss. Check recent filings, cash flow and valuation before deciding. These questions are research prompts. Returns can be negative.')
 let link=add(stocks,'a',s.source+' ↗');link.href=s.url;link.target='_blank';link.rel='noreferrer'
}
compareStocks()
let targets=[],monthlyPool=0,customPool=null
const goalRoot=$('goals')
function goalBudget(v){monthlyPool=v;paintGoals()}
function forecast(g,pool){
 const remaining=Math.max(0,g.cost-g.saved),deposit=Math.floor(pool*g.share/100)
 return {remaining,deposit,n:!remaining?0:deposit?Math.ceil(remaining/deposit):Infinity}
}
function goalDate(n){
 const now=new Date()
 return n>12000?'':new Date(now.getFullYear(),now.getMonth()+n,1).toLocaleDateString('en-IN',{month:'short',year:'numeric'})
}
function cutsFor(rows){
 const months=new Set(rows.map(t=>t.d.slice(0,7))).size||1
 return groupBy(rows.filter(t=>t.v<0&&!excluded(t)&&['Dining','Groceries','Shopping','Entertainment','Gaming','Travel'].includes(t.c)),t=>['Dining','Groceries'].includes(t.c)?'Food & groceries':t.c)
 .filter(([name])=>name!==saving||customPool!==null)
 .map(([name,list])=>[name,Math.round(-sum(list)/months)]).sort((a,b)=>b[1]-a[1])
}
function setMonthly(amount){
 customPool=amount
 $('goalCash').value=amount===null?'':amount/100
 paintGoals()
}
function paintGoals(){
 const pool=customPool??monthlyPool
 let total=targets.reduce((n,g)=>n+g.share,0)
 $('poolLabel').textContent=money(pool)+' / month'
 $('poolSource').textContent=customPool!==null?'Custom budget · SIP unchanged':pool?'Linked SIP budget — from your Wealth SIP illustration. Enter your own amount below to override.':'No SIP amount yet. Enter your monthly savings below.'
 $('goalHelp').textContent=total>100?'Allocated '+total+'%. Reduce shares to 100% or less to see dates.':total+'% allocated · '+money(pool-targets.reduce((a,g)=>a+forecast(g,pool).deposit,0))+' unallocated per month'
 const split=$('goalSplit');split.replaceChildren()
 const cuts=cutsFor(view||[])
 targets.forEach((g,i)=>{
  const panel=$('progress'+i);panel.replaceChildren()
  let {remaining,deposit,n}=forecast(g,pool)
  let slice=add(split,'div','')
  slice.style.width=(g.share/Math.max(100,total)*100)+'%'
  slice.style.background=['#62efd0','#ffbd73','#bba9ff','#70caff'][i%4]
  slice.title=g.name+' · '+money(deposit)
  const boxes=add(panel,'div','','goalMetrics')
  for(const [key,val] of [[g.share+'% of '+money(pool),money(deposit)+'/mo'],['Still to save',g.cost?money(remaining):'—'],['Finish',!g.cost?'—':!remaining?'Funded':total>100?'Over budget':!deposit?'No deposit':goalDate(n)||'Over 1,000 years']]){
   let tile=add(boxes,'div','');add(tile,'small',key);add(tile,'b',val)
  }
  if(!g.cost){add(panel,'small','Enter a target price to start.');return}
  const percent=Math.min(100,100*g.saved/g.cost)
  const track=add(panel,'div','','rail')
  add(track,'div','','up').style.width=percent+'%'
  add(panel,'small',money(g.saved)+' saved · '+Math.floor(percent)+'% of '+money(g.cost))
  if(!remaining){add(panel,'strong','Goal reached');return}
  if(total>100){add(panel,'strong','Reduce allocations by '+(total-100)+' percentage points.');return}
  if(deposit){
   add(panel,'strong',n+' month'+(n===1?'':'s')+' · '+goalDate(n))
   add(panel,'small','Last payment '+money(remaining-deposit*(n-1))+' · About '+money(Math.round(deposit*12/365))+' a day to fund each monthly payment')
  }else add(panel,'strong',!pool?'Enter monthly savings above or choose a timeline.':'Increase this goal’s share above 0%.')
  add(panel,'b','When do you want it?','subhead')
  add(panel,'small','Choose a deadline to set the total monthly budget at this share. All goals will update.')
  const picks=add(panel,'div','','pills')
  for(const duration of [12,18,24]){
   const need=Math.ceil(remaining/duration)
   const btn=add(picks,'button',duration+' months · '+money(need)+'/mo')
   btn.disabled=!g.share
   btn.onclick=()=>setMonthly(Math.ceil(need*100/g.share))
  }
  add(panel,'b','Could you get there sooner?','subhead')
  if(!cuts.length){add(panel,'small','No additional eligible spending found in this period. Try another month or check categories.');return}
  add(panel,'small','Average monthly spending across imported months in this view. Each comparison directs the entire cut to this goal alone. Only consider optional expenses.')
  for(const [category,avg] of cuts){
   if(avg<1)continue
   const block=add(panel,'div','','trial')
   add(block,'b',category+' · '+money(avg)+'/mo')
   const choices=add(block,'div','','pills'),result=add(block,'div','')
   const amounts=[...new Set([Math.round(avg*.1),50000,100000].filter(x=>x>0&&x<=avg))]
   function simulate(x){
    result.replaceChildren()
    const fast=Math.ceil(remaining/(deposit+x))
    add(result,'small','Spend '+money(avg-x)+' instead · Save '+money(deposit+x)+'/mo for this goal')
    for(const [label,num] of [['Now',n],['With cut',fast]]){
     const line=add(result,'div','','speed')
     add(line,'span',label)
     let rail=add(line,'div','','rail')
     add(rail,'div','','up').style.width=(Number.isFinite(num)?100*num/(Number.isFinite(n)?n:fast):0)+'%'
     add(line,'b',Number.isFinite(num)?num+' mo':'No date')
    }
    add(result,'b',(goalDate(fast)||'Over 1,000 years')+' · '+(!deposit?'Start saving with this cut':n===fast?'Same finish month':(n-fast)+' months sooner'))
   }
   for(const amount of amounts){
    const button=add(choices,'button','Cut '+money(amount))
    button.onclick=()=>{for(const b of choices.children)b.className='';button.className='main';simulate(amount)}
   }
   if(amounts.length)choices.children[amounts.indexOf(50000)>=0?amounts.indexOf(50000):0].onclick()
  }
 })
}
function buildGoals(){
 goalRoot.replaceChildren()
 add(goalRoot,'small','PLAN   /   SAVINGS','eyebrow')
 add(goalRoot,'h2','What are you saving for?')
 let banner=add(goalRoot,'div','','pool')
 add(banner,'small','').id='poolSource'
 add(banner,'strong','').id='poolLabel'
 add(banner,'label','Monthly budget for all goals (₹)','poolLabelRow');const row=add(banner,'div','','pills')
 const cash=add(row,'input','');cash.id='goalCash';cash.type='number';cash.min=0;cash.max=100000000000;cash.step=0.01;cash.placeholder='e.g. 15000';cash.setAttribute('aria-label',cash.placeholder)
 cash.value=customPool===null?'':customPool/100
 cash.oninput=()=>{customPool=cash.validity.badInput?0:cash.value===''?null:cash.validity.valid?Math.round(cash.valueAsNumber*100):0;paintGoals()}
 add(row,'button','Use SIP budget instead').onclick=()=>setMonthly(null)
 add(banner,'div','','goalSplit').id='goalSplit'
 add(banner,'small','').id='goalHelp'
 add(goalRoot,'p','Choose a goal and enter its price. Enter total monthly savings here or use the SIP amount. Split this budget across goals. Avoid counting the same money in your investments.')
 const menu=add(goalRoot,'div','','pills goalMenu')
 for(const label of ['Emergency fund','iPhone','Home','Car','Bike','Custom']){
  add(menu,'button','＋ '+label).onclick=()=>{
   targets.push({name:label==='Custom'?'My goal':label,cost:0,saved:0,share:Math.max(0,100-targets.reduce((s,g)=>s+g.share,0))})
   buildGoals()
  }
 }
 targets.forEach((g,i)=>{
  const card=add(goalRoot,'div','','goalCard'),top=add(card,'div','','pills')
  const title=add(top,'input','');title.value=g.name;title.maxLength=55;title.setAttribute('aria-label','Goal name');title.oninput=()=>{g.name=title.value;paintGoals()}
  add(top,'button','Remove').onclick=()=>{targets.splice(i,1);buildGoals()}
  const fields=add(card,'div','','goalFields')
  for(const [k,label] of [['cost','Target price'],['saved','Already saved'],['share','Budget share (%)']]){
   const input=add(add(fields,'label',label),'input','')
   input.type='number';input.min=0;input.max=k==='share'?100:100000000000;input.step=k==='share'?1:0.01
   input.value=k==='share'?g.share:g[k]/100||'';input.placeholder='0'
   input.oninput=()=>{g[k]=input.validity.valid?Math.round(Number(input.value)*(k==='share'?1:100)):0;paintGoals()}
  }
  add(card,'div','','goalProgress').id='progress'+i
 })
 add(goalRoot,'p','Deposits start next month. Prices and savings stay constant, with no investment growth assumed. Update saved amounts manually. Use Files → Save on device to keep goals.')
 paintGoals()
}
buildGoals()

for(const [id,where] of [['jumpGoals','goals'],['jumpStocks','stocks'],['jumpFunds','market']])$(id).onclick=()=>$(where).scrollIntoView({block:'start'})

function chooseCompany(side){
 const modal=$('stockPicker'),list=$('pickList'),rows=screens[universe].rows
 $('pickTitle').textContent='Replace '+(side?'B':'A')+' · '+rows[pair[side]][0]
 $('pickInfo').textContent='Choose a company to compare with '+rows[pair[1-side]][0]+'.'
 list.replaceChildren()
 rows.forEach(([name],idx)=>{
  if(pair.includes(idx))return
  const btn=add(list,'button','')
  add(btn,'span',name)
  add(btn,'b',pctText(rows[idx][horizon]))
  btn.onclick=()=>{
   pair[side]=idx;slot=side;modal.close();compareStocks()
   stocks.scrollIntoView({block:'start'})
   stocks.querySelectorAll('.thesis select')[side]?.focus({preventScroll:true})
  }
 })
 modal.showModal()
 list.scrollTop=0
}
