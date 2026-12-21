/* Reproducible original synthetic images. No hard-coded result or image-specific
   logic inside the reconstruction engine. Ground truth exists only here. */
'use strict';
const G=require('../src/geometry'),C=require('../src/core'),A=require('../src/architecture');
const assert=require('node:assert/strict');
function fixture(spec){
 const w=spec.w||600,h=spec.h||460,x0=Math.round(w*.12),y0=Math.round(h*.12),X=Math.round(w*.88),Y=Math.round(h*.88),mx=Math.round((x0+X)/2),my=Math.round((y0+Y)/2),t=spec.t||10,half=t/2,bg=spec.bg||255;
 const rgba=new Uint8ClampedArray(w*h*4).fill(255);
 for(let i=0;i<w*h;i++)for(let c=0;c<3;c++)rgba[i*4+c]=bg;
 const fill=(x,y,X,Y,v)=>{for(let j=Math.max(0,Math.round(y));j<Math.min(h,Math.round(Y));j++)for(let i=Math.max(0,Math.round(x));i<Math.min(w,Math.round(X));i++){let k=(j*w+i)*4;rgba[k]=rgba[k+1]=rgba[k+2]=v}};
 const v=spec.gray??12,stroke=Math.max(1,Math.round(t*.15));
 const block=(x,y,X,Y)=>{if(!spec.outline)fill(x,y,X,Y,v);else{fill(x,y,X,y+stroke,v);fill(x,Y-stroke,X,Y,v);fill(x,y,x+stroke,Y,v);fill(X-stroke,y,X,Y,v)}};
 const H=(y,a,b,gap=0)=>{if(!gap)block(a,y-half,b,y+half);else{let mid=(a+b)/2;block(a,y-half,mid-gap/2,y+half);block(mid+gap/2,y-half,b,y+half)}};
 const V=(x,a,b,gap=0)=>{if(!gap)block(x-half,a,x+half,b);else{let mid=(a+b)/2;block(x-half,a,x+half,mid-gap/2);block(x-half,mid+gap/2,x+half,b)}};
 const g=spec.door?Math.round(t*4):0;
 const rect=(x,y,X,Y)=>[[x,y],[X,y],[X,Y],[x,Y]];
 let gt=[];
 if(spec.layout==='blank'){}
 else if(spec.layout==='L'){H(y0,x0-half,X+half);V(x0,y0-half,Y+half);H(Y,x0-half,mx+half);V(mx,my-half,Y+half);H(my,mx-half,X+half);V(X,y0-half,my+half);gt=[[[x0+half,y0+half],[X-half,y0+half],[X-half,my-half],[mx-half,my-half],[mx-half,Y-half],[x0+half,Y-half]]]}
 else {
 H(y0,x0-half,X+half);H(Y,x0-half,X+half,spec.entry?g:0);V(x0,y0-half,Y+half);V(X,y0-half,Y+half);
 if(spec.layout==='one')gt=[rect(x0+half,y0+half,X-half,Y-half)];
 else {V(mx,y0+half,Y-half,g);let a=rect(x0+half,y0+half,mx-half,Y-half),b=rect(mx+half,y0+half,X-half,Y-half);
 if(spec.layout==='two')gt=[a,b];else if(spec.layout==='three'){H(my,mx+half,X-half,g);gt=[a,rect(mx+half,y0+half,X-half,my-half),rect(mx+half,my+half,X-half,Y-half)]}else{H(my,x0+half,mx-half,g);H(my,mx+half,X-half,g);gt=[rect(x0+half,y0+half,mx-half,my-half),rect(x0+half,my+half,mx-half,Y-half),rect(mx+half,y0+half,X-half,my-half),rect(mx+half,my+half,X-half,Y-half)]}}
 }
 if(spec.clutter||spec.heavy)for(let p of gt){let b=[Math.min(...p.map(q=>q[0])),Math.min(...p.map(q=>q[1])),Math.max(...p.map(q=>q[0])),Math.max(...p.map(q=>q[1]))];let [a,b0,c,d]=b;let cx=a+(c-a)*.25,cy=b0+(d-b0)*.25,rx=Math.min((c-a)*.18,38),ry=Math.min((d-b0)*.13,26);for(let k=0;k<2;k++){let xx=cx+k*rx*1.2;if(spec.heavy)fill(xx,cy,xx+rx,cy+ry,90);fill(xx,cy,xx+rx,cy+2,80);fill(xx,cy+ry,xx+rx,cy+ry+2,80);fill(xx,cy,xx+2,cy+ry,80);fill(xx+rx,cy,xx+rx+2,cy+ry,80)}}
 if(spec.symbols)for(let p of gt){let c=C.centroid(p);for(let k=0;k<8;k++){let x=c[0]-20+k*5,y=c[1]-5;fill(x,y,x+2,y+9,60);fill(x,y,x+4,y+1,60)}}
 if(spec.noise){let seed=123;for(let i=0;i<w*h*.01;i++){seed=(seed*1664525+1013904223)>>>0;let k=(seed%(w*h))*4;rgba[k]=rgba[k+1]=rgba[k+2]=100+(seed%100)}}
 if(spec.decor){fill(w*.05,h*.04,w*.53,h*.04+2,120);fill(w*.06,h*.07,w*.45,h*.07+1,80);fill(w*.15,h*.93,w*.85,h*.93+1,130)}
 const m={name:spec.id,width:w,height:h,scaleX:spec.scale||null,scaleY:spec.scale||null,calibration:[],walls:[],rooms:[],openings:[],outlines:[],grossArea:null};
 return {m,rgba,gt}
}
function iou(p,q,w,h){let a=0,b=0;const bounds=[Math.min(...p.map(x=>x[0]),...q.map(x=>x[0])),Math.min(...p.map(x=>x[1]),...q.map(x=>x[1])),Math.max(...p.map(x=>x[0]),...q.map(x=>x[0])),Math.max(...p.map(x=>x[1]),...q.map(x=>x[1]))];for(let y=bounds[1]+.5;y<bounds[3];y+=3)for(let x=bounds[0]+.5;x<bounds[2];x+=3){let i=C.inside([x,y],p),j=C.inside([x,y],q);if(i||j)b++;if(i&&j)a++}return b?a/b:0}
function match(gt,rooms,w,h){
 let pairs=[];for(let i=0;i<gt.length;i++)for(let j=0;j<rooms.length;j++){let x=iou(gt[i],rooms[j].points,w,h);if(x>=.7)pairs.push({i,j,iou:x,error:Math.abs(C.area(rooms[j].points)/C.area(gt[i])-1)})}
 pairs.sort((a,b)=>b.iou-a.iou);let u=new Set(),v=new Set(),accepted=[];for(let p of pairs)if(!u.has(p.i)&&!v.has(p.j)){accepted.push(p);u.add(p.i);v.add(p.j)}return accepted;
}
const specs=[
 {id:'01-empty',layout:'one'}, {id:'02-two',layout:'two'}, {id:'03-three',layout:'three'}, {id:'04-four',layout:'four'},
 {id:'05-door',layout:'two',door:true}, {id:'06-three-door',layout:'three',door:true}, {id:'07-four-door',layout:'four',door:true},
 {id:'08-open-L',layout:'L'}, {id:'09-clutter',layout:'two',clutter:true}, {id:'10-clutter-open-L',layout:'L',clutter:true},
 {id:'11-low-contrast',layout:'three',gray:155,bg:235}, {id:'12-thin-wall',layout:'two',t:5}, {id:'13-thick-wall',layout:'three',t:17},
 {id:'14-small-image',layout:'two',w:300,h:230,t:5}, {id:'15-large-image',layout:'four',w:1000,h:750,t:16},
 {id:'16-scan-noise',layout:'three',noise:true,gray:70}, {id:'17-marketing-margin',layout:'two',decor:true,clutter:true},
 {id:'18-outlined-walls',layout:'two',outline:true,t:12}, {id:'19-outlined-door',layout:'three',outline:true,t:12,door:true},
 {id:'20-blank',layout:'blank',decor:true,noise:true},
 {id:'21-exterior-entry',layout:'two',door:true,entry:true}, {id:'22-known-scale',layout:'four',scale:15,clutter:true},
 {id:'23-solid-furniture',layout:'three',heavy:true}, {id:'24-symbols-and-noise',layout:'three',symbols:true,clutter:true,noise:true},
 {id:'25-low-res-outline',layout:'two',outline:true,w:300,h:230,t:6}, {id:'26-outer-entry-low-contrast',layout:'three',entry:true,door:true,gray:170,bg:235,t:12}
];
function benchmark(){
 const report=[];for(let spec of specs){let {m,rgba,gt}=fixture(spec),r=G.run(rgba,m),matches=match(gt,r.rooms,m.width,m.height),mean=matches.length?matches.reduce((s,x)=>s+x.error,0)/matches.length:null;
 assert(r.rooms.every(x=>C.valid(x.points)));assert(r.rooms.every(x=>x.kind==='未分类'));
 assert.equal(r.scaleX,m.scaleX);assert.equal(r.scaleY,m.scaleY);assert.equal(r.outlines.length,0);assert.equal(r.grossArea,null);
 assert.equal(r.openings.length,0,'virtual closures must not be physical windows/doors');
 if(!m.scaleX){assert.equal(A.stats(r).total,null,'unscaled plan may not claim square metres');assert.throws(()=>C.dxf(r));let d=C.dxf(r,{unitless:true});assert(d.includes('$INSUNITS\r\n70\r\n0'));assert(!d.includes(' m2'))}
 else if(r.rooms.length){let q=A.stats(r);assert(q.total>0);assert.equal(q.usable,null);assert.equal(q.weighted,null);let p=r.rooms[0].points,copy=JSON.stringify(p);let sem=G.attachSemantics(r,{rooms:[{kind:'卧室',name:'卧室',points:p}]});assert.equal(sem.rooms[0].kind,'卧室');assert.equal(JSON.stringify(sem.rooms[0].points),copy);assert.equal(A.stats(sem).usable,null);sem.rooms[0].geometryEvidence='confirmed';assert(A.stats(sem).usable>0);r.rooms[0].geometryEvidence='closed';r.rooms[0].kind='未分类'}

 report.push({case:spec.id,truth:gt.length,candidates:r.rooms.length,matched:matches.length,meanRelativeAreaError:mean,wallCandidates:r.walls.length,virtual:r.pixelClosures.length});
 }return report
}
if(require.main===module){const report=benchmark();console.table(report.map(x=>({...x,meanRelativeAreaError:x.meanRelativeAreaError===null?'—':(x.meanRelativeAreaError*100).toFixed(2)+'%'})));const sums=k=>report.reduce((s,x)=>s+x[k],0);console.log('total',sums('truth'),sums('candidates'),sums('matched'));assert.equal(report.find(x=>x.case==='20-blank').candidates,0);assert.equal(sums('matched'),64);assert.equal(sums('candidates'),64);}
module.exports={fixture,specs,match,iou,benchmark};
