# Base nacional de CEPs

O projeto consolida fontes postais e territoriais no SQLite. O [painel público](https://neves.github.io/cep/) apresenta estatísticas agregadas.

| Caminho | Conteúdo |
| --- | --- |
| `src/` | Construção, consulta, validação e geradores |
| `referencias/` | Lista de fontes municipais e confirmações postais pontuais utilizadas pelo build |
| `docs/` | Operação, escopo e relatórios agregados |
| `dados/` | Bancos e evidências locais, amostras, cópias de recuperação e credenciais em `dados/segredos/` |
| `.tmp/` | Downloads em cache, intermediários, demonstrações locais e HTML de publicação |
| `.github/` | Automação de atualização |

Git ignora `dados/` e `.tmp/`. Preserve `dados/` para manter o histórico, a base e as evidências. A reconstrução do cache pode exigir downloads e novas extrações. Experimentos anteriores estão em `.tmp/experimentos/` para consulta local.

```sh
mise exec -- bun install --frozen-lockfile
mise exec -- bun test
mise exec -- bun run cep resumo
```

Consulte o [manual de operação](docs/operacao.md) para reconstruir a base, gerar as demonstrações e publicar o HTML agregado.
