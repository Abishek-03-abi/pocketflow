function analyze(){
 const panel=$('analytics')
 panel.replaceChildren()
 const controls=add(panel,'nav','')
 function select(label,values,current,change){
 const el=add(controls,'select','')
 el.setAttribute('aria-label',label);el.innerHTML=opts(values);el.value=current
 el.onchange=()=>{change(el.value);analyze()}
 }
 select('Transaction type',['Spending','All debits','Credits','Own account'],mode,v=>{mode=v;facets={}})
 select('Measure',['Amount','Count'],metric,v=>metric=v)
 add(controls,'button','Reset filters').onclick=()=>{facets={};analyze()}
 const base=view.filter(t=>mode==='Credits'?t.v>0:mode==='Own account'?t.c==='Own account'&&t.v<0:t.v<0&&(mode==='All debits'||!excluded(t)))
 const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
 const dimensions={Month:t=>t.d.slice(0,7),Category:t=>t.c,[mode==='Credits'?'Sender':'Recipient']:t=>recipient(t.n).key,Weekday:t=>weekdays[(new Date(t.d+'T12:00').getDay()+6)%7],Day:t=>t.d}
 if(new Set(view.map(t=>t.source)).size>1)dimensions.Statement=t=>t.file
 if(base.some(t=>t.hour))dimensions.Hour=t=>t.hour||'No time'
 const filtered=except=>base.filter(t=>Object.entries(facets).every(([key,v])=>key===except||dimensions[key]?.(t)===v))
 const rows=filtered(),amount=a=>Math.abs(sum(a)),value=a=>metric==='Amount'?amount(a):a.length
 const pct=(a,b)=>b?Math.round(100*a/b)+'%':'—'
 const chips=add(panel,'nav','')
 for(let [key,v] of Object.entries(facets))add(chips,'button',key+' · '+v+' ×').onclick=()=>{delete facets[key];analyze()}
 const kpis=add(panel,'div','','kpis')
 for(let [label,v] of [[mode,money(amount(rows))],['Share of period · '+metric,pct(value(rows),value(base))],['Transactions',rows.length],['Active days',new Set(rows.map(t=>t.d)).size]]){
 let cell=add(kpis,'div','');add(cell,'small',label);add(cell,'b',String(v))
 }
 add(panel,'p','Tap bars to combine filters. Each chart shows the distribution under the other filters. Tap again to clear.'+(!dimensions.Hour?' Hourly activity needs a CSV Time column.':' Hours use recorded payment times.'))
 const grid=add(panel,'div','','grid')
 let index=0
 for(let [key,fn] of Object.entries(dimensions)){
 const section=add(grid,'section',''),color='#6544ea';index++
 add(section,'h2',key)
 let subset=filtered(key),groups=groupBy(subset,fn)
 if(key==='Weekday')groups.sort(([a],[b])=>weekdays.indexOf(a)-weekdays.indexOf(b))
 else if(['Month','Day','Hour'].includes(key))groups.sort(([a],[b])=>a.localeCompare(b))
 else groups.sort((a,b)=>value(b[1])-value(a[1]))
 const list=add(section,'div','','bars')
 if(!groups.length)add(list,'p','No matching activity.')
 for(let [id,items] of groups){
 let label=key==='Month'?monthLabel(id):key==='Day'?new Date(id+'T12:00').toLocaleDateString('en-IN',{day:'numeric',month:'short'}):id
 if(['Recipient','Sender'].includes(key)){let r=recipient(items[0].n);label=r.handle||r.label}
 let btn=add(list,'button','','bar')
 btn.setAttribute('aria-pressed',String(facets[key]===id))
 let top=add(btn,'div','','row')
 add(top,'span',label)
 add(top,'b',(metric==='Amount'?money(amount(items)):items.length)+' · '+pct(value(items),value(subset)))
 let track=add(btn,'div','','track')
 add(track,'div','').style.cssText='background:'+color+';width:'+100*value(items)/value(subset)+'%'
 btn.onclick=()=>{
 let y=window.scrollY,scrolls=[...grid.querySelectorAll('.bars')].map(el=>el.scrollTop)
 if(facets[key]===id)delete facets[key];else facets[key]=id
 analyze();panel.querySelectorAll('.bars').forEach((el,i)=>el.scrollTop=scrolls[i]);window.scrollTo(0,y)
 }
 }
 }
 let table=add(panel,'section','')
 add(table,'h2','Matching transactions · '+rows.length)
 for(let t of rows){
 let line=amountRow(table,'div',t.n,t.v)
 add(line.firstChild,'small',' · '+t.d+' '+(t.hour||'')+' · '+t.c+' · '+(t.file||''))
 }
}
