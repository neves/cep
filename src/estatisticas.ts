import {Database} from 'bun:sqlite';

using db = new Database('dados/cep.sqlite', {readonly: true});
const porUF = db.query<{
 uf: string, total: number, municipios: number, ruas: number, bairros: number,
 coordenadas: number, complementos: number, localidades: number, unidades: number, ddd: number
}, []>(`
 SELECT uf, count(*) AS total, count(DISTINCT codigo_ibge) AS municipios,
 count(logradouro) AS ruas, count(bairro) AS bairros, count(latitude) AS coordenadas,
 count(complemento) AS complementos, count(*) FILTER (WHERE categoria='localidade') AS localidades,
 count(unidade) AS unidades, count(ddd) AS ddd
 FROM cep GROUP BY uf ORDER BY total DESC, uf
`).all();
const categorias = db.query<{nome:string, total:number}, []>(`
 SELECT coalesce(categoria,'Sem classificação') AS nome, count(*) AS total
 FROM cep GROUP BY categoria ORDER BY total DESC, nome
`).all();
const municipios = db.query<{quantidade:number}, []>(
 'SELECT quantidade FROM catalogo_municipio WHERE quantidade > 0 ORDER BY quantidade'
).all();
const meio = Math.floor(municipios.length / 2);
const mediana = (municipios[meio].quantidade + municipios[Math.ceil(municipios.length / 2) - 1].quantidade) / 2;
const ddds = db.query<{total:number}, []>('SELECT count(DISTINCT ddd) AS total FROM catalogo_municipio').get()!.total;
const sqlite = db.query<{
 motor:string, paginas:number, bytesPagina:number, livres:number, tabelas:number, indices:number, visoes:number
}, []>(`
 SELECT sqlite_version() AS motor, (SELECT page_count FROM pragma_page_count) AS paginas,
 (SELECT page_size FROM pragma_page_size) AS bytesPagina,
 (SELECT freelist_count FROM pragma_freelist_count) AS livres,
 count(*) FILTER (WHERE type='table') AS tabelas,
 count(*) FILTER (WHERE type='index') AS indices,
 count(*) FILTER (WHERE type='view') AS visoes
 FROM sqlite_schema WHERE substr(name,1,7) <> 'sqlite_'
`).get()!;
const versao = db.query<{valor:string}, []>("SELECT valor FROM metadados WHERE chave='versao'").get()?.valor;
const soma = (campo: Exclude<keyof typeof porUF[number], 'uf'>) => porUF.reduce((a, b) => a + b[campo], 0);
const total = soma('total');
if (!versao || !/^[a-f0-9]{64}$/.test(versao) || porUF.length !== 27 ||
 categorias.reduce((a, b) => a + b.total, 0) !== total) throw Error('Totais da base inconsistentes');

const inteiro = new Intl.NumberFormat('pt-BR');
const percentual = new Intl.NumberFormat('pt-BR', {style:'percent', maximumFractionDigits:1});
const n = (v:number) => inteiro.format(v);
const decimal = new Intl.NumberFormat('pt-BR', {maximumFractionDigits:1});
const pct = (v:number) => percentual.format(v / total);
const esc = (v:string) => v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const barra = (valor:number, max:number) => `<span class="trilho" aria-hidden="true"><span style="width:${100 * valor / max}%"></span></span>`;
const cobertura = [
 ['DDD', soma('ddd')], ['Logradouro', soma('ruas')], ['Bairro', soma('bairros')],
 ['Coordenadas', soma('coordenadas')], ['Complemento', soma('complementos')]
] as const;
const cincoUFs = porUF.slice(0,5);
const curiosidades = [
 ['Nas cinco UFs com mais CEPs', pct(cincoUFs.reduce((a,x) => a+x.total,0)), cincoUFs.map(x=>x.uf).join(', ')],
 ['Mediana por município', decimal.format(mediana), 'CEPs por município com registros'],
 ['Códigos DDD distintos', n(ddds), 'Nos registros municipais'],
 ['CEPs sem logradouro', n(total-soma('ruas')), pct(total-soma('ruas'))+' da base, incluindo localidades']
];
const dadosSQLite = [
 ['Tamanho em disco', decimal.format(sqlite.paginas*sqlite.bytesPagina/2**20)+' MiB'],
 ['Páginas', n(sqlite.paginas)],
 ['Bytes por página', n(sqlite.bytesPagina)],
 ['Páginas livres', n(sqlite.livres)],
 ['Tabelas', n(sqlite.tabelas)],
 ['Índices explícitos', n(sqlite.indices)],
 ['Visões', n(sqlite.visoes)],
 ['Versão do leitor SQLite', sqlite.motor]
];

await Bun.write('.tmp/estatisticas.html', `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Estatísticas agregadas da base nacional de CEPs por unidade federativa, classificação e cobertura.">
<title>Panorama da base de CEPs</title>
<style>
:root{color-scheme:light;--papel:#f4f3eb;--tinta:#142b25;--suave:#496259;--linha:#ced8ce;--verde:#168161;--escuro:#123b30}
*{box-sizing:border-box}body{margin:0;background:var(--papel);color:var(--tinta);font:1rem/1.55 system-ui,sans-serif}
main{max-width:75rem;margin:auto;padding:clamp(1rem,4vw,3rem)}header{padding-bottom:1rem;border-bottom:1px solid var(--linha)}
h1,h2{font-family:Georgia,serif;line-height:1.15;letter-spacing:-.025em;margin:0}h1{font-size:clamp(1.4rem,2.8vw,2.05rem)}h2{font-size:clamp(1.45rem,2.8vw,2rem)}
.numeros{display:grid;grid-template-columns:repeat(auto-fit,minmax(10rem,1fr));gap:1rem;margin:1rem 0 2.5rem}
.numeros div,.painel{background:#fff;border:1px solid var(--linha);border-radius:1rem;padding:clamp(1rem,2.5vw,1.6rem)}
dt{color:var(--suave)}dd{margin:0;font-size:clamp(1.65rem,3vw,2.6rem);font-weight:700;letter-spacing:-.05em}
.grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,24rem),1fr));gap:1rem;margin-bottom:2.5rem}
.itens{list-style:none;padding:0;margin:1.25rem 0 0}.itens li{margin:.8rem 0}.rotulo{display:flex;justify-content:space-between;gap:.5rem}
.metricas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem;margin:1.25rem 0 0}.metricas div{border-top:1px solid var(--linha);padding-top:.65rem}.metricas dd{font-size:1.35rem}
small,.nota{color:var(--suave)}.trilho{display:block;height:.55rem;background:#e4ede5;margin-top:.25rem;border-radius:1rem;overflow:hidden}.trilho span{display:block;height:100%;background:var(--verde);border-radius:inherit}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{padding:.55rem .75rem;text-align:right;border-bottom:1px solid var(--linha)}
th:first-child,td:first-child{text-align:left}thead th{background:#e4ede5;white-space:nowrap}tbody tr:hover{background:#eff5ef}.tabela{overflow:auto;margin-top:1rem}
td .trilho{min-width:6rem}footer{margin-top:2.5rem;border-top:1px solid var(--linha);padding-top:1rem}code{overflow-wrap:anywhere}
@media(max-width:36rem){.numeros{grid-template-columns:repeat(2,minmax(0,1fr))}th,td{padding:.5rem}}
</style></head>
<body><main>
<header><h1>Estatísticas da base de CEPs</h1></header>
<dl class="numeros">
 ${[['CEPs na base',total],['Unidades federativas',porUF.length],['Municípios com CEP',soma('municipios')],['CEPs com logradouro',soma('ruas')]].map(([label,valor])=>`<div><dt>${label}</dt><dd>${n(Number(valor))}</dd></div>`).join('')}
</dl>
<div class="grade">
<section class="painel"><h2>Cobertura dos campos</h2><ul class="itens">
${cobertura.map(([label,valor])=>`<li><div class="rotulo"><span>${label}</span><strong>${pct(valor)}</strong></div>${barra(valor,total)}<small>${n(valor)} CEPs</small></li>`).join('')}
</ul></section>
<section class="painel"><h2>Classificação postal</h2><ul class="itens">
${categorias.map(({nome,total:valor})=>`<li><div class="rotulo"><span>${esc(nome.charAt(0).toUpperCase()+nome.slice(1))}</span><strong>${n(valor)}</strong></div>${barra(valor,total)}</li>`).join('')}
</ul></section></div>
<div class="grade">
<section class="painel"><h2>Distribuição em números</h2><dl class="metricas">
${curiosidades.map(([rotulo,valor,nota])=>`<div><dt>${rotulo}</dt><dd>${valor}</dd><small>${nota}</small></div>`).join('')}
</dl></section>
<section class="painel"><h2>Arquivo SQLite</h2><dl class="metricas">
${dadosSQLite.map(([rotulo,valor])=>`<div><dt>${rotulo}</dt><dd>${valor}</dd></div>`).join('')}
</dl><p class="nota">A tabela de endereços guarda os CEPs. A visão de consulta combina os endereços com o catálogo municipal.</p></section>
</div>
<section class="painel"><h2>Distribuição por UF</h2><p class="nota">Ordenada pelo total de CEPs. A última coluna mostra a proporção de registros com logradouro em cada UF.</p>
<div class="tabela" tabindex="0" role="region" aria-label="Tabela de estatísticas por UF"><table>
<thead><tr><th scope="col">UF</th><th scope="col">CEPs</th><th scope="col">Municípios</th><th scope="col">Com logradouro</th><th scope="col">Cobertura</th></tr></thead>
<tbody>${porUF.map(x=>`<tr><th scope="row">${esc(x.uf)}</th><td>${n(x.total)}${barra(x.total,porUF[0].total)}</td><td>${n(x.municipios)}</td><td>${n(x.ruas)}</td><td>${percentual.format(x.ruas/x.total)}</td></tr>`).join('')}</tbody>
</table></div></section>
<footer class="nota"><p>Os números descrevem os registros da base e a presença de campos preenchidos. As coordenadas são aproximadas e a classificação combina evidências postais e inferências.</p>
<p>Versão da base <code>${versao}</code></p></footer>
</main></body></html>`);
console.log('.tmp/estatisticas.html · '+n(total)+' CEPs agregados em '+porUF.length+' UFs');
