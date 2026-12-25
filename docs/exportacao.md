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
| `.tmp/exportacao/cep.csv` | Todas as colunas da view `cep` em UTF-8, com cabeçalho, vírgula e valores nulos como campos vazios |
| `.tmp/exportacao/cep.json` | Array de objetos com todas as colunas da view, incluindo nulos e coordenadas numéricas |
| `.tmp/exportacao/cep.bin` | Arquivo único no [formato do cep-rust](https://github.com/neves/cep-rust/blob/main/FORMATO.md) com CEP, logradouro, bairro, município, UF, código IBGE e DDD |

CSV e JSON seguem a ordem crescente do CEP. Ambos representam o CEP com oito dígitos. Na importação do CSV, escolha o tipo texto para essa coluna. O comando anterior `mise exec -- bun src/exportar-csv.ts 11` continua gerando o CSV e sua cópia Zstd em `.tmp/`.

O pacote Rust usa índices little-endian, blocos Zstd independentes, dicionários ordenados pelos bytes UTF-8 e um bitmap hierárquico. Nomes ausentes ou vazios recebem ID zero. O formato requer DDD numérico por município. O cabeçalho CEPB v1 contém a data de modificação do SQLite em segundos Unix, a contagem, os limites das seções e o CRC32. Basta distribuir `cep.bin`.

Para atualizar o consumidor local com os repositórios lado a lado, execute na raiz de `cep-rust`:

```sh
mise exec -- ./update.sh ../cep/.tmp/exportacao/cep.bin
mise run test
```

A exportação é local. Ela não publica os dados nem modifica a base SQLite.
