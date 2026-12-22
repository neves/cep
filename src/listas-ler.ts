import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import cfg from '../referencias/listas.json';
import {Database} from 'bun:sqlite';
const db=new Database('dados/fontes.sqlite');
for(const [id,urls] of Object.entries(cfg)){
 const path='.tmp/cache/'+(id==='2111201'?'ribamar':id)+'.pdf';
 for(const url of urls){
 try{
 const f=Bun.file(path);
 if(!await f.exists()){
  const res=await fetch(url,{signal:AbortSignal.timeout(25000)});
  if(!res.ok)throw Error('HTTP '+res.status);
  const b=await res.bytes();
  if(Buffer.from(b.slice(0,4)).toString()!=='%PDF')throw Error('sem pdf');
  await Bun.write(f,b);
 }
 const b=await f.bytes(),hash=new Bun.CryptoHasher('sha256').update(b).digest('hex');
 const doc=await getDocument({data:b,verbosity:0,isEvalSupported:false}).promise;
 const pages=[];
 for(let i=1;i<=doc.numPages;i++){
  const p=await doc.getPage(i);
  const textos=(await p.getTextContent()).items.map((x:any)=>x.str?.trim()??'').filter(Boolean);
  pages.push(textos);p.cleanup();
 }
 await doc.cleanup();
 const a=pages.flat();
 console.log(id,a[0],a.find(s=>s.includes('Geração:')),a.filter(s=>/^\d{5}-/.test(s)).length,a.find(s=>/ - r - /.test(s)));
 await Bun.write(path+'.json',JSON.stringify(pages));
 db.run("insert or ignore into arquivo values(?,?,?,?,?)",'lista-'+id,url,hash,f.size,new Date(f.lastModified).toISOString());
 break;
 }catch(e){console.log(id,String(e).slice(0,120))}
 }
}
db.close();
