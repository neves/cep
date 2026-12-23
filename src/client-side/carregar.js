export function porDemanda(busca,{pasta,capital,vazios,rua}){
 const cache=new Map(),pendentes=new Map(),ausentes=new Set(vazios);
 async function baixar(chave){
  const prefixo=chave.slice(1);
  const resposta=await fetch('./'+pasta+'/'+chave+'.bin',{cache:'force-cache'});
  if(!resposta.ok)throw Error('Parte indisponível');
  const stream=resposta.body.pipeThrough(new DecompressionStream('gzip'));
  const keys=busca.sugerir(prefixo,Infinity);
  const valores=decodificar(new Uint8Array(await new Response(stream).arrayBuffer()),keys.length,chave[0]==='r');
  const mapa=new Map(keys.map((k,i)=>[k,valores[i]]));
  cache.set(chave,mapa);
  if(cache.size>16)cache.delete(cache.keys().next().value);
  return mapa;
 }
 return async (p,mostrar)=>{
  const n=capital.includes(p.slice(0,3))?4:3;
  const chaves=[];
  if(p.length>=n)chaves.push('b'+p.slice(0,n));
  if(rua&&p.length>=4)chaves.push('r'+p.slice(0,4));
  for(const chave of chaves){
   if(ausentes.has(chave))continue;
   try{
    if(!cache.has(chave)&&!pendentes.has(chave))
     pendentes.set(chave,baixar(chave).finally(()=>pendentes.delete(chave)));
    const mapa=cache.get(chave)||await pendentes.get(chave);
    if(!mostrar(chave[0],mapa))return;
   }catch{ /* A consulta municipal continua disponível. */ }
  }
 };
}
