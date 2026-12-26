import { Database } from 'bun:sqlite';
import { mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { exportarRust } from './exportar-rust';

function campo(valor: unknown): string {
  const texto = String(valor ?? '');
  return /[",\r\n]/.test(texto) ? '"' + texto.replaceAll('"', '""') + '"' : texto;
}

export async function exportarTexto(db: Database, destino: string, formato: 'csv' | 'json') {
  const consulta = db.query('SELECT c.*,m.siafi FROM cep c JOIN catalogo_municipio m USING(codigo_ibge) ORDER BY c.cep');
  const colunas = consulta.columnNames;
  const arquivo = Bun.file(destino).writer();
  let anterior = -1, linhas = 0;
  try {
    arquivo.write(formato === 'csv' ? colunas.join(',') + '\n' : '[\n');
    for (const registro of consulta.iterate() as Iterable<Record<string, unknown>>) {
      const cep = Number(registro.cep);
      if (!Number.isInteger(cep) || cep <= anterior) throw Error('CEP inválido ou fora de ordem');
      anterior = cep;
      registro.cep = String(cep).padStart(8, '0');
      arquivo.write(formato === 'csv' ? colunas.map(nome => campo(registro[nome])).join(',') + '\n'
        : (linhas ? ',\n' : '') + JSON.stringify(registro));
      if (++linhas % 8192 === 0) await arquivo.flush();
    }
    if (formato === 'json') arquivo.write('\n]\n');
  } finally {
    await arquivo.end();
  }
  return linhas;
}

const opcoes = ['csv', 'json', 'rust'];
export async function exportar(base: string, pasta: string, formatos: string[]) {
  if (!formatos.length || formatos.some(f => !opcoes.includes(f))) throw Error('Formatos: csv json rust');
  using db = new Database(base, { readonly: true });
  db.exec('BEGIN');
  const { total } = db.query('SELECT count(*) AS total FROM endereco').get() as { total: number };
  if (!total) throw Error('Base vazia');
  mkdirSync(pasta, { recursive: true });
  const tmp = mkdtempSync(pasta + '/.gerando-');
  const arquivos = new Set<string>();
  try {
    for (const f of new Set(formatos)) {
      const nome = f === 'rust' ? 'cep.bin' : 'cep.' + f;
      const destino = tmp + '/' + nome;
      const n = f === 'rust' ? exportarRust(db, destino, Math.floor(Bun.file(base).lastModified / 1000)) : await exportarTexto(db, destino, f as 'csv' | 'json');
      if (n !== total) throw Error(`${f}: esperados ${total} CEPs, exportados ${n}`);
      arquivos.add(nome);
    }
    for (const nome of arquivos) renameSync(tmp + '/' + nome, pasta + '/' + nome);
    return total;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const formatos = Bun.argv.length > 2 ? Bun.argv.slice(2) : opcoes;
  const pasta = '.tmp/exportacao';
  const total = await exportar('dados/cep.sqlite', pasta, formatos);
  console.log(`${total} CEPs em ${pasta} (${formatos.join(', ')})`);
}
