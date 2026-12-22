import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const repositorio = 'https://github.com/neves/cep.git';
const branch = 'gh-pages';
const diretorio = mkdtempSync(join(tmpdir(), 'cep-pages-'));

function git(...args:string[]){
 const resultado = Bun.spawnSync([
  'git', '-C', diretorio, '-c', 'credential.helper=!gh auth git-credential', ...args
 ], {stdout:'inherit', stderr:'inherit'});
 if (resultado.exitCode !== 0) throw Error('Falha ao executar git '+args[0]);
}

try {
 const validar = Bun.spawnSync([process.execPath, 'src/validar.ts'], {stdout:'inherit', stderr:'inherit'});
 if (validar.exitCode !== 0) throw Error('A base não passou na validação');
 await import('./estatisticas');

 git('clone', '--quiet', '--depth=1', '--single-branch', '--branch', branch, repositorio, '.');
 const pagina = Bun.file('.tmp/estatisticas.html');
 const destino = join(diretorio, 'index.html');
 if (await pagina.text() === await Bun.file(destino).text()){
  console.log('O painel publicado já corresponde à base local.');
 } else {
  await Bun.write(destino, pagina);
  git('add', '--', 'index.html');
  git('commit', '-m', 'Atualiza estatísticas agregadas de CEP');
  git('push', 'origin', 'HEAD:refs/heads/'+branch);
 }
} finally {
 rmSync(diretorio, {recursive:true, force:true});
}
