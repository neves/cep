export function lembrar(lista,id){
 const i=lista.indexOf(id);
 if(i>=0)lista.splice(i,1);
 lista.unshift(id);
 if(lista.length>64)lista.pop();
}

export function decodificar(bytes,tamanho,rua){
 const decoder=new TextDecoder('utf-8',{fatal:true});
 if(rua){
  const nomes=JSON.parse(decoder.decode(bytes));
  if(!Array.isArray(nomes)||nomes.length!==tamanho||nomes.some(n=>typeof n!=='string'))throw Error('Logradouros inválidos');
  return nomes;
 }
 let p=0;
 function ler(){
  let v=0;
  for(let f=1;p<bytes.length&&f<=128**4;f*=128){
   const b=bytes[p++];v+=(b&127)*f;
   if(b<128)return v;
  }
  throw Error('Parte truncada');
 }
 const n=ler(),dict=[''],recentes=[],out=[];
 if(n>tamanho)throw Error('Dicionário inválido');
 for(let i=0;i<n;i++){
  const len=ler();
  dict.push(decoder.decode(bytes.subarray(p,p+len)));p+=len;
 }
 while(p<bytes.length){
  const count=ler(),x=ler(),id=x<64?recentes[x]:x-64;
  if(!count||count+out.length>tamanho||dict[id]===undefined)throw Error('Sequência inválida');
  lembrar(recentes,id);
  for(let j=0;j<count;j++)out.push(dict[id]);
 }
 if(out.length!==tamanho)throw Error('Parte incompleta');
 return out;
}
