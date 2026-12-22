import {urls} from './fontes';
import {Database} from 'bun:sqlite';
import {mkdirSync} from 'node:fs';
mkdirSync('.tmp/cache',{recursive:true});
const anterior=await Bun.file('dados/cep.sqlite').exists()?new Database('dados/cep.sqlite',{readonly:true}):null;
const resposta=await fetch(urls.cnes,{signal:AbortSignal.timeout(600000)});
if(!resposta.ok)throw Error('CNES '+resposta.status);
const bytes=await resposta.bytes(),files=await new Bun.Archive(bytes).files();
const cep=await files.get('CEP.txt')!.bytes();
if(cep.length<30000000)throw Error('CNES incompleto');
const hash=new Bun.CryptoHasher('sha256').update(cep).digest('hex');
const db=new Database('dados/fontes.sqlite',{create:true});
db.run('create table if not exists monitor(fonte text primary key,hash text) without rowid');
const mudou=!anterior||!db.query("select 1 from monitor where fonte='cnes' and hash=?").get(hash);
console.log(JSON.stringify({mudou,hash}));
if(mudou||process.argv.includes('--mensal')){
 await Bun.write('.tmp/cache/cnes.zip',bytes);
 db.run("insert or replace into monitor values('cnes',?)",hash);
 if(process.env.GITHUB_OUTPUT)require('node:fs').appendFileSync(process.env.GITHUB_OUTPUT,'executar=sim\n');
}
db.close();anterior?.close();
