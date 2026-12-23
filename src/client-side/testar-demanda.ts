import {servir} from './servir';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
const dir=mkdtempSync(tmpdir()+'/cep-http-');
const root='.tmp/demanda/';
const {arquivo,total,inicio,bytes,meta}=await Bun.file(root+'config.json').json();
try{
 const bin=Bun.file(root+arquivo);
 const idx=Buffer.from(await bin.slice(0,inicio).arrayBuffer());
 assert.equal(idx.toString('ascii',0,4),'CEP1');
 assert.equal(idx.readUInt32LE(4),bin.size);
 assert.equal(bin.size,bytes);
 assert.equal(idx.readUInt32LE(8),total);
 const fimDelta=24+idx.readUInt32LE(12),fimCidades=fimDelta+idx.readUInt32LE(16);
 assert.equal(fimCidades+idx.readUInt32LE(20),inicio);
 assert.ok(idx.subarray(24,fimDelta).equals(await Bun.file('.tmp/cep.delta.gz').bytes()));
 assert.ok(Bun.gunzipSync(idx.subarray(fimDelta,fimCidades)).length>0);
 assert.equal(idx.toString('base64',fimCidades),meta);
 for(const [rua,largura] of [[false,390],[true,390],[true,1280]] as const){
  const html=await Bun.file(root+(rua?'index':'bairros')+'.html').text();
  const teste=`
   const verificar=(ok,msg)=>{if(!ok)throw Error(msg)};
   const esperar=ms=>new Promise(resolve=>setTimeout(resolve,ms));
   const digitar=async(v,tempo=450)=>{
    campo.value=v;campo.dispatchEvent(new Event('input'));
    await esperar(tempo);
   };
   const pedidosHTTP=[];
   const real=window.fetch;
   window.fetch=(u,opts)=>{pedidosHTTP.push([performance.now(),opts.headers.Range]);return real(u,opts)};
   await digitar('870',80);
   verificar(lista.textContent.includes('Maringá')&&!pedidosHTTP.length,'local imediato');
   const inicio=performance.now();
   await digitar('8704');
   verificar(pedidosHTTP.length===1&&pedidosHTTP[0][0]-inicio>=199,'debounce');
   await digitar('870',60);await digitar('',240);
   verificar(pedidosHTTP.length===1,'cancelamento');
   await digitar('8704',0);
   verificar(lista.textContent.includes('Vila Morangueira'),'cache imediato');
   await digitar('870');
   verificar(pedidosHTTP.length===2&&pedidosHTTP[0][1]!==pedidosHTTP[1][1],'faixas');
   await digitar('010');
   verificar(!lista.textContent.includes(' · Sé · '),'corte');
   await digitar('01001');
   verificar(lista.firstChild.textContent.includes(' · Sé · São Paulo · SP'),'bairro');
   verificar(lista.firstChild.textContent.includes('Praça da Sé')===${rua},'rua');
   await digitar('01001000');
   verificar(status.textContent.includes('Sé · São Paulo'),'cache');
   await digitar('301');
   verificar(lista.textContent.includes('Belo Horizonte'),'cidade local');
   await digitar('20040002',1000);
   verificar(status.textContent.includes('Centro · Rio de Janeiro'),'200');
  `;
  const inverso=`
   painel.open=true;
   mun.value='sao paulo sp';mun.oninput();await opcoes.firstChild.onclick();
   filtro.value='se';filtro.oninput();await bairros.firstChild.onclick();
   via.value='praca da se';via.oninput();
   verificar(resultados.children.length===2,'trechos');
   resultados.firstChild.focus();
   resultados.firstChild.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
   document.activeElement.click();
   verificar(campo.value==='01001-001','seleção');
   await el('todos').onclick();via.value='Silva';via.oninput();
   verificar(resultados.children.length>0&&resultados.children.length<=maxSugestoes()&&aviso.textContent.includes('Exibindo'),'refinar');
   const municipioSP=api.cidades.get('São Paulo · SP');
   const i=rotas.findIndex(r=>r[1].length&&r[1][0]>0);
   const subset=await api.buscar(municipioSP,rotas,i);
   verificar(subset.length>0&&subset.every(r=>r[2].trim()===rotas[i][0]),'faixa');
   mun.value='Maringá PR';mun.oninput();await opcoes.firstChild.onclick();await el('todos').onclick();
   via.value='Pioneiro';via.oninput();
   verificar((desktop.matches?resultados.childElementCount===12:resultados.childElementCount>0&&resultados.childElementCount<=8)&&resultados.firstChild.textContent.includes('Pioneiro'),'Maringá');
   for(const termo of ['Goes','Pioneiro Goes']){
    via.value=termo;via.oninput();
    verificar(resultados.textContent.includes('87047-380')&&resultados.textContent.includes('87047-745'),'Goes');
   }
  `;
  const passos=teste+(rua?inverso:'')+"document.body.dataset.resultado='ok';";
  const pagina=html.replace('\n}\niniciar().catch',()=> '\ntry{'+passos+'}catch(e){document.body.dataset.resultado=e.message}\n}\niniciar().catch');
  const pedidos:string[]=[];
  const server=servir(0,(path,req)=>{
   if(path==='index.html')return new Response(pagina,{headers:{'Content-Type':'text/html; charset=utf-8'}});
   if(!req.headers.has('range'))return;
   pedidos.push(req.headers.get("range")!);
   if(!rua&&pedidos.length===5)return new Response(Bun.file(root+path));
   if(pedidos.length===4)return new Response(null,{status:503});
  });
  try{
   const proc=Bun.spawn(["chromium",largura===1280?"--window-size=1280,800":"--window-size=390,844",'--headless','--disable-gpu','--disable-background-networking','--user-data-dir='+dir+'/'+rua,'--virtual-time-budget=30000','--dump-dom',server.url.href],{stdout:'pipe',stderr:'ignore'});
   const dom=await new Response(proc.stdout).text();
   assert.equal(await proc.exited,0);
   assert.equal(dom.match(/<body data-resultado="([^"]+)"/)?.[1],'ok');
   assert.equal(pedidos[0], 'bytes='+pedidos[0].slice(6));
   assert.notEqual(pedidos[1],pedidos[0]);
   const url=server.url.href+arquivo;
   const res=await fetch(url,{headers:{Range:'bytes=1-10'}});
   assert.equal(res.status,206);
   assert.equal((await res.arrayBuffer()).byteLength,10);
   assert.equal((await fetch(url,{headers:{Range:'bytes=99999999-'}})).status,416);
   console.log('Chromium OK',largura,rua?'endereços':'bairros');
  }finally{server.stop(true)}
 }
}finally{rmSync(dir,{recursive:true,force:true})}
