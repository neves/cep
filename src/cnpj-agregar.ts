import {Database} from 'bun:sqlite';
import {DuckDBInstance} from '@duckdb/node-api';
import Papa from 'papaparse';
import {renameSync,rmSync} from 'node:fs';
const db=new Database('dados/cep.sqlite',{readonly:true});
db.exec("attach 'dados/historico.sqlite' as h");
const mapa=new Map<number,string>();
for(const r of Papa.parse(await Bun.file('.tmp/cache/ddd.csv').text(),{header:true}).data as any[]){
 if(/^\d{1,4}$/.test(r.siafi_id))mapa.set(+r.codigo_ibge,r.siafi_id.padStart(4,'0'));
}
const out=Bun.file('.tmp/cnpj/alvos.csv').writer();
out.write('cep,uf,municipio\n');
for(const r of db.query("select cep,uf,codigo_ibge from cep where (logradouro is null and categoria is null) or cep%29=0 or cep in (select cep from h.decisao where fonte='cnpj' or fonte like 'lista-%')").iterate() as any){
 const codigo=mapa.get(r.codigo_ibge);
 if(codigo)out.write(String(r.cep).padStart(8,'0')+','+r.uf+','+codigo+'\n');
}
await out.end();db.close();
// Uma nova seleção de CEPs ou de arquivos exige refazer o filtro.
const hash=new Bun.CryptoHasher('sha256').update(await Bun.file('.tmp/cnpj/alvos.csv').bytes()).update(await Bun.file('.tmp/cnpj/manifest.json').bytes()).digest('hex');
const stamp=Bun.file('.tmp/cnpj/filtro.sha256');
if(!await stamp.exists()||await stamp.text()!==hash){
 rmSync('.tmp/cnpj/filtro.duckdb',{force:true});
 rmSync('.tmp/cnpj/filtro.duckdb.wal',{force:true});
}
const instance=await DuckDBInstance.create('.tmp/cnpj/filtro.duckdb',{threads:'1',memory_limit:'512MB'});
const c=await instance.connect();
try{
 await c.run("SET preserve_insertion_order=false; SET temp_directory='.tmp/cnpj/temp';");
 if(!(await c.runAndReadAll("select 1 from information_schema.tables where table_name='observacao'")).getRows().length)await c.run(`CREATE OR REPLACE TABLE alvo AS SELECT * FROM read_csv('.tmp/cnpj/alvos.csv',all_varchar=true);
 CREATE TABLE observacao AS
 SELECT e.cep,e.uf,e.municipio,upper(trim(e.tipo_logradouro)) tipo,upper(trim(e.logradouro)) rua,
 upper(trim(e.bairro)) bairro,e.cnpj_basico raiz,try_cast(e.numero as integer) numero
 FROM read_parquet('.tmp/cnpj/estabelecimentos*.parquet') e
 INNER JOIN alvo a USING (cep,uf,municipio)
 WHERE e.situacao_cadastral='02' AND length(trim(e.logradouro))>0;`);
 await Bun.write(stamp,hash);
 console.log('Observações', (await c.runAndReadAll('select count(*),count(distinct cep) from observacao')).getRows());
 await c.run("drop table if exists resultados");
 for(let part=0;part<16;part++)await c.run(`${part?"insert into resultados":"create table resultados as"}
 WITH ruas AS (
 SELECT cep,uf,municipio,tipo,rua,mode(bairro order by bairro) bairro,
 count(distinct raiz) votos,count(distinct numero) filter(where numero>0) numeros,count(*) n
 FROM observacao where hash(cep)%16=${part} GROUP BY cep,uf,municipio,tipo,rua
 ), ranking AS (
 SELECT *,sum(n) over(partition by cep) total,
 row_number() over(partition by cep order by votos desc,n desc,tipo,rua) pos
 FROM ruas)
 SELECT * EXCLUDE(pos) FROM ranking WHERE pos=1`);
 await c.run(`COPY (select r.*,count(o.cep) apoio_bairro from resultados r left join observacao o on r.cep=o.cep and r.rua=o.rua and r.tipo=o.tipo and r.bairro=o.bairro group by all order by r.cep
 ) TO '.tmp/cnpj/agregado.tmp' (FORMAT CSV,HEADER);`);
 renameSync('.tmp/cnpj/agregado.tmp','.tmp/cnpj/agregado.csv');
}finally{c.closeSync();instance.closeSync();}
