import { expect, test } from 'bun:test';
import { cabecalho, codificar, chave, largura, paginas, type Registro } from './range';

const r: Registro = {
  cep: 1001000,
  municipio: 'São Paulo',
  uf: 'SP',
  codigo_ibge: 3550308,
  ddd: 11,
  siafi: 0,
  logradouro: 'Praça da Sé',
  tipo_logradouro: 'Praça',
  bairro: 'Sé',
  complemento: null,
  localidade: null,
  unidade: null,
  categoria: 'logradouro',
  latitude: null,
  longitude: null,
};

test('página vazia tem versão e reserva zerada', () => {
  const { page } = codificar([]);
  expect(page.length).toBe(largura);
  expect(page.readUInt16LE()).toBe(cabecalho);
  expect(page[3]).toBe(1);
  expect(page.subarray(4).every((v) => !v)).toBe(true);
});

test('registro sem ponto usa nove bytes e aproveita o prefixo do logradouro', () => {
  const { page, cheia } = codificar([r]);
  expect(page[4]).toBe(0);
  expect(page.readUInt16LE(cabecalho)).toBe(Math.floor(chave(r.cep) / paginas));
  expect(page[cabecalho + 8]).toBe(32 + 5);
  expect(page.toString('utf8', cabecalho + 9, page.readUInt16LE())).toBe(
    'São Paulo\x1fSP\x1fPraça da Sé\x1fSé',
  );
  expect(cheia).toBe(page.readUInt16LE() + 4);
});

test('pontos distantes na mesma página e tipo explícito', () => {
  const rows = [
    { ...r, latitude: -33.75001, longitude: -73.95, tipo_logradouro: 'Outro' },
    { ...r, latitude: 5.24, longitude: -32.4 },
  ];
  const { page, pontos } = codificar(rows);
  expect(pontos).toBe(2);
  const origem = page.readUInt32LE(5),
    passo = (origem >>> 25) + 1;
  expect(passo).toBe(64);
  expect(page[cabecalho + 8] & 31).toBe(31);
  for (const [i, row] of rows.entries()) {
    const p = cabecalho + 13 * i;
    const lat = ((origem & 4095) - 3400) / 100 + (page.readUInt16LE(p + 9) * passo) / 100000;
    const lon =
      (((origem >>> 12) & 8191) - 7400) / 100 + (page.readUInt16LE(p + 11) * passo) / 100000;
    expect(Math.abs(lat - row.latitude)).toBeLessThanOrEqual(0.000321);
    expect(Math.abs(lon - row.longitude)).toBeLessThanOrEqual(0.000321);
  }
});

test('ativação automática de gzip e rejeição de campos que causariam perda', () => {
  const { page } = codificar([{ ...r, complemento: 'a'.repeat(1000) }]);
  expect(page[4]).toBe(1);
  expect(
    Buffer.from(Bun.gunzipSync(page.subarray(cabecalho + 9, page.readUInt16LE()))).toString(),
  ).toEndWith('a'.repeat(1000));
  for (const patch of [
    { latitude: 1 },
    { longitude: 1 },
    { categoria: 'outra' },
    { siafi: 65535 },
    { bairro: 'a\0b' },
    { unidade: '\x1f' },
    { ddd: 0 },
  ])
    expect(() => codificar([{ ...r, ...patch }])).toThrow();
  expect(() => codificar(Array(112).fill(r))).toThrow();
});

test('limites de coordenadas do SQLite cabem inclusive com amplitude de 46 graus', () => {
  const { page } = codificar([
    { ...r, latitude: -34, longitude: -74 },
    { ...r, latitude: 6, longitude: -28 },
  ]);
  expect((page.readUInt32LE(5) >>> 25) + 1).toBe(71);
  expect(page.readUInt16LE(cabecalho + 13 + 11)).toBe(Math.round(4600000 / 71));
});
