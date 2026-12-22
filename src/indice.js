export function intervalo(p){
 if(!/^\d{1,8}$/.test(p))throw Error('Informe de 1 a 8 dígitos');
 const escala=10**(8-p.length);
 return [+p*escala,(+p+1)*escala];
}

// Diretório de offsets em bytes. O bit baixo marca os blocos densos.
export function indice(delta){
 const dir=new Uint32Array(100001);
 function percorrer(fn){
  let cep=0,v=0,f=1;
  for(const b of delta){
   v+=(b&127)*f;
   if(b&128){f*=128;continue}
   cep+=v;
   if(!v||cep>=1e8)throw Error('Índice inválido');
   fn(Math.floor(cep/1000),cep%1000);
   v=0;f=1;
  }
  if(f!==1)throw Error('Índice incompleto');
 }
 percorrer(p=>dir[p]++);
 let n=0;
 for(let p=0;p<dir.length;p++){
  const count=dir[p];
  dir[p]=2*n+Number(count>62);
  n+=Math.min(125,2*count);
 }
 const data=new Uint8Array(n);
 let prev=-1,i=0;
 percorrer((p,s)=>{
  if(prev!==p){prev=p;i=dir[p]>>>1}
  if(dir[p]&1)data[i+(s>>3)]|=1<<(s&7);
  else {data[i++]=s;data[i++]=s>>8}
 });
 const ler=i=>data[i]+256*data[i+1];
 function inicio(p,s){
  let l=dir[p]>>>1,h=dir[p+1]>>>1;
  while(l<h){
   const m=l+(((h-l)>>2)<<1);
   if(ler(m)<s)l=m+2;else h=m;
  }
  return l;
 }
 function existe(k){
  if(!Number.isInteger(k)||k<0||k>=1e8)return false;
  const p=Math.floor(k/1000),s=k%1000;
  if(dir[p]&1)return !!(data[(dir[p]>>>1)+(s>>3)]&(1<<(s&7)));
  const i=inicio(p,s);
  return i<(dir[p+1]>>>1)&&ler(i)===s;
 }
 function sugerir(prefixo,limite=8){
  const [a,b]=intervalo(prefixo),out=[];
  for(let p=Math.floor(a/1000);p*1000<b&&out.length<limite;p++){
   const base=p*1000,s=Math.max(0,a-base);
   if(dir[p]&1){
    for(let x=s;x<1000&&base+x<b&&out.length<limite;x++)
     if(existe(base+x))out.push(base+x);
   }else{
    for(let j=inicio(p,s);j<(dir[p+1]>>>1)&&out.length<limite;j+=2){
     const k=base+ler(j);
     if(k>=b)break;
     out.push(k);
    }
   }
  }
  return out;
 }
 return {existe,sugerir,bytes:data.length+dir.byteLength};
}
