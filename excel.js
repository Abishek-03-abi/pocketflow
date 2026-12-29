// Read standard OOXML workbooks without evaluating formulas or running macros.
async function workbook(bytes,mapping){
 const dv=new DataView(bytes),u=i=>dv.getUint16(i,true),l=i=>dv.getUint32(i,true),decode=b=>new TextDecoder().decode(b)
 let end=bytes.byteLength-22
 while(end>=0&&l(end)!==0x06054b50)end--
 if(end<0)throw Error('Use an unencrypted .xlsx workbook.')
 const entries=new Map()
 for(let i=0,p=l(end+16);i<u(end+10);i++){
 if(l(p)!==0x02014b50)throw Error('Invalid workbook directory.')
 const name=decode(bytes.slice(p+46,p+46+u(p+28)))
 entries.set(name,[l(p+42),l(p+20),l(p+24),u(p+10)])
 p+=46+u(p+28)+u(p+30)+u(p+32)
 }
 async function xml(name){
 if(!entries.has(name))return ''
 const [p,len,size,type]=entries.get(name),offset=p+30+u(p+26)+u(p+28)
 if(size>16000000||![0,8].includes(type))throw Error('Unsupported or oversized worksheet. Export CSV.')
 let src=new Blob([bytes.slice(offset,offset+len)]).stream()
 if(type)src=src.pipeThrough(new DecompressionStream('deflate-raw'))
 let out='',total=0,reader=src.getReader(),dec=new TextDecoder()
 while(true){let {value,done}=await reader.read();if(done)break;total+=value.length;if(total>size){reader.cancel();throw Error('Invalid workbook size.')}out+=dec.decode(value,{stream:true})}
 if(total!==size)throw Error('Incomplete workbook.')
 return out+dec.decode()
 }
 const textOf=x=>[...x.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>m[1]).join('').replace(/&#(x[\da-f]+|\d+);/gi,(_,v)=>String.fromCodePoint(v.startsWith('x')?parseInt(v.slice(1),16):+v)).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&')
 const shared=[...(await xml('xl/sharedStrings.xml')).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(m=>textOf(m[1]))
 let old=/date1904="(?:1|true)"/.test(await xml('xl/workbook.xml')),sheets=[...entries.keys()].filter(s=>/^xl\/worksheets\/sheet\d+\.xml$/.test(s)).sort()
 let found=[]
 for(let name of sheets){
 let sheet=await xml(name),matrix=[]
 if(/<f[\s>]/.test(sheet))throw Error('Formula cells need a values-only export.')
 for(let m of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){
 let row=[]
 for(let [,attrs,body] of m[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
 if(!body)continue
 let col=attrs.match(/\br="([A-Z]+)\d+"/)?.[1]
 if(!col||col.length>3)throw Error('Invalid cell address.')
 let j=[...col].reduce((n,c)=>26*n+c.charCodeAt(0)-64,0)-1
 let v=body.match(/<v>([^<]*)<\/v>/)?.[1]||''
 row[j]=(/\bt="s"/.test(attrs)?shared[+v]:/\bt="inlineStr"/.test(attrs)?textOf(body):v)?.trim()||''
 }
 if(row.some(Boolean))matrix.push(row)
 }
 if(!matrix.length)continue
 try{const parsed=bankTable(matrix,old?24107:25569,name.split('/').pop(),mapping);found.push(...parsed);found.skipped=(found.skipped||0)+(parsed.skipped||0);if(mapping)break}
 catch(e){const err=Error(name.split('/').pop()+' · '+e.message);err.headers=e.headers||matrix[0]||[];throw err}
 }
 if(!found.length)throw Error('No supported transaction table. Check the Excel headers.')
 return found
}
