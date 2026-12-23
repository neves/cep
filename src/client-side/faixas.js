// Cada linha guarda o salto até o próximo início e um nome em JSON.
// Só consultar depois de confirmar a existência do CEP.
export function lerFaixas(texto){
 const linhas=texto.trimEnd().split('\n');
 const inicios=new Uint32Array(linhas.length);
 let cep=0;
 for(let i=0;i<linhas.length;i++){
  const linha=linhas[i],sep=linha.indexOf(' ');
  cep+=Number(linha.slice(0,sep));
  inicios[i]=cep;
  linhas[i]=JSON.parse(linha.slice(sep+1));
 }
 return k=>{
  let a=0,b=inicios.length;
  while(a+1<b){
   const m=(a+b)>>>1;
   if(inicios[m]<=k)a=m;else b=m;
  }
  return k<inicios[0]?'':linhas[a];
 };
}
