/* Provisional wall-axis envelope for orthogonal, labelled rooms.
   Collapse the two inner wall faces onto supported wall axes, assemble cells
   and trace the union. The user's net-area checkboxes never enter this path. */
(function(root){
'use strict';
const C=typeof module!=='undefined'?require('./core'):root.Recon;
const A=typeof module!=='undefined'?require('./architecture'):root.Arch;
function grid(m,k,t){
  const candidates=[];
  for(const wall of m.walls){
    const a=A.midAxis(wall,m);
    if(a.h!==!!k||a.widthPx<t*.2)continue;
    candidates.push({x:a.at,weight:(a.end-a.start)*Math.min(1,a.widthPx/t)**2})
  }
  for(const line of [...(m.pixelClosures||[]),...m.openings]){
    const [a,b]=line.points;
    if(Math.abs(a[k]-b[k])>t*.4||Math.abs(a[1-k]-b[1-k])<t*1.4)continue;
    candidates.push({x:(a[k]+b[k])/2,weight:.04*Math.abs(a[1-k]-b[1-k])})
  }
  // Two glazed faces and a wall often belong to the same projected axis.
  const refs=[];
  for(const c of candidates.sort((a,b)=>b.weight-a.weight)){
    if(!refs.some(r=>Math.abs(r-c.x)<=t*1.2))refs.push(c.x);
  }
  const values=new Set(m.rooms.flatMap(r=>r.points.map(p=>p[k])));
  const snap=new Map();
  for(const v of values){
    const r=refs.reduce((a,b)=>Math.abs(b-v)<Math.abs(a-v)?b:a,Infinity);
    if(Math.abs(r-v)<=t*1.04)snap.set(v,r)
  }
  // Interior functional cuts need not imply a new wall.
  for(const v of values)if(!snap.has(v))snap.set(v,v);
  const coords=[...new Set(snap.values())].sort((a,b)=>a-b);
  return {coords,index:x=>coords.indexOf(snap.get(x)),refs}
}
function trace(cells){
  if(!cells.length)return [];
  const edges=new Map(),edge=(a,b)=>{const x=a.join(),y=b.join();if(edges.has(y+'>'+x))edges.delete(y+'>'+x);else edges.set(x+'>'+y,[a,b])};
  for(const [x,y] of cells){
    let p=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]];
    for(let i=0;i<4;i++)edge(p[i],p[(i+1)%4])
  }
  const step=new Map();
  for(const [a,b] of edges.values()){
    if(step.has(a.join()))return null;
    step.set(a.join(),[a,b])
  }
  const out=[];
  while(step.size){
    const start=step.keys().next().value,loop=[];
    let key=start;
    do{
      const pair=step.get(key);if(!pair)return null;
      step.delete(key);loop.push(pair[0]);key=pair[1].join();
    }while(key!==start)
    out.push(loop.filter((v,i)=>{const a=loop[(i+loop.length-1)%loop.length],b=loop[(i+1)%loop.length];return a[0]!==b[0]&&a[1]!==b[1]}))
  }
  return out;
}
function derive(m){
  const fail=reason=>({outlines:[],reason});
  if(!m.rooms.length||!m.walls.length||m.rooms.length>100)return fail('需要完整的房间和外墙。');
  if(m.geometryQuality?.cropped)return fail('仅处理了局部图纸，请复核完整外墙。');
  if(m.rooms.some(r=>r.geometryEvidence==='hint'||!C.valid(r.points)||r.points.some((p,i)=>{const q=r.points[(i+1)%r.points.length];return Math.min(Math.abs(q[0]-p[0]),Math.abs(q[1]-p[1]))>.3})))return fail('存在斜边或未闭合区域，请手动核对外轮廓。');
  if(!m.usesReviewed&&m.rooms.some(r=>r.kind==='未分类'))return fail('请先核对未命名区域中的阳台、飘窗和设备。');
  const t=m.geometryQuality?.characteristicWidthPx||A.axisEdges(m).map(a=>a.widthPx).sort((a,b)=>a-b)[Math.floor(m.walls.length/2)];
  if(!(t>0))return fail('缺少墙厚参考。');
  const x=grid(m,0,t),y=grid(m,1,t),xs=x.coords,ys=y.coords;
  if(xs.length*ys.length>20000)return fail('墙网过于复杂，需手工复核。');
  const main=[],bal=[],ex=[],used=new Set(),insideMain=new Set();

  for(const r of m.rooms){
    const p=r.points.map(([a,b])=>[x.index(a),y.index(b)]);
    const kind=A.factor(r),dest=kind===1?main:kind===.5?bal:ex;
    let count=0;
    const left=Math.min(...p.map(v=>v[0])),right=Math.max(...p.map(v=>v[0])),top=Math.min(...p.map(v=>v[1])),bottom=Math.max(...p.map(v=>v[1]));
    for(let i=left;i<right;i++)for(let j=top;j<bottom;j++)if(C.inside([i+.5,j+.5],p)){
      const key=i+','+j;
      if(used.has(key))return fail('存在重叠分区，需先修订。');
      used.add(key);if(kind===1)insideMain.add(key);
      dest.push([i,j]);count++
    }
    if(!count&&kind)return fail('有区域无法对齐到墙轴。');
  }
  // Close narrow interstices between two interior faces (e.g. the two
  // faces of one partition). Never cross another room or a named exclusion.
  for(const [i,j] of [...main])for(const [di,dj] of [[0,1],[1,0]]){
    let a=i+di,b=j+dj,missing=[];
    while(a<xs.length-1&&b<ys.length-1&&!used.has(a+','+b)){
      if(xs[a+1]-xs[i+1]+ys[b+1]-ys[j+1]>t*2.05)break;
      missing.push([a,b]);a+=di;b+=dj
    }
    if(missing.length&&insideMain.has(a+','+b))for(const q of missing){
      main.push(q);used.add(q.join());insideMain.add(q.join())
    }
  }
  let loops=trace(main),balconies=trace(bal);
  if(!loops?.length||!balconies)return fail('房间之间的轴线未能闭合。');
  const project=loop=>loop.map(([i,j])=>[xs[i],ys[j]]);
  const sorted=loops.map(project).sort((a,b)=>C.area(b)-C.area(a)),outer=sorted[0];
  if(sorted.slice(1).some(p=>!C.inside(p[0],outer)))return fail('存在分离的主体分区，请核对漏检的房间。');
  const connected=(p,q)=>p.some((a,i)=>{
    const b=p[(i+1)%p.length],k=a[0]===b[0]?0:1,u=1-k;
    return q.some((c,j)=>{const d=q[(j+1)%q.length];return c[k]===a[k]&&d[k]===a[k]&&Math.max(Math.min(c[u],d[u]),Math.min(a[u],b[u]))<Math.min(Math.max(c[u],d[u]),Math.max(a[u],b[u]))})
  });
  const projected=balconies.map(project);
  if(projected.some(p=>!connected(outer,p)))return fail('阳台与主体未相接，请核对外轮廓。');
  // Interior shafts lie inside the main outline. Explicitly carve out
  // excluded cells without assuming that all voids are equipment.
  let excluded=trace(ex.filter(([i,j])=>C.inside([(xs[i]+xs[i+1])/2,(ys[j]+ys[j+1])/2],outer)));
  if(!excluded)return fail('内部排除区边界有歧义。');
  const make=(points,kind,i)=>({points,kind,id:'axis-'+kind+'-'+i,name:kind+'轴线 '+i,method:'按房间内皮向相邻墙轴归并，需对照原图',factor:kind==='主体'?1:kind==='阳台'?.5:-1,provisional:true,generated:true});
  const outlines=[make(outer,'主体',1),...projected.map((p,i)=>make(p,'阳台',i+1)),...excluded.map((p,i)=>make(project(p),'排除',i+1))];
  if(outlines.some(o=>!C.valid(o.points)))return fail('轮廓不能闭合。');
  for(const o of [outer,...projected])for(let i=0;i<o.length;i++){
    const a=o[i],b=o[(i+1)%o.length],k=a[0]===b[0]?0:1;
    if(!(k?y:x).refs.includes(a[k])&&Math.abs(a[1-k]-b[1-k])>t*1.5)return fail('部分外边未贴合墙轴，请复核完整边界。');
  }
  const q=A.stats({...m,outlines});
  if(q.conflicts.length||q.outlineIssues.length)return fail('分区或轮廓重叠。');
  if(q.shell!==null&&q.shell<q.rows.reduce((v,r)=>v+(r.area||0)*r.factor,0)*.985)return fail('套内轮廓未覆盖主要空间。');
  return {outlines,reason:''}
}
const api={derive};
if(typeof module!=='undefined')module.exports=api;else root.ArchSuite=api;
})(typeof window!=='undefined'?window:globalThis);
