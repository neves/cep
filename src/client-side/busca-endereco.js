const el=id=>document.getElementById(id);
const painel=el('inversa'),mun=el('municipio'),via=el('via'),aviso=el('aviso');
const filtro=el('filtro'),filtros=el('filtros'),bairros=el('bairros');
const opcoes=el('opcoes'),resultados=el('resultados');
const normal=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const municipios=[...api.cidades.values()].map(m=>({...m,chave:normal(m.nome)}));
let atual,rotas=[],enderecos=[],rev=0;
function opcao(destino,texto,selecionar){
 const b=document.createElement('button');b.textContent=texto;b.onclick=selecionar;destino.append(b);
}
function limpar(){
 rev++;via.value='';via.disabled=true;enderecos=[];resultados.replaceChildren();
}
for(const [input,lista] of [[mun,opcoes],[filtro,bairros],[via,resultados],[campo,el('lista')]]){
 input.onkeydown=e=>{
  if(e.key==='Escape'){if(input===campo)geracao++;lista.replaceChildren()}
  if(e.key==='ArrowDown'||e.key==='Enter'){
   e.preventDefault();
   if(e.key==='Enter'&&lista.children.length===1)lista.firstChild.click();
   else lista.firstChild?.focus();
  }
 };
 lista.onkeydown=e=>{
  if(e.key==='Escape'){lista.replaceChildren();input.focus()}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();(e.key==='ArrowDown'?e.target.nextSibling:e.target.previousSibling||input)?.focus();
  }
 };
}
async function carregarVias(idx){
 limpar();bairros.replaceChildren();
 const versao=rev;
 filtro.value=idx===undefined?'':rotas[idx][0];
 aviso.textContent='Carregando logradouros…';
 try{
  const rows=await api.buscar(atual,rotas,idx);
  if(versao!==rev)return;
  enderecos=rows.filter(r=>r[1]?.trim()).map(([cep,rua,bairro,trecho])=>({
   cep,texto:[rua,bairro,trecho,formato(cep)].filter(Boolean).join(' · '),
   chave:normal([rua,bairro,trecho,formato(cep),String(cep).padStart(8,'0')].join(' ')),rua:normal(rua)
  }));
  if(!enderecos.length){aviso.textContent='Sem logradouros cadastrados.';return}
  via.disabled=false;via.oninput();via.focus();
 }catch{if(versao===rev)aviso.textContent='Falha ao carregar. Selecione novamente.'}
}
el('todos').onclick=()=>carregarVias();
mun.oninput=()=>{
 limpar();filtros.hidden=true;opcoes.replaceChildren();bairros.replaceChildren();filtro.value='';
 const q=normal(mun.value);
 if(q.length<2){aviso.textContent='Digite pelo menos duas letras da cidade.';return}
 const matches=municipios.filter(m=>m.chave.startsWith(q)).sort((a,b)=>a.nome.length-b.nome.length);
 aviso.textContent=matches.length?'Selecione o município.':'Município não encontrado.';
 for(const m of matches.slice(0,maxSugestoes()))opcao(opcoes,m.nome,async()=>{
  const versao=++rev;atual=m;opcoes.replaceChildren();mun.value=m.nome;
  aviso.textContent='Carregando bairros…';
  try{
   const dados=await api.rotas(m);
   if(versao!==rev)return;
   rotas=dados;filtros.hidden=false;
   if(!rotas.length)return carregarVias();
   filtro.focus();filtro.oninput();
  }catch{if(versao===rev)aviso.textContent='Falha ao carregar bairros. Selecione a cidade novamente.'}
 });
 limitarLista(opcoes);
};
filtro.oninput=()=>{
 limpar();bairros.replaceChildren();
 const q=normal(filtro.value);
 if(!q){aviso.textContent='Informe o bairro ou pesquise na cidade inteira.';return}
 const itens=rotas.map(([nome],i)=>({nome,i,s:normal(nome)})).filter(b=>b.s.includes(q)).sort((a,b)=>a.s.indexOf(q)-b.s.indexOf(q)||a.s.length-b.s.length);
 for(const b of itens.slice(0,maxSugestoes()))opcao(bairros,b.nome,()=>carregarVias(b.i));
 limitarLista(bairros);
 aviso.textContent=itens.length?'Selecione o bairro.':'Bairro não encontrado. Tente a cidade inteira.';
};
via.oninput=()=>{
 resultados.replaceChildren();
 const q=normal(via.value);
 if(q.length<2){aviso.textContent='Digite pelo menos dois caracteres.';return}
 const termos=q.split(' '),grupos=[[],[],[],[]];
 let total=0,exatos=0;
 for(const r of enderecos){
  if(!termos.every(t=>r.chave.includes(t)))continue;
  total++;
  // Priorizar o nome da via antes de correspondências no bairro ou trecho.
  const ordem=r.rua===q?0:(' '+r.rua).includes(' '+q)?1:termos.every(t=>r.rua.includes(t))?2:3;
  if(ordem===0)exatos++;
  if(grupos[ordem].length<maxSugestoes())grupos[ordem].push(r);
 }
 if(exatos)total=exatos;
 for(const r of exatos?grupos[0]:grupos.flat().slice(0,maxSugestoes()))opcao(resultados,r.texto,()=>{
  campo.value=formato(r.cep);atualizar();painel.open=false;campo.focus();
 });
 limitarLista(resultados);
 const visiveis=resultados.childElementCount;
 aviso.textContent=!total?'Nenhum endereço encontrado.':visiveis<total?
  'Exibindo '+visiveis+' de '+total.toLocaleString('pt-BR')+'. Digite mais uma palavra ou o bairro para refinar.':
  'Confira o trecho e selecione o CEP.';
};
