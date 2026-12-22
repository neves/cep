import {mkdirSync,renameSync} from 'node:fs';
export const origem='https://huggingface.co/datasets/cnpjaberto/cnpj-dados-receita-brasil-2026-12/resolve/55691cf3b937f2d73fb4d30419adf56de3f89ca7/';
export async function baixar(){
 mkdirSync('.tmp/cnpj',{recursive:true});
 const res=await fetch(origem+'_manifest.json');
 if(!res.ok)throw Error('manifesto '+res.status);
 const manifest=await res.json();
 const fila=manifest.files.filter((x:any)=>['municipios','estabelecimentos'].includes(x.table)).reverse();
 await Bun.write('.tmp/cnpj/manifest.json',JSON.stringify(manifest));
 async function worker(){
  while(fila.length){
   const {file,bytes}=fila.shift();
   const path='.tmp/cnpj/'+file.split('/')[1];
   if(Bun.file(path).size===bytes)continue;
   const r=await fetch(origem+file,{signal:AbortSignal.timeout(900000)});
   if(!r.ok)throw Error(file+' HTTP '+r.status);
   await Bun.write(path+'.part',r);
   if(Bun.file(path+'.part').size!==bytes)throw Error('tamanho '+file);
   renameSync(path+'.part',path);console.log(file,bytes);
  }
 }
 await worker();
}
if(import.meta.main)await baixar();
