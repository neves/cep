import { test, expect } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { exportar } from './exportar';

test('CSV, JSON e Rust preservam o mesmo conjunto de CEPs em ordem', async () => {
  const dir = mkdtempSync(tmpdir() + '/cep-exportar-');
  try {
    const base = dir + '/teste.sqlite';
    using db = new Database(base);
    db.exec(`CREATE TABLE endereco(cep INTEGER PRIMARY KEY, codigo_ibge INTEGER, logradouro TEXT, bairro TEXT,
        tipo_logradouro TEXT,categoria TEXT,localidade TEXT,unidade TEXT,complemento TEXT);
      CREATE TABLE catalogo_municipio(codigo_ibge INTEGER PRIMARY KEY, siafi INTEGER);
      INSERT INTO catalogo_municipio VALUES (3550308,7107);
      CREATE VIEW cep AS SELECT *, 'São Paulo' municipio, 'SP' uf, 11 ddd FROM endereco;
      INSERT INTO endereco(cep,codigo_ibge,logradouro,bairro) VALUES (1100000,3550308,NULL,NULL),
        (1000001,3550308,'Praça da Sé','Sé'),(1000000,3550308,'Praça "A", B','Sé');
      UPDATE endereco SET tipo_logradouro='Praça',categoria='logradouro' WHERE cep=1000000;
      UPDATE endereco SET localidade='Sé',unidade='',complemento='s/n' WHERE cep=1000001`);
    expect(await exportar(base, dir, ['csv', 'json', 'rust'])).toBe(3);
    const csv = await Bun.file(dir + '/cep.csv').text();
    expect(csv).toContain('01000000,3550308,"Praça ""A"", B",Sé');
    const json = await Bun.file(dir + '/cep.json').json();
    expect(json.map((r: {cep:string}) => r.cep)).toEqual(['01000000', '01000001', '01100000']);
    expect(csv.split('\n')[0].endsWith(',siafi')).toBeTrue();
    expect(csv.split('\n')[1].endsWith(',7107')).toBeTrue();
    expect(json.map((r: {siafi:number})=>r.siafi)).toEqual([7107,7107,7107]);
    expect(json[2].logradouro).toBeNull();

    const bin = Buffer.from(await Bun.file(dir + '/cep.bin').bytes());
    expect(bin.toString('ascii', 0, 4)).toBe('CEPB');
    expect(bin.readUInt32LE(4)).toBe(5);
    expect(bin.readUInt32LE(8)).toBe(3);
    expect(bin.readUInt32LE(16)).toBe(68);
    expect(bin.readUInt32LE(60)).toBe(bin.length);
    const copia = Buffer.from(bin);
    copia.writeUInt32LE(0, 64);
    expect(bin.readUInt32LE(64)).toBe(Bun.hash.crc32(copia));
    const secao = (i: number) => bin.subarray(bin.readUInt32LE(16 + i*4), bin.readUInt32LE(20 + i*4));
    expect([...Bun.zstdDecompressSync(secao(1)).slice(-3)]).toEqual([11, 196, 55]);
    const idx = secao(4);
    const dados = secao(5);
    const faixa = (n: number) => [...Bun.zstdDecompressSync(dados.subarray(
      idx.readUInt32LE(4*n), idx.readUInt32LE(4*n+4)))];
    expect(idx.length).toBe(8008);
    expect(idx.readUInt32LE(4004+11*4)).toBe(2);
    expect(idx.readUInt32LE(8004)).toBe(0);
    expect(faixa(10)).toEqual([1, 1, 2, 2, 2, 1, 3, 1, 1, 2, 0, 0, 0, 0, 1, 0]);
    expect(faixa(11)).toEqual([1, 1, 1, 1, 0, 0, 0, 0]);
    expect(secao(2).readUInt32LE(0)).toBe(2);
    expect(secao(7).readUInt32LE(0)).toBe(1);
    expect([...Bun.zstdDecompressSync(secao(8))]).toEqual([1, 0, ...Buffer.from('s/n'), 0]);
    // Primeiro CEP inferido, segundo com duas exceções nulas e unidade vazia.
    expect([...Bun.zstdDecompressSync(secao(10))]).toEqual([1, 31, 0, 0, 3, ...Buffer.from('Sé'), 0, 1]);
    expect(secao(9).readUInt32LE(44)).toBe(secao(10).length);
    expect(secao(9).readUInt32LE(48)).toBe(secao(10).length);
    expect(Buffer.from(Bun.zstdDecompressSync(secao(0)).subarray(-2))).toEqual(Buffer.from([3, 1]));

    db.exec("UPDATE endereco SET complemento='x'||char(0)||'y' WHERE cep=1000001");
    await expect(exportar(base,dir,['rust'])).rejects.toThrow('NUL');
    db.exec('UPDATE catalogo_municipio SET siafi=10000');
    await expect(exportar(base,dir,['rust'])).rejects.toThrow('SIAFI inválido');
    db.exec(`DROP VIEW cep; CREATE VIEW cep AS SELECT *, 'São Paulo' municipio, 'SP' uf, NULL ddd FROM endereco`);
    await expect(exportar(base, dir, ['rust'])).rejects.toThrow('Município incompatível');
    expect(Buffer.from(await Bun.file(dir + '/cep.bin').bytes())).toEqual(bin);
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});
