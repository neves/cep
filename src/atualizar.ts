await import('./build');
if (!process.env.GITHUB_ACTIONS) await import('./publicar-estatisticas');
