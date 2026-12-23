import {normal,type Linha} from './termos';
import {Database} from 'bun:sqlite';
import assert from 'node:assert/strict';
const db=new Database('dados/cep.sqlite',{readonly:true});
const versao=db.query("select valor from metadados where chave='versao'").values()[0][0];
const dir='.tmp/demanda/v1-'+versao+'/';
const ler=(nome:string)=>Bun.file(dir+nome+'.bin');
const catalogo=JSON.parse(Buffer.from(Bun.gunzipSync(await ler('municipios').bytes())).toString());
const zip=(x:unknown)=>Bun.gzipSync(Buffer.from(JSON.stringify(x)),{level:9});
const custos=['municipal','bairro','após catálogo','blocos'].map(nome=>({nome,v:[] as number[]}));
const qualidade=['municipal','bairro'].map(nome=>({nome,visivel:0,ate8:0,mais50:0,refinar:0,direto:0,grupo:0,oculto:0}));
let cidades=0,registros=0,sem=0,fallback=0,arquivos=0,disco=0,catalogos=0,blocos=0,discoBlocos=0,maior=0,base=0;
const media=(v:number[])=>Math.round(v.reduce((a,b)=>a+b,0)/v.length);
for(const [id,nome,n] of catalogo){
 if(!n)continue;
 const file=ler('m'+id);
 if(file.size<100000)continue;
 cidades++;base+=file.size;registros+=n;
 const rows:Linha[]=JSON.parse(Buffer.from(Bun.gunzipSync(await file.bytes())).toString());
 assert.equal(rows.length,n);
 const ruas=rows.map(r=>normal(r[1])),textos=rows.map(r=>normal(r[1]+' '+(r[2]||'')));
 const grupos=new Map<string,number[]>(),todos=rows.map((_,i)=>i);
 for(const i of todos){
  const bairro=rows[i][2]?.trim();
  if(!bairro){sem++;continue}
  if(!grupos.has(bairro))grupos.set(bairro,[]);
  grupos.get(bairro)!.push(i);
 }
 const bairros=[...grupos.keys()].sort(),cat=zip(bairros).length;
 catalogos+=cat;
 const pesos=new Map<string,number>(),pacotes:number[][]=[],rota:number[]=[];
 for(const bairro of bairros){
  const indices=grupos.get(bairro)!;
  const dados=indices.map(i=>[rows[i][0],rows[i][1],rows[i][3]]);
  const bin=zip(dados);
  assert.deepEqual(JSON.parse(Buffer.from(Bun.gunzipSync(bin)).toString()),dados);
  pesos.set(bairro,bin.length);arquivos++;disco+=bin.length;maior=Math.max(maior,bin.length);
  if(!pacotes.length||pacotes.at(-1)!.length+indices.length>256)pacotes.push([]);
  pacotes.at(-1)!.push(...indices);rota.push(pacotes.length-1);
 }
 const cat2=zip([bairros,rota]).length;
 const tamanhos=pacotes.map(g=>zip(g.map(i=>rows[i])).length);
 discoBlocos+=cat2+tamanhos.reduce((a,b)=>a+b,0);blocos+=pacotes.length;
 const sp:number[]=[];
 for(let k=0;k<40;k++){
  const alvo=Math.floor((k+.5)*n/40),s=ruas[alvo],t=s.split(' ').at(-1)!;
  const bairro=rows[alvo][2]?.trim()||'',grupo=grupos.get(bairro);
  for(const q of [s,t.length>=2?t:s,s.slice(0,Math.max(2,Math.ceil(s.length/2))).trim()]){
   const termos=q.split(' ');
   if(!grupo)fallback++;
   const b=grupo?pesos.get(bairro)!:file.size;
   const valores=[file.size,cat+b,cat+file.size,cat2+(grupo?tamanhos[rota[bairros.indexOf(bairro)]]:file.size)];
   valores.forEach((x,i)=>custos[i].v.push(x));sp.push(cat+b);
   for(const [j,indices] of [todos,grupo||todos].entries()){
    const m=qualidade[j],ids=indices.filter(i=>termos.every(t=>textos[i].includes(t)));
    assert.ok(ids.includes(alvo));
    const exatos=ids.filter(i=>ruas[i]===q);
    if(exatos.concat(ids.filter(i=>ruas[i]!==q)).slice(0,8).includes(alvo))m.visivel++;
    if(ids.length<=8)m.ate8++;
    if(ids.length>50)m.mais50++;
    const palavras=ids.filter(i=>termos.every(t=>textos[i].split(' ').some(p=>p.startsWith(t))));
    const preferidos=exatos.length?exatos:palavras.length?palavras:ids;
    const opcoes=new Map<string,number[]>();
    for(const i of preferidos){
     const key=JSON.stringify([rows[i][1],rows[i][2]]);
     if(!opcoes.has(key))opcoes.set(key,[]);
     opcoes.get(key)!.push(i);
     if(opcoes.size>8)break;
    }
    if(opcoes.size>8)m.refinar++;
    else{
     const g=[...opcoes.values()].find(g=>g.includes(alvo));
     if(!g)m.oculto++;else if(g.length===1)m.direto++;else m.grupo++;
    }
   }
  }
 }
 if(id===3550308)console.log({sp:file.size,bairros:bairros.length,cat,media:media(sp),max:Math.max(...pesos.values())});
}
for(const {nome,v} of custos){
 v.sort((a,b)=>a-b);
 console.log(nome,JSON.stringify({media:media(v),p95:v[Math.ceil(.95*v.length)-1],max:v.at(-1)}));
}
console.log(JSON.stringify({qualidade,cidades,registros,sem,fallback,arquivos,disco,catalogos,blocos,discoBlocos,maior,base}));
db.close();
