import {Database} from 'bun:sqlite';
const db=new Database('dados/cep.sqlite',{readonly:true});
const checks:Record<string,string>={
 referencias:"pragma foreign_key_check",
 integridade:"select 1 from pragma_integrity_check where integrity_check!='ok'",
 estrutura:"select 1 where not exists(select 1 from pragma_table_list where name='endereco' and wr=1 and strict=1)",
 uf:"select uf,count(*) from cep group by uf except select * from catalogo_uf",
 municipio:"select codigo_ibge,uf,municipio,count(*) from cep group by codigo_ibge except select codigo_ibge,uf,municipio,quantidade from catalogo_municipio",
 total:"select 1 where (select count(*) from cep)<>(select quantidade from catalogo_brasil) or (select count(*) from catalogo_uf)<>27 or (select sum(quantidade) from catalogo_municipio)<>(select count(*) from cep)",
 coordenadas:"select cep from cep where latitude not between -34 and 6 or longitude not between -74 and -28 limit 1",
 amostra:"select 1 where not exists(select 1 from cep where cep=1001000 and codigo_ibge=3550308 and logradouro='Praça da Sé' and bairro='Sé' and ddd=11)",
};
for(const [nome,sql] of Object.entries(checks))if(db.query(sql).get())throw Error(nome);
console.log('OK',Object.keys(checks).join(', '));db.close();
