import {getDocument,GlobalWorkerOptions} from './pdf.min.mjs'
GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.min.mjs',import.meta.url).href
const date=/^(?:\d{4}[-/.]\d\d?[-/.]\d\d?|\d\d?[-/ .](?:\d\d?|[a-z]{3,9})[-/ .](?:\d{4}|\d\d)|[a-z]{3,9} \d\d?,? \d{4})\b/i
function normalize(raw,us){
 let [d,m,y]=String(raw||'').replace(',','').split(/[-/ .]/)
 if(!d||!m||!y)return null
 if(d.length===4)[d,y]=[y,d]
 else if(/^[a-z]/i.test(d)||us&&/^\d+$/.test(m))[d,m]=[m,d]
 if(isNaN(+m))m='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m.slice(0,3).toLowerCase())+1
 if(y.length===2)y='20'+y
 let iso=[y,m,d].map(n=>String(n).padStart(2,'0')).join('-')
 return !isNaN(Date.parse(iso))&&new Date(iso).toISOString().startsWith(iso)?iso:null
}

// Generic transaction-reference extraction (any bank/app, no hard-coded
// names or values): labelled UTR / UPI Ref / Transaction ID, narration
// patterns like UPI/DR/<ref>/ or /UPI/<ref>/, and standalone 12-digit UTRs.
export function extractRef(text){
 const t=String(text||'')
 // UTR (12-digit, shared with bank) beats app Transaction ID.
 const utr=t.match(/UTR(?:\s*(?:No\.?|Number))?\s*:?\s*(\d{12})\b/i)
 if(utr)return utr[1]
 const narration=t.match(/UPI[/\-](?:DR|CR)?[/\-]?(\d{12})\b/i)||t.match(/\b(\d{12})\b/)
 if(narration)return narration[1]
 const labelled=t.match(/(?:UPI Ref(?:erence)?(?: No\.?)?|Transaction ID|Txn ID|Reference(?: No\.?)?)\s*:?\s*([A-Za-z0-9]{8,})/i)
 return labelled?labelled[1]:''
}

// Paytm UPI statements: page 1 is a summary, dates are yearless ("31 Mar"),
// amounts look like "- Rs.100" / "+ Rs.45" and the year comes from the
// statement period ("1 APR'25 - 31 MAR'26"). Resolve each yearless date to
// the year that places it inside that period.
export function paytmPeriod(text){
 const m=text.match(/(\d{1,2})\s*([a-z]{3,9})'?(\d{2}|\d{4})\s*[-–—]\s*(\d{1,2})\s*([a-z]{3,9})'?(\d{2}|\d{4})/i)
 if(!m)return null
 const start=normalize(m[1]+' '+m[2]+' '+(m[3].length===2?'20'+m[3]:m[3]),false)
 const end=normalize(m[4]+' '+m[5]+' '+(m[6].length===2?'20'+m[6]:m[6]),false)
 return start&&end&&start<=end?[start,end]:null
}
export function paytmDate(day,month,period){
 if(!period)return null
 for(const y of [period[0].slice(0,4),period[1].slice(0,4)]){
 const d=normalize(day+' '+month+' '+y,false)
 if(d&&d>=period[0]&&d<=period[1])return d
 }
 return null
}
export function parsePaytmLine(line,period){
 const m=line.trim().match(/^(\d{1,2})\s+([a-z]{3,9})\s+(.+?)\s+([+-])\s*(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)$/i)
 if(!m)return null
 let [,day,month,mid,sign,value]=m
 // Received rows may show only the sender's name; the +/- sign carries
 // direction. Reject only summary/account-table lines, not bare names.
 if(/total money|payments? (?:made|received)|statement for/i.test(mid))return null
 const d=paytmDate(day,month,period)
 if(!d)return null
 // Drop the Notes & Tags and Your Account columns that follow the name.
 let n=mid.split(/\s+(?:Note|Tag):/i)[0]
 .replace(/\s+(?:Indian Bank|State Bank(?: Of India)?|Central Bank(?: Of India)?|Bank Of [A-Za-z]+|HDFC Bank|ICICI Bank|Kotak(?: Mahindra)? Bank|Axis Bank|Punjab National Bank|Canara Bank|Union Bank(?: Of India)?|IDFC FIRST Bank|Yes Bank|Federal Bank|IndusInd Bank|UPI Lite|Paytm Payments Bank)\s*-\s*\d+\s*$/i,'')
 .replace(/\s+(?:Other UPI|Kotak|Indian Bank|State Bank|Central Bank|HDFC|ICICI|Axis|UPI Lite)\s*$/i,'')
 .replace(/\s+-\s*\d+\s*$/,'').replace(/\s+/g,' ').trim()
 const cents=Math.round(Number(value.replaceAll(',',''))*100)
 if(!n||!cents||!Number.isSafeInteger(cents))return null
 if(sign==='-'&&/^received from\b/i.test(n)||sign==='+'&&/^(?:paid to|sent to|money sent to)\b/i.test(n))return null
 return {d,n,v:sign==='-'?-cents:cents}
}

// Bank statement layouts whose columns are known from the header row:
// HDFC (Date Narration Chq/Ref ValueDt Withdrawal Deposit ClosingBalance),
// ICICI (Date Mode Particulars Deposits Withdrawals Balance, and the
// SNo ValueDate TxnDate Cheque Remarks Withdrawal Deposit Balance variant),
// Axis (Tran Date Particulars Debit Credit Balance), plus generic
// YES Bank / City Union / IOB / Canara / PNB-style variants below. Text extraction drops
// blank debit/credit cells, so a row usually carries one amount plus the
// running balance: direction is proven by the balance delta, never guessed.
// Wrapped narration lines append to the previous row. Any row that does
// not reconcile throws, so the caller can fall back to the generic parser.
export function parseLayoutText(lines,initialBalance,page=1,state){
 if(!Array.isArray(lines))return null
 if(lines.length>30000)throw Error('Statement page too large to verify safely')
 // Header-driven layout detection (all 32 banks + UPI apps researched from
 // public converter/specimen column docs; synthetic fixtures in tests).
 // Split debit/credit, single-amount Dr/Cr, narration-last (PNB), and
 // no-balance UPI amount layouts. Direction is proven by running-balance
 // delta where a balance exists; otherwise by explicit sign/flag/paid-
 // received wording. Unknown direction or mismatch throws so read() can
 // fall back / flag the file instead of guessing or crashing.
 const detect=line=>{
  const h=' '+line.toLowerCase().replace(/[^a-z0-9/]+/g,' ')+' '
  const narr=h.search(/\b(particulars|particular|description|narration|remarks|details|activity|memo|transaction|reference)\b/)
  const debit=h.search(/\b(debits?|debited|withdrawals?|withdraw|withdrawl|withdraws|paid out|out|dr)\b/)
  const credit=h.search(/\b(credits?|credited|deposits?|paid in|in|cr)\b/)
  const balance=h.search(/\b(balance|bal|netbalance|closingbal)\b/),amount=h.search(/\bamount\b/)
  const dateWords=[...h.matchAll(/\b(date|dt)\b/g)]
  if(narr<0||!dateWords.length)return null
  const valueAt=h.search(/\bvalue (date|dt)\b/)
  const txnAt=h.search(/\b(transaction|txn|tran|post|posting) date\b/)
  const dateIndex=valueAt>=0&&txnAt>valueAt?1:0
  const dateCount=Math.min(2,Math.max(1,dateWords.length))
  if(debit>=0&&credit>=0&&balance>=0)
   return{mode:'split',signs:debit<credit?[-1,1]:[1,-1],dateCount,dateIndex,narrLast:narr>balance&&balance<debit===false,balanceFirst:balance<narr&&balance<debit}
  if(amount>=0&&balance>=0)
   return{mode:'single',signs:[-1,1],dateCount,dateIndex,narrLast:narr>balance}
  if(amount>=0&&balance<0)
   return{mode:'upi',signs:[-1,1],dateCount,dateIndex,narrLast:false}
  return null}
 if(typeof initialBalance!=='number'||!Number.isSafeInteger(initialBalance))initialBalance=undefined
 let lay=state?.lay||null,opening=initialBalance,prev=initialBalance??state?.first?.bal,pre=[],periodYear=state?.periodYear||null,periodMonth=state?.periodMonth||null,summaryLabels=false
 const rows=[];let pending=state?.pending||null,done=false,summaryPending=!!state?.summaryPending,resolvedFirst=null;if(state)pre.push(...(state.pre||[]))
 // Pages after the first may repeat only the account header block (no table
 // header): skip that block until the statement marker / repeated header /
 // first dated row, then keep parsing with the persisted layout.
 let pageHead=!!(lay&&page>1),countLabels=false,pendingCounts=state?.pendingCounts||null
 if(lay&&state?.cols&&!lay.cols)lay.cols=state.cols
 // Positioned lines ({text,cells:[{s,x,w}]}) carry PDF text-item geometry so
 // an amount's column (Withdrawal vs Deposit) can prove its direction when
 // no opening balance/summary exists for the first row. Plain strings (tests,
 // CSV-like fixtures) simply have no geometry.
 let entries=lines.map(l=>l&&typeof l==='object'?{text:String(l.text??l.s??''),cells:Array.isArray(l.cells)?l.cells.slice().sort((a,b)=>a.x-b.x):null}:{text:l,cells:null})
 const dateRe=/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b|\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b|\b\d{1,2}[- ](?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[- ]\d{2,4}\b|\b\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*,? \d{4}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]* \d{1,2},? \d{4}\b|\b\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b(?!\s+\d{4})/gi
 const cents=s=>{const v=Math.round(Number(String(s).replace(/[^\d.]/g,''))*100);if(!Number.isSafeInteger(v))throw Error('Amount out of range');return v}
 const signed=(tok,val)=>/dr\.?\s*\)?$/i.test(String(tok).trim())||/^\s*[-−(]/.test(tok)?-val:val
 const amountRe=/(?:^|\s)([+-]?)\s*(?:₹|rs\.?|inr)?\s*(\(?-?\d[\d,]*\.\d{2}\)?)(?:\s*\(?\s*(cr|dr)\b\.?\)?)?/gi
 const amountsIn=line=>{
  const dec=[...line.matchAll(amountRe)].map(m=>({tok:m[0],sign:m[1],num:m[2],flag:(m[3]||'').toLowerCase(),index:m.index+(m[0].length-m[0].trimStart().length),end:m.index+m[0].length}))
  if(dec.length)return dec
  // Whole-rupee rows (no paise): only trailing integer tokens count.
  const toks=[...line.matchAll(/(?:^|\s)([+-]?)(₹|rs\.?|inr)?\s*(-?\d[\d,]*)(?:\s*\(?\s*(cr|dr)\b\.?\))?(?=\s|$)/gi)]
   .map(m=>({tok:m[0],sign:m[1],cur:!!m[2],num:m[3]+'.00',flag:(m[4]||'').toLowerCase(),index:m.index+(m[0].length-m[0].trimStart().length),end:m.index+m[0].length}))
  const cur=toks.filter(t=>t.cur)
  return cur.length?cur:toks.filter(t=>t.num.replace(/\D/g,'').length<=10&&!/^0\d{5,}/.test(t.num)).slice(-3)}
 const trailing=line=>{
  let ms=amountsIn(line);if(!ms.length)return[]
  // Whole-rupee amount beside a decimal balance (e.g. UCO): 759200 1094191.11
  const whole=line.slice(0,ms[0].index).match(/(?:^|\s)(\d[\d,]*)\s*$/)
  if(whole&&ms.length===1&&!/^0\d{5,}$/.test(whole[1])&&whole[1].replace(/\D/g,'').length<=10&&!/\.\d{2}/.test(line.slice(0,whole.index))){
   const wi=line.slice(0,ms[0].index).lastIndexOf(whole[1]);ms=[{tok:whole[1],sign:'',num:whole[1]+'.00',flag:'',index:wi,end:wi+whole[1].length},...ms]}
  let i=ms.length-1
  while(i>0&&/^[\s\-–—₹|.]*(?:\(?\s*(?:cr|dr|debit|credit|nil|n\/a)\b\.?\s*\)?)?[\s\-–—₹|.]*$/i.test(line.slice(ms[i-1].end,ms[i].index)))i--
  return ms.slice(i)}
 const clean=(text,dates)=>{
  let n=String(text||'')
  for(let k=0;k<Math.max(1,dates||0);k++)n=n.replace(dateRe,' ')
  n=n.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?\b/gi,' ').replace(/\s+/g,' ').replace(/^[-–—:\/ ]+|[-–— ]+$/g,'').trim()
  // Strip serial / branch / cheque / instrument placeholder tokens at edges.
  for(let k=0;k<4;k++){
   const before=n
   n=n.replace(/^(?:-|–|—|\d{1,6}|[a-z]{1,3}\d{3,})\s+/i,'').replace(/\s+(?:-|–|—|\d{3,6}|(?:ref|inst|utr)[a-z0-9]{4,})$/i,'').trim()
   if(n===before)break}
  return n.replace(/\s+/g,' ').trim()}
 const samples=state?(state.colSamples||(state.colSamples=[])):[]
 const headerCols=cells=>{
  if(!cells?.length)return null
  let debit=null,credit=null,balance=null
  for(const c of cells){const t=String(c.s||'').toLowerCase(),right=c.x+(c.w||0)
   if(debit===null&&/\b(withdrawals?|withdraw|debits?|debited|paid out|money out|dr)\b/.test(t))debit=right
   else if(credit===null&&/\b(deposits?|credits?|credited|paid in|money in|cr)\b/.test(t))credit=right
   if(/\b(balance|bal|closingbal|netbalance)\b/.test(t))balance=right}
  return debit!==null&&credit!==null&&debit!==credit?{debit,credit,balance}:null}
 // Amounts are right-aligned, so compare right edges. Require a clear winner:
 // an amount midway between the two columns proves nothing.
 const signFromX=(x,cols)=>{
  if(!Number.isFinite(x)||!cols)return 0
  const dd=Math.abs(x-cols.debit),dc=Math.abs(x-cols.credit)
  if(Math.min(dd,dc)>Math.abs(cols.credit-cols.debit)*0.75)return 0
  return dd<dc*0.8?-1:dc<dd*0.8?1:0}
 // Backwards chaining: later rows whose direction is proven by the balance
 // delta reveal where each column's amounts sit; a deferred first row whose
 // amount right edge matches one cluster (and not the other) takes that sign.
 const signFromSamples=x=>{
  if(!Number.isFinite(x)||!samples.length)return 0
  let dMin=Infinity,cMin=Infinity
  for(const sm of samples){const dist=Math.abs(x-sm.x);if(sm.sign<0)dMin=Math.min(dMin,dist);else cMin=Math.min(cMin,dist)}
  if(dMin===Infinity)return cMin<=12?1:0
  if(cMin===Infinity)return dMin<=12?-1:0
  return dMin<cMin*0.8&&dMin<=25?-1:cMin<dMin*0.8&&cMin<=25?1:0}
 const recordSample=(x,sign)=>{
  if(!Number.isFinite(x)||!sign||samples.length>=400)return
  if(!samples.some(sm=>sm.sign===sign&&Math.abs(sm.x-x)<2))samples.push({x,sign})
  const f=state?.first||localFirst
  if(f&&!f.colSign){const cs=signFromX(f.colX,lay?.cols||state?.cols)||signFromSamples(f.colX);if(cs)f.colSign=f.neg?-cs:cs}}
 const amountRightEdges=(cells,amounts)=>{
  if(!cells?.length)return amounts.map(()=>null)
  let pos=0;const spans=[]
  for(const c of cells){const t=String(c.s||'').trim();if(!t)continue;spans.push({start:pos,end:pos+t.length,x:c.x,w:c.w||0,len:t.length});pos+=t.length+1}
  const xAt=i=>{const sp=spans.find(sp=>i>=sp.start&&i<=sp.end)||spans.at(-1);if(!sp)return null
   return sp.x+sp.w*(sp.len?Math.min(1,Math.max(0,(i-sp.start)/sp.len)):0)}
  return amounts.map(a=>xAt(a.end))}
 let localFirst=state?.first||null
 // Summary debit/credit totals may be sign-based, or column-based with
 // reversal rows (negative amount in the withdrawal/deposit column) netted
 // into their column: then both sign-based sums exceed the summary totals
 // by the same reversal amount. Either scheme reconciles; anything else
 // is a genuine mismatch.
 const totalsOk=(dr,cr,totals)=>{const netted=dr-totals[0];return netted>=0&&cr-totals[1]===netted}
 const resolveFirst=(open,totals)=>{
  const f=state?.first||localFirst;if(!f)return true
  let v=null
  if(open!==undefined&&Math.abs(f.bal-open)===f.amt)v=f.bal-open
  else if(totals){
   const dr=state?(state.dr||0):rows.reduce((n,t)=>n-Math.min(0,t.v),0)
   const cr=state?(state.cr||0):rows.reduce((n,t)=>n+Math.max(0,t.v),0)
   const fits=cand=>totalsOk(dr-Math.min(0,cand),cr+Math.max(0,cand),totals)
   const exact=cand=>dr-Math.min(0,cand)===totals[0]&&cr+Math.max(0,cand)===totals[1]
   if(exact(-f.amt))v=-f.amt
   else if(exact(f.amt))v=f.amt
   else if(fits(-f.amt)&&!fits(f.amt))v=-f.amt
   else if(fits(f.amt)&&!fits(-f.amt))v=f.amt}
  if(v===null||!v)return false
  if(totals){
   const dr=state?(state.dr||0):rows.reduce((n,t)=>n-Math.min(0,t.v),0)
   const cr=state?(state.cr||0):rows.reduce((n,t)=>n+Math.max(0,t.v),0)
   if(!totalsOk(dr-Math.min(0,v),cr+Math.max(0,v),totals))return false}
  const ref=extractRef(f.row.n+' '+f.raw)
  const doneRow={sourceRow:{page:f.page,line:f.lineNo,raw:f.raw},d:f.row.d,n:f.row.n,v,bal:f.bal,...(ref?{ref}:{})}
  if(f.page===page)rows.unshift(doneRow);else resolvedFirst=doneRow
  if(state){state.dr=(state.dr||0)-Math.min(0,v);state.cr=(state.cr||0)+Math.max(0,v);state.rowCount=(state.rowCount||0)+1;state.drCount=(state.drCount||0)+(v<0?1:0);state.crCount=(state.crCount||0)+(v>0?1:0)}
  if(state)state.first=null;localFirst=null
  if(opening===undefined&&open!==undefined)opening=open
  return true}
 const finish=(row,amounts,raw,lineNo,flagText='',edges=[])=>{
  const maxAmounts=lay.mode==='split'?3:lay.mode==='single'?2:1
  if(amounts.length>maxAmounts)throw Error('Unexpected extra amount on row')
  if(/^\d+$/.test(row.n))throw Error('Incomplete layout row (reference only)')
  let v,bal,colAmts=null
  // Reversal minus is attached to the digits/currency (-112.92); a separated
  // dash (- 2,000.00) is a blank-column placeholder, not a sign.
  const negTok=m=>m.num.startsWith('-')||m.num.startsWith('(')||/-\d/.test(m.tok)||/-\s*(?:₹|rs\.?|inr)\s*\d/i.test(m.tok)
  if(lay.mode==='upi'){
   const a=amounts.at(-1),amt=cents(a.num)
   const flag=a.flag||(raw.slice(raw.lastIndexOf(a.tok)+a.tok.length,amounts.length>1?raw.lastIndexOf(amounts.at(-1).tok):undefined).match(/\b(dr|cr|debit|credit)\b/i)?.[1]||'').toLowerCase().replace('debit','dr').replace('credit','cr')
   if(a.sign==='-'||flag==='dr'||/^(?:paid|sent|money sent|debited)\b/i.test(row.n))v=-amt
   else if(a.sign==='+'||flag==='cr'||/^(?:received|credited|refund)\b/i.test(row.n))v=amt
   else throw Error('Direction unknown for UPI row (no sign, Dr/Cr or paid/received wording)')
  }else{
   const balA=amounts.at(-1);bal=(balA.flag==='dr'||balA.num.startsWith('-')||balA.num.startsWith('(')||/-\d/.test(balA.tok))?-cents(balA.num):cents(balA.num)
   const amt0=lay.mode==='split'&&amounts.length>=3?amounts.slice(-3,-1).reduce((n,m)=>n+cents(m.num),0):cents(amounts[0].num)
   if(!amt0){if(prev!==undefined&&bal!==prev)throw Error('Running balance mismatch on '+row.d)
    if(prev===undefined&&opening===undefined&&!rows.length&&!state?.first)opening=bal
    prev=bal;return}
   if(lay.mode==='split'&&amounts.length>=3){
    const [a,b]=amounts.slice(-3,-1).map(m=>cents(m.num));colAmts=[a,b]
    // A negative amount in a column is a reversal of that column (e.g. a
    // negative withdrawal credits the account), so column values are signed.
    const sa=negTok(amounts.at(-3))?-a:a,sb=negTok(amounts.at(-2))?-b:b
    if(a&&b&&prev!==undefined&&(bal-prev===lay.signs[0]*sa+lay.signs[1]*sb&&(sa<0||sb<0)||bal-prev===lay.signs[0]*a&&sb===b||bal-prev===lay.signs[1]*b&&sa===a))v=bal-prev
    else if(a&&b)throw Error('Both debit and credit amounts on one row')
    else v=lay.signs[0]*sa+lay.signs[1]*sb
   }else{
    const a=amounts[0],amt=cents(a.num)
    const flag=a.flag||(raw.slice(raw.lastIndexOf(a.tok)+a.tok.length,amounts.length>1?raw.lastIndexOf(amounts.at(-1).tok):undefined).match(/\b(dr|cr|debit|credit)\b/i)?.[1]||'').toLowerCase().replace('debit','dr').replace('credit','cr')
    if(prev!==undefined){
     v=bal-prev
     if(Math.abs(v)!==amt)throw Error('Running balance mismatch: amount '+amt+' but balance moved '+v)
     // A leading minus on the amount is a column reversal (negative
     // withdrawal = money back in), proven by the balance delta above;
     // only an explicit Dr/Cr flag can contradict it.
     if(flag==='dr'&&v>0||flag==='cr'&&v<0)
      throw Error('Dr/Cr flag contradicts running balance')
    }else if(lay.mode==='split'&&(signFromX(edges[0],lay.cols||state?.cols)||signFromSamples(edges[0])))
     v=(signFromX(edges[0],lay.cols||state?.cols)||signFromSamples(edges[0]))*(negTok(a)?-amt:amt)
    else if(flag==='dr'&&!negTok(a))v=-amt
    else if(flag==='cr'&&!negTok(a))v=amt
    else if(lay.mode!=='split'&&negTok(a))v=-amt
    else if(lay.mode!=='split'&&/[+]\d/.test(a.tok))v=amt
    else{
     // Opening balance often appears only in the end-of-statement summary
     // (e.g. HDFC): defer this row, prove later rows from its balance, and
     // resolve its sign from the summary opening / debit-credit totals.
     let guess=/\b(?:salary|refund|received|credit|deposit|interest credit)\b|\b(?:transfer|trf) from\b|^by transfer\b|\b(?:ft|neft|imps|upi|ach|ecs|nach)[ -]cr\b/i.test(row.n)?amt:/\b(?:paid|debit|withdrawal|charges?|fee|emi|purchase)\b|\b(?:transfer|trf|payment) to\b|^to transfer\b|\b(?:ft|neft|imps|upi|ach|ecs|nach)[ -](?:dr|d)\b/i.test(row.n)?-amt:0
     if(negTok(a))guess=-guess
     const first={row,amt,bal,raw,lineNo,page,guess,neg:negTok(a),colX:Number.isFinite(edges[0])?edges[0]:null,colSign:0}
     if(state)state.first=first;else localFirst=first
     prev=bal;return}
   }
   if(prev!==undefined&&prev+v!==bal)throw Error('Running balance mismatch on '+row.d)
  }
  if(!v||!row.n||!row.d)throw Error('Incomplete layout row')
  if(lay.mode==='split'){
   if(colAmts){if(colAmts[0])recordSample(edges[0],lay.signs[0]);if(colAmts[1])recordSample(edges[1],lay.signs[1])}
   else recordSample(edges[0],negTok(amounts[0])?-Math.sign(v):Math.sign(v))}
  if(bal!==undefined&&prev===undefined&&opening===undefined&&!rows.length&&!state?.first&&!localFirst&&page===1)opening=bal-v
  const ref=extractRef(row.n+' '+raw)
  rows.push({sourceRow:{page,line:lineNo,raw},d:row.d,n:row.n,v,...(bal!==undefined?{bal}:{}),...(ref?{ref}:{})});if(state){state.dr=(state.dr||0)-Math.min(0,v);state.cr=(state.cr||0)+Math.max(0,v);state.rowCount=(state.rowCount||0)+1;state.drCount=(state.drCount||0)+(v<0?1:0);state.crCount=(state.crCount||0)+(v>0?1:0);state.last=rows.at(-1)}
  if(bal!==undefined)prev=bal}
 entries=entries.reduce((a,e)=>{const prev=a.at(-1);if(prev&&/\d{1,2}-[a-z]{3}-\s+\d{1,2}-[a-z]{3}-/i.test(prev.text)&&/^\s*\d{4}\s+\d{4}\b/.test(String(e.text))){const y=String(e.text).trim().split(/\s+/);prev.text=prev.text.replace(/(\d{1,2}-[a-z]{3})-\s+(\d{1,2}-[a-z]{3})-/i,'$1-'+y[0]+' $2-'+y[1]);const rest=String(e.text).trim().split(/\s+/).slice(2).join(' ');if(rest)a.push({text:rest,cells:null})}else a.push(e);return a},[])
 lines=entries.map(e=>e.text);const lineCells=entries.map(e=>e.cells)
 const openRe=/(?:opening balance|balance b\/?f|brought forward|^b\/?f\b|^balance\s*:|balance as on\s+\d{1,2}[-/ ](?:\d{1,2}|[a-z]{3,9})[-/ ]\d{2,4}\s*:?|cleared balance\s*:?)(?:\s+as on\s+\d{1,2}[-/]\d{1,2}[-/]\d{2,4})?[^-\d]*(-?[\d,]+\.\d{2})\s*\(?\s*(cr|dr)?/i
 for(const [i,rawLine] of lines.entries()){
  if(typeof rawLine!=='string')continue
  const line=String(rawLine).replace(/\s+/g,' ').trim()
  if(!line)continue
  if(line.length>5000)throw Error('Statement row too long to verify safely')
  if(!lay){
   const nextLine=lines[i+1]?String(lines[i+1]).replace(/\s+/g,' ').trim():''
   const twoLine=nextLine&&!/\d[\d,]*\.\d{2}/.test(line)&&!/\d[\d,]*\.\d{2}/.test(nextLine)&&!/opening balance|closing balance/i.test(line)&&/\b(date|dt|balance|bal|amt|narration|particulars|withdrawals?|deposits?|debits?|credits?)\b/i.test(nextLine)&&/\b(debits?|withdrawals?|credits?|deposits?|narration|particulars|balance)\b/i.test(line)
   const hit=detect(line)||(twoLine?detect(line+' '+nextLine):null)
   if(hit){lay=hit;const combined=!detect(line)
    lay.cols=headerCols(combined?[...(lineCells[i]||[]),...(lineCells[i+1]||[])]:lineCells[i])||state?.cols||null
    if(state){state.lay=lay;if(lay.cols)state.cols=lay.cols}
    if(combined)lines[i+1]='';continue}
   const open=line.match(openRe)
   if(open&&opening===undefined){opening=signed(open[1]+(open[2]||''),cents(open[1]));prev=opening}
   if(/opening balance/i.test(line)&&/closing balance/i.test(line))summaryLabels=true
   else if(summaryLabels&&opening===undefined){const ms=[...line.matchAll(/(?:inr|rs\.?|₹)\s*(-?[\d,]+\.\d{2})/gi)];if(ms.length>=2){opening=cents(ms[0][1]);prev=opening}summaryLabels=false}
   const per=line.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(20\d\d)\b/i)||line.match(/\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*[-–]\s*\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(20\d\d)\b/i)
   if(per){periodMonth=per[1].slice(0,3).toLowerCase();periodYear=+per[2];if(state){state.periodMonth=periodMonth;state.periodYear=periodYear}}
   continue}
  if(summaryPending){
   if(/dr count/i.test(line)&&/cr count/i.test(line)){countLabels=true;continue}
   const toks=line.split(/\s+/).filter(Boolean)
   const ints=toks.filter(t=>/^\d+$/.test(t)).map(t=>+t)
   if(countLabels&&ints.length===2&&toks.length===2){pendingCounts=ints;if(state)state.pendingCounts=ints;countLabels=false;continue}
   const dec=toks.filter(t=>/^-?[\d,]+\.\d{2}$/.test(t)).map(t=>(t.startsWith('-')?-1:1)*cents(t))
   const nums=toks.filter(t=>/^-?[\d,]+(?:\.\d{2})?$/.test(t)).map(t=>(t.startsWith('-')?-1:1)*cents(t.includes('.')?t:t+'.00'))
   const vals=dec.length>=4?dec:nums.length===4?nums:/^[-–—]\s/.test(line)&&nums.length===3?[0,...nums]:null
   if(vals){
    const [open,drTot,crTot,closeBal]=vals
    // Opening DrCount CrCount Debits Credits Closing: counts are the two
    // bare integers among four decimal amounts.
    const counts=pendingCounts||(toks.length===6&&dec.length===4&&ints.length===2?ints:null)
    // Some banks repeat the whole-statement summary box at the top of every
    // page, before that page's rows. That is a header summary, not the end
    // of the statement: store it for final validation in read() and keep
    // parsing, instead of comparing its closing balance to the previous
    // page's last row.
    const moreRows=lines.slice(i+1).some(l=>{const t=String(l||'').trim();return /^\d/.test(t)&&[...t.matchAll(dateRe)].length>lay.dateIndex&&trailing(t).length>=(lay.mode==='upi'?1:2)})
    if(moreRows){if(state)state.headerSummary={open,drTot,crTot,closeBal}
     if(opening===undefined){opening=open;if(prev===undefined)prev=open}
     summaryPending=false;if(state)state.summaryPending=false;continue}
    if(prev!==undefined&&closeBal!==prev)throw Error('Closing balance mismatch')
    if(!resolveFirst(open,[drTot,crTot]))throw Error('Statement summary does not reconcile with first row')
    const drSum=state?(state.dr||0):rows.reduce((n,t)=>n-Math.min(0,t.v),0)
    const crSum=state?(state.cr||0):rows.reduce((n,t)=>n+Math.max(0,t.v),0)
    if(!totalsOk(drSum,crSum,[drTot,crTot])||open+crTot-drTot!==closeBal)
     throw Error('Statement summary does not reconcile: parsed debits/credits differ from summary totals. Import stopped rather than silently omitting rows.')
    if(counts){
     const parsed=state?(state.rowCount||0):rows.length
     const drN=state?(state.drCount||0):rows.filter(t=>t.v<0).length
     const crN=state?(state.crCount||0):rows.filter(t=>t.v>0).length
     // With reversal rows netted into their column, the bank may also count
     // them in that column, shifting the Dr/Cr split while the total holds.
     if(parsed!==counts[0]+counts[1]||(drSum===drTot&&(drN!==counts[0]||crN!==counts[1])))
      throw Error('Statement summary count mismatch: parsed '+parsed+' transactions ('+drN+' Dr, '+crN+' Cr) but summary Dr Count '+counts[0]+' + Cr Count '+counts[1]+' = '+(counts[0]+counts[1])+'. Import stopped rather than silently omitting rows.')}
    opening=open;summaryPending=false;if(state)state.summaryPending=false;done=true;continue}
   summaryPending=false;if(state)state.summaryPending=false}
  if(/statement summary/i.test(line)||(/opening balance/i.test(line)&&/\bdebits?\b/i.test(line)&&/\bcredits?\b/i.test(line)&&/closing/i.test(line))){
   summaryPending=true;if(state)state.summaryPending=true;continue}
  if(done){
   if(/dr count/i.test(line)&&/cr count/i.test(line)){countLabels=true;continue}
   if(countLabels&&/^\d+\s+\d+$/.test(line)){
    const [dc,cc]=line.split(/\s+/).map(Number);countLabels=false
    const parsed=state?(state.rowCount||0):rows.length
    const drN=state?(state.drCount||0):rows.filter(t=>t.v<0).length
    const crN=state?(state.crCount||0):rows.filter(t=>t.v>0).length
    if(parsed!==dc+cc)
     throw Error('Statement summary count mismatch: parsed '+parsed+' transactions ('+drN+' Dr, '+crN+' Cr) but summary Dr Count '+dc+' + Cr Count '+cc+' = '+(dc+cc)+'. Import stopped rather than silently omitting rows.')
    continue}
   if(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/.test(line)&&amountsIn(line).length>=2)
    throw Error('Transaction rows after statement footer')
   continue}
  if(pageHead){
   if(/statement of (?:account|transactions)|transaction statement/i.test(line)){pageHead=false;continue}
   if(detect(line)&&!/^\d/.test(line)){pageHead=false;lay.cols=headerCols(lineCells[i])||lay.cols;if(state&&lay.cols)state.cols=lay.cols;continue}
   const hd=[...line.matchAll(dateRe)]
   if(!(hd.length>lay.dateIndex&&hd[0].index<=8&&trailing(line).length>=(lay.mode==='upi'?1:2)))continue
   pageHead=false}
  if(detect(line)&&!/^\d/.test(line)){lay.cols=headerCols(lineCells[i])||lay.cols;if(state&&lay.cols)state.cols=lay.cols;continue}
  const open=line.match(openRe)
  if(open&&!/^\d/.test(line)){const ov=signed(open[1]+(open[2]||''),cents(open[1]));if(state?.first||localFirst){if(!resolveFirst(ov))throw Error('Opening balance does not reconcile with first row')}else if(!rows.length&&!pending){opening=ov;prev=opening}continue}
  if(/^(?:page total|sub[ -]?total|statement total)\b/i.test(line))continue
  if(/^page \d+(?: of \d+)?$/i.test(line))continue
  if(/^(?:grand total|cumulative totals?|total|statement summary|summary|end of statement|this is a computer|computer generated|generated on|registered office|abbreviations)\b/i.test(line)){done=true;continue}
  const close=line.match(/^closing balance\b(?:\s+as on\s+\d{1,2}[-/]\d{1,2}[-/]\d{2,4})?[^-\d]*(-?[\d,]+\.\d{2})\s*\(?\s*(cr|dr)?/i)
  if(close){if(rows.length&&prev!==undefined&&signed(close[1]+(close[2]||''),cents(close[1]))!==prev)throw Error('Closing balance mismatch');done=true;continue}
  if(!/^\d/.test(line)&&/^(?:\*?\s*closing balance includes|contents of this statement|state account branch gstn|.*\bbank (?:limited|ltd)\.?$)/i.test(line))continue
  const dates=[...line.matchAll(dateRe)]
  const startsRow=dates.length>lay.dateIndex&&dates[0].index<=8
  const all=amountsIn(line),trail=trailing(line)
  const need=lay.mode==='upi'?1:2
  if(pending&&trail.length>=need&&!startsRow){
   pending.n=clean(pending.n+' '+line.slice(0,trail[0].index),0)
   finish(pending,trail,pending.raw+'\n'+line,pending.lineNo,line,amountRightEdges(lineCells[i],trail));pending=null;continue}
  if(startsRow){
   if(pending)throw Error('Row without amounts before next dated row')
   const rawD=dates[lay.dateIndex][0];const d=normalize(/^\d{1,2} [a-z]{3,9}$/i.test(rawD.trim())&&periodYear?rawD+' '+((periodMonth==='dec'&&/jan/i.test(rawD))?periodYear+1:periodYear):rawD,false)
   if(!d)throw Error('Unparseable date '+dates[lay.dateIndex][0])
   let amounts,narrText,flagText=line
   if(lay.balanceFirst&&all.length>=1){
    if(/opening balance/i.test(line)&&all.length===1){opening=cents(all[0].num);prev=opening;continue}
    if(all.length<2)throw Error('Balance-first row missing amount')
    amounts=[all.at(-1),all[0]];narrText=line.slice(all[0].end,all.at(-1).index)
   }else if(lay.narrLast&&all.length>=need){
    amounts=all.slice(0,lay.mode==='split'?Math.min(3,all.length):2)
    // Narration-last: text after balance amount, minus alpha/cheque tokens.
    narrText=line.slice(amounts.at(-1).end)
    if(clean(narrText,0).length<2)narrText=line.slice(0,amounts[0].index)
   }else{
    amounts=trail
    narrText=amounts.length>=need?line.slice(0,amounts[0].index):line
   }
   if(!lay.narrLast&&!lay.balanceFirst&&amounts.length>=need&&[...narrText.matchAll(amountRe)].length)
    throw Error('Unexpected extra amount in narration')
   const row={d,n:clean((pre.length?pre.join(' ')+' ':'')+narrText,Math.max(lay.dateCount,dates.filter(x=>x.index<40).length))};pre=[]
   if((!row.n||/^(?:b\/?f|brought forward|opening balance)\b/i.test(row.n))&&lay.mode!=='upi'&&amounts.length>=2){opening=cents(amounts.at(-1).num);prev=opening;continue}
   if(amounts.length>=need)finish(row,amounts,line,i+1,flagText,amountRightEdges(lineCells[i],amounts))
   else pending={...row,raw:line,lineNo:i+1}
   continue}
  if(/^(?:account|a\/c|customer|branch|ifsc|micr|address|phone|email|nominee|joint holder|statement period|period)\b/i.test(line))continue
  const lastRow=rows.at(-1)||state?.last||null
  if(lastRow&&(/^(?:\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?\b|paid by\b|paid to\b|received from\b|credited to\b|\+?[\d\s-]+$)/i.test(line)||/@/.test(line)||/\b(?:utr|transaction id|txn id|upi id|upi ref)\b/i.test(line))){lastRow.sourceRow.raw+='\n'+line;continue}
  if(pending){pending.n=clean(pending.n+' '+line,0);pending.raw+='\n'+line;continue}
  if(trail.length<need){
   const next=lines.slice(i+1).find(x=>typeof x==='string'&&x.trim())
   const nextDates=next?[...String(next).matchAll(dateRe)]:[]
   const nextAmounts=next?trailing(String(next)):[]
   const nextNarr=next&&nextAmounts.length?clean(String(next).slice(0,nextAmounts[0].index),lay.dateCount):''
   if(nextDates.length&&nextDates[0].index<=8&&nextNarr.split(/\s+/).filter(Boolean).length<=2){pre.push(line);continue}
   if(lastRow){lastRow.n=clean(lastRow.n+' '+line,0);lastRow.sourceRow.raw+='\n'+line;continue}
   const deferred=state?.first||localFirst
   if(deferred){deferred.row.n=clean(deferred.row.n+' '+line,0);deferred.raw+='\n'+line;continue}
   pre.push(line);continue}
  if(trail.length>=need)throw Error('Amount row without a date: '+line.slice(0,80))
 }
 if(!lay)return null
 if(pending){if(state){state.pending=pending;state.pre=pre}else throw Error('Last row has no amounts')}
 if(!state&&localFirst){
  const f=localFirst,v=(f.colSign?f.colSign*f.amt:0)||f.guess
  if(v)resolveFirst(f.bal-v)
  else throw Error('Direction unknown for first row (no opening balance)')}
 if(!rows.length&&!resolvedFirst){
  if(initialBalance!==undefined||pending||state?.first)return{rows,opening,kind:lay.mode,resolvedFirst}
  throw Error('Layout header found but no transaction rows')}
 return{rows,opening,kind:lay.mode,resolvedFirst}
}

// OCR fallback for scanned / image-only PDFs. Runs only when embedded-text
// parsing finds nothing. The engine is downloaded once from a CDN; page
// images never leave the device. Results are always unverified: OCR can
// misread digits, so the review attestation still applies.
export function parseOcrText(text,us,page=1){
 const rows=[];let skipped=0
 for(const [i,rawLine] of text.split(/\n/).entries()){
 const line=rawLine.replace(/[|]/g,' ').replace(/\s+/g,' ').trim()
 const dm=line.match(date)
 if(!dm||dm.index>2)continue
 const rest=line.slice(dm.index+dm[0].length).trim()
 const amounts=[...rest.matchAll(/([+-])?\s*(?:Rs\.?|INR|₹)?\s*([\d,]+\.\d{2})\s*(Dr|Cr|DR|CR)?\b/g)]
 if(!amounts.length){skipped++;continue}
 // Last amount is the balance when two or more are present and the
 // transaction amount carries its own Dr/Cr or sign.
 let pick=amounts[0]
 if(amounts.length>1&&(amounts[0][1]||amounts[0][3]))pick=amounts[0]
 else if(amounts.length>1)pick=amounts.at(-2)
 const [,sign,value,kind]=pick
 const n=rest.slice(0,pick.index).replace(/[-–—:]+$/,'').trim()
 const d=normalize(dm[0],us)
 let dashCol=/[-–—]\s*$/.test(rest.slice(0,pick.index))?-1:/^\s*[-–—]\s*(?:[\d,]+\.\d{2})?\s*$/.test(rest.slice(pick.index+pick[0].length))&&amounts.length>1?1:0
 let dir=kind?(/dr/i.test(kind)?-1:1):sign==='-'?-1:sign==='+'?1:dashCol?dashCol:
 /^(?:paid to|sent to|money sent to)\b/i.test(n)?-1:/^received from\b/i.test(n)?1:0
 const cents=Math.round(Number(value.replaceAll(',',''))*100)
 if(!d||!n||!dir||!cents||!Number.isSafeInteger(cents)){skipped++;continue}
 rows.push({sourceRow:{page,line:i+1,raw:line},d,n,v:dir*cents})
 }
 return {rows,skipped}
}
async function ocrPdf(doc,us,onProgress){
 onProgress?.('No readable text found. Loading OCR engine (first time downloads it)…')
 let createWorker
 try{const mod=await import('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js');createWorker=mod.createWorker||mod.default?.createWorker||(typeof mod.default==='function'?mod.default:undefined);if(!createWorker)throw Error('no createWorker')}
 catch{throw Error('OCR engine could not load. Check your connection, or export CSV from your bank app.')}
 const worker=await createWorker('eng')
 try{
 const rows=[];let skipped=0
 for(let p=1;p<=doc.numPages;p++){
 onProgress?.('OCR reading page '+p+' of '+doc.numPages+'… this can take a while.')
 const page=await doc.getPage(p),viewport=page.getViewport({scale:2.5})
 const canvas=document.createElement('canvas')
 canvas.width=viewport.width;canvas.height=viewport.height
 await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise
 const {data}=await worker.recognize(canvas)
 const parsed=parseOcrText(data.text,us,p)
 rows.push(...parsed.rows);skipped+=parsed.skipped
 page.cleanup()
 }
 return {rows,skipped}
 }finally{await worker.terminate()}
}

export async function read(bytes,us,password,onProgress){
 const task=getDocument({data:bytes,password,isEvalSupported:false,useSystemFonts:true})
 let numbered=false,opening,ending,wrap
 let summary,period,expect=false,rows=[],skipped=0,empty=0,cols=[],balance=false,paytm=false,paytmExpect=null,layoutOpening,layoutUsed=false,layoutState={},stmtSummary=null,summarySeen=false
 // End-of-statement summary (opening, Dr/Cr counts, debit/credit totals,
 // closing) is captured from raw page text whichever parser runs, so a
 // partial parse (generic fallback, OCR) can never succeed silently when
 // the statement itself says how many transactions it contains.
 const checkStmtSummary=rs=>{
  if(!stmtSummary)return
  const total=stmtSummary.drCount+stmtSummary.crCount
  if(rs.length!==total)throw Error('Statement summary count mismatch: parsed '+rs.length+' transactions but summary Dr Count '+stmtSummary.drCount+' + Cr Count '+stmtSummary.crCount+' = '+total+'. Import stopped rather than silently omitting rows.')
  const dr=rs.reduce((n,t)=>n-Math.min(0,t.v),0),cr=rs.reduce((n,t)=>n+Math.max(0,t.v),0),netted=dr-stmtSummary.drTot
  if(netted<0||cr-stmtSummary.crTot!==netted||stmtSummary.opening+cr-dr!==stmtSummary.closing||rs.at(-1)?.bal!==undefined&&rs.at(-1).bal!==stmtSummary.closing)
   throw Error('Statement summary does not reconcile: parsed debits/credits differ from summary totals. Import stopped rather than silently omitting rows.')}
 try{
 let doc
 try{doc=await task.promise}catch(e){
 if(e.name==='PasswordException')throw Error(e.code===1?'PDF locked. Enter the PDF password and review again.':'PDF password rejected. Check spaces and capital letters. Try opening the saved file in your PDF reader.')
 if(e.name==='InvalidPDFException')throw Error('Invalid or incomplete PDF. Download the original again and select the saved copy.')
 throw Error('PDF opening failed ('+(e.name||'reader error')+'). Check the file in a PDF reader or try a bank CSV.')
 }
 try{
 for(let p=1;p<=doc.numPages;p++){
 let page=await doc.getPage(p),{items}=await page.getTextContent(),lines=[]
 for(let t of items.filter(t=>t.str?.trim()).sort((a,b)=>b.transform[5]-a.transform[5])){
 let y=t.transform[5],l=lines.at(-1)
 if(!l||l.y-y>3)lines.push(l={y,cells:[]})
 l.cells.push({s:t.str.trim(),x:t.transform[4],w:t.width})
 }
 const short=shortActivity(lines.map(l=>l.cells.sort((a,b)=>a.x-b.x).map(t=>t.s).join(' ').replace(/\s+/g,' ').trim()))
 if(short){
 if(doc.numPages!==1)throw Error('Multi-page OUT/IN format needs review. Export CSV.')
 return short
 }
 if(!lines.length)throw Error('Page '+p+' has no readable text. Export CSV.')
 for(const l of lines){
  const t=l.cells.slice().sort((a,b)=>a.x-b.x).map(c=>c.s).join(' ').replace(/\s+/g,' ').trim()
  if(/statement summary/i.test(t)||(/dr count/i.test(t)&&/cr count/i.test(t)))summarySeen=true
  else if(summarySeen){
   const toks=t.split(' ')
   if(toks.length===6&&/^-?[\d,]+\.\d{2}$/.test(toks[0])&&/^\d+$/.test(toks[1])&&/^\d+$/.test(toks[2])&&toks.slice(3).every(x=>/^-?[\d,]+\.\d{2}$/.test(x))){
    const val=x=>(x.startsWith('-')?-1:1)*Math.round(Number(x.replaceAll(',','').replace('-',''))*100)
    stmtSummary={opening:val(toks[0]),drCount:+toks[1],crCount:+toks[2],drTot:val(toks[3]),crTot:val(toks[4]),closing:val(toks[5])};summarySeen=false}}}
 try{
 const lay=parseLayoutText(lines.map(l=>{const cells=l.cells.slice().sort((a,b)=>a.x-b.x);return{text:cells.map(t=>t.s).join(' ').replace(/\s+/g,' ').trim(),cells}}),rows.at(-1)?.bal,p,layoutState)
 if(lay&&!(numbered&&!lay.rows.length&&!lay.resolvedFirst)){if(lay.resolvedFirst)rows.unshift(lay.resolvedFirst);rows.push(...lay.rows);if(lay.opening!==undefined&&layoutOpening===undefined)layoutOpening=lay.opening;layoutUsed=true;page.cleanup();continue}
 // Numbered statements carry opening/closing in an account-summary page the
 // layout parser returns empty for; let the generic numbered parser read it.
 if(layoutUsed&&rows.length&&!layoutState.pending&&!numbered){page.cleanup();continue}
 }catch(e){if(layoutUsed&&/summary|count mismatch|closing balance mismatch/i.test(e.message))throw e;if(!layoutUsed){layoutState={}}/* known header but rows do not reconcile as text: generic column parser below gets its chance */}
 let start=rows.length,prev=null,phone=null
 let rowNo=0
 for(let {cells,y} of lines){
 rowNo++
 cells.sort((a,b)=>a.x-b.x)
 let line=''
 for(let t of cells){t.i=line.length;line+=t.s+' '}
 const xAt=i=>{let t=cells.findLast(t=>t.i<=i);return t.x+t.w*(i-t.i)/t.s.length}
 const source={page:p,line:rowNo,raw:line.trim()}
 const bad=()=>{throw Error('Page '+p+', text row '+rowNo+' · '+line.trim().slice(0,110)+' · Unparsed transaction. Use CSV with Date, Description, Debit, Credit.')}
 let span=line.match(/statement period\s*:?\s*(\d{4}-\d\d-\d\d)\s+to\s+(\d{4}-\d\d-\d\d)/i)
 if(span)period=span.slice(1)
 if(/passbook payments history|paytm statement/i.test(line))paytm=true
 if(!period){const pp=paytmPeriod(line);if(pp&&(paytm||/'\d{2}\b/.test(line))){period=pp;paytm=true}}
 if(paytm){
 const cnt=line.match(/(\d+)\s+Payments? made\s+(\d+)\s+Payments? received/i)
 if(cnt)paytmExpect={...(paytmExpect||{}),count:+cnt[1]+ +cnt[2]}
 const tot=line.match(/-\s*(?:Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+\+\s*(?:Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)/)
 if(tot&&period)paytmExpect={...(paytmExpect||{}),debit:Math.round(Number(tot[1].replaceAll(',',''))*100),credit:Math.round(Number(tot[2].replaceAll(',',''))*100)}
 if(/^page \d+ of \d+$/i.test(line.trim())||/date\s*&\s*time|transaction details.*your account.*amount/i.test(line))continue
 const pr=parsePaytmLine(line,period)
 if(pr){rows.push({sourceRow:source,...pr});phone={row:rows.at(-1),y};prev=null;continue}
 if(/^\d{1,2}\s+[a-z]{3,9}\s+(?:paid to|received from|money sent to|sent to)\b/i.test(line.trim()))bad()
 }
 if(/opening balance\s+total debit\s+total credit\s+closing balance/i.test(line)){expect=true;prev=null;continue}
 if(expect){
 let values=line.match(/-?[\d,]+\.\d\d/g)
 if(values?.length===4)summary=values.map(v=>Math.round(Number(v.replaceAll(',',''))*100))
 expect=false
 }
 // Wrapped description lines: indented, no date, no decimal amount, close
 // under the previous row. Covers Indian Bank payee continuations and SBI
 // rows whose description sits on the next line. Reference/ID lines attach
 // as evidence instead of polluting the description.
 if(prev&&prev.y-y<16&&prev.y>y&&cells[0].x>60&&!line.match(date)&&!/\d[\d,]*\.\d{2}\b/.test(line)&&!/^(?:date|description|particulars|narration|opening balance|closing balance|page \d|this is|computer generated|generated|end of statement|statement generated)/i.test(line.trim())){
 prev.row.sourceRow.raw+='\n'+line.trim()
 const ref=line.match(/(?:UTR(?:\s*(?:No\.?|Number))?|Transaction ID|UPI Ref(?:erence)?(?: No\.?)?)\s*:?\s*([a-z0-9]{6,})/i)
 if(ref)prev.row.ref=[prev.row.ref,ref[1]].filter(Boolean).join(' ')
 else if(!/^(?:upi id|value date|note:|tag:)/i.test(line.trim())){
 const extra=line.trim()
 prev.row.n=/^description unavailable/i.test(prev.row.n)?extra:prev.row.n+(prev.row.n.endsWith('/')||extra.startsWith('/')?'':' ')+extra
 }
 prev.y=y;continue
 }
 if(rows.length&&!line.match(date)){
 const orphanRef=extractRef(line)
 if(orphanRef&&!/\d[\d,]*\.\d{2}\b/.test(line)){
 const last=rows.at(-1)
 if(!String(last.ref||'').includes(orphanRef))last.ref=[last.ref,orphanRef].filter(Boolean).join(' ')
 last.sourceRow.raw+='\n'+line.trim();continue
 }
 }
 prev=null
 if(/#\s+Date\s+Description.*Withdrawal.*Deposit.*Balance/i.test(line)){
 numbered=true;wrap=null;continue
 }
 if(numbered){
 const values=cells.filter(t=>/^[\d,]+\.\d\d$/.test(t.s))
 const cents=t=>Number(t.s.replace(/[,.]/g,''))
 if(/Opening Balance/i.test(line)&&values.length===1){opening=cents(values[0]);continue}
 if(/Savings Account\s*\(SA\)/i.test(line)&&values.length===2){ending=cents(values[1]);wrap=null;continue}
 let match=line.match(/^(\d+)\s+(\d\d? [A-Za-z]{3} \d{4})\b/)
 if(match){
 let seq=Number(match[1]),d=normalize(match[2],false)
 let amounts=values.slice(-2)
 if(!d||seq!==rows.length+1||amounts.length!==2)throw Error('Check numbered entry '+seq+' on page '+p+'. Import stopped.')
 let bal=cents(amounts[1]),v=bal-(rows.at(-1)?.bal??opening)
 let right=amounts[0].x+amounts[0].w,edge=amounts[1].x+amounts[1].w
 if(Math.abs(edge-556)<3&&Math.abs(right-(v<0?418:487))>3)throw Error("Debit or credit column mismatch at entry "+seq)
 if(Math.abs(v)!==cents(amounts[0])||!v)throw Error('Running balance mismatch at entry '+seq+' on page '+p+'.')
 let n=cells.slice(2,cells.indexOf(amounts[0])).filter(t=>t.x<270).map(t=>t.s).join(' ')
 if(!n)throw Error('Missing description at entry '+seq)
 rows.push({sourceRow:source,d,n,v,bal,ref:cells.slice(2,cells.indexOf(amounts[0])).filter(t=>t.x>=270).map(t=>t.s).join(' ')});wrap={y,p};continue
 }
 if(wrap&&wrap.p===p&&wrap.y-y<14&&cells[0].x>110&&cells[0].x<130){
 rows.at(-1).sourceRow.raw+='\n'+line.trim();rows.at(-1).n+=' '+cells.filter(t=>t.x<270).map(t=>t.s).join(' ');wrap.y=y
 }else wrap=null
 continue
 }
 const header=line.trim().replace(/^(?:transaction statement|statement period|date range)\s*:?\s*/i,'')
 const pieces=header.split(/\s+(?:to|[-–—])\s+/i)
 if(pieces.length===2&&pieces.every(x=>x.match(date)?.[0]===x)){
 const span=pieces.map(x=>normalize(x,us))
 if(!span[0]||!span[1]||span[0]>span[1])bad()
 period=span;phone=null;continue
 }
 if(phone && phone.y-y<48){
 let time=line.match(/^(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)\b/i)
 if(!time&&!line.match(date)&&/^\s*(?:\(?value\s*date|[\w.-]+@)/i.test(line)){
 phone.row.n+=' '+line.trim();phone.row.sourceRow.raw+='\n'+line.trim()
 }
 if(time||/UTR|Transaction ID|UPI Ref|UPI ID/i.test(line))phone.row.sourceRow.raw+='\n'+line.trim()
 if(time)phone.row.time=time[1].trim()
 let ref=line.match(/(?:UTR(?:\s*(?:No\.?|Number))?|Transaction ID|UPI Ref(?:erence)?(?: No\.?)?)\s*:?\s*([a-z0-9]{6,})/i)
 if(ref)phone.row.ref=[phone.row.ref,ref[1]].filter(Boolean).join(' ')
 }
 let dm=line.match(date)
 if(dm)phone=null
 if(!dm){
 if(/^\d{1,4}[-/.]\d+[-/.]\d+/.test(line)&&/\d\.\d\d/.test(line))bad()

 let heads=[...line.matchAll(/\b(dr|cr|withdrawals?|debits?|paid out|money out|deposits?|credits?|paid in|money in|balance|amount|amt)\b/gi)]
 if(heads.length&&(/\b(date|description|particulars|narration|details|balance)\b/i.test(line)||heads.length>=2)&&!/\d\.\d\d/.test(line)){
 balance=/balance/i.test(line)
 cols=heads.filter(h=>!/amt|amount/i.test(h[0])).map(h=>({x:xAt(h.index+h[0].length/2),sign:/balance/i.test(h[0])?0:/withdraw|debit|out|^dr$/i.test(h[0])?-1:1}))
 if(!cols.some(c=>c.sign===1)||!cols.some(c=>c.sign===-1))cols=[]
 }
 continue
 }
 if(/opening balance|closing balance|balance brought forward/i.test(line))continue
 let d=normalize(dm[0],us)
 const lead=line.slice(dm[0].length).trim()
 if(/^(paid to|received from|sent to)\b/i.test(lead)&&!/\b(?:debit|credit|dr|cr)\s*(?:Rs\.?|INR|₹)?\s*[\d,.]+$/i.test(lead)){
 const next=lines[rowNo]
 if(next&&y-next.y<25){
 const extra=next.cells.slice().sort((a,b)=>a.x-b.x).map(c=>c.s).join(' ')
 if(/^(?:(?:debit|credit|dr|cr)\s*)?(?:Rs\.?|INR|₹)?\s*\d[\d,]*(?:\.\d{1,2})?$/i.test(extra)&&
 (/\b(debit|credit|dr|cr)$/i.test(lead)||/^(debit|credit|dr|cr)\b/i.test(extra))){
 line+=extra;source.raw+='\n'+extra
 }
 }
 }
 if(/^(paid to|received from|sent to)\s/i.test(line.slice(dm[0].length).trim())){
 line=line.replace(/\b(DR|CR)\s+(?=(?:Rs\.?|INR|₹)?\s*\d)/i,(_,k)=>k.toUpperCase()==='DR'?'Debit ':'Credit ').replace(/Rs\.?\s*(?=[\d,]+(?:\.\d+)?\s*$)/i,'₹')
 }
 let payment=line.slice(dm[0].length).trim().match(/^(.+?)\s+(debit|credit)\s*(?:INR|₹)?\s*([\d,]+(?:\.\d{1,2})?)$/i)
 if(payment&&d){
 let [,description,kind,value]=payment
 if(!/^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value))bad()
 let cents=Math.round(Number(value.replaceAll(',',''))*100)
 let debit=kind.toLowerCase()==='debit'
 if(!Number.isSafeInteger(cents)||!cents||debit&&/^received from\b/i.test(description)||!debit&&/^(?:paid to|sent to)\b/i.test(description))bad()
 rows.push({sourceRow:source,d,n:description,v:debit?-cents:cents});phone={row:rows.at(-1),y};continue
 }
 // SBI statements with split headers and separate reference / debit / credit cells.
 const sbiSecond=lead.match(date)
 if(sbiSecond&&normalize(sbiSecond[0],us)&&cells.length>=5&&Math.abs(cells[0].x-27)<4&&Math.abs(cells[1].x-82)<4){
 const moneyCells=cells.filter(t=>t.x>=330)
 const amount=t=>/^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(t.s)
 if(moneyCells.length===3&&moneyCells.every((t,i)=>Math.abs(t.x-[360,440,514][i])<25)){
 const [dr,cr,bal]=moneyCells
 const debit=amount(dr)&&cr.s==='-',credit=amount(cr)&&dr.s==='-'
 if(!d||(!debit&&!credit)||!amount(bal))bad()
 const value=t=>Math.round(Number(t.s.replaceAll(',',''))*100)
 const n=cells.slice(2,-3).filter(t=>t.s!=='-').map(t=>t.s).join(' ')||'Description unavailable (review source)'
 const row={sourceRow:source,d,n,v:debit?-value(dr):value(cr),bal:value(bal)}
 rows.push(row);prev={row,y};continue
 }
 }
 // SBI may print separate dashes for blank reference and amount cells.
 const second=lead.match(date)
 let placeholders=false
 if(second&&balance&&cols.length===3&&cols.some(c=>c.sign===0)){
 const col=x=>cols.reduce((a,b)=>Math.abs(a.x-x)<Math.abs(b.x-x)?a:b)
 const nums=[...line.matchAll(/(?:^|\s)(\d[\d,]*\.\d{2})(?=\s|$)/g)]
 if(nums.length===2){
 const [amt,bal]=nums.map(m=>col(xAt(m.index+m[0].length-m[1].length/2)))
 if(amt.sign&&bal.sign===0){
 for(const t of cells){
 if(!/^[-–—]$/.test(t.s))continue
 const x=t.x+t.w/2
 if(col(x).sign===-amt.sign&&Math.abs(x-col(x).x)<32||
 (t.i<nums[0].index&&x<Math.min(...cols.map(c=>c.x))-35)){
 line=line.slice(0,t.i)+' '+line.slice(t.i+1)
 placeholders=true
 }
 }
 }
 }
 }
 let amounts=[...line.matchAll(/(?:^|\s)(?:dr\b\s*|cr\b\s*)?\(?[+−-]?\s*[₹$£€]?\s*\d[\d,]*\.\d{2}\)?(?:\s*(?:cr|dr)\b|-)?(?=\s|$)/gi)]
 let values=amounts.map(a=>{
 let v=Math.round(Number(a[0].replace(/[^\d.]/g,''))*100)
 let x=xAt(a.index+a[0].search(/\d/)+a[0].replace(/^\D+/,'').split('.')[0].length/2)
 let sign=cols.length?cols.reduce((a,b)=>Math.abs(a.x-x)<Math.abs(b.x-x)?a:b).sign:null
 if(cols.length&&sign&&((sign===1&&/dr|[-−(]/i.test(a[0]))||(sign===-1&&/cr|\+/i.test(a[0]))))bad()
 if(sign===null){
 if(!/dr|cr|[+−(-]/i.test(a[0])&&!(balance&&a===amounts.at(-1)))bad()
 sign=1
 }
 if(/dr|[-−(]/i.test(a[0])&&sign)sign=-1
 else if(/cr/i.test(a[0])&&sign)sign=1
 return {v:v*sign,a}
 })
 if(balance&&amounts.length>1)values.pop()
 if(values.some(t=>!t.v&&/[1-9]/.test(t.a[0])))bad()
 values=values.filter(t=>t.v)
 let n=line.slice(dm[0].length,amounts[0]?.index).trim().replace(date,'').trim()
 if(!n&&placeholders&&normalize(second[0],us)&&amounts.length===2&&values.length===1)n='Description unavailable (review source)'
 if(!d||values.length!==1||!n||balance&&amounts.length<2){bad();continue}
 let row={sourceRow:source,d,n,v:values[0].v,bal:balance?Math.round(Number(amounts.at(-1)[0].replace(/[^\d.]/g,''))*100)*(/dr|[-−(]/i.test(amounts.at(-1)[0])?-1:1):undefined}
 rows.push(row);prev={row,y}
 }
 if(start===rows.length&&!summary&&!numbered&&!paytm)throw Error('No readable payments on page '+p+'. Check for scans or an unsupported layout.')
 page.cleanup()
 }
 if(layoutState.first){
 const f=layoutState.first
 const fv=(f.colSign?f.colSign*f.amt:0)||f.guess
 if(!fv)throw Error('First transaction direction could not be verified (no opening balance or statement summary). Export CSV from your bank app.')
 layoutOpening=f.bal-fv
 rows.unshift({sourceRow:{page:f.page,line:f.lineNo,raw:f.raw},d:f.row.d,n:f.row.n,v:fv,bal:f.bal})
 layoutState.first=null}
 if(layoutState.headerSummary&&rows.length){
  const hs=layoutState.headerSummary,dr=rows.reduce((n,t)=>n-Math.min(0,t.v),0),cr=rows.reduce((n,t)=>n+Math.max(0,t.v),0),netted=dr-hs.drTot
  if(netted<0||cr-hs.crTot!==netted||hs.open+hs.crTot-hs.drTot!==hs.closeBal||rows.at(-1).bal!==hs.closeBal)
   throw Error('Statement summary does not reconcile: parsed debits/credits differ from summary totals. Import stopped rather than silently omitting rows.')
  if(layoutOpening===undefined)layoutOpening=hs.open}
 if(layoutUsed&&layoutOpening!==undefined&&!summary&&rows.length)
 summary=[layoutOpening,rows.reduce((n,t)=>n-Math.min(0,t.v),0),rows.reduce((n,t)=>n+Math.max(0,t.v),0),rows.at(-1).bal]
 if(numbered){
 if(ending===undefined||rows.at(-1)?.bal!==ending)throw Error('Could not reconcile the numbered statement with its closing balance. '+rows.length+' rows detected.')
 summary=[opening,rows.reduce((n,t)=>n-Math.min(0,t.v),0),rows.reduce((n,t)=>n+Math.max(0,t.v),0),ending]
 }
 if(paytm&&paytmExpect?.count&&rows.length!==paytmExpect.count)throw Error('Paytm import incomplete: detected '+rows.length+' of '+paytmExpect.count+' payments from the statement summary. Import stopped rather than silently omitting rows.')
 if(!rows.length)throw Error('No readable transactions. Use a text PDF with dates and decimal amounts, or export CSV. Scanned images need OCR.')
 if(empty||skipped)throw Error('Incomplete PDF · '+skipped+' unparsed dated rows and '+empty+' unreadable pages. Try CSV.')
 if(rows.some(t=>!Number.isSafeInteger(t.v)||!t.v||period&&(t.d<period[0]||t.d>period[1])))throw Error('Invalid amount or date outside statement period')
 if(!summary&&rows.some(t=>t.bal!==undefined)&&![rows,[...rows].reverse()].some(a=>a.every((t,i)=>Number.isSafeInteger(t.bal)&&(!i||t.d>=a[i-1].d&&a[i-1].bal+t.v===t.bal))))throw Error('PDF running balances or dates disagree')
 if(summary){
 let [opening,debit,credit,closing]=summary,run=opening,dr=0,cr=0
 for(let t of rows){
 run+=t.v
 if(t.v<0)dr-=t.v;else cr+=t.v
 if(run!==t.bal||period&&(t.d<period[0]||t.d>period[1]))throw Error('A running balance or date differs from the statement on '+t.d+'. Import stopped. Try CSV.')
 }
 if(skipped||empty||run!==closing||debit!==dr||credit!==cr)throw Error('The extracted totals differ from the statement. Import stopped. Try CSV.')
 }
 checkStmtSummary(rows)
 for(const r of rows){const found=extractRef((r.ref||'')+' '+r.n+' '+(r.sourceRow?.raw||''));if(found&&!String(r.ref||'').includes(found))r.ref=[r.ref,found].filter(Boolean).join(' ')}
 return {rows,skipped,empty,summary,period,method:numbered?'Sequence, amount and running balances checked against opening and closing. Debit and credit totals derived.':summary?'Opening plus each signed row matched its running balance. Both totals and closing matched the statement.':paytm?'Paytm layout: yearless dates resolved from the statement period, signs from the +/- amount. Totals not verified. Compare every row.':'Full statement totals unavailable. Compare every row.'}
 }catch(e){
 if(/no readable|has no readable text|unparsed transaction/i.test(e.message)){
 try{
 const ocr=await ocrPdf(doc,us,onProgress)
 if(ocr.rows.length){checkStmtSummary(ocr.rows);return {rows:ocr.rows,skipped:ocr.skipped,empty:0,summary:null,period:undefined,method:'OCR fallback: no embedded text, pages read by on-device OCR. Digits can be misread. Compare every row, date, sign and total before adding.'}}
 throw Error('OCR found no dated transactions either. Export CSV from your bank app.')
 }catch(ocrError){throw Error('PDF opened ('+doc.numPages+' pages). '+ocrError.message)}
 }
 throw Error('PDF opened ('+doc.numPages+' pages). Transaction check failed. '+e.message)}
 }finally{await task.destroy()}
}
// Yearless transaction dates require an explicit, unambiguous same-month period.
export function shortActivity(lines){
 const header=lines.findIndex(s=>/^date description out in balance$/i.test(s))
 if(header<0)return null
 const fail=()=>{throw Error('Incomplete OUT/IN table or inconsistent period, amounts or totals. Export CSV.')}
 const periods=lines.slice(0,header).join(' ').match(/\b\d\d? [a-z]{3} [-–] \d\d? [a-z]{3} \d{4}\b/gi)
 if(periods?.length!==1)fail()
 const [a,m,,b,n,y]=periods[0].split(' ')
 if(m!==n)fail()
 const start=normalize(a+' '+m+' '+y,false),end=normalize(b+' '+n+' '+y,false)
 if(!start||!end||start>end)fail()
 const cents=s=>{
 if(!/^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)\.\d\d$/.test(s))fail()
 const v=Number(s.replace(/[,.]/g,''))
 if(!Number.isSafeInteger(v))fail()
 return v
 }
 const rows=[]
 let debit=0,credit=0,total=false
 for(const line of lines.slice(header+1)){
 if(total){if(/^\d|^total activity/i.test(line))fail();continue}
 if(/^total activity /i.test(line)){
 const t=line.split(' ').slice(2).map(cents)
 if(!rows.length||t.length!==3||t[0]!==debit||t[1]!==credit||t[2]!==rows.at(-1).bal)fail()
 total=true;continue
 }
 const match=line.match(/^(\d\d? [a-z]{3}) (.+?) (\S+) (\S+) (\S+)$/i)
 if(!match)fail()
 const [,day,label,out,inc,balance]=match,d=normalize(day+' '+y,false)
 if(!d||d<start||d>end||d<rows.at(-1)?.d||(out==='-')===(inc==='-'))fail()
 const v=out==='-'?cents(inc):-cents(out),bal=cents(balance)
 if(!v||rows.length&&rows.at(-1).bal+v!==bal)fail()
 if(v<0)debit-=v;else credit+=v
 rows.push({sourceRow:{page:1,line:lines.indexOf(line)+1,raw:line},d,n:label,v,bal})
 }
 if(!total)fail()
 const prefix=lines.slice(0,header).join(' ')
 const opening=prefix.match(/opening balance (?:INR )?([\d,.]+)/i)
 if(opening&&cents(opening[1])!==rows[0].bal-rows[0].v)fail()
 return {rows,period:[start,end],skipped:0,empty:0}
}
