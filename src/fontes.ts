import {Database} from "bun:sqlite";
import {mkdirSync,renameSync} from "node:fs";
export const urls={
 cnes:"https://cnes.datasus.gov.br/EstatisticasServlet?path=CEP_BRASIL.ZIP",
 ibge:"https://servicodados.ibge.gov.br/api/v1/localidades/municipios",
 welyab:"https://codeload.github.com/welyab/cep/zip/62403bb03041e41a4c40f4b76ddc631794ef4f5f",
 open:"https://github.com/SeuAliado/OpenCEP/releases/download/2.0.1/v1.zip",
 geo:"https://github.com/polvoazul/CEPS-Brasil/releases/download/2026-02/ceps-20260227.csv.zip",
 kaggle:"https://www.kaggle.com/api/v1/datasets/download/jurandifranca/cep-brasil-2026",
};
export const arquivo=(id:string)=>'.tmp/cache/'+id+(id==='ibge'?'.json':'.zip');
export async function obter(){
 mkdirSync(".tmp/cache",{recursive:true});
 const db=new Database("dados/fontes.sqlite",{create:true});
 db.run("CREATE TABLE IF NOT EXISTS arquivo(fonte TEXT,url TEXT,sha256 TEXT,bytes INTEGER,coleta TEXT,PRIMARY KEY(fonte,sha256)) WITHOUT ROWID");
 const hashes:Record<string,string>={};
 for(const [id,url] of Object.entries(urls)){
  const path=arquivo(id);
  if(!await Bun.file(path).exists()||process.argv.includes('--atualizar')){
   const res=await fetch(url,{signal:AbortSignal.timeout(600000)});
   if(!res.ok) throw Error(id+' HTTP '+res.status);
   await Bun.write(path+'.part',res);
   const part=Bun.file(path+'.part');
   if(id==='ibge'? (await part.json()).length<5500 : (await part.slice(0,2).text())!=='PK')throw Error(id);
   renameSync(path+'.part',path);
  }
  const f=Bun.file(path),h=new Bun.CryptoHasher('sha256');
  for await(const chunk of f.stream()) h.update(chunk);
  hashes[id]=h.digest('hex');
  db.run('INSERT OR IGNORE INTO arquivo VALUES(?,?,?,?,?)',id,url,hashes[id],f.size,new Date(f.lastModified).toISOString());
 }
 db.close();
 return hashes;
}
