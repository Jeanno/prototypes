// every Fit preset: data within the sliders' limits, then the cloth, dressed afresh for each preset as on the page. node fits.mjs part of [garments]; "data" checks the table only
import {engine} from './lib.mjs';import {tangle} from './tangle.mjs';globalThis.document={createElement:()=>({getContext:()=>({})})};
const {POSES}=await import('../../src/poses.js'),{GARMENTS}=await import('../../src/garments.js'),{HATS}=await import('../../src/hats.js'),{FITS,moves,chosen,choose,cutOf}=await import('../../src/fits.js');
let wrong=0;const no=t=>{wrong++;console.log('!! '+t)};
for(const k of [...Object.keys(GARMENTS),...Object.keys(HATS).map(h=>'hat-'+h)]){if(!FITS[k]){no(k+' has no presets');continue}const G=cutOf(k),used=new Set();
 for(const [r,c] of Object.entries(FITS[k])){for(const q of moves(c)){if(used.has(q))no(`${k}: two rows move ${q}`);used.add(q)}
  if(!chosen(k,r,{}))no(`${k} ${r}: nothing matches the garment as designed`);
  for(const [n,v] of Object.entries(c)){for(const [q,x] of Object.entries(v)){const p=G.params.find(p=>p.key===q);if(!p||x<p.min||x>p.max||Math.abs((x-p.min)/p.step-Math.round((x-p.min)/p.step))>1e-6)no(`${k} ${r} ${n}: ${q} ${x} is not on its slider`);if(x===G.def[q])no(`${k} ${r} ${n}: ${q} is already the garment's own`)}
   const P={};choose(k,r,n,P);if(chosen(k,r,P)!==n)no(`${k} ${r} ${n}: does not show as chosen`)}}}
console.log('table: wrong',wrong);if(process.argv[2]==='data')process.exit(wrong?1:0);
const [,,part,of,only]=process.argv,keys=only?only.split(','):Object.keys(GARMENTS).filter((_,i)=>i%of===+part);
const E=.15,look=e=>{const C=e.cloth;let bad=0,st=0,deep=0;for(let i=0;i<C.n*3;i++)if(!Number.isFinite(C.x[i]))bad++;for(let q=0;q<C.eL.length;q++){const a=C.eI[q*2]*3,c=C.eI[q*2+1]*3;if(Math.hypot(C.x[a]-C.x[c],C.x[a+1]-C.x[c+1],C.x[a+2]-C.x[c+2])/C.eL[q]>1+E)st++}
 for(let i=0;i<C.n;i++)if(C.hasC[i]){const q=i*9;if((C.x[i*3]-C.cp[q])*C.cp[q+3]+(C.x[i*3+1]-C.cp[q+1])*C.cp[q+4]+(C.x[i*3+2]-C.cp[q+2])*C.cp[q+5]<-.004)deep++}let lo=9,hi=-9;for(let i=0;i<C.n;i++){lo=Math.min(lo,C.x[i*3+1]);hi=Math.max(hi,C.x[i*3+1])}const T=tangle(C),n=C.eL.length;return{bad,st:st/n*100,deep,tan:(T.self+T.cross)/n*100,lo,hi}};
const run=e=>{let f=0;while(f<420&&e.tick())f++;return f};
for(const k of keys){const e=engine(),it=p=>[{type:k,params:p}];e.setShape({});e.setPose(e.rig.build(POSES.contrapposto));e.dress(it({}),true,'normal');e.setShoes('walk');let f=run(e);const o=look(e);
 const say=(n,f,s)=>console.log(((s.bad||f>=420||s.st>o.st+2||s.deep>o.deep+25||s.tan>o.tan+1.5||s.hi<o.hi-.06)?'!! ':'ok ')+(k+' '+n).padEnd(34),'still',f,'nan',s.bad,'stretch%',s.st.toFixed(1),'sunk',s.deep,'tangle%',s.tan.toFixed(1),s.lo.toFixed(2)+'-'+s.hi.toFixed(2));say('as designed',f,o);
 const all=Object.entries(FITS[k]).flatMap(([r,c])=>Object.keys(c).filter(n=>Object.keys(c[n]).length).map(n=>[r,n]));
 for(const [r,n] of all){const P={};choose(k,r,n,P);e.dress(it(P),true);f=run(e);say(r+' '+n,f,look(e))}
 // the largest and the smallest of everything at once
 for(const at of [0,-1]){const P={};for(const [r,c] of Object.entries(FITS[k]))choose(k,r,Object.keys(c).at(at),P);e.dress(it(P),true);f=run(e);say(at?'last of each row':'first of each row',f,look(e))}}
