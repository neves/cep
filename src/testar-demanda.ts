import {servir} from './servir';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
const dir=mkdtempSync(tmpdir()+'/cep-http-');
try{
 for(const rua of [false,true]){
  const html=await Bun.file('.tmp/demanda/'+(rua?'index':'bairros')+'.html').text();
  const teste=`
  const digitar=v=>{campo.value=v;campo.dispatchEvent(new Event('input'))};
  const verificar=(v)=>{if(!v)throw Error('teste')};
  digitar('010');
  verificar(lista.firstChild.textContent.endsWith('São Paulo · SP'));
  digitar('0100');
  await carregar('0100',()=>true);
  await new Promise(r=>setTimeout(r,25));
  verificar(lista.firstChild.textContent.includes('Sé · São Paulo · SP'));
  verificar(lista.firstChild.textContent.includes('Praça da Sé')===${rua});
  lista.firstChild.click();
  verificar(status.textContent.includes('Sé · São Paulo · SP'));
  digitar('200');
  await carregar('200',()=>true);
  digitar('01001');
  digitar('00');
  verificar(!lista.children.length);
  digitar('301');
  await carregar('301',()=>true);
  verificar(lista.firstChild.textContent.includes('Belo Horizonte'));
  document.body.dataset.resultado='ok';`;
  const inverso=`
  painel.open=true;
  await painel.ontoggle();
  mun.value='sao paulo sp';mun.oninput();
  await opcoes.firstChild.onclick();
  via.value='avenida paulista';via.oninput();
  verificar(resultados.children.length>1);
  via.value='praca da se';via.oninput();
  const item=Array.from(resultados.children).find(b=>b.textContent.includes('01001-000'));
  verificar(item);item.click();
  verificar(campo.value==='01001-000');
  `;
  const pedidos:string[]=[];
  const server=servir(0,path=>{
   if(path==='index.html')return new Response(html.replace('\n}\niniciar().catch',()=> '\n'+teste.replace('document.body.dataset', (rua?inverso:'')+'document.body.dataset')+'\n}\niniciar().catch'),{headers:{'Content-Type':'text/html; charset=utf-8'}});
   const nome=path.split('/')[1];pedidos.push(nome);
   if(nome==='b301.bin')return new Response(null,{status:503});
  });
  try{
   const proc=Bun.spawn(['chromium','--headless','--disable-gpu','--disable-background-networking','--user-data-dir='+dir+'/'+rua,'--virtual-time-budget=10000','--dump-dom',server.url.href],{stdout:'pipe',stderr:'ignore'});
   const dom=await new Response(proc.stdout).text();
   console.log({rua,pedidos});
   assert.equal(await proc.exited,0);
   assert.ok(dom.includes('<body data-resultado="ok">'),dom.match(/<p role="status">.*?<\/p>/)?.[0]);
   assert.equal(pedidos.filter(p=>p==='b0100.bin').length,1);
   assert.ok(!pedidos.includes('b010.bin')&&pedidos.includes('b200.bin')&&pedidos.includes('b301.bin'));
   assert.equal(pedidos.includes('r0100.bin'),rua);
  }finally{server.stop(true)}
 }
}finally{rmSync(dir,{recursive:true,force:true})}
