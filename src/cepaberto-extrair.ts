import {Database} from 'bun:sqlite';
import Papa from 'papaparse';
const dir='dados/cepaberto/2026-12-22/';
const {arquivo}=await Bun.file(dir+'validacao.json').json();
const db=new Database('dados/cep.sqlite',{readonly:true});
const candidatas=new Map(db.query('select cep,uf from cep where categoria is null and logradouro is null').values() as [number,string][]);
const versao=db.query("select valor from metadados where chave='versao'").values()[0][0];
db.close();
const ufs=new Map(),cidades=new Map(),registros=new Map();
for(const [nome,meta] of Object.entries<any>(arquivo)){
 const b=await Bun.file(dir+nome).bytes();
 if(new Bun.CryptoHasher('sha256').update(b).digest('hex')!==meta.sha256)throw Error(nome);
 const zip=await new Bun.Archive(b).files();
 const csv=[...zip.keys()].find(x=>x.endsWith('.csv'))!;
 let linha=0;
 Papa.parse(await zip.get(csv)!.text(),{delimiter:',',skipEmptyLines:true,step({data:r,errors}:any){
  linha++;
  if(errors.length)throw Error(nome+' '+linha);
  if(csv==='states.csv'){ufs.set(r[0],r[2]);return}
  if(csv==='cities.csv'){cidades.set(r[0],[r[1],r[2]]);return}
  const [cep,rua,complemento,bairro,cidade,estado]=r.map((x:string)=>x.trim());
  const uf=ufs.get(estado);
  if(!/^\d{8}$/.test(cep)||!rua||candidatas.get(+cep)!==uf)return;
  const [localidade,id]=cidades.get(cidade);
  if(id!==estado||registros.has(+cep)||r.length!==6||!nome.startsWith(uf.toLowerCase()+'.'))throw Error(cep);
  registros.set(+cep,{cep:+cep,uf,localidade,rua,complemento,bairro,nome,linha});
 }});
}
if(registros.size!==780)throw Error('Use a base anterior à incorporação para refazer este lote. Encontrados '+registros.size);
await Bun.write(dir+'candidatos.json',JSON.stringify({versao,registros:[...registros.values()]}));
