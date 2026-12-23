import {Database} from 'bun:sqlite';
import assert from 'node:assert/strict';

// Um bloco contém todas as linhas (inclusive CEPs sem rua) em ordem de CEP.
// O índice de CEPs já presente no cliente permite calcular a posição municipal.
// Os nomes de município/UF identificam o município, inclusive no catálogo inverso.
type Row=[number,string|null,string|null,string|null];
const db=new Database('dados/cep.sqlite',{readonly:true});
db.exec('pragma cache_size=-8192;begin');
const v=db.query("select valor from metadados where chave='versao'").values()[0][0];
const dir='.tmp/demanda/v1-'+v+'/';
const grandes=process.argv.includes('--grandes');
const zip=(x:unknown)=>Bun.gzipSync(Buffer.from(JSON.stringify(x)),{level:9});
const ler=(b:Uint8Array)=>JSON.parse(Buffer.from(Bun.gunzipSync(b)).toString());
const catalogo=ler(await Bun.file(dir+'municipios.bin').bytes());
const sql=db.prepare('select cep,logradouro,bairro,complemento from endereco where codigo_ibge=? order by cep');
const planos=[
 {nome:'pacote',tam:128,tipo:2},
 {nome:'prefixo',tam:0,tipo:0},
 {nome:'dicionario',tam:0,tipo:1},
 ...[64,128,256,512].map(tam=>({nome:'bloco'+tam,tam,tipo:0})),
 {nome:'adaptativo',tam:128,tipo:2},
 {nome:'limitado',tam:128,tipo:2},
 {nome:'seletivo',tam:128,tipo:2},
 ...[128,256,384].map(tam=>({nome:'vizinho'+tam,tam,tipo:2}))
];
if(process.argv.includes('--finalistas')){
 for(let i=planos.length-1;i>=0;i--)if(!['prefixo','dicionario','adaptativo','limitado','seletivo'].includes(planos[i].nome))planos.splice(i,1);
}
if(process.argv.includes('--pacote'))planos.splice(0,planos.length,{nome:'pacote',tam:128,tipo:2});
const offsets:number[]=[],municipais:number[]=[];
let copias=0;
function dist(){
 const hist=new Map<number,number>();
 let total=0,soma=0;
 return {add(x:number,n=1){hist.set(x,(hist.get(x)||0)+n);total+=n;soma+=x*n},
 fim(){
  let s=0,p95=0;
  const keys=[...hist.keys()].sort((a,b)=>a-b);
  for(const x of keys){if(s<.95*total)p95=x;s+=hist.get(x)!}
  return [Math.round(soma/total),p95,keys.at(-1)];
 }};
}
const stats=planos.map(()=>({disco:0,indice:0,extra:0,duplicados:0,blocos:0,d:dist(),i:dist(),req:dist(),amostra:dist(),sp:dist(),oito:dist(),formatos:[0,0,0]}));
let municipios=0,total=0,elegiveis=0,base=0;
const rotasDiretas=planos.map(()=>[] as number[][]);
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
function decodificar(bin:Uint8Array){
 const [tipo,a,b]=ler(bin);
 if(tipo===0)return a;
 if(tipo===1)return b.map(([id,bairro,c]:[number|null,string,string])=>[id===null?null:a[id],bairro,c]);
 return a[0].map((_:unknown,i:number)=>[a[0][i],a[1][i],a[2][i]]);
}
const nomes=new Set<string>();
for(const [id,nome,n] of catalogo){
 assert.ok(!nomes.has(nome));nomes.add(nome);
 const bytes=n?Bun.file(dir+'m'+id+'.bin').size:0;
 if(grandes&&bytes<100000)continue;
 const rows=sql.values(id) as Row[];
 total+=rows.length;municipios++;base+=bytes;
 const validos:number[]=[],grupos=new Map<string,number[]>();
 for(const [i,[,rua,bairro]] of rows.entries())if(rua?.trim()){
  validos.push(i);
  if(bairro?.trim()){
   const b=bairro.trim();
   if(!grupos.has(b))grupos.set(b,[]);
   grupos.get(b)!.push(i);elegiveis++;
  }
 }
 assert.equal(validos.length,n);
 const amostra=new Map<string,number>();
 if(bytes>=100000)for(let k=0;k<40;k++){
  const b=rows[validos[Math.floor((k+.5)*n/40)]][2]?.trim()||'';
  amostra.set(b,(amostra.get(b)||0)+3);
 }
 const cache=new Map<string,Uint8Array[]>();
 for(const [j,plano] of planos.entries()){
  const t=stats[j],tams:number[]=[],end=new Uint32Array(rows.length);
  const reorganizar=plano.nome.startsWith('vizinho');
  const ordem=rows.map((_,i)=>i);
  if(reorganizar){
   const primeiro=new Map<string,number>();
   for(const [i,r] of rows.entries())if(!primeiro.has(r[2]||''))primeiro.set(r[2]||'',i);
   ordem.sort((a,b)=>primeiro.get(rows[a][2]||'')!-primeiro.get(rows[b][2]||'')!);
  }
  if(reorganizar)for(let a=0;a<ordem.length;a+=plano.tam){
   const g=ordem.slice(a,a+plano.tam).sort((x,y)=>x-y);
   ordem.splice(a,g.length,...g);
  }
  const membros:Uint8Array[]=[];
  let soma=0;
  for(let a=0,b=0;a<rows.length;a=b){
   if(plano.tam)b=Math.min(a+plano.tam,rows.length);
   else while(b<rows.length&&Math.floor(rows[b][0]/10000)===Math.floor(rows[a][0]/10000))b++;
   const key=(reorganizar?plano.tam:0)+'-'+a+'-'+b;
   if(!cache.has(key))cache.set(key,formatos(ordem.slice(a,b).map(i=>rows[i])));
   const op=cache.get(key)!;
   const modo=plano.tipo===2?op.indexOf(op.reduce((x,y)=>x.length<=y.length?x:y)):plano.tipo;
   const bin=op[modo],volta=decodificar(bin);
   assert.equal(volta.length,b-a);
   for(let i=a;i<b;i++)for(let c=1;c<=3;c++)assert.equal(volta[i-a][c-1],rows[ordem[i]][c]);
   if(plano.nome==="pacote")membros.push(bin);
   t.formatos[modo]++;for(let i=a;i<b;i++)end[ordem[i]]=tams.length;tams.push(bin.length);
   t.d.add(bin.length,b-a);soma+=bin.length;t.blocos++;
  }
  if(reorganizar&&tams.length>1){
   // A sequência de posições também define a ordem interna (estável).
   // Agrupar por bairro altera a posição dentro do bloco. Gravar os dados
   // em ordem de CEP dentro de cada bloco torna a rota suficiente.
   const runs:number[]=[];
   for(let i=0,k=0;i<rows.length;i=k){
    for(k=i+1;k<rows.length&&end[k]===end[i];k++){}
    runs.push(k-i,end[i]);
   }
   rotasDiretas[j].push([id,...runs]);
  }
  if(plano.nome==='pacote'){
   const pacote=Buffer.concat(membros);
   municipais.push(pacote.length);
   // Ordem alfabética das cidades do catálogo. Número de blocos derivado do índice de CEP.
   let pos=0;
   for(const tam of tams){
    offsets.push(tam);
    assert.ok(pacote.subarray(pos,pos+tam).equals(membros.shift()!));pos+=tam;
   }
   assert.equal(pos,pacote.length);
  }
  // Janela de até oito CEPs consecutivos dentro do mesmo município e prefixo.
  for(let a=0,b=0;a<rows.length;a++){
   while(b<a+8&&b<rows.length&&Math.floor(rows[b][0]/10000)===Math.floor(rows[a][0]/10000))b++;
   const ativos=new Set(end.subarray(a,b));
   t.oito.add([...ativos].reduce((s,k)=>s+tams[k],0));
  }
  const rotas:[string,number[]][]=[];
  const medidas=new Map<string,[number,number]>();
  for(const [bairro,ids] of grupos){
   let blocos=[...new Set(ids.map(i=>end[i]))];
   let custo=blocos.reduce((s,x)=>s+tams[x],0);
   if(plano.nome==='limitado'&&(blocos.length>2||custo>6000)){
    const dados=ids.map(i=>[rows[i][0],rows[i][1],rows[i][3]]);
    const bin=zip(dados);
    assert.deepEqual(ler(bin),dados);
    if(blocos.length>2||bin.length<custo){
     t.extra+=bin.length;t.duplicados+=ids.length;custo=bin.length;blocos=[];
    }
   }
   if(plano.nome==='seletivo'){
    let anterior=0;
    const dados=ids.map(i=>{const [k,s,,c]=rows[i],d=k-anterior;anterior=k;return c===null?[d,s]:[d,s,c]});
    const bin=zip(dados);
    if(blocos.length>2||custo>bin.length+500){
     let cep=0;const volta=ler(bin);
     for(const [j,i] of ids.entries()){
      cep+=volta[j][0];assert.equal(cep,rows[i][0]);assert.equal(volta[j][1],rows[i][1]);assert.equal(volta[j][2]??null,rows[i][3]);
     }
     t.extra+=bin.length;t.duplicados+=ids.length;custo=bin.length;blocos=[];
    }
   }
   if(plano.nome==='pacote'){
    const faixas:number[]=[];
    for(const b of blocos){
     if(faixas.length&&faixas.at(-1)===b-1)faixas[faixas.length-1]=b;
     else faixas.push(b,b);
    }
    if(faixas.length>4||custo>5000){
     let anterior=0;
     const dados=ids.map(i=>{const [k,s,,c]=rows[i],d=k-anterior;anterior=k;return c===null?[d,s]:[d,s,c]});
     const bin=zip(dados);
     if(faixas.length>4||bin.length<custo){
      let k=0;const volta=ler(bin);
      for(const [j,i] of ids.entries()){
       k+=volta[j][0];assert.equal(k,rows[i][0]);assert.equal(volta[j][1],rows[i][1]);assert.equal(volta[j][2]??null,rows[i][3]);
      }
      copias++;t.extra+=bin.length;t.duplicados+=ids.length;custo=bin.length;faixas.length=0;
     }
    }
    rotas.push([bairro,faixas]);medidas.set(bairro,[custo,faixas.length/2||1]);continue;
   }
   rotas.push([bairro,blocos]);medidas.set(bairro,[custo,blocos.length||1]);
  }
  const lista=plano.nome==='seletivo'?[rotas.map(r=>r[0]),rotas.flatMap(([_,b],i)=>b.length?[[i,...b]]:[])]:rotas;
  const cat=rotas.length?zip(lista):null;
  const indice=cat?.length||0;
  if(cat)assert.deepEqual(ler(cat),lista);
  t.indice+=indice;t.disco+=soma+indice;
  for(const [bairro,[custo,req]] of medidas){
   const peso=grupos.get(bairro)!.length;
   t.i.add(custo+indice,peso);t.req.add(1+req,peso);
   if(id===3550308)t.sp.add(custo+indice,peso);
  }
  for(const [bairro,peso] of amostra)t.amostra.add(indice+(medidas.get(bairro)?.[0]??soma),peso);
 }
}
if(offsets.length){
 const tabela=Bun.gzipSync(new Uint8Array(Uint16Array.from(offsets).buffer),{level:9});
 assert.deepEqual([...new Uint16Array(Bun.gunzipSync(tabela).slice().buffer)],offsets);
 stats[0].disco+=tabela.length;
 console.log({tabela:tabela.length,copias,municipalMax:Math.max(...municipais)});
}
console.log({municipios,total,elegiveis,base});
stats.forEach((t,i)=>console.log(planos[i].nome,JSON.stringify({rota:rotasDiretas[i].length?zip(rotasDiretas[i]).length:0,disco:t.disco+t.extra+(rotasDiretas[i].length?zip(rotasDiretas[i]).length:0),indice:t.indice,extra:t.extra,duplicados:t.duplicados,blocos:t.blocos,formatos:t.formatos,d:t.d.fim(),oito:t.oito.fim(),inversa:t.i.fim(),req:t.req.fim(),amostra:t.amostra.fim(),sp:t.sp.fim()})));
db.close();
