import {Database} from 'bun:sqlite';
const db=new Database('dados/operacoes.sqlite');
db.exec(`ATTACH 'dados/cep.sqlite' AS base;
ATTACH 'dados/historico.sqlite' AS h;
ATTACH 'dados/evidencias.sqlite' AS e;
BEGIN;
CREATE TABLE IF NOT EXISTS cobertura(versao TEXT,codigo_ibge INTEGER,uf TEXT,municipio TEXT,total INTEGER,sem_endereco INTEGER,conflitos INTEGER,PRIMARY KEY(versao,codigo_ibge)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS por_lacuna ON cobertura(versao,sem_endereco DESC);
INSERT OR REPLACE INTO cobertura
 SELECT (SELECT valor FROM base.metadados WHERE chave='versao'),c.codigo_ibge,c.uf,c.municipio,count(*),
 sum(c.logradouro IS NULL AND c.categoria IS NULL),sum(coalesce(d.conflito,0))
 FROM base.cep c LEFT JOIN h.decisao d USING(cep) GROUP BY c.codigo_ibge;
CREATE TABLE IF NOT EXISTS material(fonte TEXT PRIMARY KEY,referencia TEXT,observacao TEXT) WITHOUT ROWID;
COMMIT;`);
const dados=[
 ['cnes',(await (await new Bun.Archive(await Bun.file('.tmp/cache/cnes.zip').bytes()).files()).get('INFO.TXT')!.text()).trim(),'Identificador original do lote, CEP.txt define a cobertura inicial'],
 ['w','2026-08-24','Data do commit dos CSVs, sem data individual'],
 ['o','2024-07-08','Release 2.0.1'],
 ['k','2026-04-06','Arquivo compilado de anos diferentes, apenas corroboração'],
 ['g','2026-02-27','Release geográfico, validar rua e bairro'],
 ['ddd','2025-12-10','Código de área por município'],
 ['ibge',null,'Referência territorial coletada pela API'],
 ['via',null,'Data individual em fontes.consulta'],
];
for(const r of dados)db.run('insert or replace into material values(?,?,?)',...r);
console.log(db.query("select uf,municipio,sem_endereco from cobertura where versao=(select valor from base.metadados where chave='versao') order by sem_endereco desc limit 5").all());
db.close();
