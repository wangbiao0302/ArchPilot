/* Scale-independent architectural geometry candidate engine (V0.8).
   Classical image processing, no OCR, network, labels, furniture templates or
   inferred physical dimensions. Axis-aligned plan priors; nonorthogonal and
   curved walls are not yet reliably recovered. */
(function(root){'use strict';
const C=typeof module!=='undefined'?require('./core'):root.Recon;
const H=typeof module!=='undefined'?require('./hybrid'):root.ArchHybrid;
const A=typeof module!=='undefined'?require('./architecture'):root.Arch;
const D=typeof module!=='undefined'?require('./dimensions'):root.ArchDimensions;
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
  return {gray,bg,at:(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&x<w&&y>=0&&y<h?gray[y*w+x]:255},blue:(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||x>=w||y<0||y>=h)return 0;const k=(y*w+x)*4;return rgba[k+2]-rgba[k]}}
}
// Coloured dashed giveaway/bay-window lines are geometric evidence, not room
// types. The grey-scale wall pass removes saturated ink, so retain these short
// components separately and let the ordinary candidate graph close the space.
function colorDashes(rgba,w,h,roi){
  let [x0,y0,x1,y1]=roi.map(Math.round);x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(w-1,x1);y1=Math.min(h-1,y1);
  if(x1-x0<20||y1-y0<20)return [];
  const ink=new Uint8Array(w*h);
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    let k=4*(y*w+x),r=rgba[k],g=rgba[k+1],b=rgba[k+2];
    let red=r>150&&r-g>45&&r-b>35&&g<220;
    let blue=b>130&&b-r>45&&b-g>18&&r<215&&g<235;
    if(red||blue)ink[y*w+x]=1;
  }
  const seen=new Uint8Array(w*h),queue=new Int32Array(w*h),pieces=[];
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    let seed=y*w+x;if(!ink[seed]||seen[seed])continue;
    let head=0,n=1,l=x,r=x,t=y,b=y;queue[0]=seed;seen[seed]=1;
    while(head<n){
      let i=queue[head++],cx=i%w,cy=(i/w)|0;l=Math.min(l,cx);r=Math.max(r,cx);t=Math.min(t,cy);b=Math.max(b,cy);
      for(const j of [cx>x0?i-1:-1,cx<x1?i+1:-1,cy>y0?i-w:-1,cy<y1?i+w:-1])if(j>=0&&ink[j]&&!seen[j]){seen[j]=1;queue[n++]=j}
    }
    if(n>=2)pieces.push({l,r,t,b,n,w:r-l+1,h:b-t+1,cx:(l+r)/2,cy:(t+b)/2});
  }
  const dashes=pieces.filter(c=>c.n/(c.w*c.h)>.22&&((c.w>=4&&c.w<=70&&c.h>=2&&c.h<=14&&c.w>=c.h*1.25)||(c.h>=4&&c.h<=70&&c.w>=2&&c.w<=14&&c.h>=c.w*1.25)));
  const lines=[];
  for(const horizontal of [true,false]){
    const candidates=dashes.filter(c=>horizontal?c.w>=c.h*1.25&&c.h<=14:c.h>=c.w*1.25&&c.w<=14),used=new Set();
    for(const seed of candidates){
      if(used.has(seed))continue;
      let thickness=horizontal?seed.h:seed.w,at=horizontal?seed.cy:seed.cx,tol=Math.max(3,Math.min(8,thickness*1.25));
      let group=candidates.filter(c=>!used.has(c)&&Math.abs((horizontal?c.cy:c.cx)-at)<=tol);
      for(const c of group)used.add(c);
      group.sort((a,b)=>horizontal?a.l-b.l:a.t-b.t);
      let runs=[],run=[];
      for(const c of group){
        let previous=run[run.length-1],gap=previous?(horizontal?c.l-previous.r:c.t-previous.b):0;
        if(previous&&gap>Math.max(45,(horizontal?previous.w:previous.h)*5)){runs.push(run);run=[]}
        run.push(c);
      }
      if(run.length)runs.push(run);
      for(const items of runs){
        if(items.length<3)continue;
        let start=Math.min(...items.map(c=>horizontal?c.l:c.t)),end=Math.max(...items.map(c=>horizontal?c.r:c.b));
        let covered=items.reduce((s,c)=>s+(horizontal?c.w:c.h),0),span=end-start+1,coverage=covered/span;
        if(span<45||coverage<.07||coverage>.82)continue;
        let center=items.reduce((s,c)=>s+(horizontal?c.cy:c.cx),0)/items.length;
        let wide=items.reduce((s,c)=>s+(horizontal?c.h:c.w),0)/items.length;
        lines.push({h:horizontal,at:center,start,end,width:Math.max(1,wide),dashes:items.length,coverage,note:'彩色虚线边界（待复核）'});
      }
    }
  }
  return lines;
}
function grayDashes(gray,w,h,roi){
 const [x0,y0,x1,y1]=roi.map(Math.round),threshold=205,out=[];
 const scan=(horizontal)=>{
  const outer=horizontal?y1: x1,inner=horizontal?x1:y1;
  for(let at=horizontal?Math.max(0,y0):Math.max(0,x0);at<outer;at++){
   let runs=[],run=0,first=-1,last=-1;
   for(let u=inner===x1?Math.max(0,x0):Math.max(0,y0);u<inner;u++){
    const v=horizontal?gray[at*w+u]:gray[u*w+at],dark=v<threshold;
    if(dark){if(run===0&&first<0)first=u;run++;last=u}else if(run){runs.push({start:u-run,len:run});run=0}
   }
   if(run)runs.push({start:inner-run,len:run});
   if(runs.length<8||first<0)continue;
   const lens=runs.map(r=>r.len).sort((a,b)=>a-b),med=lens[Math.floor(lens.length/2)],gap=[];for(let i=1;i<runs.length;i++)gap.push(runs[i].start-(runs[i-1].start+runs[i-1].len));
   gap.sort((a,b)=>a-b);const mg=gap[Math.floor(gap.length/2)],maxGap=gap[gap.length-1],cover=runs.reduce((s,r)=>s+r.len,0)/(last-first+1);
   if(med<2||med>14||mg<2||mg>18||maxGap>500||cover<.12||cover>.80||last-first<120)continue;
   out.push({h:horizontal,at,start:first,end:last+1,width:Math.max(1,med),dashes:runs.length,coverage:cover,note:'灰色虚线边界（待复核）'})
  }
 };
 scan(true);scan(false);
 // Collapse adjacent scanlines into one band, keeping the strongest.
 const merged=[];for(const d of out.sort((a,b)=>b.dashes-a.dashes)){if(!merged.some(m=>m.h===d.h&&Math.abs(m.at-d.at)<8&&Math.min(m.end,d.end)-Math.max(m.start,d.start)>Math.min(len(m),len(d))*.5))merged.push(d)}
 return merged.slice(0,80)
}
function wallPool(rgba,m,roi,px){
  let span=Math.min(roi[2]-roi[0],roi[3]-roi[1]),validScale=m.scaleX>0&&m.scaleY>0&&!A.scaleCheck(m).warning,scale=validScale?Math.sqrt(m.scaleX*m.scaleY):null;
  // Width priors bound processing search only; no nominal wall thickness is imposed.
  let minW=scale?clamp(Math.ceil(75/scale),2,Math.max(2,span*.025)):Math.max(2,Math.ceil(span*.006));
  let maxW=scale?clamp(Math.ceil(420/scale),Math.max(4,minW+1),span*.08):Math.max(5,Math.ceil(span*.055));
  let minL=Math.max(10,Math.round(span*.033));
  let levels=[.61,.68].map(f=>Math.max(35,Math.round(px.bg*f))),raw=[];
  // Colored zoning, including pale fills, must not form structural bars.
  let chromatic=0, samples=0;
  for(let i=0;i<rgba.length;i+=44){samples++;if(Math.max(rgba[i],rgba[i+1],rgba[i+2])-Math.min(rgba[i],rgba[i+1],rgba[i+2])>32)chromatic++}
  const color=chromatic/samples>.035;
  const cadBlue=!color&&(()=>{let n=0,t=0;for(let i=0;i<rgba.length;i+=44){t++;if(rgba[i+2]-rgba[i]>10&&rgba[i+2]-rgba[i+1]>3&&rgba[i+2]>100&&rgba[i]<246)n++}return n/t>.0015})();
  // CAD linework is not necessarily blue: black/grey exports share a nearly
  // white sheet with sparse ink and few mid-tone filled areas. Greyscale
  // marketing renders retain broad shading/fills, so keep their legacy path.
  const cadLine=!color&&(()=>{let w=0,m=0,t=0;for(let i=0;i<rgba.length;i+=44){const v=.299*rgba[i]+.587*rgba[i+1]+.114*rgba[i+2];t++;if(v>245)w++;else if(v>=100)m++}return cadBlue||(w/t>.84&&m/t>.025&&m/t<.125)})();
  const dashes=color?colorDashes(rgba,m.width,m.height,roi):[];
  if(color){
    let ink=new Uint8ClampedArray(rgba.length).fill(255);
    for(let i=0;i<rgba.length;i+=4){
      let a=rgba[i],b=rgba[i+1],c=rgba[i+2],k=i/4;
      if(Math.max(a,b,c)-Math.min(a,b,c)<43&&px.gray[k]<155)ink[i]=ink[i+1]=ink[i+2]=0;
    }
    // Keep intact bands before connecting overprinted or dashed strokes.
    for(let b of C.wallCandidates(ink,m.width,m.height,roi,{threshold:128,minLen:minL,minThick:Math.max(3,Math.round(span*.0055)),maxThick:maxW})){
      let a=axis(b.points);
      if(len(a)>=a.width*2.4)raw.push({...a,source:'solid'});
    }
    // Reject isolated type and thin graphic strokes before bridging interruptions.
    let width=m.width,height=m.height,n=width+1,sum=new Int32Array((height+1)*n);
    for(let y=0;y<height;y++){let run=0;for(let x=0;x<width;x++){run+=!ink[4*(y*width+x)];sum[(y+1)*n+x+1]=sum[y*n+x+1]+run}}
    let b=Math.max(1,Math.floor(span*.0022)),d=2*b+1;
    for(let y=b;y<height-b;y++)for(let x=b;x<width-b;x++){let j=(y-b)*n+x-b,k=4*(y*width+x);
      if(sum[j+d*n+d]+sum[j]-sum[j+d*n]-sum[j+d]<d*d*.62)ink[k]=ink[k+1]=ink[k+2]=255
    }
    // Close pinholes and short interruptions across dashed overprints.
    for(let vert of [true,false]){let step=vert?m.width:1;
      for(let j=0;j<(vert?m.width:m.height);j++){
        let last=-1000,off=vert?j:j*m.width;
        for(let u=0;u<(vert?m.height:m.width);u++)if(!ink[4*(off+u*step)]){
          if(u-last<span*.011)for(let v=last+1;v<u;v++)ink[4*(off+v*step)]=ink[4*(off+v*step)+1]=ink[4*(off+v*step)+2]=0;last=u;
        }
      }
    }
    rgba=ink;levels=[128];minW=Math.max(3,Math.round(span*.0055));minL=Math.round(span*.031);
  }
  const add=(a,source)=>{if(len(a)<minL||a.width<1||len(a)<a.width*2.4)return;raw.push({...a,source})};
  // Multiple contrast levels: dark load-bearing walls and lighter partitions.
  for(let th of [...new Set(levels)]) {
    for(let b of C.wallCandidates(rgba,m.width,m.height,roi,{threshold:th,minLen:minL,minThick:minW,maxThick:maxW}))add(axis(b.points),'solid');
  }
  if(raw.length<4&&!color)for(let b of C.wallCandidates(rgba,m.width,m.height,roi,{threshold:Math.round(px.bg*.86),minLen:minL,minThick:minW,maxThick:maxW}))add(axis(b.points),'solid');
  // Parallel double-line walls. Both strokes must have similar endpoints and a
  // narrow physical/image-space separation; structural graph below rejects
  // isolated pairs (including much furniture/dimension linework).
  let thin=[];
  for(let th of (color?[]:[Math.round(px.bg*.62),Math.round(px.bg*.84)])){
    for(let b of C.wallCandidates(rgba,m.width,m.height,roi,{threshold:th,minLen:Math.max(minL,Math.round(span*.055)),minThick:1,maxThick:Math.max(2,minW)})){
      let a=axis(b.points);if(!thin.some(q=>a.h===q.h&&Math.abs(a.at-q.at)<=1.5&&ov(a,q)>Math.min(len(a),len(q))*.85))thin.push(a)
    }
  }
  if(cadBlue){
    // Pale CAD partition lines can disappear from a luminance-only wall pass.
    // Isolate blue channel evidence instead of asking the user to fill rooms.
    const cadInk=new Uint8ClampedArray(rgba.length);
    for(let k=0;k<rgba.length;k+=4){const blue=rgba[k+2]-rgba[k]>10&&rgba[k+2]-rgba[k+1]>3&&rgba[k+2]>100&&rgba[k]<246;cadInk[k]=cadInk[k+1]=cadInk[k+2]=blue?0:255;cadInk[k+3]=255}
    for(let b of C.wallCandidates(cadInk,m.width,m.height,roi,{threshold:128,minLen:Math.max(minL,Math.round(span*.055)),minThick:1,maxThick:Math.max(2,minW)})){
      let a=axis(b.points);if(!thin.some(q=>a.h===q.h&&Math.abs(a.at-q.at)<=1.5&&ov(a,q)>Math.min(len(a),len(q))*.85))thin.push(a)
    }
  }
  if(cadLine&&!cadBlue){
    // Same recovery for black/grey CAD linework, using neutral dark ink so the
    // rule does not depend on a particular CAD layer colour.
    const cadInk=new Uint8ClampedArray(rgba.length);
    for(let k=0;k<rgba.length;k+=4){const v=.299*rgba[k]+.587*rgba[k+1]+.114*rgba[k+2];cadInk[k]=cadInk[k+1]=cadInk[k+2]=v<205?0:255;cadInk[k+3]=255}
    for(let b of C.wallCandidates(cadInk,m.width,m.height,roi,{threshold:128,minLen:Math.max(minL,Math.round(span*.055)),minThick:1,maxThick:Math.max(2,minW)})){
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
    if(color){
      // Do not let gap filling turn a line of text into a solid wall.
      let n=0,dark=0;
      for(let u=a.start;u<a.end;u+=2)for(let v of [-.32,0,.32]){
        n++;if(px.at(a.h?u:a.at+a.width*v,a.h?a.at+a.width*v:u)<155)dark++
      }
      if(dark<n*.54)continue;
      const prior=unique.find(b=>a.h===b.h&&Math.abs(a.at-b.at)<Math.min(a.width,b.width)*.42&&ov(a,b)>0&&Math.min(a.width,b.width)>.6*Math.max(a.width,b.width));
      if(prior){prior.start=Math.min(prior.start,a.start);prior.end=Math.max(prior.end,a.end);continue}
    }
    const dup=unique.find(b=>a.h===b.h&&Math.abs(a.at-b.at)<=Math.max(2,Math.max(a.width,b.width)*.48)&&ov(a,b)>=Math.min(len(a),len(b))*.87&&Math.min(a.width,b.width)/Math.max(a.width,b.width)>.32);
    const extendsCad=dup&&cadLine&&a.source==='paired'&&dup.source==='solid'&&len(a)>len(dup)*1.45&&(a.start<dup.start-a.width||a.end>dup.end+a.width);
    if(extendsCad){dup.start=Math.min(dup.start,a.start);dup.end=Math.max(dup.end,a.end);dup.width=a.width;dup.source='paired'}else if(!dup)unique.push(a);if(unique.length>=280)break
  }
  return {axes:unique,thin,color,cadBlue,cadLine,dashes,minW,maxW,minL,span,scale,rawCount:raw.length}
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
    return d1<=tol&&d2<=tol||((d1<=tol||d2<=tol)&&Math.max(d1,d2)<=Math.min(span*.12,pool.scale?1400/pool.scale:t*8)&&Math.min(len(h),len(v))>=t*4&&Math.min(h.width,v.width)>=t*.4)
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
  for(let g of groups){
    const strong=g.both&&g.q.length>=3&&g.length>=span*.38&&g.barea>=span*span*.010&&(g.rank>=(groups[0]?.rank||0)*.035||g.q.length>=7);
    // Monochrome CAD exports have many door-separated solid-wall islands.
    // Retain smaller perpendicular groups as candidates; closed-room extraction,
    // rather than colour area or group size alone, decides their final use.
    const cadGroup=pool.cadLine&&!pool.color&&g.both&&g.q.length>=2&&g.length>=span*.12&&g.barea>=span*span*.002;
    if(strong||cadGroup)for(let i of g.q)keep.add(i)
  }
  // Retain a long isolated band as a hypothesis only if it touches a credible
  // structural group via the graph; small isolated furniture is filtered.
  const accepted=[...keep].map(i=>({...axes[i],connections:adj[i].filter(j=>keep.has(j)).length,crossConnections:degree[i]}));
  // Supplement paired CAD outlines only inside the solid structural extent and
  // only when their two ends anchor to distinct structural bands. This excludes
  // the surrounding dimension grid as well as isolated furniture outlines.
  const extent=accepted.length?bbox(accepted.flatMap(polygon)):null;
  if(axes===solid&&extent&&pool.cadLine)for(let pass=0;pass<paired.length;pass++){
    const before=accepted.length;
    for(const a of paired){
      if(accepted.includes(a))continue;
      const at=a.at,start=a.start,end=a.end;
      if((a.h&&(at<extent[1]-t*.5||at>extent[3]+t*.5||end<extent[0]||start>extent[2]))||(!a.h&&(at<extent[0]-t*.5||at>extent[2]+t*.5||end<extent[1]||start>extent[3])))continue;
      if(a.width<t*.55||a.width>t*2.7||len(a)<Math.max(t*5,span*.065)||accepted.some(b=>a.h===b.h&&Math.abs(a.at-b.at)<Math.max(t,b.width)*.8&&ov(a,b)>len(a)*.48))continue;
      const startAnchors=accepted.filter(b=>anchor(a,a.start,b,t)),endAnchors=accepted.filter(b=>anchor(a,a.end,b,t));
      // CAD door openings often detach one end from the solid-wall graph.
      // Admit a paired line through either anchor, then let the next pass and
      // the closed-room test validate the connected outlined-wall network.
      accepted.push({...a,connections:startAnchors.length+endAnchors.length,crossConnections:startAnchors.length+endAnchors.length?1:0})
    }
    if(accepted.length===before)break
  }
  else if(axes===solid&&solid.length<10)for(const a of paired){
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
function lineSupport(a,b,at,width,px,cut){
  if(!px)return 0;let best=0;
  const tol=Math.min(18,Math.ceil(Math.max(width,(a.width+b.width)/2)*.8)),threshold=cut??px.bg*.91;
  for(let off=-tol;off<=tol;off++){
    let total=0,count=0,run=0,maxGap=0;
    for(let u=Math.ceil(a.end+2);u<Math.floor(b.start-1);u++){total++;if(px.at(a.h?u:at+off,a.h?at+off:u)<threshold){count++;run=0}else{run++;maxGap=Math.max(maxGap,run)}}
    if(total&&maxGap<=Math.max(3,total*.13))best=Math.max(best,count/total)
  }return best
}
function cadBlueSupport(a,px){
  if(!px?.blue)return 0;let total=0,count=0;
  for(let u=Math.ceil(a.start);u<=Math.floor(a.end);u+=2){
    total++;let found=false;
    for(let off=-2;off<=2;off++)if(px.blue(a.h?u:a.at+off,a.h?a.at+off:u)>8){found=true;break}
    if(found)count++
  }
  return total?count/total:0
}
// Fills can be darker than the luminance threshold over the entire room.
function edgeSupport(a,b,at,t,px){
  let n=0,k=0;
  for(let u=a.end+1;u<b.start;u+=2){
    const sample=d=>px.at(a.h?u:at+d*t,a.h?at+d*t:u);
    const l=sample(-.76),r=sample(.76);
    if(Math.abs(l-r)>14||[-.5,-.18,0,.18,.5].some(d=>Math.abs(sample(d)-(l+r)/2)>19))k++;
    n++
  }
  return n?k/n:0
}
function closures(axes,pool,width,px){
  const result=[],span=pool.span,scale=pool.scale,small=Math.max(2,width*.95),doorMax=scale?Math.min(span*.14,1400/scale):Math.min(span*.12,width*9);
  const longMax=scale?Math.min(span*.55,6500/scale):span*.50;
  const seen=new Set();
  function add(p,q,kind,evidence,extra={}){if(Math.hypot(p[0]-q[0],p[1]-q[1])<.8)return;const key=[...p,...q].map(x=>Math.round(x/2)).join(',');if(seen.has(key))return;seen.add(key);result.push({id:'G'+(result.length+1),kind:'virtual',points:[p,q],evidence,note:kind,...extra})}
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
    if(pool.color?edgeSupport(a,b,(a.at+b.at)/2,width,px)>.58:evidence>=.80)add(point(a,a.end),point(b,b.start),'底图直线支持的开口延续（门窗类型未知）','line');
    else if(gap<=small)add(point(a,a.end),point(b,b.start),'同轴短缝补齐','junction');
    else if(gap<=doorMax&&Math.min(len(a),len(b))>=Math.max(width*1.8,pool.minL*.8))add(point(a,a.end),point(b,b.start),'双侧墙端支持的窄开口假设（待核对）','gap');
  }
  // At a door next to a perpendicular wall there may be only ONE collinear
  // wall stub. Extend a bounded stub toward the nearest opposing perpendicular
  // wall, never beyond a typical opening, unless the image shows a straight trace.
  for(const a of axes){
    if(a.width<width*.4||len(a)<width*2.7)continue;
    for(const dir of [-1,1]){
      const u=dir<0?a.start:a.end;
      
      let targets=axes.filter(b=>b.h!==a.h&&b.width>=width*.4&&a.at>=b.start-width*.5&&a.at<=b.end+width*.5).map(b=>({b,gap:(b.at-u)*dir})).filter(x=>x.gap>small&&x.gap<=longMax).sort((a,b)=>a.gap-b.gap);
      if(!targets.length)continue;
      const {b,gap}=targets[0];
      if(axes.some(c=>c!==a&&c.h===a.h&&Math.abs(c.at-a.at)<=width*.65&&Math.min(c.start,c.end)<Math.max(u,b.at)-1&&Math.max(c.start,c.end)>Math.min(u,b.at)+1))continue;
      let left={...a,end:Math.min(u,b.at)},right={...a,start:Math.max(u,b.at)},e=lineSupport(left,right,a.at,width,px);
      // A resampled solid wall can lose an entire band while its dark centre
      // line remains visible. Unlike a colour transition, this is direct and
      // continuous wall evidence, so allow it across a perpendicular junction.
      const solidTrace=pool.color&&gap<=width*14&&lineSupport(left,right,a.at,width,px,155)>=.88;
      if(pool.color&&!solidTrace&&axes.some(c=>c!==a&&c.h!==a.h&&anchor(a,u,c,width)))continue;
      if(pool.color&&(gap>width*12||result.some(v=>{let b=axis(v.points);return b.h!==a.h&&anchor(a,u,b,width)})))continue;
      if(solidTrace)add(point(a,u),point(a,b.at),'连续深色墙线支持的墙段延续','line');
      else if(pool.color?edgeSupport(left,right,a.at,width,px)>.58:e>=.82)add(point(a,u),point(a,b.at),'单侧墙端与垂直墙的图像线证据延续','line');
      else if(gap<=doorMax&&len(a)>=width*3&&len(b)>=width*2.5&&!axes.some(c=>c!==a&&c.h!==a.h&&anchor(a,u,c,width)))add(point(a,u),point(a,b.at),'墙端至垂直墙的窄开口假设（待核对）','gap');
    }
  }
  // A coloured door opening often sits between an inside corner and a short
  // opposing wall. It has no continuous dark line, so keep it as a provisional
  // gap rather than silently merging the circulation and the labelled room.
  if(pool.color)for(const a of axes){
    if(len(a)<width*3)continue;
    for(const dir of [-1,1]){
      const u=dir<0?a.start:a.end;
      if(!axes.some(c=>c!==a&&c.h!==a.h&&anchor(a,u,c,width)))continue;
      const targets=axes.filter(b=>b.h!==a.h&&a.at>=b.start-width*.5&&a.at<=b.end+width*.5).map(b=>({b,gap:(b.at-u)*dir})).filter(x=>x.gap>small&&x.gap<=doorMax).sort((x,y)=>x.gap-y.gap);
      const target=targets[0];
      if(!target||len(target.b)<width*2.5)continue;
      if(result.some(v=>{const q=axis(v.points);return q.h===a.h&&Math.abs(q.at-a.at)<width*.5&&Math.min(Math.abs(q.start-u),Math.abs(q.end-u))<width*.5}))continue;
      add(point(a,u),point(a,target.b.at),'相邻空间窄开口边界（待核对）','gap');
    }
  }
  // Recover long thin boundary/glazing spans without promoting them to solid
  // walls. Coloured plans still require two anchors. Monochrome CAD may seed a
  // virtual line from one structural anchor and grow the graph over a few passes;
  // this represents door-detached double-line partitions and outline-only rooms.
  const cadThin=[];
  if(pool.cadLine)for(let pass=0;pass<5;pass++){
    const before=result.length,targets=axes.concat(result.map(v=>axis(v.points)));
    for(const a of pool.thin||[]){
      if(len(a)<Math.max(width*5,span*.055)||len(a)>span*.65)continue;
      if(targets.some(b=>a.h===b.h&&Math.abs(a.at-b.at)<=Math.max(width*.6,b.width*.6)&&ov(a,b)>len(a)*.7))continue;
      let start=targets.filter(b=>anchor(a,a.start,b,width)),end=targets.filter(b=>anchor(a,a.end,b,width));
      const anchoredPair=start.some(x=>end.some(y=>x!==y)),blueTrace=cadBlueSupport(a,px);
      const nearSolid=!pool.color&&targets.some(b=>b.source==='solid'&&a.h===b.h&&Math.abs(a.at-b.at)<width*4&&ov(a,b)>len(a)*.5);
      const companion=(pool.thin||[]).some(q=>q!==a&&q.h===a.h&&Math.abs(q.at-a.at)>width*1.2&&Math.abs(q.at-a.at)<width*5&&ov(a,q)>len(a)*.55&&(q.width+a.width)<=width*2.2);
      // Single-anchor seeds need independent ink or double-line evidence; this
      // keeps black/grey CAD partitions from admitting furniture and dim lines.
      const seedInk=pool.cadBlue?blueTrace>=.08:(nearSolid||companion);
      if(!anchoredPair&&!seedInk)continue;
      // A thin trace with two anchors must not merely span unrelated walls.
      const terminal=b=>b.h!==a.h&&Math.min(Math.abs(b.start-a.at),Math.abs(b.end-a.at))<width*1.3;
      const through=b=>b.h!==a.h&&b.start<a.at-width*2&&b.end>a.at+width*2;
      const solidPair=start.some(x=>end.some(y=>x!==y&&x.source==='solid'&&y.source==='solid'));
      if(anchoredPair&&!(len(a)<width*9&&start.some(terminal)&&end.some(terminal)&&!axes.some(b=>through(b)&&Math.min(Math.abs(b.at-a.start),Math.abs(b.at-a.end))<width*1.3))&&!start.some(b=>b.h===a.h)&&!end.some(b=>b.h===a.h)&&!axes.some(b=>b.h===a.h&&Math.abs(a.at-b.at)<width*.65&&Math.min(Math.abs(a.start-b.end),Math.abs(a.end-b.start))<width*1.7)&&!(!pool.color&&len(a)>span*.25&&start.some(b=>b.h!==a.h)&&end.some(b=>b.h!==a.h))&&!solidPair)continue;
      add(point(a,a.start),point(a,a.end),pool.color?'两端连接墙网的细线边界（类型待定）':'CAD线稿边界（待核对）','line',pool.color?{}:{cadBlue:blueTrace,nearSolid});
      if(!pool.color)cadThin.push({a,blue:blueTrace,seed:seedInk});
    }
    if(result.length===before)break
  }
  else{
    // Baseline two-anchor rule for monochrome/colour rasters without CAD blue ink.
    for(const a of pool.thin||[]){
      if(len(a)<Math.max(width*5,span*.055)||len(a)>span*.55)continue;
      if(axes.some(b=>a.h===b.h&&Math.abs(a.at-b.at)<=b.width*.60&&ov(a,b)>len(a)*.7))continue;
      let start=axes.filter(b=>anchor(a,a.start,b,width)),end=axes.filter(b=>anchor(a,a.end,b,width));
      if(!start.some(x=>end.some(y=>x!==y)))continue;
      const terminal=b=>b.h!==a.h&&Math.min(Math.abs(b.start-a.at),Math.abs(b.end-a.at))<width*1.3;
      const through=b=>b.h!==a.h&&b.start<a.at-width*2&&b.end>a.at+width*2;
      if(!(len(a)<width*9&&start.some(terminal)&&end.some(terminal)&&!axes.some(b=>through(b)&&Math.min(Math.abs(b.at-a.start),Math.abs(b.at-a.end))<width*1.3))&&!start.some(b=>b.h===a.h)&&!end.some(b=>b.h===a.h)&&!axes.some(b=>b.h===a.h&&Math.abs(a.at-b.at)<width*.65&&Math.min(Math.abs(a.start-b.end),Math.abs(a.end-b.start))<width*1.7))continue;
      if(result.some(v=>{let b=axis(v.points);return a.h===b.h&&Math.abs(a.at-b.at)<=width&&ov(a,b)>len(a)*.65}))continue;
      add(point(a,a.start),point(a,a.end),'两端连接墙网的细线边界（类型待定）','line');
    }
  }
  // Close a limited CAD door-corner gap only after a blue partition has met
  // the line/anchor rules above. Both legs stay virtual and explicitly pending.
  if(pool.cadLine&&cadThin.length){
    const targets=axes.concat(result.map(v=>axis(v.points)));
    for(const {a,blue,seed} of cadThin){
      if(blue<.08&&!seed)continue;
      for(const dir of [-1,1]){
        const u=dir<0?a.start:a.end;
        if(targets.some(b=>b.h!==a.h&&anchor(a,u,b,width)))continue;
        const candidates=targets.filter(b=>{
          if(b.h===a.h||len(b)<width*3)return false;
          const along=(b.at-u)*dir,normal=Math.max(0,b.start-a.at,a.at-b.end);
          return along>1&&along<=doorMax&&normal<=doorMax
        }).map(b=>({b,score:(b.at-u)*dir+Math.max(0,b.start-a.at,a.at-b.end)*.5})).sort((p,q)=>p.score-q.score);
        if(!candidates.length)continue;
        const b=candidates[0].b,normal=Math.max(0,b.start-a.at,a.at-b.end);
        add(point(a,u),point(a,b.at),'CAD门洞转角虚拟闭合（待核对）','gap');
        if(normal>1)add(point(b,a.at),point(b,a.at<b.start?b.start:b.end),'CAD门洞转角虚拟闭合（待核对）','gap');
      }
    }
  }
  // Paired, long exterior glazing/rail traces near the end of structural walls.
  // Neither these boundaries nor continuations are solid structural segments.
  const ext = axes.length ? bbox(axes.flatMap(polygon)) : null;
  for(const a of (pool.thin||[])){
    if(!ext||len(a)<span*.29||len(a)>span*.95)continue;
    let side= a.h ? [ext[1],ext[3]] : [ext[0],ext[2]];
    if(Math.min(...side.map(t=>Math.abs(a.at-t)))>width*7)continue;
    if(!pool.thin.some(b=>a!==b&&a.h===b.h&&Math.abs(a.at-b.at)>1.2&&Math.abs(a.at-b.at)<width*1.5&&ov(a,b)>len(a)*.83))continue;
    let anchors=axes.filter(b=>a.h!==b.h&&b.at>=a.start-width&&b.at<=a.end+width&&b.start<=a.at+width*1.5&&b.end>=a.at-width*1.5);
    if(anchors.length<2||!anchors.some(b=>Math.abs(b.start-a.at)<width*1.5||Math.abs(b.end-a.at)<width*1.5))continue;
    if(result.some(o=>{let b=axis(o.points);return b.h===a.h&&Math.abs(b.at-a.at)<width*1.5&&ov(a,b)>len(a)*.6}))continue;
    add(point(a,a.start),point(a,a.end),'外侧双线边界（待核对）','line');
    for(let t of [a.start,a.end]){
      let v=axes.filter(b=>b.h!==a.h&&Math.abs(b.at-t)<width*1.3).map(b=>({b,d:Math.max(0,b.start-a.at,a.at-b.end)})).sort((a,b)=>a.d-b.d)[0];
      if(v&&v.d>1&&v.d<width*10&&lineSupport({...v.b,end:Math.min(a.at,v.b.end)},{...v.b,start:Math.max(a.at,v.b.start)},v.b.at,width,px)>.74)
        add(point(v.b,a.at),point(v.b,a.at<v.b.start?v.b.start:v.b.end),'图像支持的边缘补齐','line')
    }
  }
  if(pool.color&&ext){
    // A long wall can end on a virtual span. For a longer extension
    // require the two painted regions to differ across the entire span.
    const targets=axes.concat(result.map(v=>axis(v.points)));
    for(const a of axes)if(len(a)>width*4.5)for(let dir of [-1,1]){
      let u=dir<0?a.start:a.end;
      const connected=targets.some(b=>b.h!==a.h&&anchor(a,u,b,width));
      if(targets.some(b=>b.h===a.h&&b!==a&&Math.abs(b.at-a.at)<width*.5&&Math.min(Math.abs(b.start-u),Math.abs(b.end-u))<width*.5))continue;
      let b=targets.filter(b=>b.h!==a.h&&a.at>=b.start-width*.45&&a.at<=b.end+width*.45&&(b.at-u)*dir>0).sort((b,c)=>dir*(b.at-c.at))[0];
      if(!b)continue;
      const gap=Math.abs(b.at-u);
      if(gap>width*9)continue;
      let k=0,n=0;
      for(let v=0;v<gap;v+=2){
        let p=u+v*dir,read=o=>px.at(a.h?p:a.at+o,a.h?a.at+o:p);
        if(Math.abs(read(-width*.7)-read(width*.7))>13)k++;
        n++;
      }
      if(!connected&&gap<=width*2.6||k>.60*n)add(point(a,u),point(a,b.at),'墙端至连续色块边界（待核对）','gap');
    }
    // A full-height facade may finish in glazing after the last mullion.
    for(let h of axes)if(h.h&&Math.max(...[ext[3]-h.at,h.at-ext[1]])>(ext[3]-ext[1])-width*1.2){
      for(let dir of [-1,1]){
        let x=dir===1?h.end:h.start,x1=dir===1?ext[2]:ext[0];
        let b=axes.filter(a=>!a.h&&Math.abs(a.at-x1)<=width*1.4&&Math.max(0,h.at-a.end,a.start-h.at)<width*6).sort((p,q)=>len(q)-len(p))[0];
        if(!b||Math.abs(b.at-x)>span*.51||Math.abs(b.at-x)<width*2||axes.some(a=>a.h&&Math.abs(a.at-h.at)<width&&dir*(a.start-x)>1&&dir*(a.end-x)>1))continue;
        let stub=h.at>b.end?b.end:b.start;
        let n=0,k=0;
        for(let i=Math.ceil(Math.min(x,b.at));i<Math.max(x,b.at);i++){n++;if(px.at(i,h.at)<px.bg*.9)k++}
        if(k<.65*n)continue;
        add([x,h.at],[b.at,h.at],'外侧着色边界（待核对）','line');
        if(h.at>b.end||h.at<b.start)add([b.at,stub],[b.at,h.at],'外侧转角补齐','line');
      }
    }
  }
  return result.slice(0,300)
}
function run(rgba,base,providedROI,options={}){
  const focus=options.focus||H.focus(rgba,base),roi=providedROI&&!H.full(providedROI,base.width,base.height)?H.bounds(providedROI,base.width,base.height):focus.roi;
  const px=pixels(rgba,base,roi),pool=wallPool(rgba,base,roi,px),graph=structure(pool,px);
  const walls=graph.axes.map((a,i)=>({id:'GW'+(i+1),points:polygon(a),axisSide:'center',method:a.source==='solid'?'多灰度像素墙带（实际宽度候选）':'平行双线墙候选（待复核）',wallEvidence:a.source}));
  const bridge=closures(graph.axes,pool,graph.t,px);
  for(const source of pool.dashes||[]){
    const d={...source};
    // A dash is often hidden by the wall at its end. Extend only to the nearest
    // perpendicular structural band, within one characteristic dash rhythm.
    for(const dir of [-1,1]){
      let u=dir<0?d.start:d.end,tol=Math.max(3,graph.t*.9),limit=Math.max(55,graph.t*4);
      let targets=graph.axes.filter(b=>{
        if(b.h===d.h)return false;
        let gap=(b.at-u)*dir,normal=d.at;
        return gap>0&&gap<=limit&&normal>=b.start-tol&&normal<=b.end+tol;
      }).sort((a,b)=>dir*(a.at-b.at));
      if(targets.length){if(dir<0)d.start=targets[0].at;else d.end=targets[0].at}
    }
    const duplicate=[...graph.axes,...bridge.map(v=>axis(v.points))].some(a=>a.h===d.h&&Math.abs(a.at-d.at)<=Math.max(2,d.width*.7)&&ov(a,d)>=len(d)*.82);
    if(!duplicate)bridge.push({id:'GD'+(bridge.length+1),kind:'virtual',points:[point(d,d.start),point(d,d.end)],evidence:'dashed',note:d.note,dashCount:d.dashes});
  }
  bridge.forEach((v,i)=>{v.id='G'+(i+1)});
  // Confirmed user openings are optional; no semantic model required. The
  // virtual links live only in the candidate graph, not the solid-wall layer.
  const supplied=(options.openings||[]).filter(o=>o.points?.length===2);
  const model={...base,walls,openings:supplied,rooms:[],outlines:[],pixelClosures:bridge};
  let min=pool.scale?Math.max(150,650000/(pool.scale*pool.scale)):Math.max(150,pool.span*pool.span*.002);
  let roomCandidates=C.roomCandidates({...model,openings:[...supplied,...bridge]},roi,{gap:clamp(graph.t*1.50,2,26),minArea:min});
  let rooms=roomCandidates.map((r,i)=>({...r,id:'GR'+(i+1),name:'空间 '+(i+1),kind:'未分类',method:'本地墙带拓扑闭合候选 · 未判定用途',geometryEvidence:'closed'}));
  model.rooms=rooms;model.hybridQuality={cvWalls:walls.length,rooms:rooms.length,closed:rooms.length,evidence:rooms.length,complete:false};
  model.geometryQuality={version:'0.8',wallCandidates:walls.length,raw:pool.rawCount,filtered:graph.filtered,solid:walls.filter(w=>w.wallEvidence==='solid').length,paired:walls.filter(w=>w.wallEvidence==='paired').length,virtual:bridge.length,dashed:bridge.filter(v=>v.evidence==='dashed').length,line:bridge.filter(v=>v.evidence==='line').length,gap:bridge.filter(v=>v.evidence==='gap').length,closed:rooms.length,scaleKnown:!!pool.scale,color:pool.color,roi,characteristicWidthPx:graph.t,nonorthogonalSupported:false};
  model.source='V0.8 · 本地几何候选';model.aiReview=false;model.aiNotes=[];
  return model
}
// Optional semantics: only name a local polygon on an unambiguous shape match.
// No model room coordinates, wall bands, or outlines become measured geometry.
function attachSemantics(model,hints){
  const candidates=(hints.rooms||[]).filter(r=>r.kind!=='未分类'&&C.valid(r.points)),match=[];
  function overlap(p,q){let b=bbox([...p,...q]),step=Math.max(2,Math.min(b[2]-b[0],b[3]-b[1])/60),a=0,u=0;for(let y=b[1]+step/2;y<b[3];y+=step)for(let x=b[0]+step/2;x<b[2];x+=step){let i=C.inside([x,y],p),j=C.inside([x,y],q);if(i||j)u++;if(i&&j)a++}return u?a/u:0}
  for(let r of model.rooms)for(let h of candidates)if(!r.nameEdited&&r.geometryEvidence!=='confirmed'&&r.kind==='未分类'&&overlap(r.points,h.points)>=.55)match.push([r,h]);
  let n=0;for(let [r,h] of match)if(match.filter(x=>x[0]===r).length===1&&match.filter(x=>x[1]===h).length===1){r.name=h.name+'（待复核）';r.kind=h.kind;r.method+='；AI 用途建议，未更改边界';n++}
  model.aiReview=true;model.aiNotes=['以本地闭合几何为准；AI 仅匹配 '+n+' / '+model.rooms.length+' 个用途建议，未直接采用 AI 墙、门窗或房间轮廓。','未证明完整套内轮廓；候选面积须核对比例和边界。'];return model
}
// Offline import path. Keep a user's calibration, otherwise try independent
// printed dimensions. A proposal is deliberately unlocked until reviewed.
function rebuild(rgba,base,roi){
  const focus=H.focus(rgba,base);
  const fullPlan=!roi||H.full(roi,base.width,base.height)||focus.wallBounds?.every((v,i)=>i<2?roi[i]<=v:roi[i]>=v);
  const read=fullPlan&&!base.scaleX&&!base.scaleY&&!base.scaleLocked&&!base.calibration?.length;
  let lines=read?D.detect(rgba,base,focus):[];
  let proposed=read&&D.propose(lines,base);
  let model=run(rgba,proposed||base,roi,{focus});
  if(read&&model.walls.length){
    // On tight sheets, the first grouping can miss a wing. A structural
    // bounding box supplies a second search region, never a physical scale.
    if(!focus.wallBounds&&model.walls.length>=6&&model.rooms.length){
      const wallBounds=bbox(model.walls.flatMap(w=>w.points));
      lines=D.detect(rgba,base,{wallBounds});
      const candidate=D.propose(lines,base);
      if(candidate){proposed=candidate;model=run(rgba,candidate,roi,{focus})}
    }
    const axes=[...model.walls,...model.pixelClosures].map(w=>axis(w.points));
    const spans=D.spans(rgba,model,axes,model.geometryQuality.characteristicWidthPx);
    if(spans.length){
      const combined=[...lines,...spans],next=D.propose(combined,base);
      lines=combined;
      if(next){model=run(rgba,next,roi,{focus})}
      else if(proposed)model=run(rgba,base,roi,{focus})
    }
  }
  model.geometryQuality.cropped=!fullPlan;
  return {model,lines}
}
// Clip a simple room along one orthogonal functional boundary. Refuse cuts
// that create disjoint pieces, instead of inventing a connecting edge.
function split(points,axis,value){
  const k=axis==='x'?0:1;
  if(!['x','y'].includes(axis)||!Number.isFinite(value)||!C.valid(points))return null;
  if(points.some((p,i)=>p[k]===value&&points[(i+1)%points.length][k]===value))return null;
  const pieces=[[],[]];
  let hits=0;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],v=a[k]-value,w=b[k]-value;
    if(v<=0)pieces[0].push([...a]);
    if(v>=0)pieces[1].push([...a]);
    if(v===0)hits++;
    if(v*w<0){
      const q=[...a];q[k]=value;q[1-k]+=v/(v-w)*(b[1-k]-a[1-k]);
      pieces.forEach(p=>p.push([...q]));hits++;
    }
  }
  if(hits!==2||pieces.some(p=>!C.valid(p)||C.area(p)<4)||Math.abs(C.area(points)-C.area(pieces[0])-C.area(pieces[1]))>.01)return null;
  return pieces
}
// A centre of mass can lie outside a concave room. Use a coarse interior
// clearance search only where needed. The result is for labels, never areas.
function labelPoint(p){
  const c=C.centroid(p);
  if(C.inside(c,p))return c;
  const [x,y,X,Y]=bbox(p);let best=null,score=-1;
  for(let r=0;r<12;r++)for(let s=0;s<12;s++){
    const q=[x+(X-x)*(r+.5)/12,y+(Y-y)*(s+.5)/12];
    if(!C.inside(q,p))continue;
    let d=Infinity;
    for(let i=0;i<p.length;i++){
      const a=p[i],b=p[(i+1)%p.length],dx=b[0]-a[0],dy=b[1]-a[1];
      let t=clamp(((q[0]-a[0])*dx+(q[1]-a[1])*dy)/(dx*dx+dy*dy),0,1);
      d=Math.min(d,Math.hypot(q[0]-a[0]-dx*t,q[1]-a[1]-dy*t));
    }
    if(d>score){score=d;best=q}
  }
  return best
}
const api={split,labelPoint,run,rebuild,attachSemantics,wallPool,structure,closures,axis,colorDashes};if(typeof module!=='undefined')module.exports=api;else root.ArchGeometry=api
})(typeof window!=='undefined'?window:globalThis);
