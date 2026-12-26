// Mede apenas a busca, com cache frio e transporte HTTP local. Rode após o build do cep-client.
import { Database } from 'bun:sqlite';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

const [dist = '../cep-client/dist', regional, prototipo] = Bun.argv.slice(2);
const { criarClienteRange } = await import(resolve(dist, 'range.min.js'));
const arquivo = '.tmp/demanda/range-v1.bin';
const arquivos = new Map([['/range', Bun.file(arquivo)]]);
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(req) {
    const file = arquivos.get(new URL(req.url).pathname);
    const match = /^bytes=(\d+)-(\d+)$/.exec(req.headers.get('Range') ?? '');
    if (!file || !match) return new Response(null, { status: 416 });
    const [, a, b] = match;
    chamadas++;
    bytes += +b - +a + 1;
    return new Response(file.slice(+a, +b + 1), {
      status: 206,
      headers: {
        'Content-Range': 'bytes ' + a + '-' + b + '/' + file.size,
        'Content-Type': 'application/octet-stream',
      },
    });
  },
});
let chamadas = 0,
  bytes = 0;
type Busca = (cep: string) => Promise<Record<string, unknown> | null>;
const testes: {
  nome: string;
  criar: () => Busca;
  tempos: number[];
  acertos: number[];
  ausencias: number[];
  volume: number;
}[] = [];
function adicionar(nome: string, criar: () => Busca) {
  testes.push({ nome, criar, tempos: [], acertos: [], ausencias: [], volume: 0 });
}
const url = (path: string) => new URL(path, server.url).href;
try {
  adicionar('range-v1', () => criarClienteRange({ url: url('/range') }).buscarCep);
  if (regional === '--json') {
    if (prototipo) {
      const { criarClienteRange: v2 } = await import(resolve(prototipo, 'client2.min.js'));
      arquivos.set('/v2', Bun.file('.tmp/demanda/range-v2.bin'));

      adicionar('range-v2', () => v2({ url: url('/v2') }).buscarCep);
    }
    arquivos.set('/json', Bun.file('.tmp/demanda/range-json-v1.bin'));
    const endpoint = url('/json');
    adicionar('json', () => async (arg) => {
      const cep = arg.replace('-', '');
      const inicio = (+cep % 255989) * 2000;
      const range = inicio + '-' + (inicio + 1999);
      const res = await fetch(endpoint, {
        headers: { Range: 'bytes=' + range, 'Accept-Encoding': 'identity' },
      });
      assert.equal(res.status, 206);
      assert.equal(res.headers.get('Content-Range'), 'bytes ' + range + '/511978000');
      const obj = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await res.arrayBuffer())))[cep];
      return obj ? { cep, ...obj } : null;
    });
  } else if (regional && regional !== '-') {
    const { criarClienteCep } = await import(resolve(dist, 'index.min.js'));
    const { tabela } = await Bun.file(resolve(regional, 'config.json')).json();
    for (let i = 0; i < 10; i++)
      arquivos.set('/' + i + '.bin', Bun.file(resolve(regional, i + '.bin')));
    adicionar(
      'regional',
      () =>
        criarClienteCep({
          url: url('/unused'),
          regionais: { tabela, url: server.url.href + '{prefix}.bin' },
        }).buscarCep,
    );
  }
  if (prototipo && regional !== '--json') {
    const { consultar } = await import(resolve(prototipo, 'client.min.js'));
    arquivos.set('/anterior', Bun.file(resolve(prototipo, 'geo.bin')));
    const endpoint = url('/anterior');
    adicionar('geo5', () => (cep) => consultar(endpoint, cep));
  }
  using db = new Database('dados/cep.sqlite', { readonly: true });
  db.exec('PRAGMA cache_size=-8192; BEGIN');
  const query =
    db.query(`SELECT printf('%08d',c.cep) cep,c.municipio,c.uf,c.codigo_ibge codigoIbge,c.ddd,
    c.logradouro,c.bairro,c.complemento,c.localidade,c.tipo_logradouro tipoLogradouro,c.categoria,
    c.unidade,m.siafi,c.latitude,c.longitude FROM cep c JOIN catalogo_municipio m USING(codigo_ibge) WHERE c.cep=?`);
  const ceps = new Uint32Array(Number(db.query('SELECT count(*) FROM endereco').values()[0][0]));
  let k = 0;
  for (const { cep } of db.query('SELECT cep FROM endereco ORDER BY cep').iterate() as Iterable<{
    cep: number;
  }>)
    ceps[k++] = cep;
  let seed = 1977;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const n = 4000;
  for (let i = -60; i < n; i++) {
    const id =
      i < 0
        ? ceps[500 + i]
        : i % 2
          ? ceps[Math.floor(random() * ceps.length)]
          : Math.floor(random() * 1e8);
    const cep = String(id).padStart(8, '0');
    const arg = i % 3 ? cep : cep.slice(0, 5) + '-' + cep.slice(5);
    const row = query.get(id) as Record<string, unknown> | null;
    for (let j = 0; j < testes.length; j++) {
      const teste = testes[(j + i + 60) % testes.length];
      const buscar = teste.criar();
      chamadas = bytes = 0;
      const inicio = Bun.nanoseconds();
      const got = await buscar(arg);
      const ms = (Bun.nanoseconds() - inicio) / 1e6;
      assert.equal(chamadas, 1);
      if (teste.nome !== 'regional')
        assert.equal(bytes, teste.nome === 'json' ? 2000 : teste.nome === 'range-v2' ? 768 : 1024);
      assert.equal(!!got, !!row, teste.nome + ' ' + cep);
      if (row && got) {
        const campos =
          teste.nome === 'regional'
            ? ['cep', 'municipio', 'uf', 'codigoIbge', 'ddd', 'logradouro', 'bairro']
            : Object.keys(row);
        for (const campo of campos) {
          if ((campo === 'latitude' || campo === 'longitude') && row[campo] !== null) {
            assert(
              typeof got[campo] === 'number' &&
                Math.abs(Number(got[campo]) - Number(row[campo])) <= 0.000356,
            );
          } else
            assert.equal(
              teste.nome === 'json' ? (got[campo] ?? null) : got[campo],
              row[campo],
              teste.nome + ' ' + campo + ' ' + cep,
            );
        }
      }
      if (i >= 0) {
        teste.tempos.push(ms);
        (got ? teste.acertos : teste.ausencias).push(ms);
        teste.volume += bytes;
      }
    }
  }
  function percentis(t: number[]) {
    t.sort((a, b) => a - b);
    return [0.5, 0.95, 0.99].map((q) => Number(t[Math.ceil(t.length * q) - 1].toFixed(4)));
  }
  for (const t of testes)
    console.log(
      JSON.stringify({
        nome: t.nome,
        consultas: n,
        acertos: t.acertos.length,
        bytes: t.volume / n,
        ms: percentis(t.tempos),
        hit: percentis(t.acertos),
        miss: percentis(t.ausencias),
      }),
    );
} finally {
  server.stop(true);
}
