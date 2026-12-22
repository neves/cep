export function chave(s:string){
 return s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
}
export function mesmaRua(a:string,b:string){
 return !!chave(a)&&chave(a)===chave(b);
}
export function confirmaAPI(x:any,r:any){
 return r?.cep===String(x.cep).padStart(8,'0')&&r.state===x.uf&&Number(r.city_ibge)===x.ibge
 &&chave(r.city??'')===chave(x.municipio)&&(mesmaRua(x.rua,r.address??'')||!!x.complemento&&mesmaRua(x.rua+' '+x.complemento,r.address??''));
}
export function validar(x:any){
 if(chave(x.localidade)!==chave(x.municipio))return 'municipio_divergente';
 if(!x.rua.trim()||/[\u0000-\u001f�]/.test(x.rua))return 'formato';
 if(x.receita&&mesmaRua(x.rua,x.receita))return 'receita';
 if(x.kaggle&&mesmaRua(x.rua,x.kaggle))return 'kaggle';
 const v=x.via;
 if(v&&confirmaAPI(x,{cep:v.cep?.replace('-',''),city_ibge:v.ibge,state:v.uf,city:v.localidade,address:v.logradouro}))return 'viacep';
 if(confirmaAPI(x,x.api))return 'awesomeapi';
 return x.api?.address?'divergente':'sem_confirmacao';
}
