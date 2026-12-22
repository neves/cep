import {Database} from 'bun:sqlite';
import {chave} from './cepaberto-regras';
const f=Bun.file('dados/amostra.json'),l=await f.json();
const db=new Database('dados/amostra.sqlite');
for(const x of l.amostra){
 if(x.awesome.rua&&x.brasil.rua&&chave(x.awesome.rua)!==chave(x.brasil.rua))console.log(x.cep,x.awesome.rua,x.brasil.rua);
 if(x.via||!(x.awesome.resultado==='ausente'&&x.brasil.resultado==='ausente'||x.awesome.resultado==='municipio'||x.cep==='58446970'))continue;
 await Bun.sleep(1500);
 const r=await fetch('https://viacep.com.br/ws/'+x.cep+'/json/',{signal:AbortSignal.timeout(10000)});
 if(!r.ok)break;
 const j=await r.json();
 const status=String(j.erro)==='true'?'ausente':j.cep?.replace('-','')===x.cep&&+j.ibge===x.codigo_ibge&&j.uf===x.uf?(j.logradouro?.trim()?'rua':'municipio'):'divergente';
 db.run("insert or replace into consulta values(?,?,'via',CURRENT_TIMESTAMP,?,?,?)",l.versao,x.cep,r.status,status,JSON.stringify(j));
 x.via={resultado:status,rua:j.logradouro,municipio:j.localidade};
 console.log(x.cep,x.municipio,status,j.logradouro);
}
await Bun.write(f,JSON.stringify(l,null,2));db.close();
