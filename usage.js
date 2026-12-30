(()=>{
 const key='pf.usage.v1', session='pf.visit.v1', site='https://abishek-03-abi.github.io/pocketflow/';
 if(!location.href.startsWith(site))return;
 const panel=document.getElementById('pfChoice'),settings=document.getElementById('pfOptions');
 const allowed=['import_success','import_failed','savings_open','goal_create','saving_mark'];
 const sources=['google','bing','instagram','facebook','linkedin','whatsapp','github','reddit','youtube','x'];
 let client='',seq=0,last=Date.now();
 function read(){try{return localStorage.getItem(key)}catch{return 'off'}}
 function send(name){
  if(!client||read()!==client)return;
  try{
   const now=Date.now();
   let v=JSON.parse(localStorage.getItem(session)||'null');
   const fresh=!v||v.cid!==client||!Number.isSafeInteger(v.sid)||!Number.isSafeInteger(v.last)||!Number.isSafeInteger(v.n);
   const start=fresh||now-v.last>1800000;
   if(start)v={cid:client,sid:Math.floor(now/1000),n:fresh?1:v.n+1};
   v.last=now;
   localStorage.setItem(session,JSON.stringify(v));
   const q=new URLSearchParams({v:2,tid:'G-T6F90ZM5D7',cid:client,sid:v.sid,sct:v.n,seg:1,_s:++seq,dl:site,dt:'Pocketflow',en:name,npa:1,_et:Math.max(1,Math.min(now-last,60000))});
   last=now;
   if(fresh)q.set('_fv','1');
   if(start)q.set('_ss','1');
   if(name==='page_view'){
    let src=new URL(location.href).searchParams.get('utm_source');
    if(!sources.includes(src)){
     const host=document.referrer?new URL(document.referrer).hostname:'';
     src=sources.find(s=>host===s+'.com'||host.endsWith('.'+s+'.com'));
    }
    if(src){q.set('cs',src);q.set('cm','referral')}
   }
   fetch('https://www.google-analytics.com/g/collect?'+q,{method:'POST',mode:'no-cors',credentials:'omit',referrerPolicy:'no-referrer',keepalive:true}).catch(()=>{});
  }catch{}
 }
 window.pfUsage=name=>{if(allowed.includes(name))send(name)};
 function sync(){
  const value=read();
  const on=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
  settings.hidden=false;panel.hidden=!!value;
  settings.textContent='Usage analytics '+(on?'on':'off')+' - change';
  client=on?value:'';
  if(on)send('page_view');
 }
 settings.onclick=()=>{panel.hidden=false;panel.scrollIntoView({block:'center'});panel.querySelector('button').focus()};
 function choose(enable){
  client='';
  try{
   localStorage.setItem(key,enable?crypto.randomUUID():'off');
   localStorage.removeItem(session);
   sync();
  }catch{settings.textContent='Analytics off - storage unavailable';panel.hidden=true}
 }
 document.getElementById('pfYes').onclick=()=>choose(true);
 document.getElementById('pfNo').onclick=()=>choose(false);
 addEventListener('storage',e=>{if(!e.key||e.key===key)sync()});
 addEventListener('pageshow',e=>{if(e.persisted)sync()});
 sync();
})();
