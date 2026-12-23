import {renameSync} from 'node:fs';
const root='.tmp/demanda/';
const cfg=await Bun.file(root+'config.json').text();
const html=await Bun.file('.tmp/cep.html').text();
if(!html.includes('versão '+JSON.parse(cfg).versao.slice(0,12)))throw Error('Versão incompatível');
async function gravar(path:string,data:string){
 await Bun.write(path+'.tmp',data);renameSync(path+'.tmp',path);
}
const js=await Bun.file('src/client-side/pacote.js').text()+'\n'+await Bun.file('src/client-side/cliente.js').text();
const inversa=await Bun.file('src/client-side/inversa.html').text();
const ui=await Bun.file('src/client-side/busca-endereco.js').text();
for(const rua of [false,true]){
 let page=html.replace('CONSULTA OFFLINE',rua?'BUSCA DE ENDEREÇOS':'BAIRROS SOB DEMANDA')
 .replace('/* PARTES */',()=>js)
 .replace('const carregar=null;',()=> 'const api=await pacotes(delta,cidade,abrir,'+cfg+');const carregar=api.direta('+rua+');');
 if(rua)page=page.replace('</main>',()=>inversa+'</main>').replace('campo.disabled=false;atualizar();',()=> 'campo.disabled=false;atualizar(); '+ui);
 await gravar(root+(rua?'index':'bairros')+'.html',page);
}
