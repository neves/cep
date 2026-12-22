import {Database} from 'bun:sqlite';
import Papa from 'papaparse';
import {norm} from './importar';
const db=new Database('dados/cep.sqlite',{readonly:true});
const get=db.prepare('select logradouro,categoria from cep where cep=?');
let map=new Map();
Papa.parse(await Bun.file('.tmp/cnpj/agregado.csv').text(),{header:true,skipEmptyLines:true,step:({data:x}:any)=>{
 const cep=+x.cep,r:any=get.get(cep);
 if(!r)return;
 const grupo=(x.n/x.total>=0.8?'80':'baixo')+'-'+Math.min(4,+x.votos)+'-'+Math.min(2,+x.numeros);
 const tot=map.get(grupo)??[0,0,0];
 if(r.logradouro){tot[0]++;if(norm(r.logradouro)===norm(x.tipo+x.rua))tot[1]++;}
 else if(!r.categoria)tot[2]++;
 map.set(grupo,tot);
}});
console.log([...map].filter(([k,v])=>v[2]>100).map(([k,v])=>[k,v[0],Math.round(1000*v[1]/v[0])/10,v[2]]));db.close()
