const validar = Bun.spawnSync([process.execPath, 'src/validar.ts'], {stdout:'inherit', stderr:'inherit'});
if (validar.exitCode !== 0) throw Error('A base não passou na validação');
await import('./estatisticas');

const pagina = Bun.file('.tmp/estatisticas.html');
const destino = 'gh-pages/index.html';
if (await Bun.file(destino).exists() && await pagina.text() === await Bun.file(destino).text()){
 console.log('O painel local já corresponde à base.');
} else {
 await Bun.write(destino, pagina);
 console.log('Painel atualizado em '+destino);
}
