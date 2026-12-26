import { Database } from 'bun:sqlite';
import { mkdirSync, renameSync, rmSync, openSync, closeSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const divisorJson = 255989;
export const larguraJson = 2000;
type Linha = { cep: string; latitude: number | null; longitude: number | null } & Record<
  string,
  string | number | null
>;

export function paginaJson(linhas: Linha[]) {
  const registros = linhas.map(({ cep, ...campos }) => {
    if (!/^\d{8}$/.test(cep)) throw Error('CEP inválido');
    for (const campo of ['latitude', 'longitude'] as const) {
      const valor = campos[campo];
      if (valor !== null) campos[campo] = Number(valor.toFixed(4));
    }
    return '"' + cep + '":' + JSON.stringify(campos, (_, v) => (v === null ? undefined : v));
  });
  const json = '{' + registros.join(',') + '}';
  const gzip = Bun.gzipSync(Buffer.from(json), { level: 6 });
  const sobra = larguraJson - gzip.length;
  if (sobra < 0) throw Error('Página JSON excede 2000 bytes');
  // FCOMMENT (RFC 1952) ocupa a folga antes do DEFLATE, sem alterar o JSON nem o CRC.
  if (gzip[3] !== 0) throw Error('Cabeçalho gzip inesperado');
  const pagina = Buffer.alloc(larguraJson);
  pagina.set(gzip.subarray(0, 10));
  if (sobra) {
    pagina[3] = 16;
    pagina.fill(32, 10, 10 + sobra - 1);
  }
  pagina.set(gzip.subarray(10), 10 + sobra);
  return { pagina, usados: gzip.length };
}

export function gerarJson(base = 'dados/cep.sqlite', destino = '.tmp/demanda/range-json-v1.bin') {
  using db = new Database(base, { readonly: true });
  db.exec('PRAGMA cache_size=-8192; PRAGMA temp_store=FILE; BEGIN');
  const total = db.query('SELECT count(*) FROM endereco').values()[0][0];
  if (!total) throw Error('Base vazia');
  const consulta =
    db.query(`SELECT printf('%08d',c.cep) cep,c.municipio,c.uf,c.codigo_ibge codigoIbge,
 c.ddd,m.siafi,c.logradouro,c.bairro,c.complemento,c.localidade,c.unidade,
 c.tipo_logradouro tipoLogradouro,c.categoria,c.latitude,c.longitude
 FROM cep c JOIN catalogo_municipio m USING(codigo_ibge) ORDER BY c.cep % ${divisorJson},c.cep`);
  const lote = Buffer.alloc(larguraJson * 512),
    grupo: Linha[] = [];
  let p = 0,
    pos = 0,
    lidos = 0,
    maior = 0;
  mkdirSync(dirname(destino), { recursive: true });
  const tmp = destino + '.' + process.pid;
  const fd = openSync(tmp, 'wx');
  function gravar() {
    try {
      const { pagina, usados } = paginaJson(grupo);
      maior = Math.max(maior, usados);
      lote.set(pagina, pos);
      pos += larguraJson;
      if (pos === lote.length) {
        writeFileSync(fd, lote);
        pos = 0;
      }
    } catch (cause) {
      throw Error('Erro na página JSON ' + p, { cause });
    }
    grupo.length = 0;
    p++;
  }
  try {
    try {
      for (const linha of consulta.iterate() as Iterable<Linha>) {
        const indice = Number(linha.cep) % divisorJson;
        if (indice < p || grupo.at(-1)?.cep === linha.cep) throw Error('Ordem ou CEP inválido');
        while (p < indice) gravar();
        grupo.push(linha);
        lidos++;
      }
      if (lidos !== total) throw Error('Contagem de CEPs divergente');
      while (p < divisorJson) gravar();
      if (pos) writeFileSync(fd, lote.subarray(0, pos));
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, destino);
  } finally {
    rmSync(tmp, { force: true });
  }
  return { destino, total, maior, bytes: divisorJson * larguraJson };
}
