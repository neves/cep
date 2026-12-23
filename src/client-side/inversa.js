const el=id=>document.getElementById(id);
const painel=el('inversa'),mun=el('municipio'),via=el('via'),aviso=el('aviso');
const opcoes=el('opcoes'),resultados=el('resultados');
const normal=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
async function dados(nome){
 const res=await fetch('./PASTA/'+nome+'.bin',{cache:'force-cache'});
 if(!res.ok)throw Error('Arquivo indisponível');
 return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).json();
}
let municipios=[],enderecos=[],revisao=0,carregando=false;
function opcao(destino,texto,selecionar){
 const b=document.createElement('button');
 b.textContent=texto;b.onclick=selecionar;destino.append(b);
}
painel.ontoggle=async()=>{
 if(!painel.open||municipios.length||carregando)return;
 carregando=true;
 aviso.textContent='Carregando municípios…';
 try{municipios=await dados('municipios');mun.oninput()}
 catch{aviso.textContent='Não foi possível carregar as cidades. Feche e reabra a busca.'}
 finally{carregando=false}
};
mun.oninput=()=>{
 revisao++;enderecos=[];via.value='';via.disabled=true;
 opcoes.replaceChildren();resultados.replaceChildren();
 const q=normal(mun.value);
 if(!municipios.length)return;
 if(q.length<2){aviso.textContent='Digite pelo menos duas letras da cidade.';return}
 const matches=municipios.filter(m=>normal(m[1]).startsWith(q));
 matches.sort((a,b)=>a[1].length-b[1].length);
 aviso.textContent=matches.length?'Selecione o município.':'Município não encontrado.';
 for(const [id,nome,n] of matches.slice(0,8)){
  opcao(opcoes,nome,async()=>{
   const atual=++revisao;
   opcoes.replaceChildren();mun.value=nome;
   if(!n){aviso.textContent='Sem logradouros cadastrados neste município.';return}
   aviso.textContent='Carregando logradouros…';
   try{
    const rows=await dados('m'+id);
    if(atual!==revisao)return;
    enderecos=rows.map(([cep,rua,bairro,trecho])=>({
     cep,texto:[rua,bairro,trecho,formato(cep)].filter(Boolean).join(' · '),
     chave:normal(rua+' '+(bairro||'')),rua:normal(rua)
    }));
    via.disabled=false;via.oninput();via.focus();
   }catch{if(atual===revisao)aviso.textContent='Falha ao carregar. Selecione a cidade novamente.'}
  });
 }
};
via.oninput=()=>{
 resultados.replaceChildren();
 const q=normal(via.value);
 if(q.length<2){aviso.textContent='Digite pelo menos dois caracteres do logradouro.';return}
 const termos=q.split(' '),exatos=[],outros=[];
 for(const r of enderecos){
  if(r.rua===q)exatos.push(r);
  else if(termos.every(t=>r.chave.includes(t)))outros.push(r);
 }
 const lista=exatos.concat(outros);
 aviso.textContent=lista.length?lista.length+' resultado(s). Confira o trecho antes de escolher.':'Nenhum endereço encontrado.';
 let i=0;
 function mais(){
  for(const r of lista.slice(i,i+8)){
   opcao(resultados,r.texto,()=>{
    campo.value=formato(r.cep);atualizar();painel.open=false;campo.focus();
   });
  }
  i+=8;
  if(i<lista.length)opcao(resultados,'Mostrar mais',e=>{e.currentTarget.remove();mais()});
 }
 mais();
};
