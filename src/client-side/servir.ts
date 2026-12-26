export function servir(port=4173,interceptar?:(path:string,req:Request)=>Response|undefined){
 return Bun.serve({hostname:'127.0.0.1',port,fetch(req){
  const url=new URL(req.url);
  if(!['127.0.0.1','localhost'].includes(url.hostname)||req.method!=='GET')return new Response(null,{status:403});
  const path=url.pathname==='/'||url.pathname==='/ruas.html'?'index.html':url.pathname.slice(1);
  const largura=path==='range-json-v1.bin'?2000:1024;
  const exato=path==='range-v1.bin'||path==='range-json-v1.bin';
  const bin=exato||/^cep-[a-f0-9]{20}\.bin$/.test(path);
  if(!bin&&!['index.html','bairros.html'].includes(path))return new Response(null,{status:404});
  const mock=interceptar?.(path,req);
  if(mock)return mock;
  const file=Bun.file('.tmp/demanda/'+path);
  if(!file.size)return new Response(null,{status:404});
  const headers=new Headers({'Cache-Control':bin?'private, max-age=31536000, immutable':'no-cache',
   'Content-Type':bin?'application/octet-stream':'text/html; charset=utf-8','Accept-Ranges':'bytes'});
  const range=req.headers.get('Range');
  if(exato){
   headers.set('Cache-Control','no-cache, no-transform');
   headers.set('Access-Control-Allow-Origin','*');
   headers.set('Access-Control-Expose-Headers','Content-Range');
   const partes=/^bytes=(\d+)-(\d+)$/.exec(range??'');
   if(!partes||+partes[1]%largura||+partes[2]!==+partes[1]+largura-1||+partes[2]>=file.size){
    headers.set('Content-Range','bytes */'+file.size);
    return new Response(null,{status:416,headers});
   }
  }
  if(bin&&range){
   const match=/^bytes=(\d+)-(\d*)$/.exec(range);
   const a=Number(match?.[1]),b=Math.min(match?.[2]?Number(match[2]):file.size-1,file.size-1);
   if(!match||a>b||a>=file.size)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+file.size}});
   headers.set('Content-Range',`bytes ${a}-${b}/${file.size}`);
   return new Response(file.slice(a,b+1),{status:206,headers});
  }
  return new Response(file,{headers});
 }});
}
if(import.meta.main)console.log(servir().url.href);
