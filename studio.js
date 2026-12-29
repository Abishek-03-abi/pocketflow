const studio=(()=>{
const hub=document.createElement('section')
hub.id='studio'
planner.insertBefore(hub,planner.firstChild);const quick=planner.querySelector('.quick');if(quick)planner.insertBefore(quick,hub)
const put=add, text=(p,v)=>put(p,'p',v),cash=n=>money(Math.round(n*100)),pct=v=>(v*100).toFixed(2)+'%'
put(hub,'small','INVEST   /   INTERACTIVE TOOLS','eyebrow')
put(hub,'h2','Explore your next move')
text(hub,'What-if scenarios · Default inputs are examples. Imported cash flow may be incomplete. These tools are planning aids, not financial advice.')
const nav=put(hub,'div','','toolNav'),body=put(hub,'div','')
let chosenTool=0,state={},tick=()=>{},holdings=[],series=[],fund=null,holdingsFile='',seriesFile=''
const titles=['Spend vs invest','Step-up SIP','Portfolio mix','Crash test','Retirement','Investor profile','What if?','Portfolio X-ray','Stock scorecard','Learn']
const palette=['#6852e9','#0fa88a','#ee9660','#419ad3','#cc64a0']
function link(p,name,url){let a=put(p,'a',name+' ↗ ','linkRow');a.href=url;a.target='_blank';a.rel='noreferrer'}
function line(p,k,v){let l=put(p,'div','','answer');put(l,'span',k);put(l,'b',v);return l}
function banner(p,label,value,note){let b=put(p,'div','','spot');put(b,'small',label);put(b,'strong',value);put(b,'small',note)}
function bar(p,v,max,color=palette[0]){let rail=put(p,'div','','track');let f=put(rail,'div','');f.style.width=Math.min(100,Math.max(0,100*v/(max||1)))+'%';f.style.background=color}
function compound(m,r,n){let i=Math.expm1(Math.log1p(r)/12);return i?m*Math.expm1(n*Math.log1p(i))/i:m*n}
function sip(amount,years,rate,step,initial,start,pause,miss){
 let paid=initial,value=initial
 for(let i=0;i<years*12;i++){
 let pay=(i+1>=start&&i+1<start+pause)||miss.includes(i+1)?0:amount*(1+step)**Math.floor(i/12)
 paid+=pay;value=value*(1+rate)**(1/12)+pay
 }
 return {paid,value}
}
function exposure(rows){
 let map=new Map()
 for(let r of rows)map.set(r[0],(map.get(r[0])||0)+r[1])
 return [...map].sort((a,b)=>b[1]-a[1])
}
function drawdown(values){
 let peak=0,loss=0
 for(let v of values){peak=Math.max(v,peak);if(peak)loss=Math.min(loss,v/peak-1)}
 return loss
}
function irr(rows){
 const end=Math.max(...rows.map(r=>r.end)),value=rows.reduce((s,r)=>s+r.value,0)
 if(!value||!rows.some(r=>r.date<end))return null
 let lo=-.999999,hi=10000
 const f=r=>rows.reduce((s,x)=>s+x.cost*(1+r)**((end-x.date)/31536000000),0)-value
 if(f(lo)>0||f(hi)<0)return null
 for(let i=0;i<90;i++){let mid=(lo+hi)/2;if(f(mid)>0)hi=mid;else lo=mid}
 return (lo+hi)/2
}
function csv(raw,type){
 let lines=[],row=[],field='',q=false
 for(let i=0;i<=raw.length;i++){let c=raw[i]??'\n';if(c=='"'){if(q&&raw[i+1]=='"'){field+='"';i++}else q=!q}else if(!q&&[',','\n'].includes(c)){row.push(field.trim());field='';if(c=='\n'){if(row.some(Boolean))lines.push(row);row=[]}}else field+=c}
 const header=type?'fund,holding,sector,date,cost,value,asof':'asset,date,price,fx'
 if(q||lines.length<2||lines.shift().join(',').toLowerCase()!==header||lines.length>30000)throw Error('Check header and data. Maximum 30,000 rows.')
 let seen=new Set(),asof=''
 return lines.map((r,i)=>{
 function check(ok){if(!ok)throw Error('Check row '+(i+2)+'. No data replaced.')}
 function date(v){let n=Date.parse(v);check(Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===v);return n}
 function number(v){check(/^\d+(\.\d+)?$/.test(v)&&Number.isFinite(+v));return +v}
 check(r.length===(type?7:4)&&r.every(Boolean))
 if(type){
 let [fund,name,sector,d,c,v,end]=r
 check((!asof||asof===end)&&date(d)<=date(end)&&number(c)>0);asof=end
 return {fund,name,sector,date:date(d),cost:+c,value:number(v),end:date(end)}
 }
 let [asset,d,p,fx]=r,key=asset+'|'+d;check(!seen.has(key)&&number(p)>0&&number(fx)>0);seen.add(key)
 return {asset,date:date(d),price:p*fx}
 })
}
function upload(root,type){
 const sample=type?'fund,holding,sector,date,cost,value,asof\nFund A,Company A,IT,2024-01-01,10000,12500,2025-01-01\nFund B,Company A,IT,2024-03-01,5000,5300,2025-01-01':'asset,date,price,fx\nStock A,2024-01-01,100,1\nStock A,2025-01-01,90,1'
 const a=put(root,'a','Download CSV template');a.href='data:text/csv;charset=utf-8,'+encodeURIComponent(sample);a.download=type?'holdings.csv':'prices.csv'
 const file=put(root,'input','');file.type='file';file.accept='.csv,text/csv'
 const loaded=type?holdings:series,loadedName=type?holdingsFile:seriesFile
 const msg=put(root,'p',loaded.length?'Loaded: '+(loadedName||'sample data')+' · '+loaded.length+' rows. Choose a file to replace it, or clear it below.':'Files stay in this tab and clear on refresh.')
 if(loaded.length)put(root,'button','Clear loaded file').onclick=()=>{if(type){holdings=[];holdingsFile=''}else{series=[];seriesFile=''}openTool(chosenTool)}
 file.onchange=async()=>{if(!file.files[0])return
 try{let data=csv(await file.files[0].text(),type);if(type){holdings=data;holdingsFile=file.files[0].name}else{series=data;seriesFile=file.files[0].name}openTool(chosenTool)}catch(e){msg.textContent=e.message}}
}
function openTool(id){
 chosenTool=id;nav.replaceChildren();body.replaceChildren()
 const subs=['Redirect spending','Grow monthly SIP','Split across assets','Shock test','Plan retirement','Risk profile','Compare periods','Check holdings','Score a stock','Learn basics']
 const order=[[ 'Plan',[0,4,5,6]],['Invest',[1,2,3]],['Check',[7,8]],['Learn',[9]]]
 for(const [group,ids] of order){put(nav,'div',group,'toolGroup');for(const i of ids){let b=put(nav,'button','',i===id?'main':'');put(b,'span',titles[i]);put(b,'small',subs[i]);b.onclick=()=>{openTool(i);setTimeout(()=>document.querySelector('.workgrid h2')?.scrollIntoView({behavior:'smooth',block:'start'}),50)}}}
 const grid=put(body,'div','','workgrid'),left=put(grid,'div',''),right=put(grid,'div','','readout')
 put(left,'h2',titles[id])
 let fields=[],calc=()=>{}
 function input(label,val,min=0,max=1e10,step='any'){
 const lab=put(left,'label',label),field=put(lab,'input',''),key=id+':'+label
 const unit=/%/.test(label)?'%':/years/i.test(label)?'yrs':/amount|salary|value|balance|expenses|contribution|lump/i.test(label)?'₹':''
 if(unit)put(lab,'span',unit,'unit')
 field.dataset.caption=label;field.type=typeof val==='string'?'text':'number';field.min=min;field.max=max;field.step=step;field.value=state[key]??val
 field.oninput=()=>{state[key]=field.value;tick()};fields.push(field)
 return ()=>typeof val==='string'?field.value:+field.value
 }
 function choice(label,items,initial=0,cls=''){
 const el=put(put(left,'label',label,cls),'select','')
 items.forEach(x=>put(el,'option',x));el.selectedIndex=initial;el.onchange=()=>tick()
 return ()=>el.selectedIndex
 }
 const years=()=>input('Years',10,1,60,1),rate=()=>input('Annual return %',10,-90,60)
 const monthly=()=>input('Monthly contribution',monthlyPool/100||5000)
 const result=(k,v)=>line(right,k,v)
 if(id===0){
 text(left,'Choose a category or merchant from the current statement selection. Partial months count as full months.')
 const rows=(view||[]).filter(t=>t.v<0&&!excluded(t)),n=new Set((view||[]).map(t=>t.d.slice(0,7))).size||1
 const opts=[...exposure(rows.map(t=>[t.c,-t.v])),...exposure(rows.map(t=>['Payee · '+profileRecipient(t.n).label,-t.v]))]
 const who=choice('Spending source',opts.map(o=>o[0])),cut=input('Reduce by %',10,0,100),r=rate(),y=years()
 calc=()=>{if(!opts.length)return text(right,'Select a period with expenses.')
 let avg=opts[who()][1]/n/100,m=Math.round(avg*cut())/100
 banner(right,'Monthly amount redirected',cash(m),cash(avg)+' average spend → '+cash(avg-m))
 let v=compound(m,r()/100,y()*12)
 result('Contributions',cash(m*y()*12));result('Projected change',cash(v-m*y()*12))
 for(const a of [...new Set([1,5,y()])].sort((a,b)=>a-b)){let f=compound(m,r()/100,a*12);result(a+' yr',cash(f));bar(right,f,compound(m,r()/100,Math.max(y(),5)*12))}
 }
 }else if(id===1){
 const m=monthly(),y=years(),r=rate(),step=input('Annual SIP increase %',5,0,30),salary=input('Monthly salary',0),raise=input('Annual salary raise %',5,0,40),initial=input('Starting lump sum',0),infl=input('Inflation %',5,0,40),start=input('Pause from month',1,1,720,1),pause=input('Months paused',0,0,720,1),skip=input('Other missed months, e.g. 3,8','')
 calc=()=>{
 const missed=skip().trim()?skip().split(',').map(Number):[]
 if(missed.some(v=>!Number.isInteger(v)||v<1||v>y()*12)||pause()&&start()+pause()-1>y()*12)return text(right,'Use month numbers within the plan.')
 let scenarios=[-3,0,3].map(v=>sip(m(),y(),(r()+v)/100,step()/100,initial(),start(),pause(),missed))
 const b=scenarios[1]
 banner(right,'Projected value',cash(b.value),cash(b.value/(1+infl()/100)**y())+' in today’s money')
 result('Paid in',cash(b.paid));result('Projected change',cash(b.value-b.paid))
 scenarios.forEach((x,i)=>{result(['Lower','Base','Higher'][i]+' · '+(r()+3*i-3)+'%',cash(x.value));bar(right,x.value,scenarios[2].value,palette[i])})
 const last=m()*(1+step()/100)**(y()-1)
 result('Last year’s scheduled SIP',cash(last));if(salary())result('Share of final salary',pct(last/(salary()*(1+raise()/100)**(y()-1))))
 }
 }else if(id===2){
 const m=monthly(),y=years(),assets=['Indian equity','International equity','Deposits','Gold','Cash reserve']
 const splits=assets.map((name,i)=>[input(name+' share %',[35,15,20,10,20][i],0,100),input(name+' return %',[9,8,6,5,0][i],-90,60)])
 calc=()=>{
 let used=0,slices=[],total=0
 splits.forEach(([w,r],i)=>{const share=Math.max(0,Math.min(100,w()));if(share>0)slices.push(palette[i]+' '+used+'% '+(used+share)+'%');used+=w();total+=compound(m()*w()/100,r()/100,y()*12)})
 if(Math.abs(used-100)>.000001)return text(right,'Allocated '+used+'%. Adjust to 100% to project.')
 banner(right,'Projected portfolio',cash(total),cash(m()*12*y())+' contributed')
 let ring=put(right,'div','','wheel');ring.setAttribute('role','img');ring.setAttribute('aria-label','Portfolio allocation donut chart')
 ring.style.backgroundColor='transparent'
 ring.style.backgroundImage='radial-gradient(circle at center,#f6f6fc 0 42%,transparent 43%),conic-gradient(from -90deg,'+(slices.join(',')||palette[0]+' 0% 100%')+')'
 splits.forEach(([w],i)=>{let l=result(assets[i]+' · '+w()+'%',cash(m()*w()/100));l.style.borderLeft='5px solid '+palette[i]})
 result('Equity exposure',splits[0][0]()+splits[1][0]()+'%')
 text(right,'Higher equity exposure increases sensitivity to stock market declines. Returns are editable examples in the display currency.')
 }
 }else if(id===3){
 const total=input('Portfolio value',500000),weight=input('Exposed share %',100,0,100),drop=input('Market drop %',30,0,100)
 calc=()=>{const loss=total()*weight()*drop()/10000
 banner(right,'After the shock',cash(total()-loss),cash(loss)+' loss · other holdings unchanged')
 for(let d of [...new Set([10,20,drop(),50])].sort((a,b)=>a-b)){
 const down=weight()*d/10000
 result('−'+d+'% market',cash(total()*(1-down)));bar(right,1-down,1);text(right,'Portfolio recovery needed · '+(down===1?'No capital left':pct(down/(1-down))))}
 }
 }else if(id===4){
 const age=input('Age today',30,18,95,1),ret=input('Retire at',60,19,100,1),end=input('Plan through age',90,20,120,1),spend=input('Monthly expenses today',30000),saved=input('Current retirement balance',0),m=monthly(),infl=input('Inflation %',5,0,30),pre=input('Return before retirement %',8,-30,40),post=input('Return during retirement %',5,-30,40)
 calc=()=>{
 if(age()>=ret()||ret()>=end())return text(right,'Choose increasing ages.')
 function model(a){let t=a-age(),cost=spend()*(1+infl()/100)**t,need=0
 for(let i=0;i<(end()-a)*12;i++)need+=cost*((1+infl()/100)/(1+post()/100))**(i/12)
 let initial=saved()*(1+pre()/100)**t,factor=compound(1,pre()/100,t*12)
 return {cost,need,gap:need-initial-m()*factor,required:Math.max(0,(need-initial)/factor)}}
 const v=model(ret())
 banner(right,'Target at age '+ret(),cash(v.need),cash(v.cost)+' first monthly withdrawal')
 result('Required monthly saving',cash(v.required));result(v.gap>0?'Shortfall':'Surplus',cash(Math.abs(v.gap)))
 if(ret()-5>age())result('Retire five years earlier',cash(model(ret()-5).required)+'/mo')
 let first=age()+1;while(first<end()&&model(first).gap>0)first++
 text(right,first<end()?'Funded from age '+first+'.':'No funded retirement age in this range.')
 text(right,'Assumes constant returns and inflation, monthly withdrawals from retirement and no final balance requirement.')
 }
 }else if(id===5){
 const m=monthly(),t=choice('When do you need it?',['Under 3 years','3–5 years','6–10 years','Over 10 years']),loss=choice('If it fell 20%?',['Sell','Reduce exposure','Hold','Consider buying more']),res=choice('Emergency reserve',['None','Partial','Available']),goal=choice('Main objective',['Preservation','Income','Growth','High growth'])
 calc=()=>{let level=Math.min(t(),loss(),goal(),[0,1,3][res()])
 banner(right,'Educational profile',['Conservative','Moderate','Growth','Aggressive'][level],cash(m())+' monthly capacity entered')
 text(right,['Explore liquidity and capital protection.','Compare balanced strategies and potential losses.','Review diversified growth options and drawdowns.','Stress-test large losses and concentration before taking risk.'][level])
 text(right,'The most cautious answer sets the level. A missing reserve caps it at conservative. Monthly capacity is shown separately.')
 }
 }
 else if(id===6){
 text(left,'Compare calendar years using rounded historical returns. Local currency only unless you supply FX. The deposit rate is hypothetical.')
 const amount=input('Starting amount',10000),start=choice('Start of year',['2022','2023','2024','2025']),end=choice('End of year',['2022','2023','2024','2025'],3),fd=input('Deposit rate %',6,0,30),fx=input('USD exchange change over period %',0,-99,500)
 text(left,'For a stock, fund or custom date range, import a price CSV. Use adjusted prices and FX in display currency per unit of asset currency. Use 1 for domestic assets.')
 upload(left,false)
 const customRange=put(left,'div','','customRange')
 let from=put(put(customRange,'label','Custom start'),'input',''),to=put(put(customRange,'label','Custom end'),'input','')
 from.type=to.type='date';from.oninput=to.oninput=()=>tick()
 put(left,'button','Find an Indian mutual fund').onclick=()=>$('lookup').scrollIntoView()
 calc=()=>{
 if($('cur').value!=='INR')return text(right,'Select INR at the top of Invest for this comparison. Convert custom series to INR with the FX column.')
 if(end()<start())return text(right,'Choose an end year after or equal to the start.')
 const history=(name,arr,usd=false)=>{
 let path=[1];for(let r of arr.slice(start(),end()+1))path.push(path.at(-1)*(1+r/100))
 let v=path.at(-1)*(usd?1+fx()/100:1)
 result(name,cash(amount()*v));text(right,pct(v-1)+' change · '+pct(drawdown(path))+' year-end drawdown before FX')
 }
 history('Nifty 50 total return · INR',[5.7,21.3,10.1,11.9])
 history('Nasdaq-100 price · USD',[-32.97,53.81,24.88,20.17],true)
 history('GLD market value · USD',[-.77,12.69,26.66,63.68],true)
 history('Deposit scenario',Array(4).fill(fd()))
 if(start()===3&&end()===3)for(let [name,r] of screens[0].rows)result(name+' · 2025 price',cash(amount()*(1+r/100)))
 text(right,'Use INR for built-in comparisons. 0% FX holds exchange rates flat. Year-end observations miss intrayear declines. Select 2025 alone for Indian stocks.')
 link(right,'NSE','https://www.niftyindices.com/docs/default-source/indices/nifty-50/nifty-50-whitepaper_2026.pdf#page=15')
 link(right,'Nasdaq','https://indexes.nasdaq.com/docs/FS_NDX.pdf#page=2')
 link(right,'State Street','https://www.ssga.com/library-content/products/fund-docs/etfs/us/insights-investment-ideas/spdr-invest-in-gold.pdf#page=19')
 link(right,'India stocks',screens[0].url)
 const all=fund?series.concat(fund):series
 if(all.length)put(right,'h2','Custom history')
 const fmt=d=>new Date(d).toISOString().slice(0,10)
 for(const [name,list] of groupBy(all,t=>t.asset)){
 let rows=list.filter(x=>(!from.value||x.date>=Date.parse(from.value))&&(!to.value||x.date<=Date.parse(to.value))).sort((a,b)=>a.date-b.date)
 if(rows.length<2){text(right,name+' · Need two observations in range.');continue}
 const ratio=rows.at(-1).price/rows[0].price
 result(name,cash(amount()*ratio))
 text(right,fmt(rows[0].date)+' → '+fmt(rows.at(-1).date)+' · '+pct(ratio-1)+' · Drawdown '+pct(drawdown(rows.map(r=>r.price))))
 }
 }
 }else if(id===7){
 text(left,'Upload a holdings CSV using this template. Use one row per purchase lot, a common valuation date and one currency. For fund overlap, split each lot into its underlying companies without duplicating the total.')
 upload(left,true)
 text(left,'Use identical company names across funds. Only open positions are supported. Sales and cash distributions are excluded.')
 calc=()=>{
 if(!holdings.length)return text(right,'Your invested amount, gain, XIRR, sector weights and shared holdings will appear here.')
 let cost=holdings.reduce((s,r)=>s+r.cost,0),value=holdings.reduce((s,r)=>s+r.value,0),x=irr(holdings)
 banner(right,'Current value · '+new Date(holdings[0].end).toISOString().slice(0,10),cash(value),cash(value-cost)+' change · '+pct(value/cost-1))
 result('Cost',cash(cost));result('XIRR · actual days / 365',x===null?'Unavailable':pct(x))
 if(!value)return
 for(const k of ['sector','name']){
 put(right,'h2',k==='sector'?'Sector weights':'Company weights')
 for(const [name,v] of exposure(holdings.map(r=>[r[k],r.value]))){result(name,pct(v/value));bar(right,v,value)}
 }
 const shared=groupBy(holdings,r=>r.name).map(([n,rs])=>[n,[...new Set(rs.map(r=>r.fund))]]).filter(([n,f])=>f.length>1)
 put(right,'h2','Shared holdings · '+shared.length)
 for(const [n,f] of shared)result(n,f.join(', '))
 }
 }else if(id===8){
 const options=['Apple · FY2024 example',...screens.flatMap(s=>s.rows.map(r=>r[0]))]
 const pick=choice('Company',options,0,'fullField'),editor=put(left,'div','','stockEditor')
 const labels=['Sales prior','Sales latest','Profit prior','Profit latest','Debt','Equity prior','Equity latest','Operating cash','Capital spending','Price per share','EPS','Dividend prior','Dividend latest','Max drawdown % (negative)','Peer P/E']
 let current=-1,inputs=[],stamp=put(left,'div','','fullField filingField')
 text(left,'Use annual filings in consistent units. The Apple example uses USD millions except per-share figures. Blank metrics stay unavailable.')
 calc=()=>{
 if(current!==pick()){
 current=pick();editor.replaceChildren();stamp.replaceChildren();const source=put(put(stamp,'label','Filing date and source'),'input','');source.value=state['filing'+current]??(current?'':'28 Sep 2024 · Apple 10-K period end');source.oninput=()=>state['filing'+current]=source.value
 inputs=labels.map((name,i)=>{
 const key='stock'+current+'-'+i,el=put(put(editor,'label',name),'input','')
 el.type='number';el.step='any';el.value=state[key]??(current?'':([383285,391035,96995,93736,106629,62146,56950,118254,9447][i]??''))
 el.oninput=()=>{state[key]=el.value;tick()};return el})
 }
 let [a,b,c,d,e,f,g,h,j,price,eps,old,div,dd,peer]=inputs.map(el=>el.value===''?NaN:+el.value)
 put(right,'h2',options[current])
 if(!current)link(right,'Original Apple FY2024 figures · SEC','https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm')
 else{let info=insights[current-1];text(right,info[1]+' '+info[2]);text(right,'Manual research · Verify data and date with the issuer.')}
 const show=(k,v,format=pct)=>result(k,Number.isFinite(v)?format(v):'Unavailable')
 show('Sales growth',a>0?b/a-1:NaN);show('Profit growth',c>0?d/c-1:NaN)
 show('Debt / equity',g>0?e/g:NaN,v=>v.toFixed(2)+'×')
 show('Return on average equity',f+g>0?2*d/(f+g):NaN)
 show('P/E',eps>0?price/eps:NaN,v=>v.toFixed(2)+'×')
 show('P/E premium vs peers',peer>0&&eps>0?price/eps/peer-1:NaN)
 show('Free cash flow',h-j,v=>v.toLocaleString())
 show('Dividend growth',old>0?div/old-1:NaN)
 show('Historical drawdown',dd<=0&&dd>=-100?dd:NaN)
 if(b>a&&d<c)text(right,'Revenue rose while profit fell. Investigate costs and one-off charges.')
 if(h>j)text(right,'Operating cash exceeded capital spending. Check whether this repeats across years.')
 if(e>g)text(right,'Debt exceeds book equity. Compare interest coverage and other firms in the sector.')
 }
 }else{
 const lessons=[
 ['SIP vs lump sum','Compare equal contributions spread across month ends with investing the full amount today. Timing changes exposure.'],
 ['Direct vs regular','A distributor can add cost to a regular plan. Compare two fee assumptions for the same underlying portfolio.'],
 ['Index vs active','Tracking a benchmark and selecting securities have different costs. Compare an active return assumption against the benchmark.'],
 ['Compounding','Reinvesting gains changes the base that earns the next period’s return.'],
 ['Inflation','Convert a future balance to today’s purchasing power.'],
 ['Expense ratios','Annual expenses reduce the amount available to compound.'],
 ['Diversification','Offset a decline in one asset with a different assumed outcome in another. Both can fall.'],
 ['Risk and volatility','A loss followed by an equal percentage gain leaves you below your starting balance.']]
 const topic=choice('Lesson',lessons.map(l=>l[0])),principal=input('Starting amount',10000),y=years(),r=rate(),alt=input('Second return %',6,-90,60),fee=input('Annual fee %',1,0,10),low=input('Lower fee %',.25,0,10),infl=input('Inflation %',5,0,30),shock=input('Loss %',20,0,100)
 calc=()=>{
 const i=topic(),p=principal(),n=y(),v=rate=>p*(1+rate/100)**n,base=v(r())
 const show=[[0,1,2],[0,1,2,4,5],[0,1,2,3,4,5],[0,1,2],[0,1,2,6],[0,1,2,4],[0,1,2,3],[0,7]][i]
 fields.forEach((f,fi)=>f.parentElement.hidden=fi>0&&!show.includes(fi))
 const cases=[['All today',base,'Monthly',compound(p/(12*n),r()/100,12*n)],['Lower fee',v(r()-low()),'Other fee',v(r()-fee())],['Index scenario',v(r()-low()),'Active scenario',v(alt()-fee())],['Simple',p*(1+r()*n/100),'Compound',base],['Future',base,'Today',base/(1+infl()/100)**n],['Gross',base,'After fees',v(r()-fee())],['First alone',base,'50/50 buy and hold',(base+v(alt()))/2],['After drop',p*(1-shock()/100),'After rebound',p*(1-(shock()/100)**2)]]
 put(right,'h2',lessons[i][0]);text(right,lessons[i][1])
 const [a,x,b,z]=cases[i];result(a,cash(x));result(b,cash(z));result('Difference',cash(Math.abs(x-z)))
 text(right,'Change the relevant assumptions to compare. Fees are approximated as a reduction in annual return. Risk uses two consecutive changes.')
 link(right,'SEBI fund guide','https://investor.sebi.gov.in/regular_and_direct_mutual_funds.html')
 link(right,'Investor.gov','https://www.investor.gov/introduction-investing/getting-started/asset-allocation')
 }
 }
 tick=()=>{right.replaceChildren();const bad=fields.filter(e=>e.type==='number'&&(e.value===''||!e.validity.valid));for(const e of fields)e.setAttribute('aria-invalid',String(bad.includes(e)));if(bad.length){for(const e of bad)text(right,e.dataset.caption+' · Enter '+e.min+' to '+e.max+(e.step==='any'?'':' in steps of '+e.step)).setAttribute('role','alert');return}calc();text(right,'Illustration using your inputs. Partial months count as full months in spending averages. Returns are assumptions. Taxes and fees may reduce results. Investments can lose value.')}
 tick()
}
text(hub,'Independent illustrations. Edit example amounts and rates. Monthly deposits occur at month end. Annual rates are effective. Taxes and costs are excluded unless shown. Losses are possible. Inputs reset on refresh.')
openTool(0)
return {openTool,refresh(){if(chosenTool===0)openTool(0);else tick()},loadFund(name,data){fund=data.map(x=>({asset:name+' · NAV INR',date:Date.parse(x.date.split('-').reverse().join('-')),price:+x.nav})).filter(x=>Number.isFinite(x.date)&&x.price>0);openTool(6);hub.scrollIntoView()}}
})()
