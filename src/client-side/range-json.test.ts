import { test, expect } from 'bun:test';
import { paginaJson, larguraJson, divisorJson } from './range-json';
test('cada intervalo JSON é um membro gzip independente, inclusive vazio', async () => {
  const dados = {
    cep: '01001000',
    municipio: 'São Paulo',
    bairro: null,
    latitude: -23.55556,
    longitude: -46.63331,
    siafi: 0,
  };
  const vazio = paginaJson([]).pagina;
  const page = paginaJson([dados]).pagina;
  expect(page.length).toBe(larguraJson);
  expect(larguraJson * divisorJson).toBe(511978000);
  const arquivo = Buffer.concat([vazio, page]);
  expect(Buffer.from(Bun.gunzipSync(arquivo.subarray(0, larguraJson))).toString()).toBe('{}');
  const stream = new Blob([arquivo.subarray(larguraJson)])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  expect(await new Response(stream).json()).toEqual({
    '01001000': { municipio: 'São Paulo', latitude: -23.5556, longitude: -46.6333, siafi: 0 },
  });
});
test('recusa CEP inválido e página que não cabe', () => {
  const r = { cep: '123', latitude: null, longitude: null };
  expect(() => paginaJson([r])).toThrow('CEP');
  expect(() =>
    paginaJson(
      Array.from({ length: 1000 }, (_, i) => ({
        ...r,
        cep: String(i).padStart(8, '0'),
        municipio: String(i * 12345),
      })),
    ),
  ).toThrow('2000');
});
