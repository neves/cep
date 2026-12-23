export const normal=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function chave(s:string){
 const nome=normal(s);
 return (nome.replace(/^(alameda|avenida|beco|caminho|campo|condominio|conjunto|distrito|escada|estrada|fazenda|jardim|ladeira|largo|loteamento|parque|passagem|praca|praia|quadra|rodovia|rua|servidao|setor|sitio|travessa|trecho|viela|via|viaduto|vila) /,'').replace(/^(da|das|do|dos|de) /,'')||nome).replaceAll(' ','');
}
export type Linha=[number,string,string|null,string|null];
// Um índice por município, com palavras ordenadas e listas de IDs em deltas.
// Cada palavra é pesquisada por substring para preservar a consulta da interface.
export function empacotar(mapa:Map<string,Set<number>>){
 const dados:number[]=[];
 function put(v:number){while(v>=128){dados.push((v&127)|128);v>>>=7}dados.push(v)}
 for(const palavra of [...mapa.keys()].sort()){
  const ids=[...mapa.get(palavra)!].sort((a,b)=>a-b);
  put(palavra.length);dados.push(...Buffer.from(palavra));put(ids.length);
  let prev=0;
  for(const id of ids){put(id-prev);prev=id}
 }
 return Bun.gzipSync(Uint8Array.from(dados),{level:9});
}
export function abrir(zip:Uint8Array){
 const raw=Buffer.from(Bun.gunzipSync(zip)),out=new Map<string,number[]>();
 let p=0;
 function get(){
  let v=0,f=1;
  while(p<raw.length){
   const x=raw[p++];v+=(x&127)*f;if(x<128)return v;f*=128;
  }
  throw Error('Índice truncado');
 }
 while(p<raw.length){
  const n=get(),s=raw.toString('ascii',p,p+n);p+=n;
  let id=0;out.set(s,Array.from({length:get()},()=>id+=get()));
 }
 return out;
}
export function buscar(indice:Map<string,number[]>,termos:string[]){
 let ids:Set<number>|undefined;
 for(const t of termos){
  const hits=new Set<number>();
  for(const [s,lista] of indice)if(s.includes(t))
   for(const id of lista)if(!ids||ids.has(id))hits.add(id);
  ids=hits;
 }
 return [...ids!];
}
