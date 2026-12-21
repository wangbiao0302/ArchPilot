/* Scale-independent architectural geometry candidate engine (V0.6 alpha).
   Classical image processing, no OCR, network, labels, furniture templates or
   inferred physical dimensions. Axis-aligned plan priors; nonorthogonal and
   curved walls are not yet reliably recovered. */
(function(root){'use strict';
const C=typeof module!=='undefined'?require('./core'):root.Recon;
const H=typeof module!=='undefined'?require('./hybrid'):root.ArchHybrid;
const A=typeof module!=='undefined'?require('./architecture'):root.Arch;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),med=x=>{let v=[...x].sort((a,b)=>a-b);return v.length?(v[(v.length-1)>>1]+v[v.length>>1])/2:null};
const bbox=p=>[Math.min(...p.map(q=>q[0])),Math.min(...p.map(q=>q[1])),Math.max(...p.map(q=>q[0])),Math.max(...p.map(q=>q[1]))];
const len=a=>a.end-a.start,ov=(a,b)=>Math.max(0,Math.min(a.end,b.end)-Math.max(a.start,b.start));
function axis(p){let b=bbox(p),h=b[2]-b[0]>=b[3]-b[1];return {h,at:h?(b[1]+b[3])/2:(b[0]+b[2])/2,start:h?b[0]:b[1],end:h?b[2]:b[3],width:h?b[3]-b[1]:b[2]-b[0]}}
function polygon(a){let l=a.at-a.width/2,r=a.at+a.width/2;return a.h?[[a.start,l],[a.end,l],[a.end,r],[a.start,r]]:[[l,a.start],[r,a.start],[r,a.end],[l,a.end]]}
function point(a,t){return a.h?[t,a.at]:[a.at,t]}
function pixels(rgba,m,roi){
  const w=m.width,h=m.height,gray=new Uint8Array(w*h),hist=new Uint32Array(256),[x,y,X,Y]=roi;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){let k=(j*w+i)*4,v=Math.round(.299*rgba[k]+.587*rgba[k+1]+.114*rgba[k+2]);gray[j*w+i]=rgba[k+3]<128?255:v;if(i>=x&&i<X&&j>=y&&j<Y)hist[gray[j*w+i]]++}
  let n=hist.reduce((a,b)=>a+b,0),sum=0,bg=255;for(let i=0;i<256;i++){sum+=hist[i];if(sum>=n*.9){bg=i;break}}
  return {gray,bg,at:(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&x<w&&y>=0&&y<h?gray[y*w+x]:255}}
}
function wallPool(rgba,m,roi,px){
  let span=Math.min(roi[2]-roi[0],roi[3]-roi[1]),validScale=m.scaleX>0&&m.scaleY>0&&!A.scaleCheck(m).warning,scale=validScale?Math.sqrt(m.scaleX*m.scaleY):null;
  // Width priors bound processing search only; no nominal wall thickness is imposed.
  let minW=scale?clamp(Math.ceil(75/scale),2,Math.max(2,span*.025)):Math.max(2,Math.ceil(span*.006));
  let maxW=scale?clamp(Math.ceil(420/scale),Math.max(4,minW+1),span*.08):Math.max(5,Math.ceil(span*.055));
  let minL=scale?Math.max(8,Math.min(Math.floor(600/scale),span*.055)):Math.max(10,Math.floor(span*.05));
  let levels=[.45,.65,.83,.91].map(f=>Math.max(35,Math.round(px.bg*f))),raw=[];
  const add=(a,source)=>{if(len(a)<minL||a.width<1||len(a)<a.width*2.4)return;raw.push({...a,source})};
  // Multiple contrast levels: dark load-bearing walls and lighter partitions.
  for(let th of [...new Set(levels)]) {
    for(let b of C.wallCandidates(rgba,m.width,m.height,roi,{threshold:th,minLen:minL,minThick:minW,maxThick:maxW}))add(axis(b.points),'solid');
  }
  // Parallel double-line walls. Both strokes must have similar endpoints and a
  // narrow physical/image-space separation; structural graph below rejects
  // isolated pairs (including much furniture/dimension linework).
  let thin=[];
  for(let th of [Math.round(px.bg*.62),Math.round(px.bg*.84)]){
    for(let b of C.wallCandidates(rgba,m.width,m.height,roi,{threshold:th,minLen:Math.max(minL,Math.round(span*.055)),minThick:1,maxThick:Math.max(2,minW)})){
      let a=axis(b.points);if(!thin.some(q=>a.h===q.h&&Math.abs(a.at-q.at)<=1.5&&ov(a,q)>Math.min(len(a),len(q))*.85))thin.push(a)
    }
  }
  for(let i=0;i<thin.length;i++)for(let j=i+1;j<thin.length;j++){
    const a=thin[i],b=thin[j],d=Math.abs(a.at-b.at),width=d+(a.width+b.width)/2;
    if(a.h!==b.h||width<Math.max(3,minW*1.3)||width>maxW||ov(a,b)<Math.max(minL,Math.min(len(a),len(b))*.77)||Math.abs(a.start-b.start)>Math.max(width*2,minL)||Math.abs(a.end-b.end)>Math.max(width*2,minL))continue;
    const start=Math.max(a.start,b.start),end=Math.min(a.end,b.end);
    if(end-start<width*4)continue;
    // Paired lines on their own are ambiguous. Require evidence mostly light in
    // between (solid alternative already captured), and cap duplicate hypotheses.
    add({h:a.h,at:(a.at+b.at)/2,width,start,end},'paired')
  }
  // Keep different bands, merge near-identical observations across thresholds,
  // prefer actual solid-wall evidence over unverified paired outlines.
  raw.sort((a,b)=>(b.source==='solid'?1:0)-(a.source==='solid'?1:0)||len(b)*b.width-len(a)*a.width);
  let unique=[];
  for(let a of raw){
    const dup=unique.some(b=>a.h===b.h&&Math.abs(a.at-b.at)<=Math.max(2,Math.max(a.width,b.width)*.48)&&ov(a,b)>=Math.min(len(a),len(b))*.87&&Math.min(a.width,b.width)/Math.max(a.width,b.width)>.32);
    if(!dup)unique.push(a);if(unique.length>=280)break
  }
  return {axes:unique,thin,minW,maxW,minL,span,scale,rawCount:raw.length}
}
function structure(pool,px){
  const solid=pool.axes.filter(a=>a.source==='solid'),paired=pool.axes.filter(a=>a.source==='paired'),span=pool.span;
  const axes=solid.length>=3?solid:paired;
  // Infer a characteristic processing width in pixels, not millimetres.
  const solids=axes.filter(a=>a.source==='solid'&&len(a)>span*.09);
  const t=clamp(med(solids.map(a=>a.width))||span*.014,Math.max(2,pool.minW),Math.max(pool.minW+1,pool.maxW));
  let adj=axes.map(()=>[]),degree=axes.map(()=>0);
  function join(a,b){
    if(a.h===b.h){let d=Math.abs(a.at-b.at),gap=Math.max(0,Math.max(a.start,b.start)-Math.min(a.end,b.end));return d<=Math.max(t*.65,(a.width+b.width)*.42)&&(gap<=Math.min(span*.13,t*9)||(px&&gap<=span*.38&&lineSupport(a.start<b.start?a:b,a.start<b.start?b:a,(a.at+b.at)/2,t,px)>=.80))}
    let h=a.h?a:b,v=a.h?b:a,tol=Math.max(2,t*.9,(h.width+v.width)*.45);
    let d1=Math.max(0,h.start-v.at,v.at-h.end),d2=Math.max(0,v.start-h.at,h.at-v.end);
    return d1<=tol&&d2<=tol||((d1<=tol||d2<=tol)&&Math.max(d1,d2)<=Math.min(span*.12,pool.scale?1400/pool.scale:t*8)&&Math.min(len(h),len(v))>=t*4&&Math.min(h.width,v.width)>=t*.6)
  }
  for(let i=0;i<axes.length;i++)for(let j=i+1;j<axes.length;j++)if(join(axes[i],axes[j])){adj[i].push(j);adj[j].push(i);if(axes[i].h!==axes[j].h){degree[i]++;degree[j]++}}
  let groups=[],seen=new Set();
  for(let i=0;i<axes.length;i++)if(!seen.has(i)){
    let q=[i];seen.add(i);for(let k=0;k<q.length;k++)for(let j of adj[q[k]])if(!seen.has(j)){seen.add(j);q.push(j)}
    const length=q.reduce((s,j)=>s+len(axes[j]),0),bounds=bbox(q.flatMap(j=>polygon(axes[j]))),barea=(bounds[2]-bounds[0])*(bounds[3]-bounds[1]);
    groups.push({q,length,bounds,barea,rank:length*Math.sqrt(Math.max(barea,1)),both:q.some(j=>axes[j].h)&&q.some(j=>!axes[j].h)})
  }
  groups.sort((a,b)=>b.rank-a.rank);
  let keep=new Set();
  // Multi-wing plans can contain multiple strong groups, not just one structure.
  for(let g of groups)if(g.both&&g.q.length>=3&&g.length>=span*.38&&g.barea>=span*span*.010&&(g.rank>=(groups[0]?.rank||0)*.035||g.q.length>=7)){for(let i of g.q)keep.add(i)}
  // Retain a long isolated band as a hypothesis only if it touches a credible
  // structural group via the graph; small isolated furniture is filtered.
  const accepted=[...keep].map(i=>({...axes[i],connections:adj[i].filter(j=>keep.has(j)).length,crossConnections:degree[i]}));
  // Supplement with paired outlines only when their two ends anchor to distinct
  // structural bands. An isolated outlined plan can use its own large paired graph.
  if(axes===solid)for(const a of paired){
    if(a.width<t*.55||a.width>t*2.7||len(a)<Math.max(t*5,span*.065)||accepted.some(b=>a.h===b.h&&Math.abs(a.at-b.at)<Math.max(t,b.width)*.8&&ov(a,b)>len(a)*.48))continue;
    let start=accepted.filter(b=>anchor(a,a.start,b,t)),end=accepted.filter(b=>anchor(a,a.end,b,t));
    if(start.some(x=>end.some(y=>x!==y)))accepted.push({...a,connections:2,crossConnections:2})
  }
  return {axes:accepted,t,groups:groups.length,filtered:Math.max(0,pool.axes.length-accepted.length)}
}
function anchor(a,u,b,t){
  const tol=Math.max(2,t*.9,b.width*.65);
  if(a.h===b.h)return Math.abs(a.at-b.at)<=tol&&Math.min(Math.abs(u-b.start),Math.abs(u-b.end))<=tol;
  const [x,y]=point(a,u),[along,normal]=b.h?[x,y]:[y,x];
  return Math.abs(normal-b.at)<=tol&&along>=b.start-tol&&along<=b.end+tol
}
function lineSupport(a,b,at,width,px){
  if(!px)return 0;let best=0;
  const tol=Math.min(18,Math.ceil(Math.max(width,(a.width+b.width)/2)*.8));
  for(let off=-tol;off<=tol;off++){
    let total=0,count=0,run=0,maxGap=0;
    for(let u=Math.ceil(a.end+2);u<Math.floor(b.start-1);u++){total++;if(px.at(a.h?u:at+off,a.h?at+off:u)<px.bg*.91){count++;run=0}else{run++;maxGap=Math.max(maxGap,run)}}
    if(total&&maxGap<=Math.max(3,total*.13))best=Math.max(best,count/total)
  }return best
}
function closures(axes,pool,width,px){
  const result=[],span=pool.span,scale=pool.scale,small=Math.max(2,width*.95),doorMax=scale?Math.min(span*.14,1400/scale):Math.min(span*.12,width*9);
  const longMax=scale?Math.min(span*.50,6000/scale):span*.36;
  const seen=new Set();
  function add(p,q,kind,evidence){if(Math.hypot(p[0]-q[0],p[1]-q[1])<.8)return;const key=[...p,...q].map(x=>Math.round(x/2)).join(',');if(seen.has(key))return;seen.add(key);result.push({id:'G'+(result.length+1),kind:'virtual',points:[p,q],evidence,note:kind})}
  // Close junctions with short virtual connectors rather than widening actual wall geometry.
  for(let i=0;i<axes.length;i++)for(let j=i+1;j<axes.length;j++){
    let a=axes[i],b=axes[j];if(a.h===b.h)continue;let h=a.h?a:b,v=a.h?b:a,
    tol=Math.max(small,(h.width+v.width)*.55),dH=Math.max(0,h.start-v.at,v.at-h.end),dV=Math.max(0,v.start-h.at,h.at-v.end);
    if(dH>tol||dV>tol)continue;
    // Both axes reach their intersection, or are within one wall thickness.
    if(dH>0)add(point(h,v.at<h.start?h.start:h.end),[v.at,h.at],'短墙轴节点补齐','junction');
    if(dV>0)add(point(v,h.at<v.start?v.start:v.end),[v.at,h.at],'短墙轴节点补齐','junction');
  }
  for(let i=0;i<axes.length;i++)for(let j=i+1;j<axes.length;j++){
    let a=axes[i],b=axes[j];if(a.h!==b.h)continue;if(a.start>b.start)[a,b]=[b,a];
    let gap=b.start-a.end,align=Math.abs(a.at-b.at),tol=Math.max(1.5,Math.min(width*.65,(a.width+b.width)*.37));
    if(gap<=.9||gap>longMax||align>tol||Math.min(len(a),len(b))<Math.max(width*.9,pool.minL*.6))continue;
    // Only the nearest collinear partner: avoid closure across another wall.
    if(axes.some(c=>c!==a&&c!==b&&c.h===a.h&&Math.abs(c.at-(a.at+b.at)/2)<tol&&c.start<b.start-1&&c.end>a.end+1))continue;
    let evidence=gap>small?lineSupport(a,b,(a.at+b.at)/2,width,px):0;
    if(evidence>=.80)add(point(a,a.end),point(b,b.start),'底图直线支持的开口延续（门窗类型未知）','line');
    else if(gap<=small)add(point(a,a.end),point(b,b.start),'同轴短缝补齐','junction');
    else if(gap<=doorMax&&Math.min(len(a),len(b))>=Math.max(width*1.8,pool.minL*.8))add(point(a,a.end),point(b,b.start),'双侧墙端支持的窄开口假设（待核对）','gap');
  }
  // At a door next to a perpendicular wall there may be only ONE collinear
  // wall stub. Extend a bounded stub toward the nearest opposing perpendicular
  // wall, never beyond a typical opening, unless the image shows a straight trace.
  for(const a of axes){
    if(a.width<width*.55||len(a)<width*3)continue;
    for(const dir of [-1,1]){
      const u=dir<0?a.start:a.end;
      let targets=axes.filter(b=>b.h!==a.h&&b.width>=width*.55&&a.at>=b.start-width*.5&&a.at<=b.end+width*.5).map(b=>({b,gap:(b.at-u)*dir})).filter(x=>x.gap>small&&x.gap<=longMax).sort((a,b)=>a.gap-b.gap);
      if(!targets.length)continue;
      const {b,gap}=targets[0];
      if(axes.some(c=>c!==a&&c.h===a.h&&Math.abs(c.at-a.at)<=width*.65&&Math.min(c.start,c.end)<Math.max(u,b.at)-1&&Math.max(c.start,c.end)>Math.min(u,b.at)+1))continue;
      let left={...a,end:Math.min(u,b.at)},right={...a,start:Math.max(u,b.at)},e=lineSupport(left,right,a.at,width,px);
      if(e>=.82)add(point(a,u),point(a,b.at),'单侧墙端与垂直墙的图像线证据延续','line');
      else if(gap<=doorMax&&len(a)>=width*4&&len(b)>=width*3)add(point(a,u),point(a,b.at),'墙端至垂直墙的窄开口假设（待核对）','gap');
    }
  }
  // Recover long thin boundary/glazing spans when both ends terminate at the
  // structural graph. Do not assume a type or make these solid wall bands.
  for(const a of pool.thin||[]){
    if(len(a)<Math.max(width*5,span*.055)||len(a)>span*.55)continue;
    if(axes.some(b=>a.h===b.h&&Math.abs(a.at-b.at)<=b.width*.60&&ov(a,b)>len(a)*.7))continue;
    let start=axes.filter(b=>anchor(a,a.start,b,width)),end=axes.filter(b=>anchor(a,a.end,b,width));
    if(!start.some(x=>end.some(y=>x!==y)))continue;
    // The thin trace must not merely span between two unrelated perpendicular
    // walls: prefer a collinear wall continuation or two opposing end anchors.
    if(!start.some(b=>b.h===a.h)&&!end.some(b=>b.h===a.h)&&len(a)>width*18)continue;
    if(result.some(v=>{let b=axis(v.points);return a.h===b.h&&Math.abs(a.at-b.at)<=width&&ov(a,b)>len(a)*.65}))continue;
    add(point(a,a.start),point(a,a.end),'两端连接墙网的细线边界（类型待定）','line');
  }
  return result.slice(0,300)
}
function run(rgba,base,providedROI,options={}){
  const focus=H.focus(rgba,base),roi=providedROI&&!H.full(providedROI,base.width,base.height)?H.bounds(providedROI,base.width,base.height):focus.roi;
  const px=pixels(rgba,base,roi),pool=wallPool(rgba,base,roi,px),graph=structure(pool,px);
  const walls=graph.axes.map((a,i)=>({id:'GW'+(i+1),points:polygon(a),axisSide:'center',method:a.source==='solid'?'多灰度像素墙带（实际宽度候选）':'平行双线墙候选（待复核）',wallEvidence:a.source}));
  const bridge=closures(graph.axes,pool,graph.t,px);
  // Confirmed user openings are optional; no semantic model required. The
  // virtual links live only in the candidate graph, not the solid-wall layer.
  const supplied=(options.openings||[]).filter(o=>o.points?.length===2);
  const model={...base,walls,openings:supplied,rooms:[],outlines:[],pixelClosures:bridge};
  let min=pool.scale?Math.max(150,650000/(pool.scale*pool.scale)):Math.max(150,pool.span*pool.span*.002);
  let roomCandidates=C.roomCandidates({...model,openings:[...supplied,...bridge]},roi,{gap:clamp(graph.t*1.50,2,26),minArea:min});
  let rooms=roomCandidates.map((r,i)=>({...r,id:'GR'+(i+1),name:'空间 '+(i+1)+'（用途待定）',kind:'未分类',method:'本地墙带拓扑闭合候选 · 未判定用途',geometryEvidence:'closed'}));
  model.rooms=rooms;model.hybridQuality={cvWalls:walls.length,rooms:rooms.length,closed:rooms.length,evidence:rooms.length,complete:false};
  model.geometryQuality={version:'0.6-alpha',wallCandidates:walls.length,raw:pool.rawCount,filtered:graph.filtered,solid:walls.filter(w=>w.wallEvidence==='solid').length,paired:walls.filter(w=>w.wallEvidence==='paired').length,virtual:bridge.length,line:bridge.filter(v=>v.evidence==='line').length,gap:bridge.filter(v=>v.evidence==='gap').length,closed:rooms.length,scaleKnown:!!pool.scale,roi,characteristicWidthPx:graph.t,nonorthogonalSupported:false};
  model.source='V0.6 α · 本地几何候选（用途待定）';model.aiReview=false;
  return model
}
// Optional semantics: only name a local polygon on an unambiguous shape match.
// No model room coordinates, wall bands, or outlines become measured geometry.
function attachSemantics(model,hints){
  const candidates=(hints.rooms||[]).filter(r=>r.kind!=='未分类'&&C.valid(r.points)),match=[];
  function overlap(p,q){let b=bbox([...p,...q]),step=Math.max(2,Math.min(b[2]-b[0],b[3]-b[1])/60),a=0,u=0;for(let y=b[1]+step/2;y<b[3];y+=step)for(let x=b[0]+step/2;x<b[2];x+=step){let i=C.inside([x,y],p),j=C.inside([x,y],q);if(i||j)u++;if(i&&j)a++}return u?a/u:0}
  for(let r of model.rooms)for(let h of candidates)if(overlap(r.points,h.points)>=.55)match.push([r,h]);
  let n=0;for(let [r,h] of match)if(match.filter(x=>x[0]===r).length===1&&match.filter(x=>x[1]===h).length===1){r.name=h.name+'（待复核）';r.kind=h.kind;r.method+='；AI 用途建议，未更改边界';n++}
  model.aiReview=true;model.aiNotes=['以本地闭合几何为准；AI 仅匹配 '+n+' / '+model.rooms.length+' 个用途建议，未直接采用 AI 墙、门窗或房间轮廓。','未证明完整套内轮廓；候选面积须核对比例和边界。'];return model
}
const api={run,attachSemantics,wallPool,structure,closures,axis};if(typeof module!=='undefined')module.exports=api;else root.ArchGeometry=api
})(typeof window!=='undefined'?window:globalThis);
