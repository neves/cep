import {chave} from './cepaberto-regras';
const {amostra}=await Bun.file('dados/amostra.json').json();
for(const g of ['nacional','extra']){
 const a=amostra.filter(x=>x.grupo===g);
 const contar=(fn:any)=>Object.fromEntries(Object.entries(Object.groupBy(a,fn)).map(([k,v])=>[k,v.length]));
 console.log(g,contar(x=>x.awesome.resultado+'/'+x.brasil.resultado),contar(x=>x.brasil.provedor),a.filter(x=>x.awesome.rua&&x.brasil.rua&&chave(x.awesome.rua)===chave(x.brasil.rua)).length);
}
console.log(amostra.filter(x=>x.awesome.resultado!=='rua'&&x.brasil.resultado!=='rua').slice(0,5).map(x=>[x.cep,x.municipio,x.awesome.resultado,x.brasil.resultado]));
console.log(amostra.slice(0,2));
