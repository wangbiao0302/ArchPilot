const C=require('../src/core'),A=require('../src/architecture'),assert=require('assert'),m=require('../examples/e138/case.json'),q=A.stats(m);
assert.equal(q.rows.length,16);assert.equal(q.conflicts.length,0);assert.equal(q.outlineIssues.length,0);assert.ok(Math.abs(q.usable-89.967867731)<1e-6);assert.ok(Math.abs(q.weighted-93.849920266)<1e-6);assert.ok(Math.abs(q.shell-107.585398277)<1e-6);assert.ok(Math.abs(q.yieldRate-77.960433534)<1e-6);
assert.equal(A.stats({...m,grossArea:null}).yieldRate,null);assert.equal(A.stats({...m,outlines:[]}).shell,null);assert(A.scaleCheck({...m,scaleX:40,scaleY:40}).warning);assert(!A.scaleCheck(m).warning);assert.equal(A.scaleCheck(m).count,4);
const rect=(x,y,X,Y)=>[[x,y],[X,y],[X,Y],[x,Y]],w=(x,y,X,Y)=>({points:rect(x,y,X,Y),id:'W'+x+y});
let t={width:320,height:240,scaleX:10,scaleY:10,calibration:[],walls:[w(30,30,290,50),w(30,190,290,210),w(30,50,50,190),w(270,50,290,190),w(150,50,160,110),w(150,160,160,190)],openings:[],rooms:[],outlines:[]};
assert.equal(A.midAxis(t.walls[4],t).nominal,100);assert.equal(A.midAxis({...t.walls[4],axisSide:'low'},t).at,150);assert.equal(A.midAxis(t.walls[0],t).nominal,200);
assert(A.closureLines(t).some(x=>x.points[0][0]===155));let rooms=A.autoRooms(t,[0,0,320,240]);assert(rooms.rooms.length===2,'gap closure should identify two rooms: '+rooms.rooms.length);
let outline=A.autoOutline(t,[0,0,320,240]);assert(outline,'envelope');console.log('auto outline area',C.mm2(outline.points,t),outline.points);assert(Math.abs(C.mm2(outline.points,t)-3.84)<.2,'rough exterior centerline area');
let raw=new Uint8ClampedArray(320*240*4).fill(255);for(let wall of [...t.walls,w(80,80,130,90)]){let [a,,b]=wall.points;for(let y=a[1];y<b[1];y++)for(let x=a[0];x<b[0];x++)for(let k=0;k<3;k++)raw[(y*320+x)*4+k]=0}
let detected=A.autoWalls(raw,t,[0,0,320,240]);console.log('synthetic walls',detected.walls.length,'raw',detected.rawCount,'filtered',detected.filtered);
assert(detected.walls.length>=4);assert(!detected.walls.some(w=>C.inside([100,85],w.points)),'isolated furniture not accepted');
let wrong={...m,outlines:[...m.outlines,{...m.outlines[0],id:'overlap'}]};assert.equal(A.stats(wrong).shell,null);
assert(A.csv(m).includes('107.585'));console.log('Architecture tests pass:',{actual:q.total,weighted:q.weighted,usable:q.usable,shell:q.shell,yield:q.yieldRate,virtual:A.closureLines(m).length,syntheticOutline:C.mm2(outline.points,t)});
