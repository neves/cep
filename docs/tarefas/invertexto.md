# Cadastrar uma conta gratuita na Invertexto e testar a consulta de CEP

**Status** · Concluída em 22/12/2026

**Objetivo** · Medir quantos logradouros a Invertexto encontra entre as lacunas da base e se ajuda a resolver divergências com outras fontes. O teste não altera a base principal.

## Cadastro e acesso

- [x] Conferir no [portal da Invertexto](https://api.invertexto.com/) se o plano gratuito ainda inclui consulta de CEP e confirmar a franquia disponível. Em 22/12/2026, o plano indicava 3.000 requisições mensais. Não contratar plano pago.
- [x] Criar a conta com o e-mail autorizado para o projeto, concluir a verificação e gerar o token. Solicitar credenciais pelo canal seguro. Não reutilizar a senha do CEP Aberto.
- [x] Disponibilizar o token localmente como `INVERTEXTO_TOKEN`. Usar o cabeçalho `Authorization: Bearer` conforme a [documentação](https://api.invertexto.com/api-consulta-cep). Omitir o segredo de URLs, logs, relatórios e arquivos versionados.

## Teste reproduzível

- [x] Usar mise e Bun. Fazer uma consulta de controle com `GET https://api.invertexto.com/v1/cep/01001000`. Verificar se o retorno corresponde à Praça da Sé, São Paulo/SP, e se preserva o zero inicial.
- [x] Reutilizar os CEPs de `dados/amostra.json` da [avaliação de 22/12/2026](../amostra-2026-12-22.md). Manter separados os 100 casos nacionais e os nove adicionais. Prever até 110 requisições incluindo o controle, sem repetições automáticas.
- [x] Consultar um CEP por vez, respeitar os limites do provedor e interromper em caso de falha de autenticação ou esgotamento de cota. Salvar em SQLite local a versão da amostra, CEP, data, status HTTP e resposta sem credenciais. Retomar pelos casos ainda não consultados.
- [x] Classificar cada resultado em rua compatível com o município, somente município, divergência territorial, CEP não encontrado ou falha técnica. Comparar as ruas após normalizar a grafia e separar complementos. Não interpretar falha técnica como CEP inativo.

## Critérios de conclusão

- [x] Registrar o consumo real da franquia e apresentar os resultados por grupo. As contagens devem fechar em 100 e nove, com eventuais casos não consultados explicitados.
- [x] Comparar a cobertura com AwesomeAPI e BrasilAPI na mesma amostra. Destacar os oito CEPs que apenas o ViaCEP localizou, os três sem rua e a divergência de `58446-970`. Não extrapolar as 12 consultas seletivas do ViaCEP para a amostra inteira.
- [x] Publicar no projeto um relatório agregado, sem credenciais nem respostas brutas, e atualizar o [catálogo de APIs](../apis.md). Recomendar se vale reservar a franquia para lacunas, divergências ou nenhuma das duas, com base no ganho observado.

## Execução local

Para retomar localmente, execute da raiz com o token salvo no arquivo privado:

```sh
INVERTEXTO_TOKEN="$(<dados/segredos/.invertexto-token)" mise exec -- bun src/invertexto.ts
```

O controle precisa ser aprovado antes da primeira consulta à amostra. Execute uma instância por vez. Repita o mesmo comando para continuar pelos CEPs ainda sem tentativa registrada, após resolver eventual problema de acesso ou aguardar a renovação da cota. Uma tentativa interrompida fica registrada como falha técnica. Se o próprio controle falhar, revise o registro local e, se necessário, arquive-o antes de autorizar uma nova consulta de controle.

O comando `mise exec -- bun src/invertexto.ts --relatorio` regenera o [relatório agregado](../invertexto-amostra.md) a partir de `dados/invertexto.sqlite`, sem chamadas à API. Confira no painel da conta quanto foi debitado da franquia antes de encerrar a avaliação.
