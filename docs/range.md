# Consulta exata por HTTP Range

O arquivo nacional `range-v1.bin` contém 250.000 páginas independentes de 1.024 bytes. São 256.000.000 bytes (244,14 MiB). O cliente calcula o intervalo apenas com o CEP. Cada busca válida faz um GET, inclusive quando o CEP não existe. Para sugestões, pesquisa por endereço e navegação, continuam disponíveis os formatos anteriores.

## Como gerar e conferir

A partir da raiz deste projeto, com o repositório `cep-client` ao lado, execute em sequência.

```sh
mise exec -- bun run demanda --range
(cd ../cep-client && mise exec -- bun run build)
mise exec -- bun src/client-side/validar-range.ts
mise exec -- bun src/client-side/medir-range.ts
mise exec -- bun run servir
```

A geração usa `dados/cep.sqlite` e troca `.tmp/demanda/range-v1.bin` por renomeação após concluir todas as páginas. A validação usa o módulo minificado real e simula o transporte com os bytes do arquivo. O benchmark usa HTTP local. Ambos aceitam o diretório de build como primeiro argumento. O benchmark aceita também, em ordem, um diretório regional com `config.json` e os dez arquivos e, opcionalmente, o diretório do protótipo histórico com `client.min.js` e `geo.bin`. Use `-` para omitir a comparação regional.

```ts
import { criarClienteRange } from "cep-client/range";

const cliente = criarClienteRange({ url: "http://127.0.0.1:4173/range-v1.bin" });
const endereco = await cliente.buscarCep("01001-000");
```

Sirva os bytes originais sem recompressão HTTP nem redirecionamento. A resposta precisa de status 206 e `Content-Range: bytes INICIO-FIM/256000000`. Para outra origem, habilite CORS para a aplicação e exponha `Content-Range` via `Access-Control-Expose-Headers`. Use URLs imutáveis por publicação ou revalidação obrigatória em URL estável. O servidor de desenvolvimento recusa pedidos sem página válida. O cliente cancela o corpo se receber status 200.

## Contrato binário v1

Todos os inteiros são sem sinal e little-endian. A função `chave` em [range.ts](../src/client-side/range.ts) permuta os 32 bits de `CEP + 700000000`. A página é o resto da divisão por 250.000. O quociente cabe em 16 bits e distingue os CEPs da página sem falso positivo. O início do Range é o índice da página vezes 1.024 e o fim inclusivo fica 1.023 bytes depois.

| Offset na página | Bytes | Conteúdo |
| --- | ---: | --- |
| 0 | 2 | Comprimento usado, incluindo cabeçalho. Página vazia usa 23 |
| 2 | 1 | Quantidade de CEPs |
| 3 | 1 | Versão 1 |
| 4 | 1 | 0 para texto UTF-8 direto, 1 para gzip |
| 5 | 4 | Origem e passo das coordenadas |
| 9 | 14 | Reserva zerada para extensões compatíveis |
| 23 | variável | Registros, textos e preenchimento zero até 1.024 |

Cada registro tem quociente (2 bytes), IBGE (3), DDD (1, zero nulo e bit alto indica coordenadas), SIAFI (2, 65535 nulo e zero válido) e uma máscara (1). Os três bits altos da máscara indicam a categoria na ordem nulo, logradouro, localidade, rural, unidade. Os cinco baixos indicam o comprimento do tipo como prefixo do logradouro em unidades UTF-16. Zero indica ausência e 31 indica tipo explícito.

Se houver localização, seguem dois deslocamentos de 16 bits, latitude primeiro. A origem usa os mínimos de cada eixo arredondados para baixo em centésimos de grau. Os 12 bits baixos guardam a latitude em centésimos mais 3.400, os 13 seguintes a longitude mais 7.400 e os 7 altos o passo menos um. O passo é o menor inteiro positivo, em unidades de 0,00001°, que cobre os dois eixos com 65.535 intervalos. A escala varia porque o hash pode reunir pontos distantes. A decodificação soma à origem o deslocamento vezes o passo, sem tabela externa.

Após os registros vêm os textos na mesma ordem. Cada linha contém município, UF, logradouro, bairro, complemento, localidade, unidade e tipo explícito. Campos nulos ficam vazios e os delimitadores finais são omitidos. Os campos usam separador 0x1F e as linhas usam 0x00. O gerador rejeita entradas ambíguas. Apenas o texto é comprimido quando a página ultrapassaria 896 bytes contando quatro bytes para cada CEP, inclusive os ainda sem coordenadas. Uma ausência dispensa a leitura dos textos.

Novos CEPs mantêm os endereços das páginas existentes. Se uma página estourar, o gerador tenta outras ordenações para melhorar o gzip. Se nenhuma couber, falha antes de substituir o arquivo. A folga medida depende da distribuição futura. Mudanças incompatíveis exigem nova versão e URL.

## Resultados da comparação

Base com 1.623.192 CEPs, incluindo 464.100 pares de coordenadas. O validador conferiu os 15 campos de todos os CEPs contra o SQLite, com tolerância apenas nas coordenadas. O erro de quantização em relação ao ponto de origem foi estimado pela distância local em metros, com correção pelo cosseno da latitude. A mediana foi de 5,65 m, p95 de 18,90 m, p99 de 24,03 m e máximo de 39,04 m. Essas medidas não avaliam a precisão da fonte.

Foram três rodadas de 4.000 consultas por formato com Bun 1.5.0 em HTTP local, depois de 60 consultas de aquecimento por formato. Cada rodada usou a mesma amostra determinística, com 2.035 acertos e 1.965 ausências. Os clientes foram alternados e recriados antes da medição para evitar acertos de cache do cliente. O tempo inclui o GET e a decodificação. Cada coluna de latência mostra a mediana dos percentis das três rodadas. Os bytes por consulta contam apenas o corpo. A latência de uma CDN ou rede móvel dependerá da rede e do cache do servidor.

| Formato | Arquivos | Campos | Bytes por consulta | p50 | p95 | p99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Regional com gzip | 10, total de 120,84 MB | 7 | 1.321,89 em média | 1,111 ms | 1,841 ms | 2,412 ms |
| Protótipo com 5 bytes por ponto | 1 de 256 MB | 15 | 1.024 | 0,952 ms | 1,633 ms | 2,092 ms |
| Range v1 | 1 de 256 MB | 15 | 1.024 | 0,787 ms | 1,468 ms | 1,880 ms |

As 36.000 consultas medidas fizeram exatamente um pedido cada. Os dez binários regionais foram reproduzidos com o SQLite atual e conferidos byte a byte. O módulo independente ocupa 1.788 bytes minificado e 1.100 com gzip, contra 1.322 e 846 no protótipo. A entrada principal do cliente, que também oferece navegação e busca, permaneceu separada. O formato nacional usa mais armazenamento remoto que o regional em troca da largura fixa e dos campos adicionais.

Apenas 896 páginas precisaram de gzip. A maior usou 882 bytes. Mantidos os textos, o máximo com 100% dos CEPs localizados seria 899, incluindo os 14 bytes reservados. Em dez simulações com 16.231 novos CEPs por cenário, números a até 1.000 posições de um CEP existente, textos copiados desse CEP e espaço para todos os pontos, o maior uso observado foi de 942 bytes. A simulação mede ocupação, sem prever quais endereços serão criados.

## JSON gzip para terminal

Gere o arquivo independente de 511.978.000 bytes na raiz do projeto. A geração preserva o binário Range v1 e substitui o JSON por renomeação somente após concluir todas as páginas.

```sh
mise exec -- bun run demanda --range-json
mise exec -- bun src/client-side/validar-range-json.ts
mise exec -- bun run servir
```

Em outro terminal, consulte o arquivo com Bash. O CEP deve conter oito dígitos. O prefixo `10#` garante interpretação decimal mesmo com zeros à esquerda.

```bash
set -o pipefail
cep=01001000
url=http://127.0.0.1:4173/range-json-v1.bin
inicio=$((10#$cep % 255989 * 2000))
curl -fsS --max-filesize 2000 -H 'Accept-Encoding: identity' \
  -r "$inicio-$((inicio+1999))" "$url" |
  gzip -dc | jq --arg cep "$cep" '.[$cep]'
```

O resultado é um objeto de endereço ou `null`. Para ver a página inteira, remova a etapa do `jq`. Cada chave é o CEP completo e cada valor contém os campos do Range v1 em camelCase, omitindo nulos e arredondando coordenadas para quatro casas decimais. SIAFI zero é preservado. Páginas vazias contêm `{}`.

São 255.989 membros gzip independentes. Cada membro usa o comentário opcional do cabeçalho gzip para preencher os bytes restantes até 2.000. A hospedagem deve entregar o intervalo original sem aplicar outra compressão. Evite `curl --compressed`, pois o servidor pode recomprimir o arquivo inteiro e alterar as posições. O limite de tamanho do curl protege contra respostas completas em servidores que ignoram Range.

## Comparação com o experimento de 768 bytes

Use `mise exec -- bun src/client-side/medir-range.ts ../cep-client/dist --json` para medir v1 e JSON. Um argumento extra opcional aponta para o diretório do cliente experimental `client2.min.js` e requer `.tmp/demanda/range-v2.bin`. O protótipo é local e não faz parte do pacote publicado.

Três rodadas de 4.000 consultas por formato, com 2.035 acertos e 1.965 ausências por rodada. Cada busca fez um GET. A tabela apresenta a mediana dos percentis das rodadas em HTTP local. O JSON foi descompactado no Bun, sem o custo de iniciar processos de terminal.

| Formato | Bytes no arquivo | Bytes por GET | p50 | p95 |
| --- | ---: | ---: | ---: | ---: |
| Range v1 | 256.000.000 | 1.024 | 0,846 ms | 2,459 ms |
| Range v2 experimental | 254.629.632 | 768 | 0,750 ms | 1,489 ms |
| JSON gzip | 511.978.000 | 2.000 | 0,911 ms | 2,189 ms |

Houve variação entre rodadas, por exemplo o p50 do JSON variou de 0,866 a 2,125 ms. Os tempos locais não estimam a latência de produção. A redução de 25% do corpo da v2 é fixa.

A v2 usa CEP módulo 331.549, registros de oito bytes e quatro bytes opcionais de localização. Ela aproveita sete bits do quociente e um bit de SIAFI para a máscara do registro. A maior página usou 717 bytes na base atual e chegaria a 749 bytes com todos os pontos. Na simulação com todos os CEPs localizados e textos de CEPs próximos, o máximo chegou a 758 bytes em dez cenários de crescimento de 1%. Em três cenários por taxa, mesmo testando outras ordenações, os máximos foram 784, 783 e 862 bytes para 5%, 10% e 20%. Por isso o protótipo não substitui a v1.

Veja também a [comparação dos protótipos de 320, 384 e 512 MB](range-v2.md).
