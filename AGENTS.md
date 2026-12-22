# Manutenção da base de CEPs

Comece por `mise exec -- bun run cep resumo`. Para investigar uma exceção use `bun run cep explicar 01001000` ou `bun run cep lacunas PR`. Leia apenas o necessário. Evite enviar CSVs, dumps, segredos ou logs extensos ao modelo. Prefira consultas determinísticas e delegue análises econômicas a GPT-6-Luna quando disponível.

Use mise e Bun, sem Python. Ignore o acervo legado na raiz. Consulte [operação](docs/operacao.md) e [escopo](docs/escopo.md). Registre em [pendências](docs/pendencias.md) apenas decisões humanas e agrupe as perguntas ao fim do trabalho independente. Não publique bases em claro. Teste com `bun test`, `bun src/validar.ts` e, após alterar a rotina de cópia, `bun src/testar-release.ts`.

Nesta máquina, execute apenas uma tarefa por vez, inclusive downloads. Limite o DuckDB a uma thread e use memória limitada.
