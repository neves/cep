export function servir(port=4173,interceptar?:(path:string)=>Response|undefined){
 return Bun.serve({hostname:'127.0.0.1',port,fetch(req){
  const url=new URL(req.url);
  if(url.hostname!=='127.0.0.1'||req.method!=='GET')return new Response(null,{status:403});
  const path=url.pathname==='/'||url.pathname==='/ruas.html'?'index.html':url.pathname.slice(1);
  const bin=/^v1-[a-f0-9]{64}\/(municipios|m\d{7}|[br]\d{3,4})\.bin$/.test(path);
  if(!bin&&!['index.html','bairros.html'].includes(path))return new Response(null,{status:404});
  return interceptar?.(path)??new Response(Bun.file('.tmp/demanda/'+path),{headers:{
   'Cache-Control':bin?'private, max-age=31536000, immutable':'no-cache',
   'Content-Type':bin?'application/octet-stream':'text/html; charset=utf-8'
  }});
 }});
}
if(import.meta.main)console.log(servir().url.href);
