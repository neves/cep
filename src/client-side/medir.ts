import {Database} from 'bun:sqlite';
import {consulta} from '../compactar';
import {codificar,numeros} from './browser';
import {indice,intervalo} from './indice.js';
import assert from 'node:assert/strict';
const abrir=(s:string)=>new Database('dados/cep.sqlite'+s,{readonly:true});
const a=abrir('.antes'),b=abrir('');
assert.deepEqual(a.query('select * from metadados').values(),b.query('select * from metadados').values());
const idx=indice(codificar(numeros(b)));
const keys=Uint32Array.from(numeros(b));
let seed=73;
const sample=Array.from({length:5000},()=>keys[(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%keys.length]);
const old=a.prepare('select * from cep where cep=?'),cached=consulta(b),has=a.prepare('select 1 from cep where cep=?');
const range=b.prepare('select cep from cep where cep>=? and cep<? order by cep limit 8');
for(const k of sample){
 assert.deepEqual(old.get(k),cached(k));
 const p=String(k).padStart(8,'0').slice(0,k%8+1);
 assert.deepEqual(range.values(...intervalo(p)).flat(),idx.sugerir(p));
}
let j=0;
for(let i=0;i<1e8;i++){
 const found=keys[j]===i;
 if(found!==idx.existe(i))throw Error('Divergência '+i);
 if(found)j++;
}
assert.equal(j,keys.length);
function medir(label:string,fn:(k:number)=>number,list=sample){
 const t=[];let sum=0;
 for(let r=0;r<8;r++){
  const start=performance.now();sum=0;
  for(const k of list)sum+=fn(k);
  if(r)t.push((performance.now()-start)*1000/list.length);
 }
 console.log(label,t.sort((x,y)=>x-y)[3].toFixed(3),'µs',sum);
}
medir('endereço antes',k=>(old.get(k) as any).municipio.length);
medir('endereço cache',k=>cached(k).municipio.length);
medir('existe antes',k=>Number(!!has.get(k)));
medir('existe índice',k=>Number(idx.existe(k)));
const prefix=(k:number)=>String(k).padStart(8,'0').slice(0,5);
medir('sugestões SQL',k=>range.values(...intervalo(prefix(k))).length);
medir('sugestões índice',k=>idx.sugerir(prefix(k)).length);
const scan=a.prepare('select count(*) from cep where cep/1000=?');
const busca=b.prepare('select count(*) from cep where cep>=? and cep<?');
medir('divisão',()=>+scan.values(1001)[0][0]!,[1]);
medir('intervalo',()=>+busca.values(1001000,1002000)[0][0]!);
a.close();b.close();
