const assert=require('assert'),fs=require('fs');global.window=global;window.CASE=require('../examples/e138/case.json');window.CASE_IMAGE='data:image/webp;base64,'+fs.readFileSync(require('path').join(__dirname,'../examples/e138/reference.webp')).toString('base64');window.Recon=require('../src/core.js');window.Arch=require('../src/architecture.js');window.ArchHybrid=require('../src/hybrid.js');window.ArchGeometry=require('../src/geometry.js');window.ArchDimensions=require('../src/dimensions.js');window.ArchLabels=require('../src/labels.js');window.ArchSuite=require('../src/suite.js');window.ArchAI={...require('../src/ai.js'),request:async(url,path)=>path==='/access'?{remaining:2,expiresAt:Date.now()+10000}:{remaining:1,result:{dimensions:[],grossArea:null,walls:[],rooms:[{name:'测试卧室',kind:'卧室',box:[100,100,300,300]}],openings:[],outlines:[],notes:[]}}};global.confirm=()=>true;
let pixels=null;
let elements={},make=(tag='div')=>({tagName:tag.toUpperCase(),children:[],dataset:{},style:{},classList:{toggle(){}},value:'',checked:false,disabled:false,clientWidth:800,clientHeight:720,width:800,height:720,append(...xs){this.children.push(...xs)},replaceChildren(...xs){this.children=xs},addEventListener(n,fn){this[n]=fn},toDataURL(){return "data:image/jpeg;base64,AQID"},getBoundingClientRect(){return {left:0,top:0}},getContext(){return new Proxy({getImageData:()=>({data:pixels||new Uint8ClampedArray(830*1160*4).fill(255)})},{get:(o,k)=>o[k]||(()=>{})})},click(){this.onclick?.()},remove(){},setPointerCapture(){}});
global.document={getElementById(k){return elements[k]||(elements[k]=make())},querySelectorAll(s){return []},createElement:make,createTextNode:s=>s,body:make()};
global.Image=class{constructor(){this.complete=true;this.naturalWidth=830;this.naturalHeight=1160;}set src(v){this.onload?.()}};
global.ResizeObserver=class{constructor(f){this.f=f}observe(){this.f()}};
global.addEventListener=()=>{};document.getElementById('opacity').value='64';document.getElementById('showOutline').checked=true;document.getElementById('showAxes').checked=true;document.getElementById('gap').value='12';document.getElementById('thr').value='120';document.getElementById('minLen').value='35';
require('../src/app.js');assert.equal(elements.selectedArea.textContent,'97.73');assert.equal(elements.allArea.textContent,'105.81');assert.equal(elements.shellArea.textContent,'107.59');assert.equal(elements.yieldRate.textContent,'78.0%');assert.equal(elements.sx.readOnly,true);elements.sx.value='40';elements.sx.onchange();assert.equal(elements.shellArea.textContent,'107.59');assert.equal(elements.sx.value,'16.32302');
const firstRow=elements.rows.children[0];
const field=firstRow.children[2].children[0];
field.value='后勤设备';field.onchange();
assert.equal(elements.rows.children[0].children[2].children[0].value,'后勤设备');
elements.undo.click();
elements.checkAll.checked=false;elements.checkAll.onchange();
assert.equal(elements.selectedArea.textContent,'0.00');
assert.equal(elements.shellArea.textContent,'107.59');
assert.equal(elements.yieldRate.textContent,'78.0%');
elements.resetPicks.click();assert.equal(elements.selectedArea.textContent,'97.73');
elements.focusDims.click();assert(elements.dimReview.open);
elements.dimApply.click();assert(!elements.dimReview.open);
elements.undo.click();
elements.grossArea.value='';elements.grossArea.onchange();assert.equal(elements.yieldRate.textContent,'—');elements.undo.click();assert.equal(elements.yieldRate.textContent,'78.0%');elements.outlineRows.children[0].click();assert(elements.inspectBody.children[0].textContent.includes('F01'));elements.rows.children[1].onclick();assert(elements.inspectBody.children[0].textContent.includes('R02'));
elements.lockScale.click();assert.equal(elements.sx.readOnly,false);elements.sx.value='40';elements.sx.onchange();assert.equal(elements.exportDxf.disabled,true);
elements.restoreScale.click();assert.equal(elements.sx.readOnly,true);assert.equal(elements.exportDxf.disabled,false);console.log('restored shell',elements.shellArea.textContent);assert(Math.abs(parseFloat(elements.shellArea.textContent)-107.59)<.06);
console.log('Mock UI: independent area totals, gross optional, scale lock/invalidation, restoration and outline selection passed');

(async()=>{
  elements.aiEndpoint.value='https://mock.workers.dev';elements.aiCode.value='test-invitation';
  await elements.aiCheck.onclick();assert.equal(elements.aiAnalyze.disabled,false);
  await elements.aiAnalyze.onclick();assert.equal(elements.aiApply.disabled,false);assert.match(elements.aiStatus.textContent,/部分识别/);assert.match(elements.canvasInfo.textContent,/候选预览/);
  assert.equal(elements.roomCount.textContent,'16 个区域','preview must not overwrite current model');
  elements.aiPreview.onclick();assert(!elements.canvasInfo.textContent.includes('候选预览'));elements.aiPreview.onclick();
  elements.aiApply.onclick();assert.equal(elements.roomCount.textContent,'1 个区域');assert.equal(elements.selectedArea.textContent,'—','unsupported room hint must not count as area');assert.equal(elements.shellArea.textContent,'—');
  elements.undo.click();assert.equal(elements.roomCount.textContent,'16 个区域');
  assert.equal(elements.autoRebuild.disabled,false);
  // Blank raster is deliberately unable to replace the reviewed geometry.
  elements.autoRebuild.click();assert.equal(elements.roomCount.textContent,'16 个区域');
  console.log('Mock UI: offline action available, blank input preserves current geometry');
  if(process.env.ARCHPILOT_RASTER==='1'){
    const file=require('node:path').join(__dirname,'../examples/e138/reference.webp');
    pixels=require('node:child_process').execFileSync(process.env.IMAGEMAGICK||'convert',[file,'-depth','8','rgba:-'],{maxBuffer:1e7});
    elements.sample.click();elements.autoRebuild.click();
    assert.equal(elements.roomCount.textContent,'12 个区域');
    assert(elements.dimReview.open&&elements.xMm.value&&elements.yMm.value);
    assert.notEqual(elements.shellArea.textContent,'—');
    assert.notEqual(elements.yieldRate.textContent,'—');
    console.log('Reviewed image re-run with its locked scale',elements.shellArea.textContent,elements.yieldRate.textContent);
    elements.dimApply.click();assert(!elements.dimReview.open);
    assert.equal(elements.shellArea.textContent,'108.10');
    elements.undo.click();elements.undo.click();
    assert.equal(elements.shellArea.textContent,'107.59');
  }
  console.log('Mock UI: partial candidate preview, adoption, estimate indicator, withheld suite area and undo passed');
})().catch(e=>{console.error(e);process.exitCode=1});
