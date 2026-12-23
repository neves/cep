import {Database} from 'bun:sqlite';
import {faixas} from './browser';
import assert from 'node:assert/strict';

// O índice local fornece os CEPs em ordem. Cada parte contém seu próprio
// dicionário UTF-8, seguido de comprimentos das sequências e IDs numéricos.
const db=new Database('dados/cep.sqlite',{readonly:true});
db.exec('pragma cache_size=-8192;begin');
const total=Number(db.query('select count(*) from endereco').values()[0][0]);
const ceps=new Uint32Array(total),ids=new Uint32Array(total);
const mapa=new Map([['',0]]),atual=faixas();
let pos=0;
for(const r of db.query('select cep,bairro from endereco order by cep').iterate() as any){
 const nome=r.bairro?.trim()||'';
 if(!mapa.has(nome))mapa.set(nome,mapa.size);
 ceps[pos]=r.cep;ids[pos++]=mapa.get(nome)!;
 atual.adicionar(r.cep,nome);
}
db.close();
const nomes=[...mapa.keys()],original=atual.compactar().length;
const buf=Buffer.alloc(total*10+Buffer.byteLength(nomes.join(''))+nomes.length*5+16);
function parte(a:number,b:number,modo:'id'|'relativo'|'ordinal'|'direto'|'recente'){
 const dict=new Map([[0,0]]);
 for(let i=a;i<b;i++)if(!dict.has(ids[i]))dict.set(ids[i],dict.size);
 if(dict.size===1)return 0;
 let p=0;
 function put(v:number){
  while(v>=128){buf[p++]=(v&127)|128;v>>>=7}
  buf[p++]=v;
 }
 put(dict.size-1);
 for(const id of dict.keys())if(id){
  const s=nomes[id];put(Buffer.byteLength(s));p+=buf.write(s,p);
 }
 const ordinal=modo!=='id'&&modo!=='relativo';
 const recentes:number[]=[];
 function lembrar(id:number){
  const i=recentes.indexOf(id);
  if(i>=0)recentes.splice(i,1);
  recentes.unshift(id);if(recentes.length>64)recentes.pop();
 }
 let prev=0,cep=0;
 for(let i=a;i<b;){
  const id=dict.get(ids[i])!,diff=id-prev;
  let j=i+1;
  while(j<b&&ids[j]===ids[i])j++;
  put(ordinal?j-i:ceps[i]-cep);
  if(modo==='recente'){
   const rank=recentes.indexOf(id);put(rank<0?id+64:rank);lembrar(id);
  }else put(modo==='id'||modo==='direto'?id:(diff<<1)^(diff>>31));
  prev=id;cep=ceps[i];i=j;
 }
 const zip=Bun.gzipSync(buf.subarray(0,p),{level:9});
 const raw=Buffer.from(Bun.gunzipSync(zip));
 let offset=0;
 function get(){
  let v=0,f=1;
  while(offset<raw.length){
   const byte=raw[offset++];v+=(byte&127)*f;
   if(byte<128)return v;
   f*=128;
  }
  throw Error('Parte truncada');
 }
 const n=get(),d=[''];
 for(let i=0;i<n;i++){
  const len=get();d.push(raw.toString('utf8',offset,offset+len));offset+=len;
 }
 recentes.length=0;
 let k=a,id=0,ultimo=0;
 while(offset<raw.length){
  const salto=get(),x=get();
  if(modo==='recente'){id=x<64?recentes[x]:x-64;lembrar(id)}
  else id=modo==='id'||modo==='direto'?x:id+((x>>>1)^-(x&1));
  if(ordinal){
   for(let t=0;t<salto;t++)assert.equal(d[id],nomes[ids[k++]]);
  }else{
   assert.equal(salto,ceps[k]-ultimo);ultimo=ceps[k];
   assert.equal(d[id],nomes[ids[k]]);
   do{k++}while(k<b&&ids[k]===ids[k-1]);
  }
 }
 assert.equal(k,b);
 return zip.length;
}
console.log({total,distintos:nomes.length-1,original,id:parte(0,total,'id'),relativo:parte(0,total,'relativo'),ordinal:parte(0,total,'ordinal'),direto:parte(0,total,'direto'),recente:parte(0,total,'recente')});
for(let n=1;n<=5;n++){
 const escala=10**(8-n),lotes=[];
 for(let a=0,b=0;a<total;a=b){
  const prefixo=Math.floor(ceps[a]/escala);
  while(b<total&&ceps[b]<(prefixo+1)*escala)b++;
  lotes.push({prefixo,bytes:parte(a,b,'recente'),peso:b-a});
 }
 lotes.sort((x,y)=>x.bytes-y.bytes);
 const arquivos=lotes.filter(x=>x.bytes).length;
 let soma=0,peso=0,p95=0,ponderada=0;
 for(const l of lotes){
  soma+=l.bytes;ponderada+=l.bytes*l.peso;
  if(peso<total*.95)p95=l.bytes;
  peso+=l.peso;
 }
 console.log(JSON.stringify({n,prefixos:lotes.length,arquivos,soma,media:Math.round(soma/arquivos),ponderada:Math.round(ponderada/total),p95,max:lotes.at(-1)}));
}
