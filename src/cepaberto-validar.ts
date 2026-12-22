import Papa from 'papaparse';
import {Database} from 'bun:sqlite';
import {renameSync} from 'node:fs';
const path='dados/cepaberto/2026-12-22/';
const meta=await Bun.file(path+'coleta.json').json();
const ufs=new Map<string,string>(),cidades=new Map<string,string>(),ceps=new Set<string>();
const arquivo:Record<string,any>={},totais:Record<string,number>={};
const d=new Database('dados/cep.sqlite',{readonly:true});
const lacunas=new Map(d.query("select cep,uf from cep where categoria is null and logradouro is null").values() as [number,string][]);
d.close();
let invalidos=0,divergencias=0,duplicados=0,novos=0;
for(const id of ['states','cities',...Object.keys(meta.esperado).flatMap(uf=>[1,2,3,4,5].map(n=>uf+'&part='+n))]){
 const [nome,size,data]=meta.arquivos[id];
 if(!/^[a-z0-9_.]+\.zip$/.test(nome))throw Error(nome);
 let f=Bun.file(path+nome);
 if(!await f.exists())renameSync(path+(id==='states'?'estados.cepaberto':id.replace('&part=','-'))+'.zip',path+nome);
 f=Bun.file(path+nome);if(f.size!==size)throw Error('Tamanho '+nome);
 const bytes=await f.bytes(),sha256=new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
 const zip=await new Bun.Archive(bytes).files();
 const csv=[...zip.keys()].filter(k=>k.endsWith('.csv'));
 if(csv.length!==1)throw Error(nome);
 let linhas=0;
 Papa.parse(await zip.get(csv[0])!.text(),{delimiter:',',skipEmptyLines:true,step({data:r,errors}:any){
  linhas++;
  if(errors.length||r.length!==(id.includes('&')?6:3)){console.log(nome,linhas,JSON.stringify(r).slice(0,200));invalidos++;return}
  if(id==='states'){ufs.set(r[0],r[2]);return}
  if(id==='cities'){cidades.set(r[0],r[2]);return}
  const [cep,rua,,,cidade,estado]=r,uf=id.slice(0,2);
  if(!/^\d{8}$/.test(cep)){console.log(nome,linhas,JSON.stringify(r).slice(0,200));invalidos++;return}
  if(ufs.get(estado)!==uf||cidades.get(cidade)!==estado)divergencias++;
  if(ceps.has(cep))duplicados++;
  else if(lacunas.get(+cep)===uf&&rua.trim())novos++;
  ceps.add(cep);
 }});
 if(id.includes('&'))totais[id.slice(0,2)]=(totais[id.slice(0,2)]??0)+linhas;
 arquivo[nome]={linhas,sha256,data};
}
const diferencas=Object.keys(totais).filter(k=>totais[k]!==meta.esperado[k]).map(k=>[k,totais[k],meta.esperado[k]]);
const resumo={arquivos:Object.keys(arquivo).length,estados:ufs.size,cidades:cidades.size,linhas:Object.values(totais).reduce((a,b)=>a+b),unicos:ceps.size,invalidos,divergencias,duplicados,diferencas,candidatos:novos};
console.log(resumo);
await Bun.write(path+'validacao.json',JSON.stringify({resumo,totais,arquivo},null,2));
