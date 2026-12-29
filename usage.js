(()=>{
 const id='G-T6F90ZM5D7',key='pf.usage.v1',site='https://abishek-03-abi.github.io/pocketflow/';
 if(!/^G-[A-Z0-9]+$/.test(id)||!location.href.startsWith(site))return;
 const panel=document.getElementById('pfChoice'),settings=document.getElementById('pfOptions');
 let frame,queue=[],ready=false;
 function read(){try{return localStorage.getItem(key)}catch{return 'off'}}
 function reset(){
   frame?.remove();frame=null;ready=false;queue=[];
 }
 const allowed=['import_success','import_failed','savings_open','goal_create','saving_mark'];
 window.pfUsage=name=>{
   if(!frame||!allowed.includes(name))return;
   if(ready)frame.contentWindow.postMessage(name,'*');
   else queue.push(name);
 };
 function sync(){
   reset();
   const value=read();
   settings.hidden=false;panel.hidden=!!value;
   const on=/^[a-f0-9-]{36}$/.test(value);
   settings.textContent='Usage analytics '+(on?'on':'off')+' - change';
   if(!on)return;
   const sources=['google','bing','instagram','facebook','linkedin','whatsapp','github','reddit','youtube','x'];
   let src=new URL(location.href).searchParams.get('utm_source');
   if(!sources.includes(src)){
     const host=document.referrer?new URL(document.referrer).hostname:'';
     src=sources.find(s=>host===s+'.com'||host.endsWith('.'+s+'.com'))||'';
   }
   frame=document.createElement('iframe');
   frame.hidden=true;frame.title='Optional usage statistics';
   frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';
   frame.src='usage-frame.html#'+[id,value,src].join(',');
   document.body.append(frame);
 }
 addEventListener('message',e=>{
   if(frame&&e.source===frame.contentWindow&&e.data==='pf-ready'&&!ready){
     ready=true;queue.forEach(window.pfUsage);queue=[];
   }
 });
 settings.onclick=()=>{panel.hidden=false;panel.scrollIntoView({block:'center'});panel.querySelector('button').focus()};
 function choose(enable){
   reset();
   try{localStorage.setItem(key,enable?crypto.randomUUID():'off');sync()}
   catch{settings.textContent='Analytics off - storage unavailable';panel.hidden=true}
 }
 document.getElementById('pfYes').onclick=()=>choose(true);
 document.getElementById('pfNo').onclick=()=>choose(false);
 addEventListener('storage',e=>{if(!e.key||e.key===key)sync()});
 addEventListener('pageshow',e=>{if(e.persisted)sync()});
 sync();
})();
