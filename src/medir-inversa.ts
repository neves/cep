import {Database} from 'bun:sqlite';
import assert from 'node:assert/strict';
const db=new Database('dados/cep.sqlite',{readonly:true});
const versao=db.query("select valor from metadados where chave='versao'").values()[0][0];
const dir='.tmp/demanda/v1-'+versao+'/';
const ler=(nome:string)=>Bun.file(dir+nome+'.bin');
const catalogo=JSON.parse(Buffer.from(Bun.gunzipSync(await ler('municipios').bytes())).toString());
const normal=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function chave(s:string){
 const nome=normal(s);
 return (nome.replace(/^(alameda|avenida|beco|caminho|campo|condominio|conjunto|distrito|escada|estrada|fazenda|jardim|ladeira|largo|loteamento|parque|passagem|praca|praia|quadra|rodovia|rua|servidao|setor|sitio|travessa|trecho|viela|via|viaduto|vila) /,'').replace(/^(da|das|do|dos|de) /,'')||nome).replaceAll(' ','');
}
type Linha=[number,string,string|null,string|null];
type Parte={bytes:number,n:number};
const metodos=['inteiro','1','2','3','adaptativo'];
const geral=metodos.map(()=>[] as Parte[]);
function resumo(partes:Parte[]){
 const total=partes.reduce((a,p)=>a+p.n,0);
 let soma=0,peso=0,s=0,p95=0;
 for(const {n,bytes} of partes.sort((a,b)=>a.bytes-b.bytes)){
  if(peso<total*.95)p95=bytes;
  peso+=n;soma+=bytes;s+=n*bytes;
 }
 return [partes.length,soma,Math.round(soma/partes.length),Math.round(s/total),p95,partes.at(-1)?.bytes];
}
let cidades=0,resto=0,pequenas=0;
for(const [id,nome,n] of catalogo){
 if(!n)continue;
 const file=ler('m'+id);
 if(file.size<100000){resto+=file.size;pequenas++;continue}
 cidades++;
 const bytes=await file.bytes(),rows:Linha[]=JSON.parse(Buffer.from(Bun.gunzipSync(bytes)).toString());
 assert.equal(n,rows.length);
 const keys=rows.map(r=>chave(r[1]));
 const local=metodos.map(()=>[] as Parte[]);
 local[0].push({bytes:bytes.length,n});
 function separar(indices:number[],nivel:number,metodo:number){
  const grupos=new Map<string,number[]>();
  for(const i of indices){
   const k=keys[i].slice(0,nivel);
   if(!grupos.has(k))grupos.set(k,[]);
   grupos.get(k)!.push(i);
  }
  for(const grupo of grupos.values()){
   const data=Buffer.from(JSON.stringify(grupo.map(i=>rows[i])));
   const zip=Bun.gzipSync(data,{level:9});
   if(metodo===4&&zip.length>16000&&nivel<3){separar(grupo,nivel+1,metodo);continue}
   assert.ok(data.equals(Bun.gunzipSync(zip)));
   local[metodo].push({bytes:zip.length,n:grupo.length});
  }
 }
 const indices=rows.map((_,i)=>i);
 for(let m=1;m<=4;m++)separar(indices,m===4?1:m,m);
 for(let i=0;i<local.length;i++){
  assert.equal(local[i].reduce((s,p)=>s+p.n,0),n);
  for(const p of local[i])geral[i].push(p);
 }
 if(id===3550308){
  console.log('SP',JSON.stringify(local.map(resumo)));
  for(const q of ['paulista','da se','silva','marechal','praca da se']){
   const match=rows.map((r,i)=>[normal(r[1]+' '+(r[2]||'')),i] as const).filter(([s])=>q.split(' ').every(t=>s.includes(t)));
   console.log(q,match.length,match.filter(([,i])=>keys[i].slice(0,2)===chave(q).slice(0,2)).length);
  }
 }
}
console.log({cidades,pequenas,resto,registros:geral[0].reduce((s,p)=>s+p.n,0)});
console.log(JSON.stringify(geral.map(resumo)));
db.close();
