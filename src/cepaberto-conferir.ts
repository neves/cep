import {Database} from 'bun:sqlite';
const db=new Database('dados/cep.sqlite',{readonly:true});
db.exec("attach 'dados/cep.sqlite.anterior' as ant;attach 'dados/historico.sqlite' as h;attach 'dados/fontes.sqlite' as f");
const resultado=db.query(`select count(*) total, sum(a.logradouro is not null and a.logradouro is not c.logradouro) alterados,
 sum(a.logradouro is null and c.logradouro is not null) acrescidos,sum(c.categoria is null and c.logradouro is null) faltantes,
 sum(a.codigo_ibge!=c.codigo_ibge or a.uf!=c.uf) remanejados
 from main.cep c join ant.cep a using(cep)`).get() as any;
const resumo=db.query(`select count(*) candidatos,sum(x.aceito) aprovados,
 sum(case when x.aceito=1 then c.logradouro is not x.logradouro or c.codigo_ibge<>x.ibge or d.fonte is not 'cepaberto' or p.cep is not null
 else c.logradouro is not null or p.cep is null end) inconsistencias
 from f.cepaberto x join main.cep c using(cep) join h.decisao d using(cep) left join h.pendente p using(cep)`).get() as any;
const mudancas=db.query("select count(*) from h.mudanca where versao=(select valor from main.metadados where chave='versao')").values()[0][0];
console.log({resultado,resumo,mudancas});
if(resultado.total!==1623192||resultado.alterados||resultado.remanejados||resultado.acrescidos!==resumo.aprovados||resumo.candidatos!==780||resumo.inconsistencias||mudancas!==resumo.aprovados)throw Error('Divergência na incorporação');
const criterios=db.query('select criterio,count(*) quantidade from f.cepaberto group by criterio').all();
const separados=db.query("select printf('%08d',x.cep) cep,x.criterio,x.localidade,c.municipio,x.logradouro,x.arquivo,x.linha from f.cepaberto x join main.cep c using(cep) where x.aceito=0").all();
await Bun.write("dados/cepaberto/2026-12-22/incorporacao.json",JSON.stringify({resultado,resumo,criterios,separados},null,2));db.close();
