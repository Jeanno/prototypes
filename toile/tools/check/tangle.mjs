// counts cloth edges that pierce cloth triangles
export function tangle(C,cb){const {x,tri,n,gid}=C,c=.03,G=new Map(),key=(i,j,k)=>i*4194304+j*2048+k;const nt=tri.length/3;
 for(let t=0;t<nt;t++){const a=tri[t*3]*3,b=tri[t*3+1]*3,d=tri[t*3+2]*3;const lo=[],hi=[];for(let k=0;k<3;k++){lo[k]=Math.floor((Math.min(x[a+k],x[b+k],x[d+k])+5)/c);hi[k]=Math.floor((Math.max(x[a+k],x[b+k],x[d+k])+5)/c)}
  for(let i=lo[0];i<=hi[0];i++)for(let j=lo[1];j<=hi[1];j++)for(let k=lo[2];k<=hi[2];k++){const q=key(i,j,k);(G.get(q)||G.set(q,[]).get(q)).push(t)}}
 let self=0,cross=0;const seen=new Set();
 for(let t=0;t<nt;t++)for(let e=0;e<3;e++){const p=tri[t*3+e],q=tri[t*3+(e+1)%3];if(p>q)continue;const P=[x[p*3],x[p*3+1],x[p*3+2]],D=[x[q*3]-P[0],x[q*3+1]-P[1],x[q*3+2]-P[2]];seen.clear();
  const lo=[],hi=[];for(let k=0;k<3;k++){lo[k]=Math.floor((Math.min(P[k],P[k]+D[k])+5)/c);hi[k]=Math.floor((Math.max(P[k],P[k]+D[k])+5)/c)}
  for(let i=lo[0];i<=hi[0];i++)for(let j=lo[1];j<=hi[1];j++)for(let k=lo[2];k<=hi[2];k++)for(const s of G.get(key(i,j,k))||[]){if(seen.has(s))continue;seen.add(s);const A=tri[s*3],B=tri[s*3+1],E=tri[s*3+2];if(A==p||A==q||B==p||B==q||E==p||E==q)continue;
   const e1=[x[B*3]-x[A*3],x[B*3+1]-x[A*3+1],x[B*3+2]-x[A*3+2]],e2=[x[E*3]-x[A*3],x[E*3+1]-x[A*3+1],x[E*3+2]-x[A*3+2]];const h=[D[1]*e2[2]-D[2]*e2[1],D[2]*e2[0]-D[0]*e2[2],D[0]*e2[1]-D[1]*e2[0]],a=e1[0]*h[0]+e1[1]*h[1]+e1[2]*h[2];if(Math.abs(a)<1e-14)continue;const f=1/a,S=[P[0]-x[A*3],P[1]-x[A*3+1],P[2]-x[A*3+2]],u=f*(S[0]*h[0]+S[1]*h[1]+S[2]*h[2]);if(u<0||u>1)continue;const Q=[S[1]*e1[2]-S[2]*e1[1],S[2]*e1[0]-S[0]*e1[2],S[0]*e1[1]-S[1]*e1[0]],v=f*(D[0]*Q[0]+D[1]*Q[1]+D[2]*Q[2]);if(v<0||u+v>1)continue;const T=f*(e2[0]*Q[0]+e2[1]*Q[1]+e2[2]*Q[2]);if(T<0||T>1)continue;(cb&&cb(p,A),gid[p]===gid[A]?self++:cross++)}}
 return {self,cross}}
