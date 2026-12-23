# Busca direta e inversa com dados compartilhados

Experimento local na versão 61a4a450df43. A aplicação permanece independente do benchmark. Use os artefatos da mesma versão gerados por `mise exec -- bun run demanda`. Execute em série.

```sh
mise exec -- bun src/client-side/medir-conjunto.ts --grandes
mise exec -- bun src/client-side/medir-conjunto.ts --finalistas
mise exec -- bun src/client-side/medir-conjunto.ts --pacote
```

O primeiro comando restringe a comparação aos 14 municípios com arquivo de pelo menos 100 kB. O segundo testa os finalistas nacionais e o terceiro testa o pacote com leituras por faixa. Os campos de distribuição são média, percentil 95 e máximo. A unidade de tamanho é byte. O campo d mede CEP exato, oito mede janelas de até oito registros a partir de cada CEP sem ultrapassar município ou prefixo de quatro dígitos. A inversa inclui o catálogo municipal de bairros, com peso igual por CEP com bairro e via. A amostra anterior usa 40 posições por município grande e repete cada custo três vezes, pois a consulta de texto é local. O benchmark mede dados gzip em memória. Não mede latência HTTP, cache, memória do navegador nem tempo de digitação.

| Estratégia nacional | Dados e índices em bytes | CEP médio | Bairro médio | Máximo de pedidos por bairro |
|---|---:|---:|---:|---:|
| Município e prefixo | 13649264 | 6616 | 10830 | 30 |
| Dicionário por prefixo municipal | 14923397 | 7097 | 11580 | 30 |
| 128 CEPs e escolha de formato | 15499323 | 1106 | 5459 | 35 |
| Até dois blocos ou cópia | 20460372 | 1106 | 4102 | 3 |
| Cópia se economiza mais de 500 bytes ou excede dois blocos | 32121662 | 1106 | 2680 | 3 |
| Pacote municipal e faixas contíguas | 17895296 | 1106 | 4395 | 3 |

## Configuração recomendada

Ordenar os CEPs de cada município e formar blocos de 128 posições, mantendo também posições sem via. O cliente pode derivar as posições do índice de CEP e das faixas municipais já locais. Os nomes com UF são únicos nesta versão. Reservar uma chave municipal estável para cada arquivo. No build, escolher entre linhas, dicionário e colunas pelo menor tamanho gzip. Concatenar os blocos já comprimidos sem outro Content-Encoding. Os comprimentos de 16 bits ficam em uma tabela inicial de 26.915 bytes compactados. O cliente precisa separar os membros gzip pelos comprimentos antes de descompactar. Se algum bloco ultrapassar 65.535 bytes, mudar o formato da tabela antes da publicação local.

O catálogo do bairro indica os intervalos de blocos contíguos. Até dois intervalos podem ser lidos do pacote por HTTP Range. Acima disso usar cópia compacta por bairro. Para mais de 5.000 bytes, também testar a cópia e preferi-la quando menor. Uma rota vazia designa essa cópia pelo número do bairro no catálogo. Filtrar pelo bairro após decodificar e ordenar pelo CEP. Sem bairro, ler o pacote municipal inteiro, inclusive os registros com bairro ausente. A escolha da via, o agrupamento de trechos e a limitação de sugestões são independentes deste formato.

A comparação de disco exclui a página, o índice nacional de CEPs e o catálogo geral de municípios comuns. A tabela nova de comprimentos está incluída no disco do pacote e é um custo inicial separado dos downloads por consulta. A linha de base atual soma os arquivos b, r e m municipais numéricos. A integração deve validar respostas HTTP 206 e tratar 200 como arquivo completo. As leituras do experimento foram feitas por fatias de memória, sem servidor. Manter todos os artefatos de dados fora do Git.
