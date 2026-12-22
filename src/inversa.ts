import {Database} from 'bun:sqlite';
import {renameSync} from 'node:fs';

export async function gerarInversa(db:Database,dir:string){
 const catalogo=[];
 const q=db.prepare("select cep,logradouro,bairro,complemento from endereco where codigo_ibge=? and logradouro is not null and trim(logradouro)<>'' order by cep");
 let total=0,soma=0,max=0,sp=0;
 async function escrever(nome:string,data:unknown){
  const zip=Bun.gzipSync(Buffer.from(JSON.stringify(data)),{level:9});
  const path=dir+'/'+nome+'.bin';
  await Bun.write(path+'.tmp',zip);renameSync(path+'.tmp',path);
  return zip.length;
 }
 for(const m of db.query('select codigo_ibge,municipio,uf from catalogo_municipio order by municipio,uf').all() as any[]){
  const rows=q.values(m.codigo_ibge);
  catalogo.push([m.codigo_ibge,m.municipio+' · '+m.uf,rows.length]);
  if(!rows.length)continue;
  const bytes=await escrever('m'+m.codigo_ibge,rows);
  total+=rows.length;soma+=bytes;max=Math.max(max,bytes);
  if(m.codigo_ibge===3550308)sp=bytes;
 }
 const indice=await escrever('municipios',catalogo);
 console.log({total,soma,max,sp,indice,municipios:catalogo.filter(m=>m[2]).length});
}
