import { exportarTexto } from './exportar';
import { Database } from 'bun:sqlite';
import { mkdirSync, renameSync, rmSync } from 'node:fs';

const csv = '.tmp/cep.csv';
const nivel = Number(Bun.argv[2] ?? 11);
if (!Number.isInteger(nivel) || nivel < 1 || nivel > 22) {
  throw Error('Informe um nível zstd de 1 a 22');
}
const zst = `${csv}.${nivel}.zst`;

mkdirSync('.tmp', { recursive: true });
const temporario = csv + '.' + process.pid;
try {
  const inicio = performance.now();
  using db = new Database('dados/cep.sqlite', { readonly: true });
  db.exec('BEGIN');
  const linhas = await exportarTexto(db, temporario, 'csv');
  if (linhas !== db.query('SELECT count(*) FROM endereco').values()[0][0]) throw Error('Contagem divergente');
  db.exec('COMMIT');
  const convertido = performance.now();
  console.log({ linhas, bytesCSV: Bun.file(temporario).size, conversaoMs: convertido - inicio });

  const processo = Bun.spawn(['zstd', '--single-thread', '--ultra', `-${nivel}`, '-q',
    temporario, '-o', temporario + '.zst'], { stderr: 'inherit' });
  if (await processo.exited !== 0) throw Error('Falha ao compactar com zstd');
  const fim = performance.now();
  renameSync(temporario, csv);
  renameSync(temporario + '.zst', zst);
  console.log({ bytesZstd: Bun.file(zst).size, compactacaoMs: fim - convertido, totalMs: fim - inicio });
} finally {
  rmSync(temporario, { force: true });
  rmSync(temporario + '.zst', { force: true });
}
