import {Database} from "bun:sqlite";
import Papa from "papaparse";
import {arquivo,obter} from "./fontes";
import {renameSync,rmSync} from 'node:fs';
export const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const zip=async(id:string)=>new Bun.Archive(await Bun.file(arquivo(id)).bytes()).files();
function csv(data:string,cb:(r:string[])=>void,sep=','){
 let first=true;
 Papa.parse(data,{delimiter:sep,skipEmptyLines:true,step({data,errors}){
  if(errors.length)throw Error(JSON.stringify(errors[0]));
  if(!first)cb(data as string[]);first=false;
 }});
}
// Este release contém mais de um milhão de JSONs. Ler um de cada vez limita o heap.
async function openCep(cb:(s:any)=>void){
 const b=Buffer.from(await Bun.file(arquivo("open")).arrayBuffer());
 let p=0,n=0;
 while(b.readUInt32LE(p)===0x04034b50){
  const size=b.readUInt32LE(p+18),len=b.readUInt16LE(p+26);
  const name=b.toString('utf8',p+30,p+30+len);
  const start=p+30+len+b.readUInt16LE(p+28),end=start+size;
  if(/^v1\/\d{8}\.json$/.test(name)){
   if(b.readUInt16LE(p+8)!==8)throw Error(name);
   const data=Bun.inflateSync(b.subarray(start,end));
   if((Bun.hash.crc32(data)>>>0)!==b.readUInt32LE(p+14))throw Error(name);
   cb(JSON.parse(Buffer.from(data).toString()));n++;
  }
  p=end;
 }
 if(n<1100000||b.readUInt32LE(p)!==0x02014b50)throw Error('OpenCEP incompleto '+n);
}
export async function importar(){
 const hashes=await obter();
 const key=JSON.stringify([hashes,new Bun.CryptoHasher("sha256").update(await Bun.file(import.meta.path).bytes()).digest("hex")]);
 const path="dados/evidencias.sqlite";
 if(await Bun.file(path).exists()){
  const prev=new Database(path,{readonly:true});
  const same=prev.query('select 1 from lote where chave=?').get(key);prev.close();
  if(same)return key;
 }
 rmSync(path+'.tmp',{force:true});
 const db=new Database(path+'.tmp',{create:true});
 db.exec(`PRAGMA journal_mode=OFF;PRAGMA synchronous=OFF;PRAGMA cache_size=-180000;
 CREATE TABLE lote(chave TEXT PRIMARY KEY) WITHOUT ROWID;
 CREATE TABLE municipio(ibge INTEGER PRIMARY KEY,uf TEXT,nome TEXT) WITHOUT ROWID;
 CREATE TABLE cnes(cep INTEGER PRIMARY KEY,uf TEXT,codigo INTEGER,ibge INTEGER) WITHOUT ROWID;
 CREATE TABLE alteracao(cep INTEGER,uf TEXT,codigo INTEGER,acao TEXT);
 CREATE TABLE endereco(cep INTEGER,fonte TEXT,uf TEXT,ibge INTEGER,localidade TEXT,logradouro TEXT,bairro TEXT,complemento TEXT,latitude REAL,longitude REAL);
 BEGIN;`);
 db.run('insert into lote values(?)',key);
 const ids=new Map<number,number>(),nomes=new Map<string,number>(),ufs=new Map<number,string>();
 for(const m of await Bun.file(arquivo('ibge')).json()){
  const uf=m['regiao-imediata']['regiao-intermediaria'].UF.sigla;
  ids.set(Math.floor(m.id/10),m.id);ufs.set(m.id,uf);nomes.set(uf+norm(m.nome),m.id);
  db.run('insert into municipio values(?,?,?)',m.id,uf,m.nome);
 }
 const c=await zip('cnes');
 for(const name of ['CEP.txt','CEPALTERADO.txt']){
  const cmd=db.prepare(name==='CEP.txt'?'insert into cnes values(?,?,?,?)':'insert into alteracao values(?,?,?,?)');
  for(const line of (await c.get(name)!.text()).trim().split(/\r?\n/)){
   const [cep,uf,code,op]=line.split('\t'),id=ids.get(+code);
   if(!/^\d{8}$/.test(cep)||!/^\d{6}$/.test(code))throw Error(line);
   cmd.run(+cep,uf,+code,op??(id&&ufs.get(id)===uf?id:null));
  }
 }
 console.log('CNES',await c.get('INFO.TXT')!.text());
 const st=db.prepare('insert into endereco values(?,?,?,?,?,?,?,?,?,?)');
 function add(cep:string,f:string,uf:string,id:any,loc:string,rua:string,bairro:string,comp='',lat?:string,lon?:string){
  if(!/^\d{8}$/.test(cep))return;
  st.run(+cep,f,uf,+id||null,loc?.trim()||null,rua?.trim()||null,bairro?.trim()||null,comp?.trim()||null,Number(lat)||null,Number(lon)||null);
 }
 const w=await zip('welyab'),mun=new Map(),city=new Map();
 for(const [name,file] of w)if(name.endsWith('/municipios.csv'))csv(await file.text(),([id,,,k])=>mun.set(k,id));
 for(const [name,file] of w)if(name.endsWith('/cidades.csv'))csv(await file.text(),([k,n,m])=>city.set(k,[mun.get(m),n]));
 for(const [name,file] of w)if(name.includes('/cep_'))csv(await file.text(),([,cep,,r,b,k,u])=>{
  const [id,n]=city.get(k)??[];add(cep,'w',u,id,n,r,b);
 });
 w.clear();console.log('welyab');
 await openCep(x=>add(x.cep.replace('-',''),'o',x.uf,x.ibge,x.localidade,x.logradouro,x.bairro,x.complemento));
 console.log('OpenCEP');
 csv(await (await zip('geo')).get('ceps-20260227.csv')!.text(),([cep,r,b,id,n,u,lat,lon])=>add(cep,'g',u,id,n,r,b,'',lat,lon));
 console.log('geo');
 csv(await (await zip('kaggle')).get('cep.csv')!.text(),([cep,u,n,b,t,r])=>{
  if(u&&n)add(cep,'k',u,nomes.get(u+norm(n)),n,[t,r].filter(Boolean).join(' '),b);
 },';');
 console.log('Kaggle');
 db.exec('COMMIT; CREATE INDEX por_cep ON endereco(cep,fonte); CREATE INDEX mudanca ON alteracao(cep);');
 db.close();renameSync(path+'.tmp',path);return key;
}
if(import.meta.main)await importar();
