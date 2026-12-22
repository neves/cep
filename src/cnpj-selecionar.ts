import {Database} from 'bun:sqlite';
import Papa from 'papaparse';
import {norm} from './importar';
import {origem} from './cnpj-download';
const db=new Database('dados/fontes.sqlite');
db.exec(`ATTACH 'dados/cep.sqlite' as base; ATTACH 'dados/evidencias.sqlite' as e;
 CREATE TABLE IF NOT EXISTS receita(cep INTEGER PRIMARY KEY,ibge INTEGER,logradouro TEXT,bairro TEXT,votos INTEGER,numeros INTEGER,n INTEGER,total INTEGER,aceito INTEGER,criterio TEXT) WITHOUT ROWID;
 BEGIN; DELETE FROM receita;`);
const csv=Bun.file('.tmp/cnpj/agregado.csv'),text=await csv.text();
db.run('insert or ignore into arquivo values(?,?,?,?,?)','cnpj-agregado',origem+'_manifest.json',new Bun.CryptoHasher('sha256').update(text).digest('hex'),csv.size,new Date(csv.lastModified).toISOString());
const get=db.prepare('select c.codigo_ibge,c.uf,c.logradouro,c.categoria,c.municipio from base.cep c where c.cep=?');
const put=db.prepare('insert into receita values(?,?,?,?,?,?,?,?,?,?)');
const tipos:Record<string,string>={RUA:'Rua',AVENIDA:'Avenida',TRAVESSA:'Travessa',ALAMEDA:'Alameda',RODOVIA:'Rodovia',ESTRADA:'Estrada',BECO:'Beco',PRACA:'Praça',VIELA:'Viela',QUADRA:'Quadra',VILA:'Vila',LARGO:'Largo',LADEIRA:'Ladeira',CAMINHO:'Caminho',PASSAGEM:'Passagem',SERVIDAO:'Servidão',VIA:'Via',CONJUNTO:'Conjunto',SETOR:'Setor'};
const titulo=(s:string)=>s.toLowerCase().split(/\s+/).map(w=>/^(d[aeo]s?|e|em|dos|das)$/.test(w)?w:/^([ivxl]+|[a-z]|[a-z]{2}-?\d+)$/.test(w)?w.toUpperCase():w[0]?.toUpperCase()+w.slice(1)).join(' ');
const stats=[0,0,0];
Papa.parse(text,{header:true,skipEmptyLines:true,step:({data:x}:any)=>{
 const r:any=get.get(+x.cep);
 if(!r||r.uf!==x.uf)return;
 const tipo=tipos[x.tipo],nome=x.rua?.trim()??'';
 const rua=[tipo??x.tipo,titulo(nome)].filter(Boolean).join(' ');
 const valido=tipo&&nome&&!/^(?:SEM (?:NOME|DENOMINACAO)|NAO INFORMADO|S\/N|SN|ZONA RURAL|RUA |AVENIDA |TRAVESSA |ESTRADA |RODOVIA |AV |R )/.test(nome)&&!/[?*#@]|\d{7}/.test(nome);
 const forte=+x.votos>=3&&+x.numeros>=2&&+x.n/+x.total>=0.8;
 const aceito=valido&&forte;
 if(r.logradouro&&aceito){stats[0]++;if(norm(rua)===norm(r.logradouro))stats[1]++;}
 if(!r.logradouro&&!r.categoria&&aceito)stats[2]++;
 const bairro=+x.apoio_bairro>+x.n/2&&x.bairro&&!/^(NAO INFORMADO|SEM BAIRRO|ZONA RURAL|S\/N|SN|CENTRO DA CIDADE)$|[?*#@]/.test(x.bairro)?titulo(x.bairro):null;
 put.run(+x.cep,r.codigo_ibge,rua,bairro,+x.votos,+x.numeros,+x.n,+x.total,aceito?1:0,!valido?'formato':forte?'consenso':'insuficiente');
}});
db.run('commit');db.close();console.log('Amostra, coincidências exatas, candidatos',stats);
