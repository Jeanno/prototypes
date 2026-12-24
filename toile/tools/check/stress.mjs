// extreme material values and live edits: nothing may blow up
import {engine,stats as F} from './lib.mjs';import {POSES} from '../../src/poses.js';
const only=process.argv[2];const lo={density:.025,bend:4e-7,stretch:50,shear:8.3,thick:.0004,mu:.02},hi={density:.9,bend:5e-4,stretch:3300,shear:1000,thick:.007,mu:1};
const T={
 light:[['shirt','pleats'],lo],heavy:[['shirt','pleats'],hi],lightstretch:[['dress'],{density:.025,stretch:50,shear:8.3}],heavystretch:[['tee','jeans'],{density:.9,stretch:50,shear:8.3}],stiffcoat:[['sweater','trousers','coat'],hi],thickrobe:[['robe','sash'],{thick:.007,mu:0.02}],
 edits:[['shirt','pleats'],{},'edits'],box:[['shirt','boxpleats'],{},'edits'],inv:[['shirt','invpleats'],{},'edits'],acc:[['shirt','accordion'],{},'edits'],wind:[['circle','tee'],{},'wind'],pull:[['shirt','pleats'],{},'pull'],body:[['tee','jeans'],{},'body']};
for(const [k,[types,mat,act]] of Object.entries(T)){if(only&&!only.split(',').includes(k))continue;const e=engine(),items=types.map(type=>({type,mat}));
 e.configure({shape:{},items,tuck:true,quality:'normal',pose:e.rig?.build?.(POSES.walk)||{q:{},offset:[0,0,0],curlL:.2,curlR:.2},motion:act?null:'walk',wind:{w:[0,0,0],gust:.5},detail:false,shoes:'walk'});let f=0,bad=0,vm=0;const t0=performance.now();
 while(performance.now()-t0<(act?26000:18000)&&f<330){if(!e.tick()&&!act)break;f++;
  if(act==='edits'){if(f===150)e.alter(items.map(i=>/pleats|accordion/.test(i.type)?{...i,params:{length:60}}:{...i,params:{ease:34,sleeve:30}}));if(f===200)e.alter(items.map(i=>({...i,fabric:'silk'})));if(f===240)e.alter(items.map(i=>/pleats|accordion/.test(i.type)?{...i,params:{pleats:14}}:i))}
  if(act==='wind'&&f===140)e.setWind([7,0,3],1);
  if(act==='pull'){if(f===150)e.grab({id:1,garment:e.list.findIndex(g=>g.type==='pleats'),at:[.25,.72,.05]});if(f>150&&f<200)e.pull({id:1,to:[.25+(f-150)*.006,.72+(f-150)*.002,.05]});if(f===260)e.setPose(e.rig.build(POSES.reach))}
  if(act==='body'){if(f===140)e.reshape({sex:1,weight:.8,muscle:.5});if(f===230)e.reshape({sex:0,weight:-1,legs:1.2,head:.8})}
  const x=e.cloth.x;for(let i=0;i<x.length;i+=97)if(!(Math.abs(x[i])<3)){bad++;break}}
 console.log(k.padEnd(12),'frames',f,'bad',bad,'grabs',e.grabPoints().map(g=>g.slice(1).map(v=>v.toFixed(2)).join()).join(' '),F(e.cloth.stats()),((performance.now()-t0)/f).toFixed(0)+'ms')}
