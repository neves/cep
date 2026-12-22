import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {mkdirSync,renameSync} from 'node:fs';
import {Database} from 'bun:sqlite';
const modo=process.argv[2];
if(!['salvar','restaurar'].includes(modo))throw Error('salvar | restaurar');
const segredo=process.env.CEP_CHAVE??'';
if(!/^[a-f0-9]{64}$/i.test(segredo))throw Error('Defina CEP_CHAVE com 32 bytes em hexadecimal');
const chave=Buffer.from(segredo,'hex');
mkdirSync('dados',{recursive:true});mkdirSync('dados/release',{recursive:true});
const arquivos=['cep','fontes','historico','operacoes'];
for(const id of arquivos){
 const path='dados/'+id+'.sqlite',destino='dados/release/'+id+'.bin';
 if(modo==='salvar'){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',chave,iv);
  cipher.setAAD(Buffer.from(id));
  const data=cipher.update(gzipSync(await Bun.file(path).bytes(),{level:3}));
  const fim=cipher.final();
  await Bun.write(destino,Buffer.concat([iv,cipher.getAuthTag(),data,fim]));
 }else{
  if(await Bun.file(path).exists())throw Error('Restauração exige diretório vazio');
  const b=await Bun.file(destino).bytes(),cipher=createDecipheriv('aes-256-gcm',chave,b.slice(0,12));
  cipher.setAAD(Buffer.from(id));cipher.setAuthTag(b.slice(12,28));
  const data=Buffer.concat([cipher.update(b.slice(28)),cipher.final()]);
  await Bun.write(path+'.part',gunzipSync(data));
  const db=new Database(path+'.part',{readonly:true});
  if(db.query('pragma quick_check').values()[0][0]!=='ok')throw Error(id);
  db.close();
 }
}
if(modo==='restaurar')for(const id of arquivos)renameSync('dados/'+id+'.sqlite.part','dados/'+id+'.sqlite');
