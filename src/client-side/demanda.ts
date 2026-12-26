import {Database} from 'bun:sqlite';
import {mkdirSync,renameSync} from 'node:fs';
import assert from 'node:assert/strict';
import {linhasBloco,linhasExtras} from './pacote.js';
import {gerar} from './browser';

if (Bun.argv.includes('--range-json')) {
  const {gerarJson} = await import('./range-json');
  console.log(gerarJson());
  process.exit(0);
}

if (Bun.argv.includes('--range')) {
  const {gerarRange} = await import('./range');
  console.log(gerarRange());
  process.exit(0);
}

type Row=[number,string|null,string|null,string|null];
const db=new Database('dados/cep.sqlite',{readonly:true});
db.exec('pragma cache_size=-8192;begin');
const root='.tmp/demanda/';
mkdirSync(root,{recursive:true});
const {versao,delta,cidades:municipios}=await gerar(db);
const zip=(x:unknown)=>Bun.gzipSync(Buffer.from(JSON.stringify(x)),{level:9});
const ler=(b:Uint8Array)=>JSON.parse(Buffer.from(Bun.gunzipSync(b)).toString());
async function gravar(path:string,data:string|Uint8Array){
 await Bun.write(path+'.tmp',data);renameSync(path+'.tmp',path);
}
function formatos(g:Row[]){
 const simples=g.map(r=>r.slice(1));
 const dict=new Map<string,number>();
 const dados=g.map(r=>{
  const s=r[1];
  if(s!==null&&!dict.has(s))dict.set(s,dict.size);
  return [s===null?null:dict.get(s),r[2],r[3]];
 });
 // Colunas separadas aproximam repetições no fluxo de compressão.
 const colunas=[1,2,3].map(c=>g.map(r=>r[c]));
 return [zip([0,simples]),zip([1,[...dict.keys()],dados]),zip([2,colunas])];
}
// Numeração pela primeira ocorrência na sequência nacional de CEPs.
const cidades=db.query('select codigo_ibge,min(cep) from endereco group by codigo_ibge order by min(cep)').values();
const catalogo=db.query("select municipio,uf from catalogo_municipio").values();
assert.equal(new Set(catalogo.map(m=>m.join(" · "))).size,cidades.length);
const consulta=db.prepare('select cep,logradouro,bairro,complemento from endereco where codigo_ibge=? order by cep');
const comprimentos:number[]=[],partes:Uint8Array[]=[];
const adicionar=(bin:Uint8Array)=>{
 assert.ok(bin.length<=65535);
 partes.push(bin);comprimentos.push(bin.length);
};
let total=0,extras=0;
for(const [ibge] of cidades){
 const rows=consulta.values(ibge) as Row[];
 const adicionais=new Map<number,Uint8Array>();
 total+=rows.length;
 const blocos:Uint8Array[]=[],grupos=new Map<string,number[]>();
 for(let i=0;i<rows.length;i+=128){
  const g=rows.slice(i,i+128);
  const bin=formatos(g).reduce((a,b)=>a.length<=b.length?a:b);
  assert.ok(bin.length<=65535);
  assert.deepEqual(linhasBloco(ler(bin)),g.map(r=>r.slice(1)));
  blocos.push(bin);adicionar(bin);
 }
 rows.forEach(([,rua,bairro],i)=>{
  if(!rua?.trim())return;
  const b=bairro?.trim();
  if(!b)return;
  if(!grupos.has(b))grupos.set(b,[]);
  grupos.get(b)!.push(i);
 });
 const rotas:[string,number[]][]=[];
 for(const [bairro,ids] of grupos){
  const faixas:number[]=[];
  let custo=0;
  for(const k of new Set(ids.map(i=>i>>7))){
   custo+=blocos[k].length;
   if(faixas.at(-1)===k-1)faixas[faixas.length-1]=k;
   else faixas.push(k,k);
  }
  if(faixas.length>4||custo>5000){
   let prev=0;
   const bin=zip(ids.map(i=>{
    const [cep,s,,c]=rows[i],d=cep-prev;prev=cep;
    return c===null?[d,s]:[d,s,c];
   }));
   if(faixas.length>4||bin.length<custo){
    assert.deepEqual(linhasExtras(ler(bin),bairro),ids.map(i=>rows[i]));
    adicionais.set(rotas.length,bin);
    extras++;faixas.length=0;
   }
  }
  rotas.push([bairro,faixas]);
 }
 const indice=zip(rotas);
 adicionar(indice);
 comprimentos.push(adicionais.size);
 for(const [idx,bin] of adicionais){
  assert.ok(idx<=65535);
  comprimentos.push(idx);adicionar(bin);
 }
}
assert.equal(total,Number(db.query("select quantidade from catalogo_brasil").values()[0][0]));
db.close();
const tabela=Buffer.alloc(comprimentos.length*2);
comprimentos.forEach((x,i)=>tabela.writeUInt16LE(x,i*2));
// CEP1: cabeçalho fixo, três índices gzip e os blocos sob demanda.
const posicoes=Bun.gzipSync(tabela,{level:9});
const cabecalho=Buffer.alloc(24);
const inicio=cabecalho.length+delta.length+municipios.length+posicoes.length;
const bytes=inicio+partes.reduce((n,p)=>n+p.length,0);
cabecalho.write('CEP1');
[bytes,total,delta.length,municipios.length,posicoes.length].forEach((n,i)=>cabecalho.writeUInt32LE(n,4+i*4));
const pacote=Buffer.concat([cabecalho,delta,municipios,posicoes,...partes]);
const arquivo='cep-'+new Bun.CryptoHasher('sha256').update(pacote).digest('hex').slice(0,20)+'.bin';
await gravar(root+arquivo,pacote);
const meta=Buffer.from(posicoes).toString('base64');
const cfg=JSON.stringify({arquivo,versao,meta,total,bytes,inicio});
console.log({total,extras,bytes,blocos:partes.length-extras-cidades.length});
await gravar(root+"config.json",cfg);
await import('./montar');
