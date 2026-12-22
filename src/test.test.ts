import {test,expect} from 'bun:test';
import {decidir} from './regras';
import {Database} from 'bun:sqlite';
const a={uf:'SP',ibge:3550308,localidade:'São Paulo',logradouro:'Praça da Sé',bairro:'Sé',complemento:null,latitude:null,longitude:null,fonte:'w'};
const decide=(...rows:any[])=>decidir(rows,a.ibge,a.uf,a.localidade);
test('não mistura municípios, ruas ou coordenadas',()=>{
 const r=decide(a,{...a,fonte:'o',ibge:1,complemento:'lado par'},{...a,fonte:'g',logradouro:'Rua A',latitude:-23,longitude:-46});
 expect(r.divergencia).toBe(true);expect(r.complemento).toBeNull();expect(r.lat).toBeNull();
});
test('complemento exige rua compatível',()=>{
 expect(decide(a,{...a,fonte:'o',logradouro:'PRACA DA SE',complemento:'lado par'}).complemento).toBe('lado par');
 expect(decide(a,{...a,fonte:'o',logradouro:'Rua A',complemento:'lado par'}).complemento).toBeNull();
});
test('fonte fraca isolada não atribui endereço',()=>expect(decide({...a,fonte:'k'}).rua).toBeNull());
test('chave inteira única e oito dígitos',async()=>{
 const db=new Database(':memory:');db.exec(await Bun.file('src/schema.sql').text());
 const q="insert into cep(cep,uf,codigo_ibge,municipio) values(1001000,'SP',3550308,'São Paulo')";
 db.run(q);expect(()=>db.run(q)).toThrow();expect(()=>db.query('select rowid from cep')).toThrow();
 expect(db.query("select printf('%08d',cep) cep from cep").get()).toEqual({cep:'01001000'});
});
import {ordemPostal} from './nomes';
test('recompõe prefixos do índice postal e mantém loteamentos',()=>{
 expect(ordemPostal('João, São')).toBe('São João');
 expect(ordemPostal('Vitória, Nossa Senhora , da')).toBe('Nossa Senhora da Vitória');
 expect(ordemPostal('Catarina, Santa (Costa Atlântica II)')).toBe('Santa Catarina (Costa Atlântica II)');
});
import {validar,confirmaAPI,mesmaRua} from './cepaberto-regras';
const candidato={cep:1001000,uf:'SP',ibge:3550308,municipio:'São Paulo',localidade:'Sao Paulo',rua:'Praça da Sé'};
const resposta={cep:'01001000',state:'SP',city_ibge:'3550308',city:'São Paulo',address:'Praça da Sé'};
test('CEP Aberto exige município e outra confirmação',()=>{
 expect(validar(candidato)).toBe('sem_confirmacao');
 expect(validar({...candidato,receita:'PRACA DA SE'})).toBe('receita');
 expect(validar({...candidato,kaggle:'PRACA DA SE',localidade:'Santos'})).toBe('municipio_divergente');
 expect(mesmaRua('1ª Travessa do Sol','1A TRAVESSA DO SOL')).toBe(true);
 expect(mesmaRua('1ª Travessa do Sol','Travessa do Sol')).toBe(false);
});
test('consulta exige código IBGE, CEP, UF e rua',()=>{
 expect(confirmaAPI(candidato,resposta)).toBe(true);
 for(const erro of [{city_ibge:'1000000'},{state:'PR'},{cep:'01001001'},{address:'Rua da Sé'}]){
  expect(confirmaAPI(candidato,{...resposta,...erro})).toBe(false);
 }
});
test('complemento só confirma a rua quando o sufixo coincide',()=>{
 const x={...candidato,complemento:'1398 C'};
 expect(confirmaAPI(x,{...resposta,address:'Praça da Sé, 1398 C'})).toBe(true);
 expect(confirmaAPI(x,{...resposta,address:'Praça da Sé, 1398 D'})).toBe(false);
 expect(validar({...x,via:{cep:'01001-000',ibge:'3550308',uf:'SP',localidade:'São Paulo',logradouro:'Praça da Sé'}})).toBe('viacep');
});
