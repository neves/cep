import {normal,chave,type Linha,empacotar,abrir,buscar} from './termos';
import {Database} from 'bun:sqlite';
import assert from 'node:assert/strict';
const db=new Database('dados/cep.sqlite',{readonly:true});
const versao=db.query("select valor from metadados where chave='versao'").values()[0][0];
const dir='.tmp/demanda/v1-'+versao+'/';
const ler=(nome:string)=>Bun.file(dir+nome+'.bin');
const catalogo=JSON.parse(Buffer.from(Bun.gunzipSync(await ler('municipios').bytes())).toString());
const grupos=['inteiro','palavraParte','palavraRegistro'];
const totais=grupos.map(()=>({indice:0,disco:0,consultas:[] as number[],quente:[] as number[],pedidos:[] as number[]}));
let resto=0,cidades=0,registros=0;
for(const [id,nome,n] of catalogo){
 if(!n)continue;
 const file=ler('m'+id);
 if(file.size<100000){resto+=file.size;continue}
 cidades++;registros+=n;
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
 const custos=[0,zp.length,zr.length+mapa.length];
 const disco=tamanhos.reduce((a,b)=>a+b,0);
 for(let j=0;j<3;j++){
  totais[j].indice+=custos[j];totais[j].disco+=j?disco+custos[j]:file.size;
 }
 // Amostra sistemática em ordem de CEP. Nome inteiro, última palavra e prefixo parcial.
 const amostra:string[]=[];
 for(let k=0;k<40;k++){
  const r=rows[Math.floor((k+.5)*n/40)],s=normal(r[1]),t=s.split(' ').at(-1)!;
  amostra.push(s,t.length>=2?t:s,s.slice(0,Math.max(2,Math.ceil(s.length/2))).trim());
 }
 const exemplos=['paulista','silva','marechal','praca da se','bela vista','inexistentezz'];
 const local=[0,0,0];
 for(const [idx,q] of [...amostra,...(id===3550308?exemplos:[])].entries()){
  const termos=q.split(' '),ok=(i:number)=>termos.every(t=>textos[i].includes(t));
  const esperado:number[]=[];
  for(let i=0;i<n;i++)if(ok(i))esperado.push(i);
  const blocos=buscar(ip,termos);
  const ids=buscar(ir,termos).sort((a,b)=>a-b);
  assert.deepEqual(ids,esperado);
  assert.deepEqual(blocos.flatMap(p=>partes[p].filter(ok)).sort((a,b)=>a-b),esperado);
  const arquivos=[[],blocos,[...new Set(ids.map(i=>parteDe[i]))]];
  const custosPartes=arquivos.map(v=>v.reduce((s,p)=>s+tamanhos[p],0));
  const frio=custos.map((v,j)=>j?v+custosPartes[j]:file.size);
  if(idx>=amostra.length){console.log(q,JSON.stringify([ids.length,frio,arquivos.map(a=>a.length)]));continue}
  for(let j=0;j<3;j++){
   local[j]+=frio[j];totais[j].consultas.push(frio[j]);totais[j].quente.push(custosPartes[j]);totais[j].pedidos.push(1+arquivos[j].length);
  }
 }
 if(id===3550308)console.log('SP',JSON.stringify({custos,media:local.map(x=>Math.round(x/amostra.length))}));
}
const media=(v:number[])=>Math.round(v.reduce((a,b)=>a+b,0)/v.length);
console.log({cidades,registros,resto});
for(const [j,t] of totais.slice(0,3).entries()){
 const v=t.consultas.sort((a,b)=>a-b);
 console.log(grupos[j],JSON.stringify({n:v.length,indice:t.indice,disco:t.disco+resto,frio:media(v),quente:media(t.quente),p95:v[Math.ceil(.95*v.length)-1],pedidos:media(t.pedidos)}));
}
db.close();
