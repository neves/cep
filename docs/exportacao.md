# Exportação da base consolidada

A fonte de verdade é a versão validada de `dados/cep.sqlite`. O exportador em TypeScript usa Bun para ler uma única transação em modo somente leitura. Nenhum formato depende de outro ou exige uma instalação do Rust.

Na raiz do projeto, execute os comandos abaixo em sequência.

```sh
mise exec -- bun src/validar.ts
mise exec -- bun run exportar
```

Para gerar apenas um subconjunto, use `mise exec -- bun run exportar rust` ou `mise exec -- bun run exportar csv json`. Os formatos omitidos permanecem na versão anterior. Cada execução prepara os arquivos em uma pasta temporária antes de substituir os destinos solicitados.

| Saída local | Conteúdo |
| --- | --- |
| `.tmp/exportacao/cep.csv` | Todas as colunas da view `cep` e `siafi` em UTF-8, com cabeçalho, vírgula e valores nulos como campos vazios |
| `.tmp/exportacao/cep.json` | Array de objetos com todas as colunas da view e `siafi`, incluindo nulos e coordenadas numéricas |
| `.tmp/exportacao/cep.bin` | Arquivo único no [formato do cep-rust](https://github.com/neves/cep-rust/blob/main/FORMATO.md) CEPB v5 com `siafi` e todos os campos da visão `cep`, exceto latitude e longitude |

CSV e JSON seguem a ordem crescente do CEP. Ambos representam o CEP com oito dígitos. Na importação do CSV, escolha o tipo texto para essa coluna. O comando anterior `mise exec -- bun src/exportar-csv.ts 11` continua gerando o CSV e sua cópia Zstd em `.tmp/`.

O pacote Rust usa índices little-endian, blocos Zstd independentes, dicionários ordenados pelos bytes UTF-8 e um bitmap hierárquico. Logradouros e bairros ausentes ou vazios recebem ID zero. Para os cinco campos adicionais, texto vazio e nulo são distintos. O formato requer DDD numérico por município. O cabeçalho CEPB v5 contém a data de modificação do SQLite em segundos Unix, a contagem, os limites das seções e o CRC32. Basta distribuir `cep.bin`.

O campo `siafi` vem de `catalogo_municipio` pelo código IBGE. É um inteiro, sem preenchimento à esquerda. Quando ausente, fica vazio no CSV e nulo no JSON. No binário é gravado uma vez por município.

A versão 5 exige o leitor correspondente. Os blocos de 8.192 logradouros ou bairros e 256 complementos separam os comprimentos dos prefixos dos sufixos terminados em NUL. A exportação rejeita NUL dentro desses textos. O leitor descomprime o bitmap Zstd uma única vez, sob demanda. O bitmap armazena os números dos CEPs. Cada faixa guarda os grupos de municípios e as mudanças de IDs em máscaras separadas, com três bytes por ID de logradouro e dois por ID de bairro. A exportação falha se um dicionário exceder essa largura. A seção de detalhes usa a posição do registro dentro da faixa de CEPs, começando em zero e sem reiniciar ao trocar de município. Guarda as exceções de `tipo_logradouro` e `categoria`, os textos presentes de `localidade` e `unidade` e os IDs de `complemento`. O dicionário global de complementos usa blocos de 256 nomes. As coordenadas ficam fora do binário.

Para atualizar o consumidor local com os repositórios lado a lado, execute na raiz de `cep-rust`:

```sh
mise exec -- ./update.sh ../cep/.tmp/exportacao/cep.bin
mise run test
```

A exportação é local. Ela não publica os dados nem modifica a base SQLite.
