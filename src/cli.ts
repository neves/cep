import {intervalo} from './client-side/indice.js';
import {Database} from 'bun:sqlite';
import {verificar} from './consulta';
const [cmd='resumo',arg='']=process.argv.slice(2);
if(cmd==='verificar')await verificar(arg);
else {
 const db=new Database('dados/cep.sqlite',{readonly:true});
 if(!['cidade','cep','uf','prefixo'].includes(cmd))db.exec("attach 'dados/historico.sqlite' as h; attach 'dados/operacoes.sqlite' as op; attach 'dados/evidencias.sqlite' as e; attach 'dados/fontes.sqlite' as f;");
 const q=(sql:string,...params:any[])=>db.query(sql).all(...params);
 const a=arg.replace('-','');
 const consultas:Record<string,()=>any>={
  resumo:()=>({base:JSON.parse((q("select resumo from h.versao where id=(select valor from metadados where chave='versao')")[0] as any).resumo),ultima:q('select * from op.execucao order by id desc limit 1')[0]}),
  lacunas:()=>q("select uf,municipio,total,sem_endereco,conflitos from op.cobertura where versao=(select valor from metadados where chave='versao') and (?='' or uf=?) order by sem_endereco desc limit 10",arg,arg),
  uf:()=>q("select * from catalogo_uf order by uf"),
  cidade:()=>q("select * from catalogo_municipio where codigo_ibge=? or municipio like ? order by uf limit 30",+a||0,arg),
  prefixo:()=>q('select * from cep where cep>=? and cep<? order by cep limit 30',...intervalo(a)),
  cep:()=>q("select * from cep where cep=?",+a),
  explicar:()=>({base:consultas.cep(),decisao:q("select * from h.decisao where cep=?",+a),pendente:q("select * from h.pendente where cep=?",+a),cnes:q("select * from e.cnes where cep=?",+a),fontes:q("select distinct * from e.endereco where cep=? limit 12",+a),extras:['lista_postal','receita','cepaberto','cepaberto_api','cepaberto_via'].flatMap(t=>q("select 1 from f.sqlite_master where name=?",t).length?q("select * from f."+t+" where cep=?",+a):[]),online:q("select * from f.consulta where cep=?",+a),historico:q('select * from h.mudanca where cep=? limit 10',+a)}),
  pendencias:()=>q('select motivo,count(*) quantidade from h.pendente group by motivo'),
  fontes:()=>q('select fonte,coleta,bytes,sha256 from f.arquivo order by coleta desc limit 15'),
 };
 if(!Object.hasOwn(consultas,cmd))throw Error(Object.keys(consultas).join(' | '));
 console.log(JSON.stringify(consultas[cmd]()));db.close();
}
