export function ordemPostal(nome:string){
 const ponto=nome.indexOf(' (');
 const base=ponto<0?nome:nome.slice(0,ponto);
 const [principal,...prefixos]=base.split(',').map(s=>s.trim());
 return [...prefixos,principal].filter(Boolean).join(' ')+(ponto<0?'':nome.slice(ponto));
}
