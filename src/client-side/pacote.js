export function linhasBloco([tipo,a,b]){
 if(tipo===0)return a;
 if(tipo===1)return b.map(([id,bairro,c])=>[id===null?null:a[id],bairro,c]);
 if(tipo===2)return a[0].map((_,i)=>[a[0][i],a[1][i],a[2][i]]);
 throw Error('Formato desconhecido');
}
export function linhasExtras(dados,bairro){
 let codigo=0;
 return dados.map(([d,s,c])=>[codigo+=d,s,bairro,c??null]);
}
