# Base nacional de CEPs

## Decisões confirmadas

- **Fonte de verdade.** A versão consolidada e validada de `dados/cep.sqlite` é a referência para consultas, estatísticas e pacotes de distribuição. O CNES e as demais fontes externas fornecem evidências para construir e atualizar essa base.
- Começar do zero, sem usar o acervo antigo. Uso interno, sem API REST ou publicação da base nesta etapa.
- Usar fontes gratuitas, inclusive as que exigem cadastro quando houver acesso autorizado. Respeitar os termos de cada fonte. Continuar com as demais se uma estiver indisponível.
- Cobrir todos os tipos de CEP. Incluir atributos adicionais confiáveis em colunas separadas e aceitar valores desconhecidos. Escolher os nomes após comparar os esquemas reais.
- Usar SQLite conforme a [decisão sobre a chave](adr/0001-chave-do-cep.md). Manter contagens rápidas de CEPs distintos para Brasil, UF e cidade, além de [histórico independente](adr/0002-historico.md).
- Resolver divergências automaticamente considerando a data dos dados e, quando necessário, consultar serviços gratuitos dentro dos limites permitidos.
- Automatizar aquisição, normalização, conciliação, validação e relatórios reproduzíveis. Usar mise e Bun, sem Python. Primeiro processamento totalmente local. Depois de validar a base final, migrar todas as rotinas para GitHub Actions. Manter o repositório público e usar Releases para arquivos imutáveis cuja publicação seja permitida.
- Antes de recorrer a IA, procurar uma consulta ou ferramenta determinística. Fornecer resumos curtos, diferenças e identificadores para detalhamento sob demanda. Preferir GPT-6-Luna para delegações viáveis.
- Acumular decisões pendentes em [pendencias.md](pendencias.md) e consultar o responsável em lote após concluir o trabalho independente.
- **Cidade.** Contar por município identificado pelo código IBGE, agrupando distritos e localidades postais no município correspondente. Contar o DF como Brasília e preservar as regiões administrativas separadamente. Explicitar pendências de identificação nos totais.
- **Conflitos.** Priorizar a data de referência do registro, depois a da base e por último a data verificável do arquivo original. Cruzar fontes independentes em casos duvidosos. Manter a versão vigente anterior diante de conflito inconclusivo e separar novos candidatos sem respaldo. Nunca desativar por mera ausência em uma fonte.
- **Publicação local.** Substituir automaticamente a base após validar integridade, cobertura e totais. Bloquear versões com regressões anormais, manter a última versão válida e registrar a causa. Guardar histórico incremental de decisões e mudanças, sem acumular cópias completas indefinidamente.
