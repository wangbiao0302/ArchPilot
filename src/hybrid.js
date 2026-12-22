/* Image-evidence reconstruction. All coordinates remain in the original image.
   This is a heuristic prototype, not a trained segmentation model. */
(function(root){'use strict';
const C=typeof module!=='undefined'?require('./core'):root.Recon,A=typeof module!=='undefined'?require('./architecture'):root.Arch;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const box=p=>[Math.min(...p.map(q=>q[0])),Math.min(...p.map(q=>q[1])),Math.max(...p.map(q=>q[0])),Math.max(...p.map(q=>q[1]))];
const size=b=>Math.max(0,b[2]-b[0])*Math.max(0,b[3]-b[1]);
const intersection=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));
function bounds(r,w,h){
  return [clamp(Math.floor(r[0]),0,w-1),clamp(Math.floor(r[1]),0,h-1),clamp(Math.ceil(r[2]),1,w),clamp(Math.ceil(r[3]),1,h)]
}
function full(r,w,h){return r[0]<=1&&r[1]<=1&&r[2]>=w-1&&r[3]>=h-1}
function pixelBands(rgba,m,roi,maxFraction=.04){
  const dim=Math.min(roi[2]-roi[0],roi[3]-roi[1]);
  let out=[];
  for(let t of [105,155,205]){
    const bands=C.wallCandidates(rgba,m.width,m.height,roi,{threshold:t,minLen:Math.max(10,Math.floor(dim*.046)),minThick:Math.max(2,Math.floor(dim*.006)),maxThick:Math.max(4,Math.ceil(dim*maxFraction))});
    for(let w of bands){const b=box(w.points);if(!out.some(a=>intersection(a.b,b)>.75*Math.min(size(a.b),size(b))))out.push({...w,b})}
  }
  return out.sort((a,b)=>b.score-a.score).slice(0,220)
}
// Find a dominant connected group of thick straight bands; abstain for ambiguous sheets.
// Margin retains typical perimeter dimension chains. The suggested crop is always editable.
function focus(rgba,m){
  let all=[0,0,m.width,m.height],bands=pixelBands(rgba,m,all),gap=Math.min(m.width,m.height)*.16;
  const near=(a,b)=>Math.max(0,Math.max(a[0],b[0])-Math.min(a[2],b[2]))<=gap&&Math.max(0,Math.max(a[1],b[1])-Math.min(a[3],b[3]))<=gap;
  let seen=new Set(),groups=[];
  for(let i=0;i<bands.length;i++){if(seen.has(i))continue;let q=[i];seen.add(i);for(let k=0;k<q.length;k++)for(let j=0;j<bands.length;j++)if(!seen.has(j)&&near(bands[q[k]].b,bands[j].b)){seen.add(j);q.push(j)}
    let objects=q.map(i=>bands[i]),b=box(objects.flatMap(x=>x.points)),score=objects.reduce((n,x)=>n+x.score,0);groups.push({b,score,count:q.length})}
  groups.sort((a,b)=>b.score-a.score);let g=groups[0];
  if(!g||g.count<6||g.score<(groups[1]?.score||0)*1.4||size(g.b)<m.width*m.height*.025)return {roi:all,automatic:false,reason:'未找到唯一主体，请选择识别范围'};
  const [x,y,X,Y]=g.b,mx=Math.max(16,Math.min(m.width,m.height)*.10,(X-x)*.22),my=Math.max(16,Math.min(m.width,m.height)*.10,(Y-y)*.22);
  let r=bounds([x-mx,y-my,X+mx,Y+my],m.width,m.height);
  if(size(r)>size(all)*.88)return {roi:all,wallBounds:g.b,automatic:false,reason:'主体接近整图'};
  return {roi:r,wallBounds:g.b,automatic:true,reason:'直线墙带密集区域建议框，含外围尺寸余量'}
}
function localWalls(rgba,m,roi){
  if(m.scaleX>0&&m.scaleY>0&&!A.scaleCheck(m).warning){
    const r=A.autoWalls(rgba,m,roi);return {...r,calibrated:true}
  }
  // Pixel candidates only. Do not infer physical scale from assumed wall thickness.
  let a=pixelBands(rgba,m,roi,.10),tol=Math.min(roi[2]-roi[0],roi[3]-roi[1])*.018;
  const linked=(a,b)=>Math.max(0,Math.max(a.b[0],b.b[0])-Math.min(a.b[2],b.b[2]))<=tol&&Math.max(0,Math.max(a.b[1],b.b[1])-Math.min(a.b[3],b.b[3]))<=tol;
  let keep=a.filter((w,i)=>a.some((v,j)=>i!==j&&linked(w,v)));
  return {walls:keep.map((w,i)=>({id:'CV'+(i+1),points:w.points,axisSide:'center',method:'像素直线墙带候选 · 未标定'})),rawCount:a.length,filtered:a.length-keep.length,calibrated:false}
}
// A long opening can close a room if both ends are on collinear wall bands
// and the source contains a nearly continuous thin line along the gap.
// It is never promoted to a solid wall or classified as a door/window.
function pixelClosures(rgba,m){
  if(!(m.scaleX>0&&m.scaleY>0)||A.scaleCheck(m).warning)return [];
  let axes=A.junctionAxes(m),out=[];
  const dark=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=m.width||y>=m.height)return false;let k=(y*m.width+x)*4;return .299*rgba[k]+.587*rgba[k+1]+.114*rgba[k+2]<224};
  for(let i=0;i<axes.length;i++)for(let j=i+1;j<axes.length;j++){
    let a=axes[i],b=axes[j];if(a.h!==b.h)continue;if(a.start>b.start)[a,b]=[b,a];
    const along=a.h?m.scaleX:m.scaleY,normal=a.h?m.scaleY:m.scaleX,gap=b.start-a.end;
    if(gap*along<180||gap*along>6000||Math.abs(a.at-b.at)*normal>135)continue;
    if(Math.min(a.end-a.start,b.end-b.start)*along<350)continue;
    const at=(a.at+b.at)/2,tol=Math.min(13,Math.ceil(160/normal));
    let best=0;
    for(let off=-tol;off<=tol;off++){let count=0,total=0,run=0,maxGap=0;for(let t=Math.ceil(a.end+2);t<Math.floor(b.start-1);t++){total++;if(dark(a.h?t:at+off,a.h?at+off:t)){count++;run=0}else{run++;maxGap=Math.max(run,maxGap)}}if(total>0&&maxGap<=Math.max(4,total*.1))best=Math.max(best,count/total)}
    if(best<.82)continue;
    let p=a.h?[[a.end,a.at],[b.start,b.at]]:[[a.at,a.end],[b.at,b.start]];
    if(out.some(v=>Math.hypot(v.points[0][0]-p[0][0],v.points[0][1]-p[0][1])<5&&Math.hypot(v.points[1][0]-p[1][0],v.points[1][1]-p[1][1])<5))continue;
    out.push({id:'PC'+(out.length+1),kind:'virtual',points:p,note:'有底图直线证据的开口延续，非实体墙/门窗'});
  }return out
}
function snapRoom(room,walls,m,roi){
  let orig=room.points,p=orig.map(q=>[...q]),center=C.centroid(p),n=p.length;
  const tol=m.scaleX>0&&m.scaleY>0?Math.min(30,Math.max(3,220/Math.sqrt(m.scaleX*m.scaleY))):Math.max(3,Math.min(roi[2]-roi[0],roi[3]-roi[1])*.018);
  let supported=0;
  // Move only orthogonal edges parallel to a nearby wall face with longitudinal overlap.
  // Preserve corners by updating both endpoints; reject large changes or invalid polygons.
  for(let i=0;i<n;i++){
    const j=(i+1)%n,a=orig[i],b=orig[j],dx=Math.abs(b[0]-a[0]),dy=Math.abs(b[1]-a[1]);
    if(Math.min(dx,dy)>1.5||Math.max(dx,dy)<5)continue;
    const h=dx>=dy,k=h?1:0,l=1-k,at=(a[k]+b[k])/2,lo=Math.min(a[l],b[l]),hi=Math.max(a[l],b[l]);
    let best=null;
    for(let w of walls){let q=box(w.points),long=q[l+2]-q[l],thick=q[k+2]-q[k];if(long<thick*1.8)continue;
      const overlap=Math.max(0,Math.min(hi,q[l+2])-Math.max(lo,q[l]));if(overlap<Math.max(4,(hi-lo)*.30))continue;
      // Use the face towards the room, not the wall centerline.
      const face=center[k]>=at?q[k+2]:q[k],d=Math.abs(face-at);if(d>tol)continue;
      let score=d+tol*(1-overlap/(hi-lo))*.3;if(!best||score<best.score)best={face,score}
    }
    if(best){p[i][k]=p[j][k]=best.face;supported++}
  }
  if(!C.valid(p)||C.area(p)/C.area(orig)<.72||C.area(p)/C.area(orig)>1.28)return {...room,supportedEdges:0,method:'AI 空间边界估算 · 待人工核对'};
  return {...room,points:p,supportedEdges:supported,method:supported>=2?'AI 空间线索＋像素墙面校正 · 估算待核对':'AI 空间边界估算 · 缺少足够墙面证据'}
}
function reconstruct(rgba,next,roi){
  const cv=localWalls(rgba,next,roi),notes=[...next.aiNotes||[]];
  // The digital wall candidates come from pixels, not from hallucinated model rectangles.
  // If none were found, keep AI wall hypotheses as a marked fallback.
  let walls=cv.walls.length?cv.walls:next.walls,rooms=[];
  const m={...next,walls,rooms:[],outlines:[]};
  let top=[],bridges=pixelClosures(rgba,m);
  if(walls.length&&m.scaleX>0&&m.scaleY>0&&!A.scaleCheck(m).warning)top=A.autoRooms({...m,openings:[...m.openings,...bridges]},roi).rooms;
  m.pixelClosures=bridges;
  // Match closed components by semantic room center; use them only if comparable
  // in extent (prevents merged open-plan components swallowing multiple rooms).
  let used=new Set(),dropped=0,anchored=0;
  for(let r of next.rooms){
    const b=box(r.points),center=C.centroid(r.points);
    let picks=top.filter(t=>!used.has(t.id)&&C.inside(center,t.points)&&next.rooms.filter(o=>C.inside(C.centroid(o.points),t.points)).length===1&&C.area(t.points)/C.area(r.points)>.65&&C.area(t.points)/C.area(r.points)<5);
    let q=picks.length===1?{...r,points:picks[0].points,method:'AI 语义＋本地闭合区域 · 待核对',supportedEdges:4,geometryEvidence:'closed'}:snapRoom(r,walls,m,roi);
    if(rooms.some(o=>C.overlap(o.points,q.points))||next.rooms.some(o=>o.id!==r.id&&C.overlap(o.points,q.points))){
      // Never add overlapping areas. Restore the unsnapped valid candidate if possible.
      if(!rooms.some(o=>C.overlap(o.points,r.points)))q={...r,supportedEdges:0,method:'AI 空间估算 · 墙面修正未通过重叠检查',geometryEvidence:'hint'};
      else{dropped++;continue}
    }
    if(q.method.startsWith('AI 语义＋本地')){used.add(picks[0].id);anchored++}
    rooms.push({...q,geometryEvidence:q.geometryEvidence||'hint'})
  }
  for(let t of top){if(used.has(t.id)||rooms.some(r=>C.overlap(r.points,t.points)))continue;rooms.push({...t,id:'CVR'+t.id,method:'本地闭合空间 · 用途待定',geometryEvidence:'closed'})}
  let outline=next.outlines;
  // A tiny isolated closed room must not be mistaken for the complete suite.
  // Do not automatically count an unlabeled flood-fill outline as suite area.
  if(!outline.some(o=>o.kind==='主体'))outline=[];
  else if(rooms.length){
    const main=outline.filter(o=>o.kind==='主体'),ordinary=rooms.filter(r=>!['设备','飘窗','阳台','未分类'].includes(r.kind));
    let covered=ordinary.filter(r=>main.some(o=>C.inside(C.centroid(r.points),o.points)));
    if(ordinary.length&&covered.length/ordinary.length<.85){outline=[];notes.push('AI 主体轮廓与房间位置不一致，暂不计算套内面积')}
  }
  m.rooms=rooms;m.outlines=outline;
  const evidence=rooms.filter(r=>(r.supportedEdges||0)>=2||r.method.startsWith('本地闭合')).length;
  notes.push('本地像素墙带 '+cv.walls.length+' 个；有像素证据的开口延续 '+bridges.length+' 个；闭合区域 '+top.length+' 个；语义匹配 '+anchored+' 个；有墙面或闭合支持 '+evidence+'/'+rooms.length+' 个空间。');
  if(!cv.walls.length)notes.push('未找到足够像素直墙，AI 墙体仍为待检查候选。');
  if(dropped)notes.push('另排除 '+dropped+' 个重叠空间。');
  if(!rooms.length)notes.push('未形成房间，不能核算使用面积。');
  if(!outline.length)notes.push('缺少可信主体轮廓，暂不计算套内面积。');
  if(rooms.length&&evidence<rooms.length)notes.push('部分房间边界依赖 AI 粗略空间线索，面积不是精确测量。');
  m.aiNotes=notes;m.hybridQuality={cvWalls:cv.walls.length,closed:top.length,rooms:rooms.length,evidence,complete:false};m.source='像素墙带 ＋ Qwen 空间语义 · V0.5.1 实验候选';
  return m
}
const api={bounds,full,focus,localWalls,pixelClosures,snapRoom,reconstruct};if(typeof module!=='undefined')module.exports=api;else root.ArchHybrid=api
})(typeof window!=='undefined'?window:globalThis);
