// Teste de integração com o pacote construído no repositório vizinho.
import { Database } from 'bun:sqlite';
import assert from 'node:assert/strict';
import { largura, paginas, cabecalho } from './range';

const dist = Bun.argv[2] ?? '../cep-client/dist';
const { criarClienteRange } = await import(Bun.resolveSync(dist + '/range.min.js', process.cwd()));
const data = Buffer.from(await Bun.file('.tmp/demanda/range-v1.bin').arrayBuffer());
assert.equal(data.length, largura * paginas);
let quantidade = 0,
  gzip = 0,
  maior = 0,
  cheia = 0,
  vazias = 0;
for (let p = 0; p < data.length; p += largura) {
  const n = data.readUInt16LE(p),
    count = data[p + 2];
  assert.equal(data[p + 3], 1);
  assert(data[p + 4] <= 1 && n >= cabecalho && n <= largura);
  for (let j = p + 9; j < p + cabecalho; j++) assert.equal(data[j], 0);
  quantidade += count;
  gzip += data[p + 4];
  if (!count) vazias++;
  let cursor = p + cabecalho,
    falta = 0;
  for (let i = 0; i < count; i++) {
    const geo = data[cursor + 5] & 128;
    cursor += geo ? 13 : 9;
    if (!geo) falta += 4;
  }
  assert(cursor <= p + n);
  maior = Math.max(maior, n);
  cheia = Math.max(cheia, n + falta);
}
let chamadas = 0;
const client = criarClienteRange({
  url: 'local',
  fetch: async (_: string, init: RequestInit) => {
    chamadas++;
    const range = new Headers(init.headers).get('Range')!;
    const [, a, b] = /^bytes=(\d+)-(\d+)$/.exec(range)!;
    assert.equal(+b - +a, largura - 1);
    assert.equal(+a % largura, 0);
    return new Response(data.subarray(+a, +b + 1), {
      status: 206,
      headers: {
        'Content-Range': 'bytes ' + a + '-' + b + '/' + data.length,
      },
    });
  },
});
using db = new Database('dados/cep.sqlite', { readonly: true });
db.exec('PRAGMA cache_size=-8192; BEGIN');
const rows = db.query(`SELECT printf('%08d',c.cep) cep,c.municipio,c.uf,c.codigo_ibge codigoIbge,
  c.ddd,c.logradouro,c.bairro,c.complemento,c.localidade,c.tipo_logradouro tipoLogradouro,
  c.categoria,c.unidade,m.siafi,c.latitude,c.longitude FROM cep c JOIN catalogo_municipio m USING(codigo_ibge)`);
const erros: number[] = [];
let total = 0;
type Linha = { cep: string; latitude: number | null; longitude: number | null };
for (const row of rows.iterate() as Iterable<Linha>) {
  const got = await client.buscarCep(row.cep);
  assert(got, row.cep);
  if (row.latitude !== null) {
    assert(row.longitude !== null);
    assert(Number.isFinite(got.latitude) && Number.isFinite(got.longitude));
    const erro =
      111320 *
      Math.hypot(
        row.latitude - got.latitude,
        (row.longitude - got.longitude) * Math.cos((row.latitude * Math.PI) / 180),
      );
    assert(erro < 56, row.cep);
    erros.push(erro);
    row.latitude = got.latitude;
    row.longitude = got.longitude;
  }
  assert.deepEqual(got, row);
  total++;
}
assert.equal(total, quantidade);
assert.equal(total, chamadas);
assert.equal(total, db.query('SELECT count(*) FROM endereco').values()[0][0]);
erros.sort((a, b) => a - b);
console.log({
  total,
  pontos: erros.length,
  gzip,
  vazias,
  maior,
  cheia,
  erroMetros: [0.5, 0.95, 0.99, 1].map((q) => erros[Math.ceil(erros.length * q) - 1]),
});
