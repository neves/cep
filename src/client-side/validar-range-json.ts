import { Database } from 'bun:sqlite';
import assert from 'node:assert/strict';
import { openSync, readSync, closeSync } from 'node:fs';
import { divisorJson, larguraJson } from './range-json';

using db = new Database('dados/cep.sqlite', { readonly: true });
db.exec('PRAGMA cache_size=-8192; PRAGMA temp_store=FILE; BEGIN');
const path = '.tmp/demanda/range-json-v1.bin';
assert.equal(Bun.file(path).size, divisorJson * larguraJson);
const fd = openSync(path, 'r');
const buf = Buffer.alloc(larguraJson);
const rows = db
  .query(
    `SELECT printf('%08d',c.cep) cep,c.municipio,c.uf,c.codigo_ibge codigoIbge,c.ddd,
 c.logradouro,c.bairro,c.complemento,c.localidade,c.tipo_logradouro tipoLogradouro,c.categoria,
 c.unidade,m.siafi,c.latitude,c.longitude FROM cep c JOIN catalogo_municipio m USING(codigo_ibge)
 ORDER BY c.cep % ${divisorJson},c.cep`,
  )
  .iterate();
let row = rows.next(),
  total = 0;
try {
  for (let i = 0; i < divisorJson; i++) {
    assert.equal(readSync(fd, buf, 0, larguraJson, null), larguraJson);
    const page = JSON.parse(Buffer.from(Bun.gunzipSync(buf)).toString());
    while (!row.done && Number((row.value as { cep: string }).cep) % divisorJson === i) {
      const { cep, ...dados } = row.value as Record<string, string | number | null>;
      const got = page[String(cep)];
      assert(got, String(cep));
      for (const [key, v] of Object.entries(dados)) {
        if (v === null) assert(!(key in got));
        else if (key === 'latitude' || key === 'longitude')
          assert(typeof got[key] === 'number' && Math.abs(Number(v) - got[key]) <= 0.000050001);
        else assert.equal(got[key], v);
      }
      delete page[String(cep)];
      total++;
      row = rows.next();
    }
    assert.equal(Object.keys(page).length, 0);
  }
  assert(row.done);
  assert.equal(total, db.query('select count(*) from endereco').values()[0][0]);
  console.log({ total, paginas: divisorJson });
} finally {
  closeSync(fd);
}
