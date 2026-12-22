// Optional real raster regression. Requires ImageMagick with the WebP codec.
'use strict';
const path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process'),R=require('../src/review'),C=require('../src/core'),A=require('../src/architecture');
const file=path.join(__dirname,'../examples/e138/reference.webp');
const raw=execFileSync(process.env.IMAGEMAGICK||'convert',[file,'-depth','8','rgba:-'],{maxBuffer:10000000});
const [w,h]=execFileSync(process.env.IMAGEMAGICK||'convert',[file,'-format','%w %h','info:']).toString().split(' ').map(Number);
assert.equal(raw.length,w*h*4);
const m=R.extract(raw,w,h);
const reference=require('../examples/e138/case.json');
const matches=R.evaluate(reference.rooms,m.rooms);
assert(m.rooms.every(r=>C.valid(r.points)&&r.kind==='未分类'));
for(const [axis,mm] of [['x',7800],['x',9500],['y',14100],['y',15000]]){
  assert(m.calibration.some(d=>d.axis===axis&&d.mm===mm),'missing total '+mm);
}
assert(m.calibration.length>4,'also use intermediate labels');
assert(Math.abs(m.scaleX-16.32)<.1&&Math.abs(m.scaleY-16.36)<.1);
assert(m.scaleProposed&&!m.scaleLocked);
assert.equal(m.outlines.length,0);assert.equal(A.stats(m).usable,null);
assert.equal(m.grossArea,null);assert.equal(m.openings.length,0);
assert.equal(A.stats(m).conflicts.length,0);
assert(matches.length>=10);
assert(C.dxf({...m,virtual:m.pixelClosures}).includes('VIRTUAL_CLOSURE'));
console.log({bands:m.walls.length,regions:m.rooms.length,matches:matches.length,reference:reference.rooms.length});

// The editor adds local naming and provisional outlines after geometry extraction.
const L=require('../src/labels'),S=require('../src/suite');
L.read(raw,m);
assert.equal(m.grossArea,null,'do not infer a gross area from the case name');
assert(m.readNames>=10);
for(const kind of ['设备','阳台','飘窗','卧室','厨卫'])assert(m.rooms.some(r=>r.kind===kind));
const shell=S.derive(m);assert(!shell.reason,shell.reason);
m.outlines=shell.outlines;
assert(A.stats(m).provisional);
assert(Math.abs(A.stats(m).shell-A.stats(reference).shell)<2);
assert.equal(A.stats(m).yieldRate,null);
console.log('Fresh raster',m.readNames,'labels and',m.calibration.length,'spans. Provisional suite',A.stats(m).shell.toFixed(2));
