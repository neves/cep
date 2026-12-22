import {Database} from 'bun:sqlite';
import {validar} from './cepaberto-regras';
const dir='dados/cepaberto/2026-12-22/';
const {registros,versao}=await Bun.file(dir+'candidatos.json').json();
const db=new Database('dados/fontes.sqlite');
db.exec(`ATTACH 'dados/cep.sqlite' AS b;ATTACH 'dados/evidencias.sqlite' AS e;
CREATE TABLE IF NOT EXISTS cepaberto_via(cep INTEGER PRIMARY KEY,coleta TEXT,resposta TEXT) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS cepaberto_api(cep INTEGER PRIMARY KEY,coleta TEXT,status INTEGER,resposta TEXT) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS cepaberto(cep INTEGER PRIMARY KEY,ibge INTEGER,localidade TEXT,logradouro TEXT,bairro TEXT,complemento TEXT,arquivo TEXT,linha INTEGER,criterio TEXT,aceito INTEGER,versao TEXT) WITHOUT ROWID;`);
const base=db.prepare(`select c.codigo_ibge ibge,c.municipio,r.logradouro receita,k.logradouro kaggle
 from b.cep c join e.cnes n on n.cep=c.cep and n.ibge=c.codigo_ibge and n.uf=c.uf
 left join receita r on r.cep=c.cep and r.ibge=c.codigo_ibge
 left join e.endereco k on k.cep=c.cep and k.ibge=c.codigo_ibge and k.uf=c.uf and k.fonte='k'
 where c.cep=? and c.uf=?`);
const cache=db.prepare('select resposta from cepaberto_api where cep=?');
const contagem:Record<string,number>={};
let chamadas=0,bloqueado=false;
for(const x of registros){
 const b=base.get(x.cep,x.uf);if(!b)throw Error('Revisar identificação territorial '+x.cep);
 Object.assign(x,b);
 let c:any=cache.get(x.cep);
 if(!c&&!bloqueado&&['sem_confirmacao','municipio_divergente'].includes(validar(x))&&process.argv.includes('--consultar')){
  if(chamadas++)await Bun.sleep(1250);
  try{
   const res=await fetch('https://cep.awesomeapi.com.br/json/'+String(x.cep).padStart(8,'0'),{signal:AbortSignal.timeout(10000)});
   if([403,429].includes(res.status)){bloqueado=true;console.log('Pausa HTTP',res.status)}
   if([200,404].includes(res.status)){
    const data=await res.json();
    c={resposta:JSON.stringify(data)};
    db.run('insert into cepaberto_api values(?,CURRENT_TIMESTAMP,?,?)',x.cep,res.status,c.resposta);
   }
  }catch{console.log('Falha transitória',x.cep)}
 }
 x.api=c?JSON.parse(c.resposta):null;
 const via:any=db.query('select resposta from cepaberto_via where cep=?').get(x.cep);
 if(via)x.via=JSON.parse(via.resposta);
 x.criterio=validar(x);
 contagem[x.criterio]=(contagem[x.criterio]??0)+1;
}
const put=db.prepare('insert or replace into cepaberto values(?,?,?,?,?,?,?,?,?,?,?)');
const {arquivo}=await Bun.file(dir+'validacao.json').json();
const {origem,arquivos}=await Bun.file(dir+'coleta.json').json();
db.transaction(()=>{
 for(const [id,[nome,size,data]] of Object.entries(arquivos) as any)
  db.run('insert or ignore into arquivo values(?,?,?,?,?)','cepaberto-'+id,origem,arquivo[nome].sha256,size,data);
 for(const x of registros){
  const aceito=['receita','kaggle','awesomeapi','viacep'].includes(x.criterio);
  put.run(x.cep,x.ibge,x.localidade,x.rua,x.bairro||null,x.complemento||null,x.nome,x.linha,x.criterio,+aceito,versao);
 }
})();
console.log({chamadas,contagem});db.close();
