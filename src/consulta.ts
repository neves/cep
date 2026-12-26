import {Database} from 'bun:sqlite';
import Papa from 'papaparse';
export const dddUrl='https://raw.githubusercontent.com/kelvins/municipios-brasileiros/503e2f70bbf1b4b7ec0b1f68b09086ccc38fe861/csv/municipios.csv';
export async function auxiliares(){
 const db=new Database('dados/fontes.sqlite',{create:true});
 db.run('CREATE TABLE IF NOT EXISTS consulta(cep INTEGER PRIMARY KEY,coleta TEXT,resposta TEXT) WITHOUT ROWID');
 const file=Bun.file(".tmp/cache/ddd.csv");
 if(!await file.exists()){
  const res=await fetch(dddUrl);
  if(!res.ok)throw Error('DDD HTTP '+res.status);
  await Bun.write(file,res);
 }
 const texto=await file.text();
 const siafi=new Map<number,number>();
 const ddd=new Map<number,number>();
 for(const r of Papa.parse(texto,{header:true,skipEmptyLines:true}).data as any[]){
  if(/^\d{1,4}$/.test(r.siafi_id))siafi.set(+r.codigo_ibge,+r.siafi_id);
  if(/^\d{2}$/.test(r.ddd)&&r.codigo_ibge.startsWith(r.codigo_uf))ddd.set(+r.codigo_ibge,+r.ddd);
 }
 if(ddd.size<5500)throw Error('DDD incompleto');
 const hash=new Bun.CryptoHasher('sha256').update(texto).digest('hex');
 db.run('insert or ignore into arquivo values(?,?,?,?,?)','ddd',dddUrl,hash,file.size,new Date(file.lastModified).toISOString());
 const consultas=new Map<number,any>();
 const linhas=db.query("select * from consulta order by cep").all() as any[];
 for(const linha of linhas)consultas.set(linha.cep,JSON.parse(linha.resposta));
 db.close();return {ddd,siafi,consultas,chave:JSON.stringify([hash,linhas])};
}
export async function verificar(cep:string){
 if(!/^\d{8}$/.test(cep))throw Error('Informe oito dígitos');
 const db=new Database('dados/fontes.sqlite');
 const anterior:any=db.query('select resposta from consulta where cep=? and coleta>datetime(\'now\',\'-30 days\')').get(+cep);
 if(anterior){console.log(anterior.resposta);db.close();return;}
 const res=await fetch('https://viacep.com.br/ws/'+cep+'/json/',{signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error('ViaCEP HTTP '+res.status);
 const x:any=await res.json();
 if(x.cep?.replace('-','')!==cep||!/^\d{7}$/.test(x.ibge))throw Error('Sem confirmação');
 db.run("insert or replace into consulta values(?,CURRENT_TIMESTAMP,?)",+cep,JSON.stringify(x));
 db.close();console.log(x);
}
