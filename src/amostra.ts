import {Database} from 'bun:sqlite';
import {chave} from './cepaberto-regras';
const d=new Database('dados/cep.sqlite',{readonly:true});
const versao=d.query("select valor from metadados where chave='versao'").values()[0][0];
const rows=d.query("select cep,uf,municipio,codigo_ibge from cep where logradouro is null and categoria is null order by cep").all() as any[];
d.close();
let seed=20261222;
function sorteio(){
 seed=(seed+0x6D2B79F5)|0;
 let t=Math.imul(seed^(seed>>>15),1|seed);
 t^=t+Math.imul(t^(t>>>7),61|t);
 return ((t^(t>>>14))>>>0)/4294967296;
}
const vistos=new Set(),amostra=[];
for(let i=0;i<rows.length&&(i<100||vistos.size<27);i++){
 const j=i+Math.floor(sorteio()*(rows.length-i));
 [rows[i],rows[j]]=[rows[j],rows[i]];
 const r=rows[i];
 if(i<100||!vistos.has(r.uf))amostra.push({...r,cep:String(r.cep).padStart(8,'0'),grupo:i<100?'nacional':'extra'});
 vistos.add(r.uf);
}
console.log(rows.length,amostra.length,vistos.size);
const db=new Database('dados/amostra.sqlite',{create:true});
db.run('create table if not exists consulta(versao text,cep text,servico text,instante text,http integer,resultado text,resposta text,primary key(versao,cep,servico)) without rowid');
const urls={awesome:'https://cep.awesomeapi.com.br/json/',brasil:'https://brasilapi.com.br/api/cep/v1/'};
const pausados=new Set();
const ler=db.prepare('select resultado,resposta from consulta where versao=? and cep=? and servico=?');
const saida=[];
for(const x of amostra){
 for(const [s,url] of Object.entries(urls)){
  let prev:any=ler.get(versao,x.cep,s);
  if(!prev&&!pausados.has(s)){
   let http=0,j:any={},status='falha';
   try{
    const r=await fetch(url+x.cep,{signal:AbortSignal.timeout(12000)});
    http=r.status;
    if([403,429].includes(http))pausados.add(s);
    j=await r.json();
    if(http===404&&/not_found|não encontrado|não encontrado em nenhum|not found|cep_not_found|não localizado/i.test(JSON.stringify(j)))status='ausente';
    if(r.ok&&j.cep?.replace('-','')===x.cep&&j.state&&j.city){
      const mesma=j.state===x.uf&&(j.city_ibge?+j.city_ibge===x.codigo_ibge:chave(j.city)===chave(x.municipio));
      status=!mesma?'divergente':(j.address??j.street)?.trim()?'rua':'municipio';
    }
   }catch{}
   db.run('insert into consulta values(?,?,?,CURRENT_TIMESTAMP,?,?,?)',versao,x.cep,s,http,status,JSON.stringify(j));
   prev=ler.get(versao,x.cep,s);
   await Bun.sleep(600);
  }
  const resp=JSON.parse(prev?.resposta??'{}');
  x[s]={resultado:prev?.resultado??'pausa',rua:resp.address??resp.street??null,municipio:resp.city,provedor:resp.service};
 }
 saida.push(x);
 if(saida.length%25===0)console.log(saida.length);
}
await Bun.write('dados/amostra.json',JSON.stringify({versao,populacao:rows.length,semente:20261222,amostra:saida},null,2));
db.close();
