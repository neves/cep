import {compactar,normalizar} from "./compactar";
import {complementares} from './complementares';
import {auxiliares} from './consulta';
import {Database} from 'bun:sqlite';
import {renameSync,rmSync,linkSync,mkdirSync} from 'node:fs';
import {importar} from './importar';
import {decidir} from './regras';
import correios from "../referencias/correios.json";
const final='dados/cep.sqlite',tmp=final+'.tmp';
mkdirSync('dados',{recursive:true});
const op=new Database('dados/operacoes.sqlite',{create:true});
op.exec('CREATE TABLE IF NOT EXISTS execucao(id INTEGER PRIMARY KEY,inicio TEXT DEFAULT CURRENT_TIMESTAMP,fim TEXT,status TEXT,detalhe TEXT); PRAGMA busy_timeout=1000');
const lock=new Database('dados/lock.sqlite',{create:true});lock.run('BEGIN EXCLUSIVE');
const run=op.run("insert into execucao(status) values('executando')").lastInsertRowid;
async function construir(){try{
 const lote=await importar();
 const {ddd,siafi,consultas,chave}=await auxiliares();
 const extra=complementares();
 const postais=new Map(correios.registros.map(x=>[x.cep,x]));
 const key=JSON.stringify([JSON.parse(lote),JSON.parse(chave),extra.hash,correios]);
 const h=new Bun.CryptoHasher('sha256').update(key);
 for(const f of ['build.ts','compactar.ts','complementares.ts','consulta.ts','regras.ts','schema.sql'])h.update(await Bun.file('src/'+f).bytes());
 const versao=h.digest('hex');
 const anterior=await Bun.file(final).exists();
 if(anterior){
  const db=new Database(final,{readonly:true});
  const same=db.query("select 1 from metadados where chave='versao' and valor=?").get(versao);db.close();
  if(same&&!process.argv.includes('--forcar')){console.log('Sem mudanças');return;}
 }
 rmSync(tmp,{force:true});
 const db=new Database(tmp,{create:true});
 db.exec(`PRAGMA synchronous=OFF;PRAGMA cache_size=-80000;
 ATTACH 'dados/evidencias.sqlite' AS e;
 PRAGMA e.cache_size=-300000;
 ATTACH 'dados/historico.sqlite' AS hist;
 CREATE TABLE IF NOT EXISTS hist.versao(id TEXT PRIMARY KEY,criado TEXT,insumos TEXT,resumo TEXT) WITHOUT ROWID;
 CREATE TABLE IF NOT EXISTS hist.mudanca(versao TEXT,cep INTEGER,evento TEXT,antes TEXT,depois TEXT,PRIMARY KEY(versao,cep)) WITHOUT ROWID;
 CREATE INDEX IF NOT EXISTS hist.mudanca_cep ON mudanca(cep);
 CREATE TABLE IF NOT EXISTS hist.decisao(cep INTEGER PRIMARY KEY,fonte TEXT,conflito INTEGER,divergencia_ibge INTEGER) WITHOUT ROWID;
 CREATE TABLE IF NOT EXISTS hist.pendente(cep INTEGER PRIMARY KEY,motivo TEXT) WITHOUT ROWID;
 ${anterior?"ATTACH 'dados/cep.sqlite' AS ant;":''}
 ${await Bun.file('src/schema.sql').text()}
 BEGIN; DELETE FROM hist.decisao; DELETE FROM hist.pendente;`);
 if(anterior){
  const legacy=!db.query("pragma ant.table_info(cep)").all().some((x:any)=>x.name==='ddd');
  db.exec("CREATE TEMP VIEW previa AS SELECT *"+(legacy?",NULL AS ddd,NULL AS unidade":"")+" FROM ant.cep");
 }
 const put=db.prepare('insert into cep values(?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
 const audit=db.prepare('insert into hist.decisao values(?,?,?,?)');
 const cidades=new Map(db.query('select ibge,nome from e.municipio').values() as any);
 let n=0,grupo:any[]=[],atual:any;
 function salvar(){
  if(!atual)return;
  const {cep,uf,cidade}=atual,municipio=cidades.get(cidade) as string;
  if(!municipio)throw Error('Código IBGE ausente '+cep);
  const r=decidir(grupo,cidade,uf,municipio);
  const adicional=extra.mapa.get(cep);
  if(!r.rua&&!r.categoria&&adicional?.ibge===cidade){
   const doCepAberto=adicional.fonte==='cepaberto';
   const tipo=(doCepAberto?adicional.logradouro.replace(/^Segunda (?=Avenida )/,''):adicional.logradouro).replace(/^\d+[ªº] /,'').split(' ')[0];
   Object.assign(r,{rua:adicional.logradouro,bairro:adicional.bairro,complemento:adicional.complemento??null,tipo,categoria:doCepAberto&&/^Área Rural/i.test(adicional.logradouro)?'rural':'logradouro',fonte:adicional.fonte});
  }
  const v=consultas.get(cep);
  const online=v&&+v.ibge===cidade&&v.uf===uf&&v.logradouro;
  if(online){
   const x=decidir([{...v,ibge:cidade,fonte:'o'}],cidade,uf,municipio);
   Object.assign(r,{rua:x.rua,tipo:x.tipo,bairro:x.bairro||null,complemento:v.complemento||null,
    categoria:v.unidade?'unidade':x.categoria,fonte:'via',lat:null,lon:null});
  }
  const postal=postais.get(cep);
  if(postal){
   if(postal.uf!==uf||postal.ibge!==cidade||postal.municipio!==municipio)throw Error("Confirmação dos Correios incompatível "+cep);
   const x=decidir([{...postal,fonte:"o",latitude:null,longitude:null}],cidade,uf,municipio);
   Object.assign(r,{rua:x.rua,tipo:x.tipo,local:postal.localidade,bairro:postal.bairro,complemento:postal.complemento,
    categoria:postal.unidade?"unidade":"localidade",fonte:"correios",lat:null,lon:null});
   postais.delete(cep);
  }
  put.run(cep,uf,cidade,municipio,r.local,r.bairro,r.tipo,r.rua,r.complemento,r.categoria,r.lat,r.lon,ddd.get(cidade)??null,postal?postal.unidade:online?v.unidade||null:null);
  audit.run(cep,r.fonte,+r.conflito,+r.divergencia);
  if(++n%400000===0)console.log(n);
 }
 const sql='select c.cep,c.uf,c.ibge cidade,a.fonte,a.ibge,a.localidade,a.logradouro,a.bairro,a.complemento,a.latitude,a.longitude,a.uf estado from e.cnes c left join e.endereco a on a.cep=c.cep order by c.cep';
 for(const x of db.query(sql).iterate() as any){
  if(x.cep!==atual?.cep){salvar();atual=x;grupo=[]}
  if(x.fonte)grupo.push({...x,uf:x.estado});
 }
 salvar();
 if(postais.size)throw Error("CEP confirmado nos Correios ausente do CNES");
 console.log('Consolidados',n);
 db.exec(`INSERT INTO hist.pendente SELECT DISTINCT a.cep,'ausente_cnes' FROM e.endereco a WHERE NOT EXISTS(SELECT 1 FROM e.cnes c WHERE c.cep=a.cep);
 INSERT INTO hist.pendente SELECT cep,'sem_endereco' FROM cep WHERE logradouro IS NULL AND categoria IS NULL;`);
 if(anterior){
  db.exec(`INSERT INTO cep SELECT * FROM previa a WHERE NOT EXISTS(SELECT 1 FROM main.cep c WHERE c.cep=a.cep);
  INSERT OR IGNORE INTO hist.pendente SELECT cep,'ausente_cnes' FROM previa a WHERE NOT EXISTS(SELECT 1 FROM e.cnes c WHERE c.cep=a.cep);
  INSERT OR REPLACE INTO main.cep SELECT a.cep,a.uf,a.codigo_ibge,a.municipio,a.localidade,a.bairro,a.tipo_logradouro,a.logradouro,a.complemento,a.categoria,a.latitude,a.longitude,c.ddd,a.unidade FROM previa a JOIN main.cep c USING(cep) JOIN hist.decisao d USING(cep)
   WHERE a.codigo_ibge=c.codigo_ibge AND a.logradouro IS NOT NULL AND (d.conflito=1 OR c.logradouro IS NULL) AND d.fonte IS NOT 'via' AND d.fonte IS NOT 'correios';`);
  db.exec("DELETE FROM hist.pendente WHERE motivo='sem_endereco' AND cep IN (SELECT cep FROM main.cep WHERE logradouro IS NOT NULL)");
  const json=(alias:string)=>'json_array('+db.query('pragma main.table_info(cep)').all().filter((r:any)=>r.name!=='ddd').map((r:any)=>alias+'.'+r.name).join(',')+')';
  db.run(`INSERT OR REPLACE INTO hist.mudanca SELECT ?,c.cep,iif(a.cep is null,'inclusao','alteracao'),iif(a.cep is null,null,${json('a')}),${json('c')} FROM main.cep c LEFT JOIN previa a USING(cep) WHERE a.cep IS NULL OR ${json('a')}!=${json('c')}`,versao);
 }
 db.exec(`CREATE INDEX por_municipio ON cep(codigo_ibge);
 INSERT INTO catalogo_municipio SELECT m.ibge,m.uf,m.nome,count(c.cep),NULL FROM e.municipio m LEFT JOIN cep c ON c.codigo_ibge=m.ibge GROUP BY m.ibge;
 INSERT INTO catalogo_uf SELECT uf,sum(quantidade) FROM catalogo_municipio GROUP BY uf;
 INSERT INTO catalogo_brasil SELECT 'BR',sum(quantidade) FROM catalogo_uf;`);
 const salvarSiafi=db.prepare('UPDATE catalogo_municipio SET siafi=? WHERE codigo_ibge=?');
 for(const [ibge,codigo] of siafi)salvarSiafi.run(codigo,ibge);
 const resumo:any=db.query(`select count(*) total,count(distinct uf) ufs,count(distinct codigo_ibge) municipios,count(logradouro) logradouros,count(ddd) com_ddd,count(unidade) unidades,count(complemento) complementos,count(latitude) coordenadas,count(*) filter(where categoria='localidade') localidades from cep`).get();
 console.log(resumo);
 const erro=db.query(`select 1 where (select quantidade from catalogo_brasil) != (select count(*) from cep)
 or exists(select 1 from cep c left join e.municipio m on m.ibge=c.codigo_ibge where m.uf is not c.uf or m.nome is not c.municipio)
 or exists(select 1 from catalogo_municipio where quantidade=0)
 ${anterior?`or exists(select 1 from ant.catalogo_uf a join catalogo_uf b using(uf) where b.quantidade<a.quantidade*.99)
 or (select count(*) from e.cnes)<.99*(select count(*) from ant.cep)
 or (select count(logradouro) from main.cep)<.99*(select count(logradouro) from ant.cep)`:''}`).get();
 if(erro||resumo.ufs!==27||resumo.municipios<5570||resumo.total<1600000||resumo.logradouros<1000000||db.query('PRAGMA main.integrity_check').values()[0][0]!=='ok')throw Error('Validação reprovada');
 db.run("insert into metadados values('versao',?),('insumos',?)",versao,key);
 db.run("insert or replace into hist.versao values(?,CURRENT_TIMESTAMP,?,?)",versao,key,JSON.stringify(resumo));
 normalizar(db);db.run("COMMIT");compactar(db);db.close();
 if(anterior){rmSync(final+'.anterior',{force:true});linkSync(final,final+'.anterior');}
 renameSync(tmp,final);
} catch(e){
 op.run("update execucao set status='falha',detalhe=?,fim=CURRENT_TIMESTAMP where id=?",String(e),run);throw e;
} finally {
 op.run("update execucao set status='ok',fim=CURRENT_TIMESTAMP where id=? and status='executando'",run);
 op.close();lock.close();
}
}
await construir();
await import('./client-side/demanda');
