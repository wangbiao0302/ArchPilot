const assert=require('node:assert/strict'),C=require('../src/core'),A=require('../src/architecture'),AI=require('../src/ai');
const base={name:'Synthetic',width:1000,height:1000,calibration:[],scaleX:null,scaleY:null,rooms:[],walls:[],openings:[],outlines:[]};
const p=[[100,100],[500,100],[500,500],[100,500]];
const raw={dimensions:[{axis:'x',mm:8000,p:[[100,900],[900,900]]},{axis:'y',mm:8000,p:[[950,100],[950,900]]}],grossArea:30,walls:[{box:[90,90,110,500]},{box:[300,300,450,450]}],rooms:[{name:'客厅',kind:'公共',p},{name:'duplicate',kind:'公共',p}],openings:[{kind:'door',p:[[100,200],[100,280]]}],outlines:[{kind:'主体',p}],notes:[]};
let m=AI.normalize(raw,base);assert.equal(m.scaleX,10);assert.equal(m.scaleY,10);assert.equal(m.scaleLocked,false);assert.equal(m.rooms.length,1);assert.equal(m.walls.length,1);assert.equal(m.outlines[0].provisional,true);assert.equal(A.stats(m).usable,16);assert.equal(A.stats(m).shell,16);assert.equal(m.aiReview,true);assert.equal(A.midAxis(m.walls[0],m).nominal,200);
let bad=AI.normalize({...raw,dimensions:[raw.dimensions[0]]},base);assert.equal(bad.scaleX,null);assert.equal(A.stats(bad).usable,null);
bad=AI.normalize({...raw,dimensions:[raw.dimensions[0],{...raw.dimensions[1],mm:12000}]},base);assert.equal(bad.scaleX,null);
assert.throws(()=>AI.normalize({...raw,walls:[],rooms:[]},base));
assert.throws(()=>AI.endpoint('http://example.com'));assert.throws(()=>AI.endpoint('https://fake.workers.dev.example.com'));
assert.equal(AI.endpoint('https://archpilot.example.workers.dev/'),'https://archpilot.example.workers.dev');
console.log('AI geometry: coordinate transform, independent dimension checks, duplicate rejection, provisional area, URL restriction passed');

(async()=>{
 const events=[{type:'progress',phase:'waiting',elapsed:0},{type:'progress',phase:'generating',elapsed:21},{type:'result',result:raw,remaining:1}];
 const bytes=new TextEncoder().encode(events.map(x=>JSON.stringify(x)+'\n').join(''));
 global.fetch=async(url,opts)=>{assert.equal(JSON.parse(opts.body).progress,true);let offset=0;return new Response(new ReadableStream({pull(c){if(offset>=bytes.length)return c.close();c.enqueue(bytes.slice(offset,offset+=9))}}),{headers:{'Content-Type':'application/x-ndjson'}})};
 let progress=[];let r=await AI.request('https://test.workers.dev','/analyze','AP-test',{image:'test'},e=>progress.push(e.phase));assert.deepEqual(progress,['waiting','generating']);assert.deepEqual(r.result,raw);
 global.fetch=async()=>new Response('{"type":"error","error":"MODEL_TIMEOUT"}\n',{headers:{'Content-Type':'application/x-ndjson'}});await assert.rejects(AI.request('https://test.workers.dev','/analyze','AP-test',{image:'test'}),/MODEL_TIMEOUT/);
 global.fetch=async()=>new Response('{"type":"progress","phase":"waiting"}\n',{headers:{'Content-Type':'application/x-ndjson'}});await assert.rejects(AI.request('https://test.workers.dev','/analyze','AP-test',{image:'test'}),/意外结束/);
 global.fetch=async()=>new Response(JSON.stringify({result:raw}),{headers:{'Content-Type':'application/json'}});assert.deepEqual((await AI.request('https://test.workers.dev','/analyze','AP-test',{image:'test'})).result,raw);
 console.log('AI transport: fragmented progress, complete results, explicit errors, truncated connection and old backend compatibility passed');
})().catch(e=>{console.error(e);process.exitCode=1});
