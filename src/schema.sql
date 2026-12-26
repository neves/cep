CREATE TABLE cep(
 cep INTEGER PRIMARY KEY CHECK(cep BETWEEN 1000000 AND 99999999),
 uf TEXT NOT NULL CHECK(length(uf)=2),
 codigo_ibge INTEGER NOT NULL,
 municipio TEXT NOT NULL,
 localidade TEXT,
 bairro TEXT,
 tipo_logradouro TEXT,
 logradouro TEXT,
 complemento TEXT,
 categoria TEXT,
 latitude REAL,
 longitude REAL,
 ddd INTEGER,
 unidade TEXT,
 CHECK((latitude IS NULL)=(longitude IS NULL))
) STRICT, WITHOUT ROWID;
CREATE TABLE catalogo_municipio(codigo_ibge INTEGER PRIMARY KEY, uf TEXT NOT NULL, municipio TEXT NOT NULL, quantidade INTEGER NOT NULL, siafi INTEGER) WITHOUT ROWID;
CREATE INDEX municipio_por_nome ON catalogo_municipio(uf,municipio);
CREATE TABLE catalogo_uf(uf TEXT PRIMARY KEY, quantidade INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE catalogo_brasil(pais TEXT PRIMARY KEY, quantidade INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE metadados(chave TEXT PRIMARY KEY,valor TEXT NOT NULL) WITHOUT ROWID;
