import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
const dir=mkdtempSync(tmpdir()+'/teste-cep-');
try{
 const bairro=process.argv.includes('--bairro');
 const html=await Bun.file(bairro?'.tmp/cep-bairro.html':'.tmp/cep.html').text();
 const teste=`
 const digitar=v=>{campo.value=v;campo.dispatchEvent(new Event('input'))};
 digitar('01001');
 if(lista.children.length!==6||lista.firstChild.textContent!=='01001-000 · ${bairro?'Sé · ':''}São Paulo · SP')throw Error('lista');
 lista.firstChild.click();
 if(campo.value!=='01001-000'||!status.textContent.includes('encontrado'))throw Error('seleção');
 digitar('01036-971');
 if(status.textContent!=='CEP encontrado em São Paulo · SP.')throw Error('sem bairro');
 digitar('10000000');
 if(!status.textContent.includes('ausente'))throw Error('ausente');
 digitar('99990971');
 if(!status.textContent.includes('encontrado'))throw Error('maior');
 digitar('00');
 if(lista.children.length)throw Error('vazio');
 document.body.dataset.resultado='ok';
 `;
 await Bun.write(dir+'/teste.html',html.replace('campo.disabled=false;atualizar();','campo.disabled=false;atualizar();'+teste));
 const proc=Bun.spawn(['chromium','--headless','--disable-gpu','--disable-background-networking','--user-data-dir='+dir+'/perfil','--virtual-time-budget=8000','--dump-dom','file://'+dir+'/teste.html'],{stdout:'pipe',stderr:'ignore'});
 const dom=await new Response(proc.stdout).text();
 if(await proc.exited||!dom.includes('<body data-resultado="ok">'))throw Error('Teste Chromium falhou '+dom.match(/<p role="status">.*?<\/p>/)?.[0]);
 console.log('Chromium OK');
}finally{rmSync(dir,{recursive:true,force:true})}
