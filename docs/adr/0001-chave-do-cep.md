# Usar o CEP como chave inteira em SQLite

A tabela principal terá uma linha por CEP, com `cep INTEGER PRIMARY KEY` e `WITHOUT ROWID`, para que o próprio código identifique e organize os registros. A representação inteira perde zeros iniciais, portanto a apresentação e a consulta a serviços externos devem recompor os oito dígitos, como em `printf('%08d', cep)`.
