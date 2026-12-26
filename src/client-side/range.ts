import { Database } from 'bun:sqlite';
import { closeSync, mkdirSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const paginas = 250_000,
  largura = 1024,
  cabecalho = 23;
const categorias = [null, 'logradouro', 'localidade', 'rural', 'unidade'];

export interface Registro {
  cep: number;
  municipio: string;
  uf: string;
  codigo_ibge: number;
  ddd: number | null;
  logradouro: string | null;
  bairro: string | null;
  complemento: string | null;
  localidade: string | null;
  tipo_logradouro: string | null;
  categoria: string | null;
  unidade: string | null;
  siafi: number | null;
  latitude: number | null;
  longitude: number | null;
}

// Permutação de 32 bits. O resto identifica a página e o quociente identifica o CEP nela.
export function chave(cep: number) {
  let h = cep + 700_000_000;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

function origem(rows: Registro[]) {
  let sul = Infinity,
    oeste = Infinity,
    norte = -Infinity,
    leste = -Infinity;
  for (const { latitude: a, longitude: b } of rows) {
    if (a === null && b === null) continue;
    if (
      a === null ||
      b === null ||
      !Number.isFinite(a) ||
      !Number.isFinite(b) ||
      a < -34 ||
      a > 6 ||
      b < -74 ||
      b > -28
    )
      throw Error('Coordenadas inválidas');
    sul = Math.min(sul, a);
    oeste = Math.min(oeste, b);
    norte = Math.max(norte, a);
    leste = Math.max(leste, b);
  }
  if (sul === Infinity) return { lat: 0, lon: 0, passo: 1, codigo: 0 };
  const lat = Math.floor(sul * 100),
    lon = Math.floor(oeste * 100);
  const amplitude = Math.max(norte - lat / 100, leste - lon / 100);
  const passo = Math.max(1, Math.ceil((amplitude * 100_000) / 65535));
  if (passo > 128) throw Error('Amplitude geográfica excede a página');
  return { lat, lon, passo, codigo: lat + 3400 + (lon + 7400) * 4096 + (passo - 1) * 2 ** 25 };
}

function texto(r: Registro) {
  const tipo = r.tipo_logradouro;
  const prefixo =
    tipo && tipo.length < 31 && r.logradouro?.startsWith(tipo + ' ') ? tipo.length : 0;
  const campos = [
    r.municipio,
    r.uf,
    r.logradouro,
    r.bairro,
    r.complemento,
    r.localidade,
    r.unidade,
    prefixo ? null : tipo,
  ];
  if (
    !r.municipio ||
    !r.uf ||
    campos.some((v) => v === '' || v?.includes('\0') || v?.includes('\x1f'))
  )
    throw Error('Texto vazio ou separador reservado no CEP ' + r.cep);
  const categoria = categorias.indexOf(r.categoria);
  if (categoria < 0) throw Error('Categoria desconhecida no CEP ' + r.cep);
  while (campos.at(-1) === null) campos.pop();
  return {
    linha: campos.join('\x1f'),
    flags: categoria * 32 + (prefixo || (tipo ? 31 : 0)),
  };
}

class PaginaCheia extends Error {}

export function codificar(rows: Registro[]) {
  if (cabecalho + 9 * rows.length + 4 * rows.filter((r) => r.latitude !== null).length > largura)
    throw Error('Excesso de registros');
  const geo = origem(rows);
  const page = Buffer.alloc(largura);
  page[2] = rows.length;
  page[3] = 1;
  page.writeUInt32LE(geo.codigo, 5);
  const strings: string[] = [];
  let p = cabecalho,
    pontos = 0;
  for (const r of rows) {
    const { linha, flags } = texto(r);
    strings.push(linha);
    const temGeo = r.latitude !== null;
    if (
      (r.ddd !== null && (!Number.isInteger(r.ddd) || r.ddd < 1 || r.ddd > 99)) ||
      (r.siafi !== null && (!Number.isInteger(r.siafi) || r.siafi < 0 || r.siafi > 9999)) ||
      !Number.isInteger(r.codigo_ibge) ||
      r.codigo_ibge < 1_000_000 ||
      r.codigo_ibge > 9_999_999
    )
      throw Error('Dados municipais inválidos no CEP ' + r.cep);
    page.writeUInt16LE(Math.floor(chave(r.cep) / paginas), p);
    page.writeUIntLE(r.codigo_ibge, p + 2, 3);
    page[p + 5] = (r.ddd ?? 0) | (temGeo ? 128 : 0);
    page.writeUInt16LE(r.siafi ?? 65535, p + 6);
    page[p + 8] = flags;
    p += 9;
    if (temGeo) {
      page.writeUInt16LE(Math.round(((r.latitude! - geo.lat / 100) * 100_000) / geo.passo), p);
      page.writeUInt16LE(Math.round(((r.longitude! - geo.lon / 100) * 100_000) / geo.passo), p + 2);
      p += 4;
      pontos++;
    }
  }
  const raw = Buffer.from(strings.join('\0'));
  // O Range tem tamanho fixo. Evitar gzip quando ainda sobram 128 bytes mesmo com todos os pontos.
  const reserva = (rows.length - pontos) * 4;
  const comprimir = p + reserva + raw.length > largura - 128;
  const payload = comprimir ? Bun.gzipSync(raw, { level: 6 }) : raw;
  if (comprimir) page[4] = 1;
  if (p + payload.length > largura) throw new PaginaCheia('Página excede 1024 bytes');
  page.set(payload, p);
  page.writeUInt16LE(p + payload.length);
  return { page, pontos, cheia: p + payload.length + reserva };
}

export function gerarRange(base = 'dados/cep.sqlite', destino = '.tmp/demanda/range-v1.bin') {
  using db = new Database(base, { readonly: true });
  db.exec('PRAGMA cache_size=-8192; PRAGMA temp_store=FILE; BEGIN');
  db.function('pagina_range', (cep: number) => chave(cep) % paginas);
  const consulta =
    db.query(`SELECT c.*, m.siafi FROM cep c JOIN catalogo_municipio m USING(codigo_ibge)
    ORDER BY pagina_range(c.cep), c.cep`);
  const total = Number(db.query('SELECT count(*) FROM endereco').values()[0][0]);
  if (!total) throw Error('Base vazia');
  const grupo: Registro[] = [];
  // Um lote de 1 MiB, independentemente do tamanho do arquivo.
  const lote = Buffer.alloc(1024 * largura);
  let usados = 0;
  mkdirSync(dirname(destino), { recursive: true });
  const tmp = destino + '.' + process.pid;
  const fd = openSync(tmp, 'wx');
  let pagina = 0,
    lidos = 0,
    maior = 0,
    cheia = 0,
    pontos = 0,
    gzip = 0,
    reordenadas = 0;
  function gravar() {
    let bloco;
    try {
      bloco = codificar(grupo);
    } catch (erro) {
      if (!(erro instanceof PaginaCheia))
        throw Error('Página ' + pagina + ': ' + erro, { cause: erro });
      // Trocar a ordem de registros não muda o endereço de nenhum CEP.
      for (const key of [
        'codigo_ibge',
        'municipio',
        'logradouro',
        'bairro',
        'categoria',
        'tipo_logradouro',
      ] as const) {
        grupo.sort((a, b) =>
          String(a[key]) < String(b[key]) ? -1 : String(a[key]) > String(b[key]) ? 1 : 0,
        );
        try {
          bloco = codificar(grupo);
          break;
        } catch (e) {
          if (!(e instanceof PaginaCheia)) throw e;
        }
      }
      if (!bloco)
        throw Error('Página ' + pagina + ' excede 1024 bytes após reordenação', { cause: erro });
      reordenadas++;
    }
    bloco.page.copy(lote, usados);
    usados += largura;
    if (usados === lote.length) {
      writeFileSync(fd, lote);
      usados = 0;
    }
    pontos += bloco.pontos;
    gzip += bloco.page[4];
    maior = Math.max(maior, bloco.page.readUInt16LE());
    cheia = Math.max(cheia, bloco.cheia);
    grupo.length = 0;
    pagina++;
  }
  try {
    try {
      for (const row of consulta.iterate() as Iterable<Registro>) {
        if (!Number.isInteger(row.cep) || row.cep < 0 || row.cep >= 100_000_000)
          throw Error('CEP inválido');
        const indice = chave(row.cep) % paginas;
        if (indice < pagina) throw Error('Páginas fora de ordem');
        while (pagina < indice) gravar();
        grupo.push(row);
        lidos++;
      }
      while (pagina < paginas) gravar();
      if (lidos !== total) throw Error('Contagem de CEPs divergente');
      if (usados) writeFileSync(fd, lote.subarray(0, usados));
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, destino);
  } finally {
    rmSync(tmp, { force: true });
  }
  return { destino, total, pontos, gzip, reordenadas, maior, cheia, bytes: paginas * largura };
}
