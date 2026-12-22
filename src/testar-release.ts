import {mkdtempSync,mkdirSync,copyFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
const root=process.cwd(),cwd=mkdtempSync(tmpdir()+'/cep-');
const env={...process.env,CEP_CHAVE:randomBytes(32).toString('hex')};
const exec=async(dir:string,file:string,...args:string[])=>{
 const run=Bun.spawn([process.execPath,root+'/src/'+file,...args],{cwd:dir,env,stdout:'inherit',stderr:'inherit'});
 if(await run.exited)throw Error(file);
};
mkdirSync(cwd+'/dados/release',{recursive:true});
for(const id of ['cep','fontes','historico','operacoes'])copyFileSync('dados/'+id+'.sqlite',cwd+'/dados/'+id+'.sqlite');
await exec(cwd,'release.ts','salvar');
for(const id of ['cep','fontes','historico','operacoes'])rmSync(cwd+'/dados/'+id+'.sqlite');
await exec(cwd,'release.ts','restaurar');
for(const id of ['cep','fontes','historico','operacoes']){
 const hash=async(s:string)=>new Bun.CryptoHasher('sha256').update(await Bun.file(s+'/dados/'+id+'.sqlite').bytes()).digest('hex');
 if(await hash(cwd)!==await hash(root))throw Error(id);
}
console.log('Restauração idêntica');rmSync(cwd,{recursive:true});
