'use strict';
const assert=require('node:assert/strict');
const C=require('../src/core'),G=require('../src/geometry'),D=require('../src/dimensions');
const R=require('../src/review'),A=require('../src/architecture'),B=require('./geometry_benchmark');
const rect=(x,y,X,Y)=>[[x,y],[X,y],[X,Y],[x,Y]];
const room=rect(5,10,125,110);
const pieces=G.split(room,'y',50);
assert.deepEqual(pieces.map(C.area),[4800,7200]);
assert.equal(C.overlap(...pieces),false);
assert.equal(G.split(room,'y',110),null);
assert.equal(G.split(room,'x',130),null);
let fork=[[0,0],[90,0],[90,90],[70,90],[70,20],[20,20],[20,90],[0,90]];
assert.equal(G.split(fork,'y',35),null);
assert(C.inside(G.labelPoint(fork),fork));
const fake=(axis,mm,len)=>({axis,len,points:[[0,0],axis==='x'?[len,0]:[0,len]],suggestedMm:mm});
const refs=[fake('x',3500,350),fake('x',1500,150),fake('y',2000,200)];
assert.equal(D.propose(refs.slice(0,2),{}),null);
assert.equal(D.propose([...refs.slice(0,2),fake('y',4000,220)],{}),null);
assert.equal(D.propose(refs,{scaleX:11,scaleY:11}),null);
const guess=D.propose(refs,{});
assert.equal(guess.scaleX,10);assert.equal(guess.scaleLocked,false);assert.equal(guess.scaleProposed,true);
let checked=D.calibrate(refs.map(d=>({...d,mm:d.suggestedMm})),guess);
assert.equal(checked.scaleLocked,true);assert.equal(checked.scaleProposed,false);
// Saturated zoning, no furniture, printed uses or dimensions.
const {m,rgba,gt}=B.fixture({layout:'three',w:680,h:560,t:12});
for(let i=0;i<m.width*m.height;i++){
  if(rgba[i*4]===255&&gt.some(r=>C.inside([i%m.width,Math.floor(i/m.width)],r))){
    rgba.set([160,199,246,255],4*i)
  }
}
const local=R.extract(rgba,m.width,m.height);
assert(local.geometryQuality.color);
assert.equal(R.evaluate(gt.map(points=>({points})),local.rooms).length,3);
assert.equal(local.scaleX,null);assert.equal(A.stats(local).total,null);
assert.equal(local.openings.length,0);
assert(R.evaluate([{points:room},{points:room}],[{points:room}]).length===1);
Object.assign(local.rooms[0],{kind:'公共',geometryEvidence:'confirmed',name:'Human'});
G.attachSemantics(local,{rooms:[{kind:'设备',name:'Machine',points:local.rooms[0].points}]});
assert.equal(local.rooms[0].name,'Human');
assert.equal(G.rebuild(rgba,{...m,...checked}).model.scaleX,10);
console.log('Colour fill, missing dimensions, scale preservation, manual review, cut safety and one-to-one matches passed');
