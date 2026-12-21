const assert=require('node:assert/strict'),C=require('../src/core'),A=require('../src/architecture'),AI=require('../src/ai'),H=require('../src/hybrid');
const rect=(x,y,X,Y)=>[[x,y],[X,y],[X,Y],[x,Y]];
const width=400,height=300,roi=[40,30,360,270],base={width,height,name:'synthetic',scaleX:null,scaleY:null,calibration:[],rooms:[],walls:[],openings:[],outlines:[]};
// Two rooms with a door gap; distinct dark wall bands and isolated furniture.
const pixels=new Uint8ClampedArray(width*height*4).fill(255);
const walls=[rect(50,40,350,60),rect(50,240,350,260),rect(50,60,70,240),rect(330,60,350,240),rect(195,60,205,125),rect(195,185,205,240)];
for(const p of [...walls,rect(100,85,145,95)])for(let y=p[0][1];y<p[2][1];y++)for(let x=p[0][0];x<p[2][0];x++)for(let k=0;k<3;k++)pixels[(y*width+x)*4+k]=0;
const pt=([x,y])=>[(x-roi[0])*1000/(roi[2]-roi[0]),(y-roi[1])*1000/(roi[3]-roi[1])];
const poly=p=>p.map(pt),b=(x,y,X,Y)=>[...pt([x,y]),...pt([X,Y])];
const raw={dimensions:[{axis:'x',mm:2800,p:poly([[60,35],[340,35]])},{axis:'y',mm:2000,p:poly([[45,50],[45,250]])}],grossArea:6,walls:[],rooms:[{name:'卧室',kind:'卧室',box:b(73,62,193,237)},{name:'客厅',kind:'公共',box:b(207,62,327,237)}],openings:[{kind:'door',p:poly([[200,125],[200,185]])}],outlines:[{kind:'主体',p:poly(rect(60,50,340,250))}],notes:['广告文本不应进入反馈']};
let next=AI.normalize(raw,base,roi,{allowEmpty:true});assert(Math.abs(next.scaleX-10)<1e-8);assert(Math.abs(next.scaleY-10)<1e-8);assert.equal(next.rooms.length,2);assert(!next.aiNotes.join('').includes('广告文本'));
let m=H.reconstruct(pixels,next,roi);console.log('synthetic hybrid:',m.hybridQuality,A.stats(m).usable,A.stats(m).shell);
assert(m.walls.length>=4);assert(m.rooms.length===2);assert(A.stats(m).conflicts.length===0);assert(m.openings.length===1);assert(A.stats(m).shell>5&&A.stats(m).shell<6);assert(A.stats(m).usable>4&&A.stats(m).usable<5);assert(C.dxf({...m,axes:A.axisEdges(m)}).includes('WALL_AXIS_200'));
assert(!m.walls.some(w=>C.inside([120,90],w.points)),'isolated furniture');
let empty=AI.normalize({...raw,rooms:[],dimensions:[],openings:[],outlines:[]},base,roi,{allowEmpty:true});let partial=H.reconstruct(pixels,empty,roi);assert(partial.walls.length>0);assert.equal(partial.scaleX,null);assert.equal(A.stats(partial).usable,null);assert.equal(A.stats(partial).shell,null);
assert.throws(()=>C.dxf(partial),/比例/);
let single=AI.normalize({...raw,dimensions:[raw.dimensions[0]]},base,roi,{allowEmpty:true});assert.equal(single.scaleX,null);assert.equal(single.calibration.length,1);
let wrong=H.reconstruct(pixels,{...next,outlines:[{id:'small',kind:'主体',points:rect(60,50,180,250)}]},roi);assert.equal(wrong.outlines.length,0);
console.log('Hybrid: crop-normalized coordinates, independent calibration, real pixel wall extraction, furniture isolation, semantic room matching, invalid footprint refusal, no fabricated scale, DXF gate passed');
