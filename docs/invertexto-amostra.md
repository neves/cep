# Invertexto na amostra de CEPs sem endereço

Amostra de [22/12/2026](amostra-2026-12-22.md), versão `e6035be2263ba519c4fa3a8b79728b0ab0b7ffda379c80e02eb4f07100bb1c7d`. Controle 01001-000 aprovado para Praça da Sé, São Paulo/SP.

110 de 110 tentativas registradas localmente, incluindo o controle. 110 tiveram status HTTP. 0 ficaram sem status HTTP. O painel da Invertexto passou de 0 para 110 de 3.000 requisições mensais em 22/12/2026. As 110 foram atribuídas à consulta de CEP e ao token da avaliação.

| Resultado | Nacional | Adicionais |
| --- | ---: | ---: |
| Rua compatível | 97 | 9 |
| Somente município | 3 | 0 |
| Divergência territorial | 0 | 0 |
| CEP não encontrado | 0 | 0 |
| Falha técnica | 0 | 0 |
| Não consultado | 0 | 0 |
| Total | 100 | 9 |

| Cobertura de ruas e concordância | Nacional | Adicionais |
| --- | ---: | ---: |
| AwesomeAPI com rua | 88 | 8 |
| BrasilAPI com rua | 67 | 8 |
| Invertexto com rua e concordância com AwesomeAPI | 83 | 8 |
| Invertexto com rua e concordância com BrasilAPI | 65 | 8 |
| Invertexto com rua ausente nas fontes já consultadas | 0 | 0 |

- Oito casos com rua apenas no ViaCEP nas consultas anteriores. Resultados na Invertexto — rua compatível (8).
- Três casos anteriormente sem rua. Resultados na Invertexto — somente município (3).
- Para 58446-970, o resultado foi rua compatível. Coincidências de rua: BrasilAPI, ViaCEP.

O ViaCEP foi consultado seletivamente em 12 casos. As concordâncias usam grafia normalizada, com número e complemento tratados separadamente quando identificáveis. Uma falha técnica ou um retorno negativo isolado não determina se o CEP está ativo.

## Recomendação

Reservar para checagens pontuais de divergências. A concordância na amostra não estabelece vigência.

## Conferência nos Correios

Em 22/12/2026, o Busca CEP retornou uma entrada para `58446-970` em Campina Grande/PB. O campo logradouro/nome exibiu **Rua Principal, s/n** e **AGC Galante**, com bairro/distrito **Centro/Galante**. O resultado confirma Rua Principal para esse CEP. [Busca CEP dos Correios](https://buscacepinter.correios.com.br/app/endereco/index.php)

Em 22/12/2026, o Busca CEP retornou uma entrada para `95287-000`, com **São Gonçalo** no campo bairro/distrito e **São José dos Ausentes/RS** em localidade/UF. O campo logradouro/nome veio vazio. [Busca CEP dos Correios](https://buscacepinter.correios.com.br/app/endereco/index.php)

Em 22/12/2026, o Busca CEP retornou uma entrada para `69279-800`, com **Sucunduri** no campo bairro/distrito e **Apuí/AM** em localidade/UF. O campo logradouro/nome veio vazio. [Busca CEP dos Correios](https://buscacepinter.correios.com.br/app/endereco/index.php)

Em 22/12/2026, o Busca CEP retornou uma entrada para `84912-000`, com **Euzébio de Oliveira** no campo bairro/distrito e **Ibaiti/PR** em localidade/UF. O campo logradouro/nome veio vazio. [Busca CEP dos Correios](https://buscacepinter.correios.com.br/app/endereco/index.php)
