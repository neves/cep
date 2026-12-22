import {normal,chave,type Linha,empacotar,abrir,buscar} from './termos';
import {Database} from 'bun:sqlite';
import assert from 'node:assert/strict';
const db=new Database('dados/cep.sqlite',{readonly:true});
const versao=db.query("select valor from metadados where chave='versao'").values()[0][0];
const dir='.tmp/demanda/v1-'+versao+'/';
const ler=(nome:string)=>Bun.file(dir+nome+'.bin');
const catalogo=JSON.parse(Buffer.from(Bun.gunzipSync(await ler('municipios').bytes())).toString());
const zip=(x:unknown)=>Bun.gzipSync(Buffer.from(JSON.stringify(x)),{level:9});
function dicionario(rows:Linha[]){
 const ids=new Map<string,number>();
 const linhas=rows.map(([cep,...campos])=>[cep,...campos.map(s=>s===null?null:(s.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu)||[]).map(t=>{
  if(!ids.has(t))ids.set(t,ids.size);
  return ids.get(t);
 }))]);
 const bytes=zip([[...ids.keys()],linhas]);
 const [dict,dados]=JSON.parse(Buffer.from(Bun.gunzipSync(bytes)).toString());
 for(let i=0;i<rows.length;i++){
  assert.equal(dados[i][0],rows[i][0]);
  for(let j=1;j<4;j++)assert.equal(dados[i][j]?.map((k:number)=>dict[k]).join('')??null,rows[i][j]);
 }
 return bytes.length;
}
const stats=['atual','pagina','dicionario','hibrido','servico'].map(nome=>({nome,bytes:[] as number[],req:0}));
const limite=[4,6,8].map(max=>({max,refinar:0,direto:0,grupo:0,oculto:0}));
let cidades=0,amplas=0,refinar=0,exato=0,hits=0,primeira=0,ofertas=0,voltas=0;
const porTipo=Array.from({length:3},()=>({n:0,refinar:0,ofertas:0,hits:0,primeira:0}));
for(const [id,nome,n] of catalogo){
 if(!n)continue;
 const file=ler('m'+id);
 if(file.size<100000)continue;
 cidades++;
 const rows:Linha[]=JSON.parse(Buffer.from(Bun.gunzipSync(await file.bytes())).toString());
 assert.equal(rows.length,n);
 const textos=rows.map(r=>normal(r[1]+' '+(r[2]||''))),keys=rows.map(r=>chave(r[1]));
 const partes:number[][]=[],tamanhos:number[]=[],parteDe=new Uint32Array(n);
 function separar(indices:number[],nivel:number){
  const grupos=new Map<string,number[]>();
  for(const i of indices){
   const k=keys[i].slice(0,nivel);
   if(!grupos.has(k))grupos.set(k,[]);
   grupos.get(k)!.push(i);
  }
  for(const g of grupos.values()){
   const bytes=Bun.gzipSync(Buffer.from(JSON.stringify(g.map(i=>rows[i]))),{level:9}).length;
   if(bytes>16000&&nivel<3){separar(g,nivel+1);continue}
   for(const i of g)parteDe[i]=partes.length;
   partes.push(g);tamanhos.push(bytes);
  }
 }
 separar(rows.map((_,i)=>i),1);
 const entradas=[new Map<string,Set<number>>(),new Map<string,Set<number>>()];
 for(let i=0;i<n;i++)for(const termo of textos[i].split(' ')){
  for(const [j,mapa] of entradas.entries()){
   if(!mapa.has(termo))mapa.set(termo,new Set());
   mapa.get(termo)!.add(j?i:parteDe[i]);
  }
 }
 const [zp,zr]=entradas.map(empacotar);
 const ip=abrir(zp),ir=abrir(zr);
 // Registro -> parte requer uma tabela para localizar os arquivos.
 const mapa=Bun.gzipSync(new Uint8Array(parteDe.buffer),{level:9});
 const dict=dicionario(rows),ruas=rows.map(r=>normal(r[1]));
 const pagina=zr.length+mapa.length;
 let soma=0;
 for(let k=0;k<40;k++){
  const alvo=Math.floor((k+.5)*n/40),s=ruas[alvo],t=s.split(' ').at(-1)!;
  const amostra=[s,t.length>=2?t:s,s.slice(0,Math.max(2,Math.ceil(s.length/2))).trim()];
  for(const [tipo,q] of amostra.entries()){
   const m=porTipo[tipo];m.n++;
   const termos=q.split(' ');
   const ids=buscar(ir,termos).sort((a,b)=>a-b);
   const ok=(i:number)=>termos.every(t=>textos[i].includes(t));
   assert.ok(ids.includes(alvo));
   const exatos=ids.filter(i=>ruas[i]===q);
   const ordem=exatos.concat(ids.filter(i=>ruas[i]!==q));
   if(ordem.slice(0,8).includes(alvo)){primeira++;m.primeira++}
   if(ids.length>50)amplas++;
   // Página por CEP. O índice de palavras não codifica a ordem dos termos.
   const p=[...new Set(ids.slice(0,8).map(i=>parteDe[i]))];
   const custo=(l:number[])=>l.reduce((s,i)=>s+tamanhos[i],0);
   const blocos=buscar(ip,termos);
   const inteiro=custo(blocos)>=file.size;
   if(inteiro)voltas++;
   else assert.deepEqual(blocos.flatMap(i=>partes[i].filter(ok)).sort((a,b)=>a-b),ids);
   // Simulação de resposta sob demanda. Priorizar o nome completo e
   // agrupar trechos por rua e bairro antes de solicitar refinamento.
   const palavras=ids.filter(i=>termos.every(t=>textos[i].split(" ").some(p=>p.startsWith(t))));
   const preferidos=exatos.length?exatos:palavras.length?palavras:ids;
   const opcoes=new Map<string,number[]>();
   for(const i of preferidos){
    const key=JSON.stringify([rows[i][1],rows[i][2]]);
    if(!opcoes.has(key))opcoes.set(key,[]);
    opcoes.get(key)!.push(i);
    if(opcoes.size>8)break;
   }
   for(const r of limite){
    if(opcoes.size>r.max){r.refinar++;continue}
    const g=[...opcoes.values()].find(g=>g.includes(alvo));
    if(!g)r.oculto++;else if(g.length===1)r.direto++;else r.grupo++;
   }
   const candidatos=exatos.length?exatos:ids;
   if(exatos.length)exato++;
   const grupos=new Map<string,number[]>();
   for(const i of candidatos){
    const chave=JSON.stringify([rows[i][1],rows[i][2]]);
    if(!grupos.has(chave))grupos.set(chave,[]);
    grupos.get(chave)!.push(i);
    if(grupos.size>8)break;
   }
   let resposta:unknown;
   if(grupos.size>8){
    resposta={refinar:'Informe mais uma palavra ou o bairro'};refinar++;m.refinar++;
   }else{
    resposta=[...grupos.values()].map(g=>g.length===1?rows[g[0]]:[null,rows[g[0]][1],rows[g[0]][2],g.length]);
    ofertas++;m.ofertas++;
    if([...grupos.values()].some(g=>g.length===1&&g[0]===alvo)){hits++;m.hits++}
   }
   const valores=[file.size,pagina+custo(p),dict,zp.length+(inteiro?file.size:custo(blocos)),zip(resposta).length];
   const req=[1,1+p.length,1,inteiro?2:1+blocos.length,1];
   soma+=valores[1];
   stats.forEach((v,j)=>{v.bytes.push(valores[j]);v.req+=req[j]});
  }
 }
 if(id===3550308)console.log({sp:file.size,dict,paginaMedia:soma/120,silva:buscar(ir,['silva']).length});
}
for(const {nome,bytes,req} of stats){
 bytes.sort((a,b)=>a-b);
 console.log(nome,JSON.stringify({media:Math.round(bytes.reduce((s,v)=>s+v,0)/bytes.length),p95:bytes[Math.ceil(bytes.length*.95)-1],req:req/bytes.length}));
}
console.log(JSON.stringify({cidades,amplas,refinar,exato,hits,primeira,ofertas,voltas,porTipo}));
console.log(JSON.stringify(limite));
db.close();
