import {Database} from 'bun:sqlite';
import {copyFileSync,renameSync,rmSync,constants} from 'node:fs';

// Executar na base de trabalho antes da troca atômica.
export function normalizar(db:Database){
 const erros=db.query(`select 1 from main.cep c left join main.catalogo_municipio m using(codigo_ibge)
 group by c.codigo_ibge having count(m.codigo_ibge)<>count(*) or count(*)<>m.quantidade
 or max(c.uf is not m.uf or c.municipio is not m.municipio)
 or min(ddd) is not max(ddd) or count(ddd) not in (0,count(*)) limit 1`).all();
 if(erros.length)throw Error('Dados municipais inconsistentes');
 db.exec(`
 ALTER TABLE main.catalogo_municipio ADD COLUMN ddd INTEGER;
 UPDATE main.catalogo_municipio AS m SET ddd=(select ddd from main.cep c where c.codigo_ibge=m.codigo_ibge limit 1);
 CREATE TABLE endereco(
 cep INTEGER PRIMARY KEY CHECK(cep BETWEEN 1000000 AND 99999999),
 codigo_ibge INTEGER NOT NULL REFERENCES catalogo_municipio(codigo_ibge),
 localidade TEXT,bairro TEXT,tipo_logradouro TEXT,logradouro TEXT,complemento TEXT,
 categoria TEXT,latitude REAL,longitude REAL,unidade TEXT,
 CHECK((latitude IS NULL)=(longitude IS NULL))
 ) STRICT, WITHOUT ROWID;
 INSERT INTO endereco SELECT cep,codigo_ibge,localidade,bairro,tipo_logradouro,logradouro,
 complemento,categoria,latitude,longitude,unidade FROM main.cep ORDER BY cep;
 DROP TABLE main.cep;
 CREATE INDEX por_municipio ON endereco(codigo_ibge);
 CREATE VIEW cep AS SELECT c.cep,m.uf,c.codigo_ibge,m.municipio,c.localidade,c.bairro,
 c.tipo_logradouro,c.logradouro,c.complemento,c.categoria,c.latitude,c.longitude,m.ddd,c.unidade
 FROM endereco c JOIN catalogo_municipio m USING(codigo_ibge);`);
}
export function compactar(db:Database){
 db.exec('VACUUM main');
 if(db.query('pragma main.integrity_check').values()[0][0]!=='ok'||db.query('pragma main.foreign_key_check').get())throw Error('Falha na compactação');
}
export function consulta(db:Database){
 const cidades=new Map<number,any>();
 for(const m of db.query('select codigo_ibge,uf,municipio,ddd from catalogo_municipio').iterate() as any)cidades.set(m.codigo_ibge,m);
 const q=db.prepare('select * from endereco where cep=?');
 return (cep:number)=>{
  const r:any=q.get(cep);
  if(!r)return null;
  const m=cidades.get(r.codigo_ibge);
  return {cep:r.cep,uf:m.uf,codigo_ibge:r.codigo_ibge,municipio:m.municipio,localidade:r.localidade,bairro:r.bairro,tipo_logradouro:r.tipo_logradouro,logradouro:r.logradouro,complemento:r.complemento,categoria:r.categoria,latitude:r.latitude,longitude:r.longitude,ddd:m.ddd,unidade:r.unidade};
 };
}
if(import.meta.main){
 const path='dados/cep.sqlite',tmp=path+'.normalizando';
 const lock=new Database('dados/lock.sqlite');lock.run('BEGIN EXCLUSIVE');
 copyFileSync(path,tmp,constants.COPYFILE_EXCL);
 try{
  const d=new Database(tmp);
  d.exec('pragma cache_size=-32000;begin');
  normalizar(d);d.exec('commit');compactar(d);
  d.exec("attach 'dados/cep.sqlite' as antiga");
  const cols=d.query('pragma main.table_info(cep)').all() as any[];
  const diff=cols.map(c=>'a.'+c.name+' is not b.'+c.name).join(' or ');
  if(d.query('select 1 from antiga.cep a left join main.cep b using(cep) where '+diff+' limit 1').get())throw Error('Divergência');
  d.close();
  copyFileSync(path,path+'.antes',constants.COPYFILE_EXCL);
  renameSync(tmp,path);
 }finally{rmSync(tmp,{force:true});lock.close()}
}
