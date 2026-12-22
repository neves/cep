import {gerarInversa} from './inversa';
import {Database} from 'bun:sqlite';
import {mkdirSync,renameSync} from 'node:fs';
import {decodificar,lembrar} from './partes.js';
import {indice} from './indice.js';
import {codificar,numeros} from './browser';

export function codificarBairros(nomes:string[]){
 const dict=new Map([['',0]]),recentes:number[]=[],out:number[]=[];
 for(const nome of nomes)if(!dict.has(nome))dict.set(nome,dict.size);
 function put(v:number){
  while(v>=128){out.push((v&127)|128);v>>>=7}
  out.push(v);
 }
 put(dict.size-1);
 for(const s of dict.keys())if(s){
  const b=Buffer.from(s);put(b.length);for(const x of b)out.push(x);
 }
 for(let i=0,j=0;i<nomes.length;i=j){
  const id=dict.get(nomes[i])!,rank=recentes.indexOf(id);
  for(j=i+1;j<nomes.length&&nomes[j]===nomes[i];j++){}
  put(j-i);put(rank<0?id+64:rank);lembrar(recentes,id);
 }
 return Uint8Array.from(out);
}
function resumo(){
 const itens:{bytes:number,peso:number}[]=[];
 return {add(bytes:number,peso:number){itens.push({bytes,peso})},fim(){
  const arquivos=itens.filter(x=>x.bytes).length,total=itens.reduce((s,x)=>s+x.peso,0);
  let soma=0,media=0,p95=0,peso=0;
  for(const x of itens.sort((a,b)=>a.bytes-b.bytes)){
   soma+=x.bytes;media+=x.peso*x.bytes;
   if(peso<.95*total)p95=x.bytes;
   peso+=x.peso;
  }
  return {arquivos,total,soma,media:Math.round(soma/arquivos),ponderada:Math.round(media/total),p95,max:itens.at(-1)?.bytes};
 }};
}
const db=new Database('dados/cep.sqlite',{readonly:true});
const versao=String(db.query("select valor from metadados where chave='versao'").values()[0][0]);
const html=await Bun.file('.tmp/cep.html').text();
if(!/^[0-9a-f]{64}$/.test(versao)||!html.includes('versão '+versao.slice(0,12)))throw Error('Regenere cep.html');
const pasta='v1-'+versao,root='.tmp/demanda/';
mkdirSync(root+pasta,{recursive:true});
const busca=indice(codificar(numeros(db)));
const sp3=resumo(),sp4=resumo(),bairros=resumo(),ruas=[resumo(),resumo(),resumo()];
const teste=process.argv.includes('--medir');
let cobertura=0;
type Linha={cep:number,codigo_ibge:number,bairro:string|null,logradouro:string|null};
const prefixo=(r:Linha,n:number)=>String(r.cep).padStart(8,'0').slice(0,n);
const capital:string[]=[],vazios:string[]=[];
function* dividir(rows:Linha[],n:number){
 for(let i=0,j=0;i<rows.length;i=j){
  const p=prefixo(rows[i],n);
  for(j=i+1;j<rows.length&&prefixo(rows[j],n)===p;j++){}
  yield {p,grupo:rows.slice(i,j)};
 }
}
async function parte(p:string,grupo:Linha[],rua:boolean,salvar:boolean){
 const valores=grupo.map(r=>(rua?r.logradouro:r.bairro)?.trim()||'');
 const chave=(rua?'r':'b')+p;
 if(!valores.some(Boolean)){if(salvar)vazios.push(chave);return 0}
 const zip=Bun.gzipSync(rua?Buffer.from(JSON.stringify(valores)):codificarBairros(valores),{level:9});
 const keys=busca.sugerir(p,Infinity);
 const lidos=decodificar(Bun.gunzipSync(zip),keys.length,rua);
 if(keys.length!==grupo.length||grupo.some((r,i)=>r.cep!==keys[i]||valores[i]!==lidos[i]))throw Error(chave);
 if(salvar){
  const f=root+pasta+'/'+chave+'.bin';
  await Bun.write(f+'.tmp',zip);renameSync(f+'.tmp',f);
 }
 return zip.length;
}
async function processar(rows:Linha[]){
 if(!rows.length)return;
 const sp=rows.every(r=>r.codigo_ibge===3550308);
 if(sp){
  const p=prefixo(rows[0],3);capital.push(p);
  if(teste)sp3.add(await parte(p,rows,false,false),rows.length);
 }
 for(const {p,grupo} of dividir(rows,sp?4:3)){
  const bytes=await parte(p,grupo,false,true);
  bairros.add(bytes,grupo.length);
  if(sp)sp4.add(bytes,grupo.length);
 }
 for(const n of teste?[3,4,5]:[4]){
  for(const {p,grupo} of dividir(rows,n))
   ruas[n-3].add(await parte(p,grupo,true,n===4),grupo.length);
 }
}
let rows:Linha[]=[];
for(const r of db.query('select cep,codigo_ibge,bairro,logradouro from endereco order by cep').iterate() as Iterable<Linha>){
 if(rows.length&&prefixo(rows[0],3)!==prefixo(r,3)){await processar(rows);rows=[]}
 rows.push(r);if(r.logradouro?.trim())cobertura++;
}
await processar(rows);await gerarInversa(db,root+pasta);db.close();
console.log(JSON.stringify({sp3:sp3.fim(),sp4:sp4.fim(),bairros:bairros.fim(),cobertura,ruas:ruas.map(x=>x.fim())}));
const js=await Bun.file('src/partes.js').text()+'\n'+await Bun.file('src/carregar.js').text();
const inversa=await Bun.file('src/inversa.html').text();
const codigoInverso=(await Bun.file('src/inversa.js').text()).replace('PASTA',pasta);
for(const rua of [false,true]){
 const config=JSON.stringify({pasta,capital,vazios:vazios.filter(x=>rua||x.startsWith('b')),rua});
 let page=html.replace('CONSULTA OFFLINE',rua?'LOGRADOUROS SOB DEMANDA':'BAIRROS SOB DEMANDA')
 .replace('/* PARTES */',()=>js).replace('const carregar=null;',()=> 'const carregar=porDemanda(busca,'+config+');');
 if(rua)page=page.replace('</main>',()=>inversa+'</main>').replace('campo.disabled=false;atualizar();',()=> 'campo.disabled=false;atualizar(); '+codigoInverso);
 const path=root+(rua?'index':'bairros')+'.html';
 await Bun.write(path+'.tmp',page);renameSync(path+'.tmp',path);
}
