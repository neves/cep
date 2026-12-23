import {Database} from 'bun:sqlite';
import {renameSync} from 'node:fs';
import {indice} from './indice.js';
export function codificar(ceps:Iterable<number>){
 const out=new Uint8Array(4_000_000);
 let prev=0,i=0;
 for(const k of ceps){
  let v=k-prev;
  if(v<=0||k>=1e8)throw Error('Ordem inválida');
  while(v>=128){out[i++]=(v&127)|128;v>>>=7}
  out[i++]=v;prev=k;
  if(i>out.length)throw Error('Limite do índice excedido');
 }
 return out.slice(0,i);
}
export function* numeros(db:Database){
 for(const r of db.query('select cep from endereco order by cep').iterate() as any)yield r.cep;
}
import {lerFaixas} from './faixas.js';

export function faixas(){
 let inicio=0,anterior:string|undefined;
 const linhas:string[]=[];
 return {
  adicionar(cep:number,nome:string){
   if(nome===anterior)return;
   linhas.push((cep-inicio)+' '+JSON.stringify(nome));
   inicio=cep;anterior=nome;
  },
  compactar(){return Bun.gzipSync(Buffer.from(linhas.join('\n')),{level:9})}
 };
}
const base64=(bytes:Uint8Array)=>Buffer.from(bytes).toString('base64');
export async function gerar(db:Database,comBairro=false){
 const delta=codificar(numeros(db)),idx=indice(delta);
 const cidades=new Map<number,string>();
 for(const m of db.query('select codigo_ibge,municipio,uf from catalogo_municipio').iterate() as any)
  cidades.set(m.codigo_ibge,m.municipio+' · '+m.uf);
 const cidade=faixas(),bairro=faixas();
 const registros=db.query('select cep,codigo_ibge,'+(comBairro?'bairro':'null as bairro')+' from endereco order by cep');
 let total=0,cobertura=0;
 for(const r of registros.iterate() as any){
  const nome=cidades.get(r.codigo_ibge);
  if(!nome||!idx.existe(r.cep))throw Error('CEP ou cidade ausente');
  cidade.adicionar(r.cep,nome);
  if(comBairro){
   const valor=r.bairro?.trim()||'';
   bairro.adicionar(r.cep,valor);
   if(valor)cobertura++;
  }
  total++;
 }
 const zipCidade=cidade.compactar(),zipBairro=comBairro?bairro.compactar():null;
 const abrir=(bytes:Uint8Array)=>lerFaixas(new TextDecoder().decode(Bun.gunzipSync(bytes)));
 const municipio=abrir(zipCidade),distrito=zipBairro?abrir(zipBairro):null;
 for(const r of registros.iterate() as any){
  if(municipio(r.cep)!==cidades.get(r.codigo_ibge)||distrito&&distrito(r.cep)!==(r.bairro?.trim()||''))
   throw Error('Local divergente para '+r.cep);
 }
 const versao=db.query("select valor from metadados where chave='versao'").values()[0][0] as string;
 if(!/^[a-f0-9]{64}$/.test(versao))throw Error('Versão inválida');
 const zip=Bun.gzipSync(delta,{level:9});
 const codigo=await Bun.file('src/client-side/indice.js').text()+'\n'+await Bun.file('src/client-side/faixas.js').text();
 const html=(await Bun.file('src/client-side/browser.html').text()).replace('TOTAL',total.toLocaleString('pt-BR')).replace('VERSAO',versao.slice(0,12))
 .replace('CODIGO',()=>codigo).replace('DADOS',base64(zip)).replace('CIDADES',base64(zipCidade)).replace('BAIRROS',zipBairro?base64(zipBairro):'');
 const path=comBairro?'.tmp/cep-bairro.html':'.tmp/cep.html';
 if(!comBairro){
  await Bun.write('.tmp/cep.delta.gz.tmp',zip);renameSync('.tmp/cep.delta.gz.tmp','.tmp/cep.delta.gz');
 }
 await Bun.write(path+'.tmp',html);renameSync(path+'.tmp',path);
 console.log({path,total,html:Bun.file(path).size,cidades:zipCidade.length,...(zipBairro?{bairros:zipBairro.length,cobertura}:{})});
 return {versao,delta:zip,cidades:zipCidade};
}
if(import.meta.main){
 const db=new Database('dados/cep.sqlite',{readonly:true});
 try{await gerar(db,process.argv.includes('--bairro'))}finally{db.close()}
}
