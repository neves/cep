import type {Linha} from "./termos";
import {indice} from "./indice.js";
import {codificar,numeros} from "./browser";
import {Database} from 'bun:sqlite';
import assert from 'node:assert/strict';
const db=new Database('dados/cep.sqlite',{readonly:true});
const versao=db.query("select valor from metadados where chave='versao'").values()[0][0];
const dir='.tmp/demanda/v1-'+versao+'/';
const ler=(nome:string)=>Bun.file(dir+nome+'.bin');
const catalogo=JSON.parse(Buffer.from(Bun.gunzipSync(await ler('municipios').bytes())).toString());
const zip=(x:unknown)=>Bun.gzipSync(Buffer.from(JSON.stringify(x)),{level:9});
const busca=indice(codificar(numeros(db)));
const abrir=(b:Uint8Array)=>JSON.parse(Buffer.from(Bun.gunzipSync(b)).toString());
const prefixo=(k:number)=>String(k).padStart(8,'0').slice(0,4);
const estrategias=['municipal','bairro','reuso','compacto','misto'];
const stats=estrategias.map(nome=>({nome,disco:0,bytes:[] as number[],req:[] as number[],sp:[] as number[]}));
const media=(v:number[])=>v.reduce((s,x)=>s+x,0)/v.length;
const p95=(v:number[])=>v.sort((a,b)=>a-b)[Math.ceil(v.length*.95)-1];
let cidades=0,sem=0,verificados=0,substituidos=0,aproveitados=0;
const contagem:number[]=[];
for(const [id,,n] of catalogo){
 if(!n)continue;
 const file=ler('m'+id);
 if(file.size<100000)continue;
 cidades++;
 const rows:Linha[]=abrir(await file.bytes());
 assert.equal(rows.length,n);
 const grupos=new Map<string,Linha[]>(),direto=new Map<string,number>(),nomes=new Map<number,string>();
 for(const r of rows){
  const bairro=r[2]?.trim();
  if(!bairro){sem++;continue}
  if(!grupos.has(bairro))grupos.set(bairro,[]);
  grupos.get(bairro)!.push(r);
  const p=prefixo(r[0]);
  if(!direto.has(p)){
   const b=await ler('r'+p).bytes(),vias=abrir(b),ceps=busca.sugerir(p,Infinity);
   assert.equal(vias.length,ceps.length);
   ceps.forEach((k,i)=>nomes.set(k,vias[i]));
   direto.set(p,b.length);
  }
 }
 const bairros=[...grupos.keys()].sort(),cat=zip(bairros).length;
 stats.forEach((s,j)=>s.disco+=j?cat:file.size);
 const custos=new Map<string,number[][]>();
 for(const bairro of bairros){
  const grupo=grupos.get(bairro)!;
  const esperado=grupo.map(([k,s,,c])=>[k,s,c]);
  const original=zip(esperado);
  // Ordem por CEP. Um salto de CEP e o complemento bastam quando a via já existe.
  // A variante mista inclui o nome apenas nos prefixos que não serão baixados.
  function montar(reusar:Set<string>){
   let anterior=0;
   return zip(grupo.map(([k,s,,c])=>{
    const d=k-anterior;anterior=k;
    if(reusar.has(prefixo(k)))return c===null?d:[d,c];
    return c===null?[-d,s]:[-d,s,c];
   }));
  }
  const partes=new Map<string,number>();
  for(const [k] of grupo)partes.set(prefixo(k),(partes.get(prefixo(k))||0)+1);
  contagem.push(partes.size);
  const tudo=new Set(partes.keys()),nenhum=new Set<string>();
  const compacto=montar(nenhum),mapa=montar(tudo);
  const transferir=(s:Set<string>)=>[...s].reduce((t,p)=>t+direto.get(p)!,0);
  // Testar cada prefixo no build. Permitir no máximo uma requisição
  // extra e 1 kB a mais que o bloco autônomo. Minimizar bytes no disco.
  let misto=new Set<string>(),escolha=compacto;
  for(const p of tudo){
   if(direto.get(p)!>compacto.length+1000)continue;
   const opcao=new Set([p]),bin=montar(opcao);
   if(bin.length+direto.get(p)!>compacto.length+1000)continue;
   if(bin.length<escolha.length||
      (bin.length===escolha.length&&direto.get(p)!<transferir(misto))){
    misto=opcao;escolha=bin;
   }
  }
  for(const p of misto){aproveitados++;substituidos+=partes.get(p)!}
  const medidas=[[file.size,1],[original.length,1]];
  for(const [bin,set] of [[mapa,tudo],[compacto,nenhum],[escolha,misto]] as const){
   let k=0;
   const usados=new Set<string>();
   const saida=abrir(bin).map((item:number|any[])=>{
    const [d,s,c]=Array.isArray(item)?item:[item,null];
    k+=Math.abs(d);
    if(d<0)return [k,s,c??null];
    usados.add(prefixo(k));return [k,nomes.get(k),s];
   });
   assert.deepEqual(saida,esperado);assert.deepEqual(usados,set);
   medidas.push([bin.length+transferir(set),1+set.size]);
  }
  verificados+=grupo.length;
  [0,original.length,mapa.length,compacto.length,escolha.length].forEach((v,j)=>stats[j].disco+=v);
  custos.set(bairro,medidas);
 }
 for(let k=0;k<40;k++){
  const alvo=Math.floor((k+.5)*n/40),v=custos.get(rows[alvo][2]?.trim()||'');
  for(const [j,s] of stats.entries()){
   const [t,r]=v?v[j]:[file.size,1];
   const bytes=t+(j?cat:0);
   // As três buscas de texto da amostra usam os mesmos arquivos.
   for(let i=0;i<3;i++){
    s.bytes.push(bytes);s.req.push(r+(j?1:0));
    if(id===3550308)s.sp.push(bytes);
   }
  }
 }
}
console.log({cidades,sem,verificados,aproveitados,substituidos,bairros:contagem.length,unico:contagem.filter(x=>x===1).length,media:media(contagem),p95:p95(contagem),max:Math.max(...contagem)});
for(const s of stats)console.log(s.nome,JSON.stringify({disco:s.disco,media:media(s.bytes),p95:p95(s.bytes),req:media(s.req),max:Math.max(...s.req),sp:media(s.sp)}));
db.close();
