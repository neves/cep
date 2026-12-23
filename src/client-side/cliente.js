async function pacotes(delta,cidade,abrir,{arquivo:url,meta,total,bytes:comprimento,inicio=0}){
 const tamanhos=new DataView(await (await abrir(meta)).arrayBuffer());
 const cidades=new Map();
 // O delta nacional é ordenado. Reconstituir a mesma ordem municipal do build.
 let k=0,f=1,pos=0;
 for(const b of delta){
  k+=(b&127)*f;
  if(b&128){f*=128;continue}
  f=1;
  const nome=cidade(k);
  if(!cidades.has(nome))cidades.set(nome,{id:cidades.size,nome,ceps:[],offset:[0]});
  cidades.get(nome).ceps.push(k);
 }
 let n=0,cursor=inicio;
 const anexos=new Map();
 function numero(){const x=tamanhos.getUint16(pos,true);pos+=2;return x}
 function anexo(id){
  const inicio=cursor;cursor+=numero();anexos.set(id,[inicio,cursor]);
 }
 for(const m of cidades.values()){
  n+=m.ceps.length;m.base=cursor;
  m.ceps=Uint32Array.from(m.ceps);
  for(let i=0;i<m.ceps.length;i+=128){
   cursor+=numero();m.offset.push(cursor-m.base);
  }
  anexo(m.id+'-b');
  for(let i=numero();i>0;i--)anexo(m.id+'-'+numero());
 }
 if(cursor!==comprimento||n!==total||pos!==tamanhos.byteLength)throw Error('Índice incompatível');
 const cache=new Map(),pendentes=new Map();
 function lembrar(key,value){
  cache.set(key,value);
  if(cache.size>128)cache.delete(cache.keys().next().value);
 }
 let inteiro;
 async function trecho(inicio,fim){
  if(inteiro)return inteiro.subarray(inicio,fim);
  const res=await fetch(url,{headers:{Range:'bytes='+inicio+'-'+(fim-1)}});
  if(res.status!==200&&res.status!==206)throw Error('Pacote indisponível');
  const dados=new Uint8Array(await res.arrayBuffer());
  if(res.status===200&&dados.length===comprimento){
   inteiro=dados;return inteiro.subarray(inicio,fim);
  }
  if(res.status!==206||res.headers.get('Content-Range')!=='bytes '+inicio+'-'+(fim-1)+'/'+comprimento||dados.length!==fim-inicio)
   throw Error('Faixa incorreta');
  return dados;
 }
 async function json(bytes){
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
 }
 async function arquivo(id){
  if(cache.has(id))return cache.get(id);
  const data=await json(await trecho(...anexos.get(id)));
  lembrar(id,data);return data;
 }
 async function baixar(m,a,b){
  const off=m.offset,base=off[a];
  const bytes=await trecho(m.base+base,m.base+off[b+1]);
  const rows=[];
  for(let i=a;i<=b;i++){
   const bloco=linhasBloco(await json(bytes.subarray(off[i]-base,off[i+1]-base)));
   if(bloco.length!==Math.min(128,m.ceps.length-128*i))throw Error('Bloco inválido');
   const dados=bloco.map((r,j)=>[m.ceps[128*i+j],...r]);
   lembrar(m.id+':'+i,dados);
   rows.push(...dados);
  }
  return rows;
 }

 async function faixa(m,a,b){
  const grupos=[];
  for(let i=a;i<=b;i++){
   const hit=cache.get(m.id+':'+i);
   if(!hit){
    const key=m.id+':'+a+':'+b;
    if(!pendentes.has(key))pendentes.set(key,baixar(m,a,b).finally(()=>pendentes.delete(key)));
    return pendentes.get(key);
   }
   grupos.push(hit);
  }
  return grupos.flat();
 }
 function direta(rua){
  return (p,mostrar,itens)=>{
   if(p.length<3)return;
   const r=new Map(),b=new Map(),c=new Map();
   const vistos=new Set(),faltam=[];
   function exibir(bloco){
    for(const [k,s,bairro,trecho] of bloco){
     b.set(k,bairro);
     if(rua&&p.length>=4){r.set(k,s);c.set(k,trecho)}
    }
    if(!mostrar('b',b))return false;
    mostrar('r',r);mostrar('c',c);return true;
   }
   for(const cep of itens){
    const m=cidades.get(cidade(cep));
    if(p.length<4&&m.nome==='São Paulo · SP')continue;
    let lo=0,hi=m.ceps.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(m.ceps[mid]<cep)lo=mid+1;else hi=mid}
    const i=lo>>7,key=m.id+':'+i;
    if(vistos.has(key))continue;
    vistos.add(key);
    if(cache.has(key))exibir(cache.get(key));
    else faltam.push([m,i]);
   }
   async function completar(){
    for(const [m,i] of faltam){
     try{
      if(!exibir(await faixa(m,i,i)))return;
     }catch{ /* A identificação municipal continua disponível. */ }
    }
   }
   if(inteiro)completar();
   else if(faltam.length)return completar;
  };
 }
 async function buscar(m,rotas,idx){
  if(idx===undefined)return faixa(m,0,m.offset.length-2);
  const [nome,pares]=rotas[idx];
  if(!pares.length)return linhasExtras(await arquivo(m.id+'-'+idx),nome);
  const dados=[];
  for(let i=0;i<pares.length;i+=2){
   for(const r of await faixa(m,pares[i],pares[i+1]))if(r[2]?.trim()===nome&&r[1]?.trim())dados.push(r);
  }
  return dados;
 }
 return {direta,cidades,rotas:m=>arquivo(m.id+'-b'),buscar};
}
