import {ordemPostal} from './nomes';
import {Database} from 'bun:sqlite';
import cfg from '../referencias/listas.json';
const tipos:Record<string,string>={psg:'Passagem','av marg':'Avenida Marginal','est vic':'Estrada Vicinal','est mun':'Estrada Municipal',av:'Avenida',r:'Rua',tv:'Travessa',al:'Alameda',bc:'Beco',
 'r proj':'Rua Projetada',est:'Estrada',vla:'Vila','tv da r':'Travessa da Rua','tv proj':'Travessa Projetada',
 rod:'Rodovia','tv da rua':'Travessa da Rua','pç':'Praça','v ac':'Via de Acesso','v colet':'Via Coletora','v local':'Via Local'};

const db=new Database('dados/fontes.sqlite');
db.exec(`attach 'dados/cep.sqlite' as base;
 CREATE TABLE IF NOT EXISTS lista_postal(cep INTEGER PRIMARY KEY,ibge INTEGER,logradouro TEXT,bairro TEXT,tipo TEXT,pagina INTEGER,original TEXT,edicao TEXT,complemento TEXT) WITHOUT ROWID;`);
if(!db.query("pragma table_info(lista_postal)").all().some((r:any)=>r.name==='complemento'))db.run('alter table lista_postal add column complemento text');
for(const id of Object.keys(cfg)){
 const f=Bun.file('.tmp/cache/'+(id==='2111201'?'ribamar':id)+'.pdf.json');
 if(!await f.exists())continue;
 const pages:string[][]=await f.json();
 const cidade:any=db.query('select municipio from base.catalogo_municipio where codigo_ibge=?').get(+id);
 if(!pages.flat().some(s=>s.startsWith('Lista de CEPs da Localidade '+cidade.municipio+' -')))throw Error('Município '+id);
 const data=pages.flat().find(s=>s.startsWith('Geração:'))?.slice(9,19)??(id==='4303905'?'30/04/2025':null);
 if(!data)throw Error('Sem data '+id);
 db.run('begin');db.run('delete from lista_postal where ibge=?',+id);
 const inserir=db.prepare("insert or ignore into lista_postal select cep,codigo_ibge,?,?,?,?,?,?,? from base.cep where cep=? and codigo_ibge=?");
 const bairros=new Map<string,string>();
 let lista=false;
 for(const [index,textos] of pages.entries()){
 for(const s of textos){
  if(s==='Bairros'){lista=true;continue}
  if(/^\d{5}-/.test(s))lista=false;
  if(lista){const [nome,abreviado]=s.split(' - ');if(abreviado)bairros.set(abreviado,nome);}
  const match=/^(\d{5})-(\d{3}) (.+)$/.exec(s);
  if(!match)continue;
  const [,a,b,linha]=match;
  const partes=linha.split(' - ');
  if(partes.length<3)continue;
  const bairro=partes.pop()!;
  const siglaOriginal=partes.pop()!;
  const ordem=siglaOriginal.match(/^\d+[ªº] /)?.[0].trim();
  const tipo=tipos[siglaOriginal.replace(/^\d+[ªº] /,'')];
  const nome=partes.shift()!;
  if(!tipo||!bairro||partes.some(x=>!/^(?:até \d|de \d|lado (?:par|ímpar))/.test(x)))continue;
  const rua=[ordem,tipo,ordemPostal(nome)].filter(Boolean).join(' ');
  inserir.run(rua,bairros.get(bairro)??bairro,tipo.split(' ')[0],index+1,s,data,partes.join(" - ")||null,+(a+b),+id);
 }

 }
 const n=db.query('select count(*) from lista_postal where ibge=?').values(+id)[0][0];
 if(Number(n)<300)throw Error('Poucas linhas: '+id+' '+n);
 db.run('commit');console.log(id,n,data);
}
db.close();
