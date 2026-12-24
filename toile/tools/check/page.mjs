// drives the real page in headless Chromium. From the repo root, with three@0.170.0 and playwright installed: node toile/tools/check/page.mjs W H name step step…; a step may be wait:ms, rest, shot:name, key:.., click:sel, theme:dark, drag:x1,y1,x2,y2
import {createServer} from 'http';import {readFile} from 'fs/promises';import {createRequire} from 'module';
const {chromium}=createRequire(process.cwd()+'/')('playwright');const [,,W,H,name,...steps]=process.argv;
const s=createServer(async(q,r)=>{try{let p=q.url.split('?')[0];if(p.endsWith('/'))p+='index.html';const b=await readFile('.'+p);r.setHeader('content-type',{html:'text/html',js:'text/javascript',json:'application/json',css:'text/css',webp:'image/webp'}[p.split('.').pop()]||'application/octet-stream');r.end(b)}catch(e){r.statusCode=404;r.end();if(!/favicon/.test(q.url))console.log('404',q.url)}}).listen(0);
const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});const p=await b.newPage({viewport:{width:+W,height:+H},deviceScaleFactor:+(process.env.DPR||1),hasTouch:!!process.env.TOUCH,colorScheme:process.env.DARK?'dark':'light'});
p.on('console',m=>{const t=m.text();if(!/GPU stall|GL Driver/.test(t))console.log(name,m.type(),t.slice(0,600))});p.on('pageerror',e=>console.log(name,'ERR',e.message,e.stack?.split('\n')[1]));
await p.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**',async r=>r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:await readFile('node_modules/three/'+new URL(r.request().url()).pathname.split('three@0.170.0/')[1])}));
const t0=Date.now(),el=()=>((Date.now()-t0)/1000).toFixed(0)+'s';
await p.goto(`http://localhost:${s.address().port}/toile/`);await p.waitForFunction(()=>window.toile?.last,null,{timeout:40000}).catch(e=>console.log(name,'no start'));
// a slow software renderer: draw less while it runs
await p.evaluate(()=>{if(window.toile)toile.view.limit=6});
for(const q of steps){try{const [k,...r]=q.split(':'),v=r.join(':');
 if(k==='wait')await p.waitForTimeout(+v);else if(k==='rest'){await p.waitForFunction(()=>toile.last?.idle&&toile.view.acc>=toile.view.limit,null,{timeout:+(v||60000)}).catch(()=>console.log(name,'not at rest',el()));}
 else if(k==='shot'){await p.screenshot({path:`${name}${v}.png`,timeout:60000});}else if(k==='click')await p.click(v,{timeout:15000});else if(k==='key')await p.keyboard.press(v);
 else if(k==='drag'){const [a,c,d,e]=v.split(',').map(Number);await p.mouse.move(a,c);await p.mouse.down();for(let i=1;i<=8;i++){await p.mouse.move(a+(d-a)*i/8,c+(e-c)*i/8);await p.waitForTimeout(60)}await p.mouse.up();}
 else if(k==='set'){const [sel,x]=v.split('=');await p.evaluate(([s,x])=>{const e=document.querySelector(s);e.value=x;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))},[sel,x]);}
 else if(k==='js')console.log(name,el(),JSON.stringify(await p.evaluate(v)));}catch(e){console.log(name,q,'FAILED',e.message.split('\n')[0])}}
await b.close();s.close();
