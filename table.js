// Bank-independent import. All monetary arithmetic uses integer paise.
const columns={
 d:/^(?:transaction|txn|tran|trans|posting|posted|post|trn)?date(?:andtime|time)?$/,
 n:/^(?:transaction|txn|tran|trans)?(?:description|narration|particulars|merchant|details|remarks|detail|memo|payee)$/,
 out:/^(?:debits?|dr|withdrawals?|withdrawn|moneyout|paidout)(?:amt|amount)?$/,
 in:/^(?:credits?|cr|deposits?|moneyin|paidin)(?:amt|amount)?$/,
 a:/^(?:txn|transaction|signed)?(?:amount|amt)$/,
 k:/^(?:drcr|crdr|debitcredit|creditdebit|transactiontype|txntype|type|direction)(?:flag|indicator)?$/,
 b:/^(?:running|closing|available|ledger|current)?(?:balance|bal)$/,
 ref:/^(?:chqrefno|utr|transactionid|reference|ref|chequeno|txnref)(?:no|number|id)?$/,
 time:/^(?:txn|transaction)?time$/
}
function field(s){
 const key=String(s).toLowerCase().replace(/(?:inr|rs)/g,'').replace(/[^a-z]/g,'')
 return Object.keys(columns).find(k=>columns[k].test(key))
}
function paise(s){
 let x=s.trim().replace(/−/g,'-').replace(/^\((.+)\)$/,'-$1')
 x=x.replace(/^([+-])\s*(?:INR|Rs\.?|₹)\s*/i,'$1').replace(/^(?:INR|Rs\.?|₹)\s*/i,'')
 if(!/^[+-]?(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(x))throw Error('Invalid amount')
 const v=Math.round(Number(x.replaceAll(',',''))*100)
 if(!Number.isSafeInteger(v))throw Error('Amount too large')
 return v
}
function bankDate(s){
 let m=s.replace(/,/g,'').replace(/'/g,'').match(/^(\d{1,4}|[a-z]+)[ ./-](\d{1,2}|[a-z]+)[ ./-](\d{2}|\d{4})(?:[T ](.+))?$/i)
 if(!m)throw Error('Unknown date format')
 let [,d,month,y,time]=m
 if(d.length===4&&/^\d+$/.test(d))[d,y]=[y,d]
 else if(/^[a-z]/i.test(d)||($('order').selectedIndex&&/^\d+$/.test(month)))[d,month]=[month,d]
 if(isNaN(+month))month='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(month.slice(0,3).toLowerCase())+1
 let iso=[y.length===2?'20'+y:y,month,d].map(v=>String(v).padStart(2,'0')).join('-')
 if(!/^\d{4}-\d\d-\d\d$/.test(iso)||!Number.isFinite(Date.parse(iso))||new Date(iso).toISOString().slice(0,10)!==iso)throw Error('Invalid date')
 return {iso,time}
}
function bankTable(matrix,excelOffset,sheet,mapping){
 let pos,h
 if(mapping){
 pos=mapping.headerRow||0
 h=Array.from(matrix[pos]||[],()=>undefined)
 for(const [k,i] of Object.entries(mapping))if(k!=='headerRow'&&i!=null&&i>=0)h[i]=k
 if(!h.includes('d')||!h.includes('n'))throw Error('Mapping needs a date and a description column')
 }else{
 pos=matrix.findIndex(r=>r.some(x=>field(x)==='d')&&r.some(x=>field(x)==='n'))
 if(pos<0){const e=Error('Unrecognized date and description headers. Map the columns below.');e.headers=matrix.find(r=>r.some(x=>String(x||'').trim()))||[];throw e}
 h=Array.from(matrix[pos],x=>field(x||''))
 }
 const idx=k=>h.indexOf(k)
 for(let k of new Set(h))if(k&&h.lastIndexOf(k)!==idx(k))throw Error('Ambiguous '+k+' columns')
 const split=idx('in')>=0&&idx('out')>=0
 if(!split&&idx('a')<0||idx('a')>=0&&(idx('in')>=0||idx('out')>=0))throw Error('Check debit and credit columns')
 const rows=[]
 for(let i=pos+1;i<matrix.length;i++){
 try{
 let r=matrix[i];while(r.length>h.length&&!String(r.at(-1)||'').trim())r=r.slice(0,-1);while(r.length<h.length)r=[...r,''];const get=k=>(r[idx(k)]||'').trim()
 if(!r.some(x=>String(x||'').trim()))continue
 if(/^(?:grand\s+)?total\b|^(?:opening|closing)\s+balance\b/i.test(get('n'))&&!/\d/.test(get('d'))){rows.skipped=(rows.skipped||0)+1;continue}
 if(r.length>h.length||!get('n'))throw Error('Incomplete row')
 let raw=get('d')
 if(excelOffset!=null&&/^\d{5}(\.\d+)?$/.test(raw)){
 const utc=new Date(Math.round((+raw-excelOffset)*86400)*1000).toISOString()
 raw=utc.slice(0,10)+(utc.slice(11,19)==='00:00:00'?'':' '+utc.slice(11,19))
 }
 let {iso,time}=bankDate(raw),v
 if(split){
 const num=k=>/^(?:-|—)?$/.test(get(k))?0:paise(get(k))
 const debit=num('out'),credit=num('in')
 if(debit&&credit||credit<0||/^\+/.test(get('out')))throw Error('Conflicting debit and credit')
 v=credit-Math.abs(debit)
 }else{
 let a=get('a'),tag=a.match(/\s*(CR|DR)$/i)?.[1],kind=get('k')||tag||''
 const sign=s=>/^(d|dr|debit|withdrawal|paid)$/i.test(s)?-1:/^(c|cr|credit|deposit|received)$/i.test(s)?1:0
 let dir=sign(kind)||(!/^[+-]/.test(a.trim())?(/^(?:paid to|sent to|money sent to)\b/i.test(get('n'))?-1:/^received from\b/i.test(get('n'))?1:0):0)
 if(kind&&!dir||tag&&sign(tag)!==dir)throw Error('Unclear direction')
 a=a.replace(/\s*(CR|DR)$/i,'')
 v=paise(a)
 if(!dir&&v>0&&!a.startsWith('+'))throw Error('Unsigned amount needs DR/CR or explicit +')
 if(dir>0&&v<0||dir<0&&a.startsWith('+'))throw Error('Conflicting signs')
 if(dir)v=dir*Math.abs(v)
 }
 if(/^received from\b/i.test(get('n'))&&v<0||/^paid to\b/i.test(get('n'))&&v>0)throw Error('Description contradicts direction')
 if(!v)throw Error('Missing amount')
 const t=item(iso,get('n'),v)
 t.sourceRow={line:i+1,sheet,raw:r.join(' | ')}
 const ci=matrix[pos].findIndex(x=>/^currency(?: code)?$/i.test(x||''))
 if(ci>=0)t.unit=(r[ci]||'').toUpperCase()
 if(get('ref'))t.ref=get('ref')
 time=time||get('time')
 if(time){
 const clock=time.match(/^(\d\d?):([0-5]\d)(?::[0-5]\d)?\s*(AM|PM)?$/i)
 if(!clock||+clock[1]>(clock[3]?12:23)||clock[3]&&!+clock[1])throw Error('Invalid time')
 t.time=time;t.hour=String(clock[3]?+clock[1]%12+(/pm/i.test(time)?12:0):+clock[1]).padStart(2,'0')+':00'
 }
 if(idx('b')>=0){
 let b=get('b')
 t.bal=paise(b.replace(/\s*(dr|cr)$/i,''))*(/dr$/i.test(b)?-1:1)
 }
 rows.push(t)
 }catch(e){throw Error(e.message+' · record '+(i+1))}
 }
 if(!rows.length)throw Error('No transaction rows')
 if(idx('b')>=0&&!([rows,[...rows].reverse()].some(a=>a.every((t,i)=>!i||t.d>=a[i-1].d&&a[i-1].bal+t.v===t.bal))))throw Error('Running balances or dates disagree')
 return rows
}
function csvMatrix(str){
 let best=[]
 for(const sep of [',','\t',';','|']){
 let lines=[],row=[],s='',q=false
 for(let i=0;i<=str.length;i++){
 let c=str[i]??'\n'
 if(c==='"'){if(q&&str[i+1]==='"'){s+=c;i++}else q=!q}
 else if(!q&&(c===sep||c==='\n')){
 row.push(s.trim());s=''
 if(c==='\n'){if(row.some(Boolean))lines.push(row);row=[]}
 }else s+=c
 }
 if((lines[0]?.length||0)>(best[0]?.length||0))best=lines
 }
 return best
}
function parse(str,mapping){
 if(mapping)return bankTable(csvMatrix(str),undefined,undefined,mapping)
 for(const sep of [',','\t',';','|']){
 let lines=[],row=[],s='',q=false
 for(let i=0;i<=str.length;i++){
 let c=str[i]??'\n'
 if(c==='"'){if(q&&str[i+1]==='"'){s+=c;i++}else q=!q}
 else if(!q&&(c===sep||c==='\n')){
 row.push(s.trim());s=''
 if(c==='\n'){if(row.some(Boolean))lines.push(row);row=[]}
 }else s+=c
 }
 if(lines.some(r=>r.some(x=>field(x)==='d')&&r.some(x=>field(x)==='n'))){
 if(q)throw Error('Unclosed CSV quote')
 return bankTable(lines)
 }
 }
 const e=Error('Unknown CSV headers. Map the columns below.');e.headers=csvMatrix(str)[0]||[];throw e
}
