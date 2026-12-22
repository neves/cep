import {Database} from 'bun:sqlite';
export function complementares(){
 const db=new Database('dados/fontes.sqlite');
 const hash=new Bun.CryptoHasher('sha256');
 const mapa=new Map<number,any>();
 for(const [t,q] of [
  ['cepaberto',"select cep,ibge,logradouro,bairro,complemento,'cepaberto' fonte from cepaberto where aceito=1 order by cep"],
  ['receita',"select cep,ibge,logradouro,bairro,'cnpj' fonte from receita where aceito=1 order by cep"],
  ['lista_postal',"select cep,ibge,logradouro,bairro,complemento,'lista-'||ibge fonte from lista_postal order by cep"],
 ]){
  if(!db.query("select 1 from sqlite_master where type='table' and name=?").get(t))continue;
  for(const x of db.query(q).iterate() as any){
   hash.update(JSON.stringify(x));mapa.set(x.cep,x);
  }
 }
 db.close();return {mapa,hash:hash.digest('hex')};
}
