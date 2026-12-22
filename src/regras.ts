import {norm} from './importar';
export type Endereco={fonte:string,uf:string,ibge:number,localidade:string|null,logradouro:string|null,bairro:string|null,complemento:string|null,latitude:number|null,longitude:number|null};
const nomes=/^(Alameda|Avenida|Beco|Caminho|Campo|Condomínio|Conjunto|Distrito|Escada|Estrada|Fazenda|Jardim|Ladeira|Largo|Loteamento|Parque|Passagem|Praça|Praia|Quadra|Rodovia|Rua|Servidão|Setor|Sítio|Travessa|Trecho|Viela|Via|Viaduto|Vila)\s+(.+)$/iu;
const limpo=(s:string|null)=>norm(s??'');
const igual=(a:string|null,b:string|null)=>!!a&&!!b&&limpo(a)===limpo(b);
export function decidir(rows:Endereco[],ibge:number,uf:string,municipio:string){
 const compativeis=rows.filter(x=>x.ibge===ibge&&x.uf===uf);
 const w=compativeis.find(x=>x.fonte==='w'&&x.logradouro);
 const o=compativeis.find(x=>x.fonte==='o');
 const g=compativeis.find(x=>x.fonte==='g'&&x.logradouro);
 const k=compativeis.find(x=>x.fonte==='k'&&x.logradouro);
 // A data de publicação do Kaggle não representa a data de cada endereço.
 const dupla=g&&k&&igual(g.logradouro,k.logradouro);
 const conflito=!!(w&&o?.logradouro&&!igual(w.logradouro,o.logradouro));
 const escolhido=conflito&&[g,k].some(x=>igual(x?.logradouro??null,o!.logradouro))&&
   ![g,k].some(x=>igual(x?.logradouro??null,w!.logradouro))?o:
   w??o??(dupla?g:undefined);
 const rua=escolhido?.logradouro??null;
 const bairro=escolhido?.bairro??null;
 const mesmaRua=!!o&&igual(rua,o.logradouro);
 const geo=g&&igual(rua,g.logradouro)&&igual(bairro,g.bairro)&&g.latitude!=null&&g.longitude!=null&&
   g.latitude>=-34&&g.latitude<=6&&g.longitude>=-74&&g.longitude<=-28?g:null;
 const local=compativeis.find(x=>['w','o'].includes(x.fonte)&&x.localidade&&!igual(x.localidade,municipio))?.localidade??null;
 const categoria=rua?(/^área rural/i.test(rua)?'rural':'logradouro'):o&&!o.logradouro&&!o.bairro?'localidade':null;
 return {rua,bairro,local,tipo:rua?.match(nomes)?.[1]??null,categoria,
  complemento:mesmaRua?o!.complemento:null,lat:geo?.latitude??null,lon:geo?.longitude??null,
  fonte:escolhido?.fonte??null,conflito,divergencia:rows.some(x=>x.ibge&&x.ibge!==ibge)};
}
