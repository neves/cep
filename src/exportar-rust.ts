import type { Database } from 'bun:sqlite';
import { writeFileSync } from 'node:fs';

const bloco = 16_384;
const faixa = 100_000;

function varint(out: number[], n: number) {
  if (!Number.isSafeInteger(n) || n < 0) throw Error('Inteiro inválido no pacote Rust');
  while (n >= 128) {
    out.push((n & 127) | 128);
    n = Math.floor(n / 128);
  }
  out.push(n);
}

function u32(valores: number[]) {
  const bytes = Buffer.alloc(valores.length * 4);
  valores.forEach((n, i) => bytes.writeUInt32LE(n, i * 4));
  return bytes;
}

function comprimir(bytes: number[]) {
  return Bun.zstdCompressSync(Uint8Array.from(bytes), { level: 19 });
}

function texto(out: number[], valor: string) {
  const bytes = Buffer.from(valor);
  varint(out, bytes.length);
  for (const byte of bytes) out.push(byte);
}

function municipios(db: Database) {
  const cidades = db.query(`SELECT DISTINCT municipio,uf,codigo_ibge,ddd FROM cep
    ORDER BY municipio COLLATE BINARY,uf COLLATE BINARY,codigo_ibge,ddd`).values();
  const ids = new Map<number, number>();
  const out: number[] = [];
  varint(out, cidades.length);
  for (const [nome, uf, ibge, ddd] of cidades as [string,string,number,number][]) {
    if (ids.has(ibge) || !Number.isInteger(ddd) || ddd < 0 || ddd > 255)
      throw Error(`Município incompatível com o formato Rust: ${ibge}`);
    ids.set(ibge, ids.size + 1);
    texto(out, nome);
    texto(out, uf);
    varint(out, ibge);
    out.push(ddd);
  }
  return { ids, dados: comprimir(out) };
}

function nomes(db: Database, campos: ('logradouro' | 'bairro' | 'complemento')[], limite: number) {
  const partes: Uint8Array[] = [];
  const posicoes: number[] = [];
  let tamanho = 0;
  function tabela(campo: typeof campos[number]) {
    const ids = new Map<string, number>();
    const consulta = db.query(`SELECT DISTINCT ${campo} AS nome FROM endereco
      WHERE ${campo} ${campo === 'complemento' ? 'IS NOT NULL' : "<> ''"} ORDER BY ${campo} COLLATE BINARY`);
    for (const { nome } of consulta.iterate() as Iterable<{nome:string}>) ids.set(nome, ids.size + 1);
    posicoes.push(tamanho);
    let anterior = Buffer.alloc(0);
    let out: number[] = [];
    for (const [nome, id] of ids) {
      if (!out.length) {
        varint(out, Math.min(limite, ids.size - id + 1));
        anterior = Buffer.alloc(0);
      }
      const bytes = Buffer.from(nome);
      let comum = 0;
      while (comum < anterior.length && anterior[comum] === bytes[comum]) comum++;
      varint(out, comum);
      varint(out, bytes.length - comum);
      out.push(...bytes.subarray(comum));
      anterior = bytes;
      if (id % limite === 0 || id === ids.size) {
        const parte = comprimir(out);
        partes.push(parte);
        tamanho += parte.length;
        posicoes.push(tamanho);
        out = [];
      }
    }
    return ids;
  }
  const tabelas = campos.map(tabela);
  const contagens = tabelas.map(t => t.size);
  const indice = u32([...contagens, ...contagens.map(n => Math.ceil(n / limite)), ...posicoes]);
  return { tabelas, indice, dados: Buffer.concat(partes) };
}

function catalogos(db: Database) {
  const dados: number[] = [];
  function catalogo(campo: 'tipo_logradouro' | 'categoria') {
    const ids = new Map<string, number>();
    const valores = db.query(`SELECT DISTINCT ${campo} FROM endereco
      WHERE ${campo} IS NOT NULL ORDER BY ${campo} COLLATE BINARY`).values() as [string][];
    varint(dados, valores.length);
    for (const [valor] of valores) {
      ids.set(valor, ids.size + 1);
      texto(dados, valor);
    }
    return ids;
  }
  return { tipos: catalogo('tipo_logradouro'), categorias: catalogo('categoria'), dados: Buffer.from(dados) };
}

type Linha = [cep: number, ibge: number, rua: string|null, bairro: string|null,
  tipo: string|null, categoria: string|null, localidade: string|null, unidade: string|null, complemento: string|null];

// Somente exceções e valores presentes, por posição dentro da faixa.
function detalhes(linhas: Linha[], catalogo: ReturnType<typeof catalogos>, complementos: Map<string, number>) {
  const out: number[] = [];
  let anterior = 0;
  for (const [i, [, , rua, , tipo, categoria, localidade, unidade, complemento]] of linhas.entries()) {
    const prefixo = rua?.split(' ', 1)[0];
    const inferido = prefixo && catalogo.tipos.has(prefixo) ? prefixo : null;
    const mascara = (tipo !== inferido ? 1 : 0) | (categoria !== (rua ? 'logradouro' : null) ? 2 : 0)
      | (localidade !== null ? 4 : 0) | (unidade !== null ? 8 : 0) | (complemento !== null ? 16 : 0);
    if (!mascara) continue;
    varint(out, i - anterior);
    anterior = i;
    out.push(mascara);
    if (mascara & 1) varint(out, tipo === null ? 0 : catalogo.tipos.get(tipo)!);
    if (mascara & 2) varint(out, categoria === null ? 0 : catalogo.categorias.get(categoria)!);
    if (localidade !== null) texto(out, localidade);
    if (unidade !== null) texto(out, unidade);
    if (complemento !== null) varint(out, complementos.get(complemento)!);
  }
  return out.length ? comprimir(out) : new Uint8Array();
}

// Cada nível armazena somente os grupos presentes no nível superior.
// A ordem crescente permite construir as três camadas sem uma tabela de hashes.
class Bitmap {
  topo = new Array<bigint>(Math.ceil(100_000_000 / 32768)).fill(0n);
  meio: bigint[] = [];
  folhas: number[] = [];
  anterior = -1;

  adicionar(cep: number) {
    if (cep <= this.anterior) throw Error('CEPs fora de ordem');
    if ((cep >> 9) !== (this.anterior >> 9)) {
      this.topo[cep >> 15] |= 1n << BigInt((cep >> 9) & 63);
      this.meio.push(0n);
    }
    if ((cep >> 3) !== (this.anterior >> 3)) {
      this.meio[this.meio.length - 1] |= 1n << BigInt((cep >> 3) & 63);
      this.folhas.push(0);
    }
    this.folhas[this.folhas.length - 1] |= 1 << (cep & 7);
    this.anterior = cep;
  }

  bytes() {
    const camadas = [this.topo, this.meio].map(palavras => {
      const dados = Buffer.alloc(palavras.length * 8);
      const saltos: number[] = [];
      let total = 0;
      palavras.forEach((valor, i) => {
        if (i % 16 === 0) saltos.push(total);
        dados.writeBigUInt64LE(valor, i * 8);
        for (let v = valor; v; v &= v - 1n) total++;
      });
      return { dados, saltos };
    });
    return Buffer.concat([u32([this.topo.length, this.meio.length,
      ...camadas.map(c => c.saltos.length), this.folhas.length]),
      ...camadas.map(c => u32(c.saltos)), ...camadas.map(c => c.dados), Buffer.from(this.folhas)]);
  }
}

export function exportarRust(db: Database, destino: string, data: number) {
  const cidades = municipios(db);
  const { tabelas: [ruas, bairros], indice, dados } = nomes(db, ['logradouro', 'bairro'], bloco);
  const catalogo = catalogos(db);
  const complementos = nomes(db, ['complemento'], 256);
  const extras: Uint8Array[] = [];
  const offsets = [0];
  const bitmap = new Bitmap();
  const posicoes = [0];
  const partes: Uint8Array[] = [];
  const consulta = db.query(`SELECT cep,codigo_ibge,logradouro,bairro,tipo_logradouro,categoria,localidade,unidade,complemento FROM endereco
    WHERE cep >= ? AND cep < ? ORDER BY cep`);
  let total = 0, tamanho = 0;
  for (let inicio = 0; inicio < 100_000_000; inicio += faixa) {
    const linhas = consulta.values(inicio, inicio + faixa) as Linha[];
    const extra = detalhes(linhas, catalogo, complementos.tabelas[0]);
    extras.push(extra);
    offsets.push(offsets[inicio / faixa] + extra.length);
    if (linhas.length) {
      let anterior = inicio, grupos = 0;
      const out: number[] = [];
      for (let i = 0; i < linhas.length;) {
        const ibge = linhas[i][1];
        let fim = i + 1;
        while (fim < linhas.length && linhas[fim][1] === ibge) fim++;
        grupos++;
        varint(out, cidades.ids.get(ibge)!);
        varint(out, fim - i);
        for (; i < fim; i++) {
          const [cep, , rua, bairro] = linhas[i];
          bitmap.adicionar(cep);
          varint(out, cep - anterior);
          varint(out, rua ? ruas.get(rua)! : 0);
          varint(out, bairro ? bairros.get(bairro)! : 0);
          anterior = cep;
        }
      }
      const bytes: number[] = [];
      varint(bytes, grupos);
      const parte = comprimir(bytes.concat(out));
      partes.push(parte);
      tamanho += parte.length;
      total += linhas.length;
    }
    posicoes.push(tamanho);
  }
  // CEPB v2. Os índices de blocos continuam relativos à respectiva seção.
  const secoes = [bitmap.bytes(), cidades.dados, indice, dados, u32(posicoes), Buffer.concat(partes),
    catalogo.dados, complementos.indice, complementos.dados, u32(offsets), Buffer.concat(extras)];
  const cabecalho = Buffer.alloc(68);
  cabecalho.write('CEPB');
  cabecalho.writeUInt32LE(2, 4);
  cabecalho.writeUInt32LE(total, 8);
  cabecalho.writeUInt32LE(data, 12);
  let offset = cabecalho.length;
  cabecalho.writeUInt32LE(offset, 16);
  for (const [i, secao] of secoes.entries()) {
    offset += secao.length;
    cabecalho.writeUInt32LE(offset, 20 + 4 * i);
  }
  const arquivo = Buffer.concat([cabecalho, ...secoes]);
  arquivo.writeUInt32LE(Bun.hash.crc32(arquivo), 64);
  writeFileSync(destino, arquivo);
  return total;
}
