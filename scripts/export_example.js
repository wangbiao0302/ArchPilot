const C=require('../src/core'),A=require('../src/architecture'),m=require('../examples/e138/case.json'),fs=require('fs'),path=require('path');
let dir=path.join(__dirname,'../examples/e138');
fs.writeFileSync(path.join(dir,'reconstruction.dxf'),C.dxf({...m,axes:A.axisEdges(m),virtual:A.closureLines(m)}));
fs.writeFileSync(path.join(dir,'areas.csv'),A.csv(m));
console.log('Example regenerated.');
