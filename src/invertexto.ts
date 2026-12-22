import {Database} from 'bun:sqlite';
import {chave, mesmaRua} from './cepaberto-regras';

type Fonte = {resultado:string, rua?:string|null};
type Caso = {
 cep:string, uf:string, municipio:string, codigo_ibge:number, grupo:string,
 awesome:Fonte, brasil:Fonte, via?:Fonte
};
type Resposta = {cep?:string, state?:string, city?:string, ibge?:string, street?:string, complement?:string};
type Consulta = {http:number|null, resposta:string|null};
const categorias = ['Rua compatível','Somente município','Divergência territorial','CEP não encontrado','Falha técnica','Não consultado'];

function classificar(x:Caso, consulta:Consulta|undefined){
 if(!consulta)return categorias[5];
 if(consulta.http===404)return categorias[3];
 if(consulta.http!==200)return categorias[4];
 const r:Resposta=JSON.parse(consulta.resposta??'{}');
 if(r.cep?.replace('-','')!==x.cep||!r.state||!r.city)return categorias[4];
 if(r.state!==x.uf||chave(r.city)!==chave(x.municipio)||r.ibge&&Number(r.ibge)!==x.codigo_ibge)return categorias[2];
 return r.street?.trim()?categorias[0]:categorias[1];
}

function comparar(outra:string, r:Resposta){
 // Algumas APIs anexam o número ou o complemento ao nome da rua.
 const rua=r.street??'';
 if(mesmaRua(outra,rua))return true;
 if(r.complement&&mesmaRua(outra,rua+' '+r.complement))return true;
 const semNumero=(s:string)=>s.replace(/,\s*(?:(?:n[º°o.]|número)\s*)?\d+[a-z]?\s*$/i,'');
 return mesmaRua(semNumero(outra),semNumero(rua));
}

const {versao,amostra}: {versao:string,amostra:Caso[]} = await Bun.file('dados/amostra.json').json();
const grupos=[['nacional',100],['extra',9]] as const;
const controle:Caso={
 cep:'01001000', uf:'SP', municipio:'São Paulo', codigo_ibge:3550308, grupo:'controle',
 awesome:{resultado:''}, brasil:{resultado:''}
};
if(!/^[a-f0-9]{64}$/.test(versao)||amostra.length!==109||
 grupos.some(([g,n])=>amostra.filter(x=>x.grupo===g).length!==n)||
 amostra.some(x=>!/^\d{8}$/.test(x.cep)||x.cep===controle.cep)||
 new Set(amostra.map(x=>x.cep)).size!==109)throw Error('Amostra inválida');

const relatorio=process.argv.includes('--relatorio');
const token=process.env.INVERTEXTO_TOKEN?.trim();
if(!relatorio&&!token)throw Error('Defina INVERTEXTO_TOKEN pelo canal seguro');

using db=new Database('dados/invertexto.sqlite');
db.run(`CREATE TABLE IF NOT EXISTS consulta (
 versao TEXT NOT NULL, cep TEXT NOT NULL, instante TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 http INTEGER, resposta TEXT, PRIMARY KEY (versao,cep)
) WITHOUT ROWID`);
const ler=(cep:string)=>db.query<Consulta,[string,string]>('SELECT http,resposta FROM consulta WHERE versao=? AND cep=?').get(versao,cep)??undefined;

async function consultar(cep:string){
 // Reserve antes de enviar para evitar repetir uma tentativa interrompida.
 const inicio=db.run('INSERT OR IGNORE INTO consulta(versao,cep) VALUES(?,?)',versao,cep);
 if(!inicio.changes)return ler(cep)?.http;
 let http=0;
 let resposta='{}';
 try{
  const r=await fetch('https://api.invertexto.com/v1/cep/'+cep,{
   headers:{Authorization:'Bearer '+token},redirect:'error', signal:AbortSignal.timeout(12000)
  });
  http=r.status;
  const corpo=(await r.text()).replaceAll(token!,'[omitido]');
  try{resposta=JSON.stringify(JSON.parse(corpo)).replaceAll(token!,'[omitido]');}
  catch{resposta=JSON.stringify({corpo});}
 }catch{
  // A tentativa conta mesmo se o provedor não devolver um status HTTP.
 }
 db.run('UPDATE consulta SET http=?, resposta=? WHERE versao=? AND cep=?',http,resposta,versao,cep);
 return http;
}

const passouControle=()=>{
 const c=ler(controle.cep);
 return classificar(controle,c)===categorias[0]&&
  mesmaRua(JSON.parse(c!.resposta!).street,'Praça da Sé');
};
if(!relatorio){
 if(!ler(controle.cep))await consultar(controle.cep);
 if(passouControle()){
  for(const x of amostra){
   if(ler(x.cep))continue;
   await Bun.sleep(1500);
   const http=await consultar(x.cep);
   if(http===401||http===403||http===429){
    console.log('Coleta interrompida por HTTP '+http);
    break;
   }
  }
 }else console.log('Controle não aprovado. Nenhum CEP da amostra foi enviado.');
}

const resultados=amostra.map(x=>{
 const consulta=ler(x.cep);
 return {...x,resultado:classificar(x,consulta),resposta:JSON.parse(consulta?.resposta??'{}') as Resposta};
});
const tentativas=[controle,...amostra].map(x=>ler(x.cep)).filter(x=>x!==undefined);
const nacionais=resultados.filter(x=>x.grupo==='nacional');
const extras=resultados.filter(x=>x.grupo==='extra');
const contar=(lista:typeof resultados,fn:(x:typeof resultados[number])=>boolean)=>lista.filter(fn).length;
const linha=(nome:string,fn:(x:typeof resultados[number])=>boolean)=>
 '| '+nome+' | '+contar(nacionais,fn)+' | '+contar(extras,fn)+' |';
const soVia=nacionais.filter(x=>x.via?.resultado==='rua'&&x.awesome.resultado==='ausente'&&x.brasil.resultado==='ausente');
const semRua=nacionais.filter(x=>x.via?.resultado==='municipio'&&x.awesome.resultado==='municipio'&&x.brasil.resultado==='municipio');
const conflito=nacionais.find(x=>x.cep==='58446970')!;
const ruasNovas=resultados.filter(x=>x.resultado===categorias[0]&&x.awesome.resultado!=='rua'&&x.brasil.resultado!=='rua'&&x.via?.resultado!=='rua');
const acordo=(x:typeof resultados[number],f?:Fonte)=>x.resultado===categorias[0]&&f?.resultado==='rua'&&!!f.rua&&comparar(f.rua,x.resposta);
const completos=resultados.every(x=>x.resultado!==categorias[4]&&x.resultado!==categorias[5]);
const lados=[acordo(conflito,conflito.awesome),acordo(conflito,conflito.brasil),acordo(conflito,conflito.via)];
const recomendacao=!completos?'Medição incompleta. A recomendação fica pendente.':
 ruasNovas.length?'Reservar para lacunas sem rua nas fontes já consultadas.':
 lados.some(Boolean)?'Reservar para checagens pontuais de divergências. A concordância na amostra não estabelece vigência.':
 'O ganho observado não justifica reservar a franquia para lacunas ou divergências.';
const resumo=(lista:typeof resultados)=>categorias.map(c=>[c,contar(lista,x=>x.resultado===c)] as const)
 .filter(([,n])=>n>0).map(([c,n])=>c.toLowerCase()+' ('+n+')').join(', ');

await Bun.write('docs/invertexto-amostra.md',`# Invertexto na amostra de CEPs sem endereço

Amostra de [22/12/2026](amostra-2026-12-22.md), versão \`${versao}\`. Controle 01001-000 ${passouControle()?'aprovado para Praça da Sé, São Paulo/SP':ler(controle.cep)?'sem confirmação':'pendente'}.

${tentativas.length} de 110 tentativas registradas localmente, incluindo o controle. ${tentativas.filter(x=>x.http).length} tiveram status HTTP. ${tentativas.filter(x=>!x.http).length} ficaram sem status HTTP. O débito efetivo na franquia depende do contador do provedor.

| Resultado | Nacional | Adicionais |
| --- | ---: | ---: |
${categorias.map(c=>linha(c,x=>x.resultado===c)).join('\n')}
| Total | 100 | 9 |

| Cobertura de ruas e concordância | Nacional | Adicionais |
| --- | ---: | ---: |
${linha('AwesomeAPI com rua',x=>x.awesome.resultado==='rua')}
${linha('BrasilAPI com rua',x=>x.brasil.resultado==='rua')}
${linha('Invertexto com rua e concordância com AwesomeAPI',x=>acordo(x,x.awesome))}
${linha('Invertexto com rua e concordância com BrasilAPI',x=>acordo(x,x.brasil))}
${linha('Invertexto com rua ausente nas fontes já consultadas',x=>ruasNovas.includes(x))}

- Oito casos com rua apenas no ViaCEP nas consultas anteriores. Resultados na Invertexto — ${resumo(soVia)}.
- Três casos anteriormente sem rua. Resultados na Invertexto — ${resumo(semRua)}.
- Para 58446-970, o resultado foi ${conflito.resultado.toLowerCase()}${conflito.resultado===categorias[0]?`. Coincidências de rua: ${['AwesomeAPI','BrasilAPI','ViaCEP'].filter((_,i)=>lados[i]).join(', ')||'nenhuma'}`:''}.

O ViaCEP foi consultado seletivamente em 12 casos. As concordâncias usam grafia normalizada, com número e complemento tratados separadamente quando identificáveis. Uma falha técnica ou um retorno negativo isolado não determina se o CEP está ativo.

## Recomendação

${recomendacao}
`);
console.log('Tentativas registradas: '+tentativas.length+'. Relatório: docs/invertexto-amostra.md');
