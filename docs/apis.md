# APIs conhecidas pelo projeto CEP

Inventário de 22/12/2026. Reúne os serviços encontrados no código, nas pesquisas do projeto e no [catálogo CEP Brasil](https://sites.google.com/view/cepbr). A primeira seção registra consultas efetivamente realizadas. As demais distinguem serviços identificados, alternativas ainda sem validação e fontes auxiliares.

Nas rotas abaixo, substitua `{cep}` pelos oito dígitos, preservando zeros à esquerda. Por exemplo, o inteiro `1001000` corresponde a `01001000`.

## Consultas de CEP testadas

As três integrações usam GET e JSON. As consultas do projeto funcionaram sem credenciais.

| Serviço | Rota | Uso no projeto |
| --- | --- | --- |
| [AwesomeAPI](https://docs.awesomeapi.com.br/api-cep) | `https://cep.awesomeapi.com.br/json/{cep}` | Confere logradouro, bairro, UF e código IBGE. Pode incluir número e complemento em `address`. |
| [BrasilAPI v1](https://brasilapi.com.br/docs) | `https://brasilapi.com.br/api/cep/v1/{cep}` | Compara rua, município e UF. O campo `service` identifica o provedor utilizado. |
| [ViaCEP](https://viacep.com.br/) | `https://viacep.com.br/ws/{cep}/json/` | Revisa casos pontuais com rua, complemento, unidade, bairro, município e IBGE. A resposta pode indicar `erro` mesmo com HTTP 200. |

Na [amostra nacional de 100 lacunas](amostra-2026-12-22.md), a AwesomeAPI reconheceu 91 CEPs e a BrasilAPI reconheceu 70. Juntas reconheceram 92. O ViaCEP encontrou os oito restantes. Como o ViaCEP foi consultado seletivamente, a amostra não mede sua cobertura isolada.

**Dependência entre serviços.** A BrasilAPI indicou OpenCEP nas 70 respostas positivas da amostra nacional. Uma segunda consulta ao OpenCEP não constituiria confirmação independente desses resultados. A amostra suplementar também registrou o ViaCEP como provedor da BrasilAPI.

Código de referência em [amostragem](../src/amostra.ts), [revisão pontual](../src/amostra-revisar.ts), [consulta com cache](../src/consulta.ts) e [validação do CEP Aberto](../src/cepaberto-incorporar.ts).

## Outras APIs e versões de consulta

Os dados de acesso abaixo vêm do catálogo. A disponibilidade atual, os limites e a autorização para uso automatizado precisam ser confirmados antes de integrar cada serviço. Quando a rota não foi verificada, a tabela indica apenas o portal.

| Serviço | Rota ou portal | Situação |
| --- | --- | --- |
| [OpenCEP](https://opencep.com/) | `https://opencep.com/v1/{cep}` | Sem chave segundo o catálogo. O projeto usa o arquivo em lote e recebeu respostas indiretas pela BrasilAPI. |
| [BrasilAPI v2](https://brasilapi.com.br/docs) | `https://brasilapi.com.br/api/cep/v2/{cep}` | Versão candidata para avaliar coordenadas. A amostragem utilizou a v1. |
| [CEP Aberto v3](https://www.cepaberto.com/) | `https://www.cepaberto.com/api/v3/cep?cep={cep}` | Requer token. O projeto usou os [downloads autenticados](https://www.cepaberto.com/downloads/new), separados da API. |
| [Postmon](https://postmon.com.br/) | `https://api.postmon.com.br/v1/cep/{cep}` | Sem chave segundo o catálogo. Cobertura ainda não medida. |
| [SeuRastreio](https://seurastreio.com.br/) | `https://seurastreio.com.br/api/public/cep/{cep}` | Requer token Bearer segundo o catálogo. |
| [Invertexto](https://api.invertexto.com/) | `https://api.invertexto.com/v1/cep/{cep}` | Token Bearer. Plano gratuito de 3.000 requisições/mês em 22/12/2026. [Tarefa de cadastro e teste](tarefas/invertexto.md) e [relatório da amostra](invertexto-amostra.md). Na amostra nacional, 97 ruas compatíveis com o município e três respostas apenas municipais. Uso pontual em divergências. |
| [ApiCEP](https://apicep.com.br/) | Portal do serviço | Confirmar rota, autenticação e condições de uso. |
| [Cepify](https://cepify.com.br/) | Portal do serviço | Disponibilidade e acesso não verificados. |
| [República Virtual](https://republicavirtual.com.br/) | Serviço histórico | Sem validação atual. O acervo legado não participa da consolidação. |

## Serviços com restrições de acesso ou custo

O [catálogo](https://sites.google.com/view/cepbr) também menciona **Webmania CEP API 2.0**, **FindCEP** e a **API oficial dos Correios**. Nenhuma está integrada. Não presumir acesso gratuito e permanente. A [Busca CEP dos Correios](https://buscacepinter.correios.com.br/app/endereco/index.php) é uma interface para conferência manual e não comprova acesso à API oficial.

## APIs auxiliares e downloads

| Fonte | Interface usada | Finalidade |
| --- | --- | --- |
| [IBGE Localidades](https://servicodados.ibge.gov.br/api/v1/localidades/municipios) | GET `https://servicodados.ibge.gov.br/api/v1/localidades/municipios` | Normalizar municípios, UFs e códigos IBGE. Não informa vigência postal. |
| [Kaggle](https://www.kaggle.com/datasets/jurandifranca/cep-brasil-2026) | GET `https://www.kaggle.com/api/v1/datasets/download/jurandifranca/cep-brasil-2026` | Baixar o conjunto de dados para comparação local. |
| [Hugging Face Hub](https://huggingface.co/datasets/cnpjaberto/cnpj-dados-receita-brasil-2026-12) | Catálogo em `https://huggingface.co/api/datasets/{autor}/{dataset}` e arquivos em revisão fixa | Localizar dados do CNPJ. O [importador](../src/cnpj-download.ts) baixa os arquivos em sequência. |
| [GitHub REST](https://docs.github.com/rest) | `https://api.github.com/repos/{dono}/{repositorio}` | Pesquisa de arquivos, commits e releases. Os downloads de dados usam URLs específicas. |

O [CNES](https://cnes.datasus.gov.br/EstatisticasServlet?path=CEP_BRASIL.ZIP), os [releases do OpenCEP](https://github.com/SeuAliado/OpenCEP/releases), os CSVs e as listas municipais são fontes em lote. As URLs e versões estão no [registro de fontes](../src/fontes.ts), na [lista de PDFs](../referencias/listas.json) e no [manual de operação](operacao.md).

## Como avaliar uma nova API

1. Verificar gratuidade, limites, origem dos dados e permissão de armazenamento. Priorizar downloads autorizados para grandes volumes.
2. Reutilizar a mesma amostra de CEPs para comparar serviços. Consultar um por vez, respeitar os limites e interromper diante de bloqueio.
3. Registrar data, provedor efetivo, status HTTP e resposta. Manter credenciais fora do Git, das URLs registradas e dos relatórios.
4. Medir separadamente rua encontrada, somente município, divergência territorial, ausência e falha técnica. Não desativar um CEP por falha ou ausência isolada.
5. Contar quantas lacunas a fonte resolve além das integrações existentes. Atualizar este inventário com a data, a versão testada e o resultado.
