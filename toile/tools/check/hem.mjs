// how far trouser hems leave the shoe: node tools/check/hem.mjs trousers,jeans,wide [cut scale] [1: long steps] [frames]
const [,,sets='trousers,jeans,wide',scale='1',tw='0',N='1500']=process.argv;import{engine}from'./lib.mjs';
for(const set of sets.split(',')){const e=engine();e.scale=+scale;e.twice=tw==='1';e.configure({shape:{},items:set.split('+').map(type=>({type})),tuck:false,quality:'normal',pose:{q:{},offset:[0,0,0],curlL:.2,curlR:.2},motion:'walk',wind:{w:[0,0,0],gust:.5},detail:false,shoes:'walk'});
let f=0;while(e.phase!=='live'&&f<900){e.tick();e.render();f++}
const C=e.cloth,g=C.garments[0],m=g.mesh;let lo=9;for(let i=0;i<m.n;i++)lo=Math.min(lo,m.x[i*3+1]);
const H=[8,16].map(b=>{const r=[];for(let i=0;i<m.n;i++)if(m.x[i*3+1]<lo+.012&&(C.home[g.at+i]&24)===b)r.push(g.at+i);return r});
let t=0,F=0,up=[0,0],flick=[0,0],hi=[];while(t<+N){e.tick();t+=e.span||1;if(t<120)continue;F++;e.feet().forEach(({M},s)=>{const y=H[s].map(i=>{const X=C.x[i*3]-M[3],Y=C.x[i*3+1]-M[7],Z=C.x[i*3+2]-M[11];return M[1]*X+M[5]*Y+M[9]*Z}).sort((a,b)=>a-b),med=y[y.length>>1],mx=y[y.length-1];hi.push(med);if(med>.02)up[s]++;if(mx>.07)flick[s]++})}
hi.sort((a,b)=>a-b);const p=v=>v.map(x=>(x/F*100).toFixed(0)+'%').join('/');console.log(set.padEnd(9),scale,tw,'hem',H.map(h=>h.length).join('/'),'median height over ankle joint mm',(hi[hi.length>>1]*1000).toFixed(0),'p95',(hi[hi.length*.95|0]*1000).toFixed(0),'| half the hem above +20mm (L/R)',p(up),'| any above +70mm',p(flick))}
