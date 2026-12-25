# Operação da base de CEPs
Consulte o [inventário de APIs](apis.md) para identificar rotas, autenticação, cobertura observada e dependências entre provedores.

A construção parte das fontes gratuitas. O acervo de 2014 não é um insumo. Os bancos, as amostras e as credenciais ficam em `dados/`. Downloads, intermediários e HTML gerado ficam em `.tmp/`. Ambos os diretórios são ignorados pelo Git. Use a raiz do projeto.

## Fonte de verdade

Para consultar os CEPs e seus atributos vigentes, use a versão consolidada e validada de `dados/cep.sqlite`. Essa é a **fonte de verdade do projeto**. Para investigar a origem de um registro e as decisões de consolidação, use `mise exec -- bun run cep explicar 01001000`, substituindo o CEP pelo desejado.

Na primeira carga, o `CEP.txt` do CNES define a cobertura e a associação territorial iniciais. Nas atualizações, o projeto confronta as novas evidências com a versão vigente. A ausência de um CEP no CNES, por si só, não o desativa. Em caso de conflito inconclusivo, prevalece a versão anterior, conforme as [decisões de escopo](escopo.md#decisões-confirmadas).

## Primeira execução e atualizações

```sh
mise install bun
mise exec -- bun install --frozen-lockfile
mise exec -- bun test
mise exec -- bun run build
mise exec -- bun src/validar.ts
mise exec -- bun src/diagnostico.ts
```

O primeiro build baixa os arquivos. Os seguintes reutilizam o cache. Para consultar novamente as fontes execute `mise exec -- bun run build --atualizar`, seguido de validação e diagnóstico. Se mudar o conjunto de arquivos, a importação integral recria as evidências. O histórico registra as mudanças por CEP. A versão inclui hashes dos insumos e das regras. `--forcar` repete a consolidação. Uma falha interrompe a troca da base principal. Corrija a causa e repita o comando. A cópia imediatamente anterior fica em `dados/cep.sqlite.anterior`.

## Consultas curtas

```sh
mise exec -- bun run cep resumo
mise exec -- bun run cep cep 01001000
mise exec -- bun run cep explicar 01001010
mise exec -- bun run cep cidade Maringá
mise exec -- bun run cep cidade 4115200
mise exec -- bun run cep uf
mise exec -- bun run cep lacunas PR
mise exec -- bun run cep pendencias
mise exec -- bun run cep fontes
```

Para um conflito específico, `bun run cep verificar 01001010` consulta o ViaCEP, com reaproveitamento por 30 dias. Rode o build novamente para incorporar a confirmação. Não use em lote. A resposta precisa coincidir com o CEP, UF e município antes da incorporação.

## Banco de consulta

```sql
SELECT printf('%08d', cep) AS codigo, uf, municipio, logradouro, bairro, complemento
FROM cep WHERE cep = 1001000;
SELECT quantidade FROM catalogo_brasil;
SELECT quantidade FROM catalogo_uf WHERE uf = 'PR';
SELECT quantidade FROM catalogo_municipio WHERE codigo_ibge = 4115200;
```

O [esquema](../src/schema.sql) guarda o logradouro por extenso, incluindo o tipo quando presente. O tipo é extraído só para prefixos reconhecidos. Localidade preserva nomes postais diferentes do município. Categoria é uma inferência, sem garantia de classificação oficial de grandes usuários, unidades ou caixas postais. Não há faixa numérica estruturada. Complemento preserva indicações de lado ou trecho quando disponíveis. DDD é municipal. Coordenadas são aproximadas. Campos desconhecidos ficam nulos.

## Evidência e prioridade

| Fonte | Data ou edição inicial | Uso |
| --- | --- | --- |
| [CNES](https://cnes.datasus.gov.br/EstatisticasServlet?path=CEP_BRASIL.ZIP) | 22/12/2026, INFO.TXT | CEP.txt determina os códigos e a associação territorial inicial. CEPALTERADO.txt fica para auditoria |
| [IBGE](https://servicodados.ibge.gov.br/api/v1/localidades/municipios) | coleta em 22/12/2026 | Município, UF e sétimo dígito por correspondência |
| [welyab](https://github.com/welyab/cep/commit/62403bb03041e41a4c40f4b76ddc631794ef4f5f) | CSV publicado em 24/08/2026 | w, endereço preferencial, sem data de vigência individual |
| [OpenCEP](https://github.com/SeuAliado/OpenCEP/releases/tag/2.0.1) | 08/07/2024 | o, cobertura complementar, complemento se a rua coincide |
| [Kaggle](https://www.kaggle.com/datasets/jurandifranca/cep-brasil-2026) | arquivo de 06/04/2026 | k, consolidação de períodos distintos, apoio em divergências |
| [CEPS-Brasil](https://github.com/polvoazul/CEPS-Brasil/releases/tag/2026-02) | 27/02/2026 | g, coordenadas apenas com rua e bairro compatíveis e dentro dos limites numéricos |
| [Municípios brasileiros](https://github.com/kelvins/municipios-brasileiros) | commit de 10/12/2025 | DDD por código IBGE |
| [ViaCEP](https://viacep.com.br/) | data por consulta | via, confirmação pontual |

Datas de arquivos não garantem vigência postal. A prioridade inicial é explícita em [regras.ts](../src/regras.ts). Se OpenCEP e welyab divergem, uma corroboração exclusiva pode favorecer o OpenCEP. Sem ambos, exige-se concordância da rua entre g e k. Na atualização, um conflito de rua sem confirmação online mantém o endereço anterior no mesmo município. Registros ausentes do CNES são separados na primeira carga. Em cargas futuras, ausência isolada não elimina um registro anterior. Não se presume que os provedores sejam estatisticamente independentes.

A base de evidências contém o lote atual. O banco de fontes guarda hashes, URLs e consultas. O histórico registra versões, pendências e decisões atuais, além das diferenças de endereço desde a segunda carga. DDD é um enriquecimento municipal fora do comparativo de endereço. Operações guarda execuções e cobertura municipal por versão. Não há cópia de cada arquivo bruto histórico.

## GitHub Actions e Releases

O [workflow](../.github/workflows/cep.yml) fica inativo até a migração. Diariamente às 07h17 UTC compara o conteúdo de CEP.txt, ignorando mudanças exclusivas de embalagem. No dia 1 às 08h47 UTC reconstrói também as fontes complementares. Versões fixadas em URLs exigem revisão para adotar uma edição posterior. O runner restaura a última versão e reconstrói as evidências a partir das fontes em uma execução com alterações. Não há chamadas a modelos no workflow.

Antes da ativação, manter uma chave aleatória de 32 bytes em hexadecimal em cofre seguro e no segredo CEP_CHAVE. Usar essa mesma chave em ambiente local com `bun src/release.ts salvar`. O primeiro Release com prefixo `cep-` precisa conter os quatro arquivos .bin de dados/release. Só então habilitar CEP_ATIVO=sim nas variáveis do repositório. Sem esse estado inicial o fluxo para por segurança. Cada atualização cria uma nova tag. Os arquivos são comprimidos e cifrados individualmente com AES-256-GCM. Não publicar a chave. Perder a chave impede a recuperação. Para testar sem enviar nada, execute `bun src/testar-release.ts`.

A proteção da cópia não concede direitos de redistribuição. Não publicar CSVs de terceiros ou bancos em claro. O uso previsto é interno.

## Complementação de logradouros em dezembro de 2026

A edição inicial do CNES deixou 420.284 códigos sem rua e sem classificação. As fontes abaixo só preenchem essas lacunas. A lista postal municipal tem preferência sobre a inferência empresarial. As consultas pontuais confirmadas pelo ViaCEP continuam prioritárias.

- [Lista postal de São José de Ribamar](https://maramais.com.br/wp-content/uploads/2025/02/CEPs-Sao-Jose-de-Ribamar.pdf), gerada em 27/08/2024. A tabela lista_postal em fontes.sqlite guarda a página, o texto original, o município e o resultado normalizado. A expansão cobre apenas tipos reconhecidos.
- [CNPJ Aberto, dezembro de 2026](https://huggingface.co/datasets/cnpjaberto/cnpj-dados-receita-brasil-2026-12), cópia em Parquet dos dados abertos da Receita Federal, gerada em 19/12/2026. A tabela receita em fontes.sqlite guarda votos e critérios por CEP. O endereço é inferido do cadastro de empresas ativas. Há perda de acentos, abreviações e possível erro cadastral. A data do lote não é a data de verificação postal individual.

O filtro cruza CEP, UF e código municipal SIAFI. Exige a mesma grafia de tipo e rua em pelo menos 80% dos registros elegíveis, três raízes de CNPJ distintas e dois números positivos de imóvel. O bairro exige maioria absoluta entre os registros da rua. Não se usam nomes, telefones ou e-mails de empresas no resultado. A amostra sistemática usa o resto zero da divisão do CEP por 29. Das 22.169 ruas conhecidas que passaram pelo filtro inicial, 22.003 coincidiram após normalização. Essa medida de concordância não estima diretamente a precisão nos CEPs anteriormente ausentes.

### Reprodução sequencial

Parta de uma construção básica validada. Use um comando de cada vez, a partir da raiz, com Bun do mise.

```sh
mise exec -- bun src/listas-ler.ts
mise exec -- bun src/listas.ts
mise exec -- bun src/ibiuna.ts
mise exec -- bun src/cnpj-download.ts
mise exec -- bun src/cnpj-agregar.ts
mise exec -- bun src/cnpj-amostra.ts
mise exec -- bun src/cnpj-selecionar.ts
mise exec -- bun run build
mise exec -- bun src/validar.ts
mise exec -- bun src/diagnostico.ts
```

Os arquivos brutos e intermediários do CNPJ ficam em .tmp/cnpj, fora do Git e do Release. As tabelas de fontes.sqlite permitem reconstruir a consolidação sem baixar o CNPJ novamente. A coleta complementar não roda no workflow remoto. O comando `bun run cep explicar 65110011` inclui o registro de origem. O DuckDB usa uma thread, teto de 512 MB para seu gerenciador de memória e 16 partições processadas em série. A versão da dependência está fixada por compatibilidade com a CPU local.


### Outras listas municipais

[Fontes dos PDFs](../referencias/listas.json) e [planilha da Câmara de Ibiúna](https://sapl.ibiuna.sp.leg.br/media/sapl/public/documentoacessorio/2025/1060/planilha_logradouros_codificados_ibiuna-sp.pdf). O leitor valida o município do cabeçalho e cruza os códigos com a base nacional. As linhas de trechos preservam números e lados no complemento. O leitor da planilha de Ibiúna valida as posições das colunas. Em Campo Bom a data registrada é a da publicação e em Ibiúna consta apenas o ano. A tabela lista_postal guarda a página e o texto correspondente. Os dados preservados em fontes.sqlite têm precedência sobre a inferência do CNPJ quando a rua estava ausente na base de referência.

Guaxupé e São João Nepomuceno ficaram fora da carga, pois os links retornaram HTTP 404 ou conteúdo diferente de PDF. A ferramenta registra falhas individuais no terminal e continua em série. Antes de usar uma edição nova, revise município, datas e formato. Os anexos públicos são evidências históricas, sujeitos a alterações posteriores.

## Lote do CEP Aberto de 22/12/2026

Os [arquivos do CEP Aberto](https://www.cepaberto.com/downloads/new) são de autoria de Eduardo Mucelli Rezende Oliveira e distribuídos sob [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). A incorporação destina-se à base interna. Os ZIPs, a seleção inicial e os relatórios locais ficam em `dados/cepaberto/2026-12-22/`.

1. `bun src/cepaberto-extrair.ts` confere hashes e extrai o lote de 780 candidatos da versão anterior. A lista em candidatos.json mantém a versão de origem, o arquivo e o número de registro. A extração é específica dessa versão.
2. `bun src/cepaberto-incorporar.ts` cruza CNES, IBGE e os dados de endereço da Receita e do Kaggle. A coincidência do nome da rua é avaliada depois de normalizar acentos, caixa e pontuação. O município e a UF devem coincidir. Uma rua do cadastro empresarial funciona como confirmação da lista postal, mesmo quando sozinha não atingia o limiar de consenso empresarial.
3. O parâmetro opcional `--consultar` habilita a [AwesomeAPI](https://docs.awesomeapi.com.br/api-cep) para dúvidas, uma consulta por vez. Para os 13 casos restantes foram feitas verificações pontuais pelo [ViaCEP](https://viacep.com.br/). As tabelas cepaberto_api e cepaberto_via armazenam as respostas separadamente de consulta, evitando que a consulta sozinha substitua a decisão. As APIs precisam devolver CEP, UF, código IBGE, município e logradouro compatíveis. O número pode vir junto à rua quando coincide com o complemento. A confirmação de rua não certifica cada detalhe de bairro ou complemento.
4. A tabela cepaberto em fontes.sqlite registra aceitação, critério, arquivo, linha e endereço. O build utiliza apenas candidatos aprovados, no mesmo município, em lacunas sem categoria. As listas municipais e o consenso da Receita têm prioridade. Endereços de área rural recebem categoria rural.
5. Após `bun run build` e `bun src/validar.ts`, execute `bun src/cepaberto-conferir.ts` enquanto cep.sqlite.anterior ainda representa a base antes deste lote. O relatório incorporacao.json compara as duas versões e lista as divergências. Atualize a cobertura com `bun src/diagnostico.ts`.

Para revisar uma decisão, use `bun run cep explicar 35600970`. A presença de códigos postais válidos com municípios conflitantes requer revisão territorial separada.

## Validação por amostragem

Consulte [resultados, limitações e próximos passos da amostra de 22/12/2026](amostra-2026-12-22.md) antes de reclassificar CEPs sem endereço ou buscar novas fontes em lote.

## Consulta compacta e navegador

O esquema inicial é de trabalho. Ao terminar, a construção verifica a uniformidade de UF, município e DDD por código IBGE, transfere os campos municipais para catalogo_municipio e executa VACUUM. A tabela física endereco mantém a chave inteira e a visão cep preserva a leitura dos 14 campos. Em processos persistentes, use `const buscar = consulta(db)` de [compactar.ts](../src/compactar.ts) uma vez por conexão e chame `buscar(1001000)`. Reabra a conexão e recrie o cache ao trocar a base. A CLI pontual usa a visão. Para prefixos, `mise exec -- bun run cep prefixo 01001` retorna até 30 resultados em ordem numérica.

O build gera dois artefatos locais. Para regenerá-los sem coletar dados, use `mise exec -- bun run browser`. Abra `.tmp/cep.html` diretamente em navegador com DecompressionStream. As sugestões mostram até oito códigos com município e UF e aceitam clique, Tab ou setas e Enter. Ausência significa apenas que o código não consta na versão local. O arquivo e o índice são reversíveis e devem permanecer internos, fora do Git e do Release.

Para outro input, utilize [indice.js](../src/client-side/indice.js) como módulo. Leia `.tmp/cep.delta.gz` como arquivo gzip bruto, sem uma segunda descompressão HTTP automática. Os dados contêm diferenças positivas em ordem crescente, codificadas como inteiros de comprimento variável. Carregue uma vez por versão.

```js
import {indice} from './indice.js';
const resposta = await fetch('./cep.delta.gz');
if (!resposta.ok) throw Error('Índice indisponível');
const stream = resposta.body.pipeThrough(new DecompressionStream('gzip'));
const busca = indice(new Uint8Array(await new Response(stream).arrayBuffer()));
const existe = busca.existe(1001000);
const sugestoes = busca.sugerir('01001').map(k => String(k).padStart(8, '0'));
```

O índice usa listas de 16 bits até 62 sufixos e mapas de 125 bytes acima disso. A memória do índice exclui temporários de descompressão. Execute `mise exec -- bun src/client-side/testar-browser.ts` com Chromium instalado. A migração única de uma base antiga via `mise exec -- bun src/compactar.ts` preserva cep.sqlite.antes. O benchmark `mise exec -- bun run medir` exige essa cópia com os mesmos metadados. Ele confere todo o domínio e usa 5.000 CEPs existentes, com aquecimento e mediana de sete rodadas. O teste de varredura usa apenas o prefixo 01001 uma vez por rodada. Não inclui inicialização, leitura do HTML ou renderização.

### Experimento com bairros

Execute `mise exec -- bun run browser --bairro` para gerar `.tmp/cep-bairro.html` separadamente. A variante inclui o bairro quando preenchido, seguido de município e UF. O build padrão continua gerando `.tmp/cep.html` com município e UF. Regenere a variante após atualizar a base. As duas páginas usam faixas de CEPs ordenados e só consultam a localização de códigos existentes. O gerador confere cada localização contra o SQLite. O arquivo cep.delta.gz continua contendo apenas códigos. Teste cada página com `mise exec -- bun src/client-side/testar-browser.ts` e `mise exec -- bun src/client-side/testar-browser.ts --bairro`, respectivamente.

### Bairros e logradouros sob demanda

O build gera o binário e as páginas em `.tmp/demanda/`. Para regerá-los a partir da base normalizada use `mise exec -- bun run demanda`. Para comparar os cortes execute `mise exec -- bun src/client-side/demanda-v1.ts --medir` após gerar o HTML municipal. O benchmark mede bytes gzip sem custos de HTTP. A média ponderada dá o mesmo peso a cada CEP, inclusive aqueles em partes vazias. Cada parte gerada é decodificada e conferida contra os CEPs ordenados e os valores do SQLite.

Para usar a biblioteca npm `cep-client`, publique na CDN apenas o binário indicado pelo campo `arquivo` de `.tmp/demanda/config.json`. Configure a URL com o hash no frontend. Binários anteriores ao formato `CEP1` precisam ser regenerados. Preserve o tamanho e os bytes originais na CDN. Para acesso de outra origem, configure CORS para permitir a origem do frontend e o cabeçalho `Range`, expondo `Content-Range` nas respostas HTTP 206.

O cabeçalho tem 24 bytes. Começa com os quatro bytes ASCII `CEP1`, seguidos de cinco inteiros de 32 bits sem sinal em little-endian, nesta ordem — tamanho total em bytes, quantidade de CEPs e os três tamanhos comprimidos dos índices. Em seguida vêm três fluxos gzip independentes com os deltas nacionais, as faixas de municípios e a tabela de posições. O primeiro bloco de dados começa após o terceiro fluxo. As páginas de demonstração ainda incorporam os índices no HTML e usam `inicio` do config para pular esses bytes.

Execute `mise exec -- bun run servir` e abra http://127.0.0.1:4173/ para logradouros e busca inversa ou http://127.0.0.1:4173/bairros.html para a versão só com bairros. Encerre com Ctrl+C. As páginas exigem HTTP para os detalhes. A aplicação municipal offline continua em .tmp/cep.html. A publicação autorizada em GitHub Pages inclui apenas index.html, bairros.html e o arquivo cep-*.bin identificado em .tmp/demanda/config.json, sob busca/. Não inclua arquivos de trabalho ou versões antigas.

O build concatena blocos de 128 CEPs, catálogos e exceções em um único arquivo binário nacional com nome derivado do conteúdo. Os HTMLs contêm a tabela de posições. A busca direta exibe CEP e cidade imediatamente e espera 200 ms após a última tecla para buscar dados ausentes. O cache em memória é consultado sem atraso. O bairro aparece com três dígitos (quatro na capital paulista) e o logradouro e o complemento com quatro. As faixas de bytes usam HTTP Range e o cliente também aceita uma resposta completa 200. O servidor deve entregar bytes brutos sem aplicar Content-Encoding ao arquivo. O servidor local usa cache HTTP privado e versionado. A página retém até 128 entradas decodificadas e o último pacote integral. Falhas mantêm a indicação de município e UF. A aplicação publicada usa pacotes públicos, compactados e reversíveis. Se uma página antiga continuar aberta depois de uma publicação, recarregue-a para obter o índice atualizado.

Execute `mise exec -- bun src/client-side/testar-demanda.ts` para validar as duas variantes no Chromium.

### Busca por endereço

Na página principal, abra “Encontrar CEP pelo endereço”. Selecione cidade e UF e escolha um bairro ou a cidade inteira. O índice municipal aponta para até duas faixas do pacote ou uma cópia de bairro. A busca aceita termos sem acentos, bairro e trecho. O número do imóvel não é interpretado. A lista exibe até 12 sugestões no desktop e até oito em telas menores, conforme a altura disponível e informa o total quando houver mais resultados. Use as setas, Enter e Esc ou clique para preencher o CEP. A rota /ruas.html é um alias da página principal. O benchmark anterior permanece em src/client-side/demanda-v1.ts para os testes que leem o formato v1.

## Painel público de estatísticas

O comando local `mise exec -- bun run build` valida a base e atualiza o [painel no GitHub Pages](https://neves.github.io/cep/) pela branch `gh-pages`. A publicação usa a sessão autenticada do GitHub CLI e envia apenas o HTML agregado. Se o HTML for idêntico ao da branch, não há commit nem novo deploy.

Se a publicação falhar após o build, execute `mise exec -- bun run publicar-estatisticas` para validar a versão local e tentar o envio novamente. O workflow remoto de atualização da base não usa a sessão local do GitHub CLI.
