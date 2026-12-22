import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {Database} from 'bun:sqlite';
const url='https://sapl.ibiuna.sp.leg.br/media/sapl/public/documentoacessorio/2025/1060/planilha_logradouros_codificados_ibiuna-sp.pdf';
const f=Bun.file('.tmp/cache/ibiuna.pdf');
if(!await f.exists()){
 const res=await fetch(url,{signal:AbortSignal.timeout(60000)});
 if(!res.ok)throw Error('Ibiúna '+res.status);
 await Bun.write(f,res);
}
const bytes=await f.bytes(),hash=new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
const d=await getDocument({data:bytes,verbosity:0}).promise;
const db=new Database('dados/fontes.sqlite');
db.exec("attach 'dados/cep.sqlite' as base;begin;delete from lista_postal where ibge=3519709");
db.run('insert or ignore into arquivo values(?,?,?,?,?)','lista-3519709',url,hash,f.size,new Date(f.lastModified).toISOString());
const put=db.prepare("insert or ignore into lista_postal select cep,codigo_ibge,?,?,?,?,?,'2025',? from base.cep where cep=? and codigo_ibge=3519709");
for(let i=1;i<=d.numPages;i++){
 const p=await d.getPage(i);
 const cells=(await p.getTextContent()).items.filter((x:any)=>x.str?.trim()).map((x:any)=>({s:x.str.trim(),x:x.transform[4]+x.width/2,y:x.transform[5]}));
 for(const cell of cells){
  if(!/^181\d\d-\d{3}$/.test(cell.s)||Math.abs(cell.x-449)>4)continue;
  const row=cells.filter(x=>Math.abs(x.y-cell.y)<8);
  const col=(center:number)=>row.filter(x=>Math.abs(x.x-center)<10).sort((a,b)=>b.y-a.y).map(x=>x.s).join(' ');
  const rua=col(228);
  if(col(63)!=='SP'||col(119)!=='Ibiúna'||!rua||!col(574))continue;
  put.run(rua,col(574),rua.split(' ')[0],i,row.map(x=>x.s).join(' | '),col(356)||null,+cell.s.replace('-',''));
 }
 p.cleanup();
}
const n=db.query('select count(*) from lista_postal where ibge=3519709').values()[0][0];
if(Number(n)<1500)throw Error('Formato de Ibiúna '+n);
db.run('commit');db.close();console.log('Ibiúna',n);
