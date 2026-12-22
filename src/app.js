(()=>{'use strict';
const C=window.Recon,A=window.Arch,H=window.ArchHybrid,G=window.ArchGeometry,D=window.ArchDimensions,$=id=>document.getElementById(id),qa=s=>[...document.querySelectorAll(s)],canvas=$('canvas'),ctx=canvas.getContext('2d');
let displayDims=()=>{},dimensionCandidates=[],dimensionSource=null;
let model=C.clone(window.CASE),imageData=window.CASE_IMAGE,img=new Image(),roi=[106,80,728,1075],mode='overlay',tool='select',selected=null,history=[],draft=[],hover=null,drag=null,candidates=[],candidateType='',checked=new Set(),s=1,ox=0,oy=0,cw=0,ch=0,dpr=1;
const tips={split:'在选中区域内点击直线两端，自动沿横向或纵向延伸至边界。',select:'点击对象或右侧空间；拖动控制点修改边界。',pan:'按住鼠标拖动画布；滚轮缩放。',room:'沿实际净使用空间内边界点击，按 Enter 或完成轮廓。',outline:'沿主体外墙轴线点击闭合；阳台单独绘制，在右侧设为阳台。',wall:'点击墙带矩形的两个对角。',door:'依次点击门洞两端。',window:'依次点击窗户两端。',cal:'沿指定方向点击已知尺寸的两端。',roi:'点击矩形识别范围的两个对角。'};
const fmt=x=>x==null?'—':x.toFixed(2),status=t=>$('status').textContent=t;
function snapshot(){if(aiCandidate)clearAI();aiPreview=false;history.push({model:C.clone(model),roi:[...roi]});if(history.length>35)history.shift();$('undo').disabled=false}
function obj(){return selected&&model[selected.group]?.find(o=>o.id===selected.id)}
const uid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
function El(tag,t,cls){let e=document.createElement(tag);if(t!=null)e.textContent=t;if(cls)e.className=cls;return e}
function changeMode(m){mode=m;qa('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===m));draw()}
function setTool(t){if(t==='cal'&&model.scaleLocked){status('比例已锁定，请先点击解锁比例。');return}tool=t;draft=[];hover=null;drag=null;qa('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===t));$('toolHelp').textContent=tips[t];canvas.style.cursor=t==='pan'?'grab':t==='select'?'default':'crosshair';$('finish').disabled=!['room','outline'].includes(t);if(t!=='select'&&t!=='pan'&&mode==='source'&&!['cal','roi'].includes(t))changeMode('overlay');draw()}
function fit(sheet=false){
  cw=Math.max(1,canvas.clientWidth);ch=Math.max(1,canvas.clientHeight);
  const m=aiPreview&&aiCandidate?aiCandidate.next:model;
  const p=sheet===true?[]:[...m.walls,...m.rooms].flatMap(v=>v.points);
  let [a,b,c,d]=p.length?p.reduce(([l,t,r,b],[x,y])=>[Math.min(l,x),Math.min(t,y),Math.max(r,x),Math.max(b,y)],[m.width,m.height,0,0]):[0,0,m.width,m.height];
  s=Math.max(.01,Math.min(10,(cw-42)/Math.max(1,c-a),(ch-44)/Math.max(1,d-b)));
  ox=(cw-(c+a)*s)/2;oy=(ch-(b+d)*s)/2;draw()
}
function resize(){let w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight),dp=Math.min(2,window.devicePixelRatio||1);if(w===cw&&h===ch&&dp===dpr&&canvas.width===Math.round(w*dp))return;cw=w;ch=h;dpr=dp;canvas.width=Math.round(w*dp);canvas.height=Math.round(h*dp);fit()}
function point(e){let r=canvas.getBoundingClientRect();return [(e.clientX-r.left-ox)/s,(e.clientY-r.top-oy)/s]}
function poly(g,p,fill,stroke,line=1,close=true){if(!p.length)return;g.beginPath();g.moveTo(...p[0]);p.slice(1).forEach(q=>g.lineTo(...q));if(close)g.closePath();if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=line;g.stroke()}}
function drawScene(g,w,h,z,x,y,m,view,exported=false){g.clearRect(0,0,w,h);g.fillStyle='#e8ede9';g.fillRect(0,0,w,h);g.save();g.translate(x,y);g.scale(z,z);g.fillStyle='#fff';g.fillRect(0,0,m.width,m.height);if(view!=='cad'&&img.complete&&img.naturalWidth){g.globalAlpha=view==='source'?1:Number($('opacity').value)/100;g.drawImage(img,0,0,m.width,m.height);g.globalAlpha=1}
if(view!=='source'){
for(let r of m.rooms){let color=(C.TYPES[r.kind]||C.TYPES.未分类)[1],isSel=!exported&&selected?.id===r.id;g.globalAlpha=view==='overlay'?.40:.8;poly(g,r.points,color);g.globalAlpha=1;g.setLineDash(r.method.includes('估算')?[5/z,4/z]:[]);poly(g,r.points,null,isSel?'#12795f':'#668477',isSel?2/z:1/z);g.setLineDash([])}
for(let w of m.walls){g.globalAlpha=view==='overlay'?.74:1;poly(g,w.points,'#343f3b','#26312e',.6/z);g.globalAlpha=1}
for(let o of m.openings){g.setLineDash(o.kind==='door'?[5/z,3/z]:[]);poly(g,o.points,null,o.kind==='door'?'#c47a3b':'#258f9e',2/z,false);g.setLineDash([])}
if($('showAxes').checked){for(let a of A.axisEdges(m)){g.setLineDash([5/z,3/z]);poly(g,a.points,null,a.nominal===100?'#a15d99':a.nominal===200?'#52a3a1':'#8b8c87',1.3/z,false);g.setLineDash([])}for(let o of [...(m.geometryQuality?[]:A.closureLines(m)),...(m.pixelClosures||[])]){g.setLineDash([4/z,3/z]);poly(g,o.points,null,'#d18433',2/z,false);g.setLineDash([])}}
if($('showOutline').checked||exported){for(let o of m.outlines||[]){let col=o.kind==='阳台'?'#cb8d24':o.kind==='排除'?'#bb5a50':'#277454';g.setLineDash(o.kind==='主体'?[8/z,4/z]:[4/z,3/z]);poly(g,o.points,null,col,2.6/z);g.setLineDash([]);}}

const placed=[];
for(let i=0;i<m.rooms.length;i++){
  const r=m.rooms[i],p=G.labelPoint(r.points);
  if(!p)continue;
  let [a,b]=p, ar=(r.geometryEvidence==='hint'||(m.hybridQuality&&!m.geometryQuality&&r.kind==='未分类')||(m.geometryQuality&&A.scaleCheck(m).warning))?null:C.mm2(r.points,m);
  let full=r.name.replace(/（待复核）/g,''),id=String(i+1).padStart(2,'0');
  let label=m.geometryQuality?(r.kind==='未分类'?id:id+' '+full):full;
  let fs=Math.max(10,Math.min(14,15*z)),w1;
  const fits=(ww,hh)=>[-1,1].every(sign=>[-1,1].every(t=>C.inside([a+sign*ww/(2*z),b+t*hh/(2*z)],r.points)))&&!placed.some(v=>Math.abs(v[0]-a)*z<(ww+v[2])/2+3&&Math.abs(v[1]-b)*z<(hh+v[3])/2+3);
  g.font='600 '+(fs/z)+'px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';
  const width=t=>(g.measureText?.(t)?.width*z||t.length*fs)+6;
  if(!fits(width(label),fs+4))label=id;
  w1=width(label);
  const second=ar!=null&&fits(Math.max(w1,fs*4.6),fs*2.6);
  const wide=second?Math.max(w1,fs*4.6):w1,high=second?fs*2.6:fs+4;
  if(!fits(wide,high))continue;
  placed.push([a,b,wide,high]);g.fillStyle=selected?.id===r.id?'#184f42':'rgba(255,255,255,.91)';
  g.fillRect(a-wide/(2*z),b-high/(2*z),wide/z,high/z);
  g.fillStyle=selected?.id===r.id?'#fff':'#173e33';g.fillText(label,a,b-(second?.54*fs/z:0));
  if(second){g.font=(fs*.88/z)+'px system-ui,sans-serif';g.fillText((m.scaleProposed?'≈':'')+ar.toFixed(1)+' m²',a,b+fs*.56/z)}
}
}
if(!exported){
if(view!=='cad'&&$('dimReview').open&&dimensionSource===imageData)for(let d of dimensionCandidates){poly(g,d.points,null,'#d88a28',2/z,false);for(let p of d.points){g.beginPath();g.arc(...p,3.5/z,0,2*Math.PI);g.fillStyle='#d88a28';g.fill()}let [a,b]=d.points,c=[(a[0]+b[0])/2,(a[1]+b[1])/2];g.font='600 '+(11/z)+'px system-ui';g.fillStyle='#b66210';g.textAlign='center';g.fillText(d.id,c[0],c[1]-8/z)}
if(tool==='roi'||candidates.length||(H&&!m.geometryQuality&&!H.full(roi,model.width,model.height)&&view!=='cad')){g.setLineDash([5/z,4/z]);poly(g,[[roi[0],roi[1]],[roi[2],roi[1]],[roi[2],roi[3]],[roi[0],roi[3]]],null,'#a79a79',1/z);g.setLineDash([])}
for(let c of candidates){let yes=checked.has(c.id);poly(g,c.points,yes?'#f5c15090':'#ffc15a30',yes?'#bc6300':'#db972d',(yes?2:1)/z)}
let o=obj();if(o&&view!=='source'){poly(g,o.points,null,'#03946b',2/z,selected.group!=='openings');for(let p of o.points){g.fillStyle='#fff';g.strokeStyle='#008d68';g.lineWidth=1.8/z;g.beginPath();g.arc(...p,4.5/z,0,2*Math.PI);g.fill();g.stroke()}}
if(draft.length){let p=[...draft];if(hover){if(['wall','roi'].includes(tool)&&p.length===1){let a=p[0],b=hover;p=[a,[b[0],a[1]],b,[a[0],b[1]]]}else p.push(hover)}g.setLineDash([5/z,3/z]);poly(g,p,tool==='wall'||tool==='room'||tool==='outline'?'#1b9c7640':null,'#079268',1.5/z,['room','outline','wall','roi'].includes(tool));g.setLineDash([]);for(let q of draft){g.fillStyle='#008e66';g.beginPath();g.arc(...q,4/z,0,Math.PI*2);g.fill()}}
}g.restore()}
function draw(){$('previewHint').hidden=!aiPreview;$('rightPanel').classList.toggle('preview',aiPreview);if(cw<1||ch<1)return;ctx.setTransform(dpr,0,0,dpr,0,0);drawScene(ctx,cw,ch,s,ox,oy,aiPreview&&aiCandidate?aiCandidate.next:model,mode);$('canvasInfo').textContent=(aiPreview?'候选预览 · ':'')+Math.round(s*100)+'% · '+(mode==='cad'?'复原图':mode==='source'?'原图':'原图叠加')}
function zoom(f,cx=cw/2,cy=ch/2){let ns=Math.max(.025,Math.min(15,s*f));ox=cx-(cx-ox)*ns/s;oy=cy-(cy-oy)*ns/s;s=ns;draw()}
function input(label,type,val,fn){let l=El('label',label,'label'),a=document.createElement('input');a.type=type;a.className='control';a.value=val;a.onchange=()=>fn(a.value);l.append(a);return l}
function inspector(){let body=$('inspectBody');body.replaceChildren();let o=obj();if(!o){body.textContent='点击空间、墙体或套内轮廓查看属性。';return}let group=selected.group;body.append(El('div',(group==='rooms'?'空间':group==='outlines'?'套内轴线轮廓':group==='walls'?'墙体':'门窗')+' · '+o.id,'muted'));
if(group==='rooms'||group==='outlines'){body.append(input('名称','text',o.name,v=>{if(v.trim()){snapshot();o.name=v.trim().slice(0,60);refresh()}}));let l=El('label',group==='outlines'?'轮廓计入类别':'空间分类','label'),sel=document.createElement('select');sel.className='control';(group==='outlines'?['主体','阳台','排除']:Object.keys(C.TYPES)).forEach(k=>{let op=El('option',k);op.value=k;sel.append(op)});sel.value=o.kind;sel.onchange=()=>{snapshot();o.kind=sel.value;if(group==='rooms'){o.factor=A.factor(o);o.include=o.factor>0}else{o.factor=o.kind==='阳台'?.5:o.kind==='排除'?-1:1}refresh()};l.append(sel);body.append(l);let a=group==='rooms'&&(o.geometryEvidence==='hint'||(model.geometryQuality&&A.scaleCheck(model).warning))?null:C.mm2(o.points,model),f=group==='rooms'?A.factor(o):o.kind==='阳台'?.5:o.kind==='排除'?-1:1;body.append(El('p','实际：'+fmt(a)+' m²；计入系数：'+f+'；计入：'+fmt(a===null?null:a*f)+' m²。','tiny'));body.append(El('p',o.method,'tiny'));if(group==='rooms'&&(o.geometryEvidence==='hint'||(model.geometryQuality&&o.geometryEvidence==='closed'))){let b=El('button','确认已按房间内边界修订','btn wide');b.onclick=()=>{if(!confirm('仅在房间边界已经贴合实际墙内皮、门窗延续线且无重叠时确认。'))return;snapshot();o.geometryEvidence='confirmed';o.method='人工复核净空间';refresh()};body.append(b)}if(group==='outlines'&&o.provisional){let b=El('button','确认此轮廓已完成附属空间修订','btn wide');b.onclick=()=>{if(!confirm('确认已剔除设备平台/飘窗，并将阳台划分为单独半面积轮廓？'))return;snapshot();o.provisional=false;refresh()};body.append(b)}}
else if(group==='walls'){let a=A.midAxis(o,model);body.append(El('p','图面墙厚：'+(a.mm==null?'未标定':Math.round(a.mm)+' mm')+'；先验类型：'+(a.nominal||'非常规 / 不确定')+'。','tiny'));if(a.nominal===100){let l=El('label','100墙轴线取法','label'),sel=document.createElement('select');sel.className='control';for(let [v,t] of [['center','居中'],['low','靠左 / 靠上墙边'],['high','靠右 / 靠下墙边']]){let op=El('option',t);op.value=v;sel.append(op)}sel.value=o.axisSide||'center';sel.onchange=()=>{snapshot();o.axisSide=sel.value;refresh();status('墙轴线已修订；套内轴线轮廓如需同步请复核或重算。')};l.append(sel);body.append(l)}}else body.append(El('p',o.note||o.kind,'tiny'));
body.append(El('p','控制点 '+o.points.length+' 个，可在画布拖动。','tiny'));let b=El('button','删除所选对象','btn wide');b.onclick=()=>{snapshot();model[group]=model[group].filter(a=>a.id!==selected.id);selected=null;refresh();status('已删除对象。')};body.append(b)}
function renderCandidates(){let list=$('candidateList');list.replaceChildren();$('clearCandidates').disabled=!candidates.length;$('accept').disabled=!checked.size;if(!candidates.length){$('candidateInfo').textContent='基于像素暗带/闭合区域；候选需确认。';return}$('candidateInfo').textContent=candidates.length+' 个候选 · 已勾选 '+checked.size+' 个（未自动采纳）';let all=El('label',null,'row');let box=document.createElement('input');box.type='checkbox';box.checked=checked.size===candidates.length;box.onchange=()=>{checked=new Set(box.checked?candidates.map(c=>c.id):[]);renderCandidates();draw()};all.append(box,El('span','全选候选（建议逐一复核）'));list.append(all);for(let c of candidates){let l=El('label',null,'row'),a=document.createElement('input');a.type='checkbox';a.checked=checked.has(c.id);a.onchange=()=>{if(a.checked)checked.add(c.id);else checked.delete(c.id);renderCandidates();draw()};l.append(a,El('span',(candidateType==='rooms'?'空间 ':'墙带 ')+c.id+(candidateType==='rooms'?' · '+fmt(C.mm2(c.points,model))+' m²':'')));list.append(l)}}
function quickReview(){
  const box=$('quickReview'),o=obj();
  box.replaceChildren();box.hidden=true;
  if(!model.geometryQuality||selected?.group!=='rooms'||!o||aiPreview)return;
  box.hidden=false;
  if($('rightPanel').scrollTop>0)$('rightPanel').scrollTop=0;
  box.append(El('b',String(model.rooms.indexOf(o)+1).padStart(2,'0')+' · '+o.name+'　'+(A.scaleCheck(model).warning?'':fmt(C.mm2(o.points,model))+' m²')));
  box.append(El('p','核对边界后，点选用途确认此区。可撤销。','tiny'));
  const grid=El('div',null,'types');
  for(const [name,kind] of Object.entries({'客餐厅':'公共','卧室':'卧室','书房':'卧室','客厅':'公共','餐厅':'公共','玄关':'交通','厨房':'厨卫','卫生间':'厨卫','衣帽间':'储藏','过道':'交通','阳台':'阳台','飘窗':'飘窗','设备平台':'设备','管井':'设备','电梯':'设备'})){
    let b=El('button',name,'btn small');
    b.onclick=()=>{
      if(model.rooms.some(r=>r!==o&&C.overlap(o.points,r.points)))return status('该区域与其他区域重叠，先修订边界。');
      snapshot();Object.assign(o,{name,kind,geometryEvidence:'confirmed',method:'人工确认用途及内边界',en:C.TYPES[kind][0]});
      o.factor=A.factor(o);o.include=o.factor>0;refresh();status('已确认 '+name+'，面积系数 '+o.factor+'。')
    };grid.append(b)
  }
  box.append(grid);
  let split=El('button','分区 · 划分开敞空间','btn small wide');
  split.onclick=()=>{setTool('split');status(tips.split)};box.append(split)
}
function refresh(){let q=A.stats(model),sc=A.scaleCheck(model);$('name').textContent=model.name;$('source').textContent=model.source||'本地图片';$('sx').value=model.scaleX>0?model.scaleX.toFixed(5):'';$('sy').value=model.scaleY>0?model.scaleY.toFixed(5):'';$('sx').readOnly=$('sy').readOnly=!!model.scaleLocked;$('lockScale').textContent=model.scaleLocked?'解锁比例':'锁定比例';$('referenceCount').textContent=sc.count+(model.scaleProposed?' 条估读尺寸':' 条已知尺寸');$('scaleInfo').textContent=q.known?(model.scaleLocked?'已锁定。':'未锁定。')+'横纵差 '+sc.diff.toFixed(2)+'%；'+(sc.max===null?'无独立标注交叉校验。':'尺寸最大偏差 '+sc.max.toFixed(2)+'%。')+(sc.warning?' 需复核比例。':''):'待校准：输入真实尺寸并两点标定。';$('scaleInfo').classList.toggle('cardwarn',sc.warning);$('restoreScale').disabled=!(sc.x>0||sc.y>0);if(model.scaleAssumed&&q.known)$('scaleInfo').textContent+=' 单方向等比例假设，未独立校验。';
$('selectedArea').textContent=(model.hybridQuality&&q.usable!==null?'~':'')+fmt(q.usable);$('allArea').textContent=(model.hybridQuality&&q.total!==null?'~':'')+fmt(q.total);$('shellArea').textContent=(q.provisional&&q.shell!==null?'~':'')+fmt(q.shell);$('yieldRate').textContent=q.yieldRate===null?'—':(q.provisional?'~':'')+q.yieldRate.toFixed(1)+'%';$('grossArea').value=q.gross??'';$('weightedArea').textContent='净空间按约定系数合计：'+fmt(q.weighted)+' m²（非套内轴线面积）';$('roomCount').textContent=model.rooms.length+' 个区域';$('counts').textContent=model.walls.length+' 墙带 · '+model.openings.length+' 门窗 · '+model.rooms.length+' 空间';
$('quality').textContent=model.geometryQuality?'本地闭合候选：全部面积仅为几何估算，主要空间及系数合计仅纳入人工确认且已分类的空间；可能漏检或合并。':model.hybridQuality&&model.rooms.length?'实验候选：未闭合/未分类区域不计入面积；仅累计已闭合且已分类或人工确认的空间，可能漏检。':!model.rooms.length?'未形成空间，无法核算净使用面积。':q.conflicts.length?'⚠ '+q.conflicts.length+' 对净空间重叠，可能重复。':q.invalid.length?'⚠ 无效空间边界。':q.known?'净空间闭合且未发现重叠。':'尚未标定。';$('stateBadge').textContent=model.aiReview?'AI 候选 · 待人工复核':q.known?(sc.warning?'比例待复核':model.scaleLocked?'尺寸已锁定':'已校准 · 可修订'):'待比例校准';$('disclaimer').textContent='使用面积按内边界；套内按外围轴线及约定系数。设备与飘窗不计，阳台半计。非产权测绘口径。'+(q.gross?' 标注建筑面积 '+q.gross+' m²。':' 未标注建筑面积，不计算得房率。');
$('outlineQuality').textContent=q.outlineIssues.length?'⚠ '+q.outlineIssues.join('；'):q.provisional?'⚠ 自动轮廓待复核；需排除设备、飘窗，划分阳台。':q.shell===null?'尚未生成主体轮廓。':q.yieldRate!==null&&q.yieldRate>100?'⚠ 得房率超过100%，检查比例、轮廓与建筑面积。':'主体与阳台轮廓未发现计入重叠。';$('exportDxf').textContent=q.known?'导出 DXF':'导出无单位 DXF';$('exportDxf').disabled=(q.known&&sc.warning)||!(model.rooms.length||model.walls.length||model.openings.length||model.outlines.length);$('undo').disabled=!history.length;$('autoRebuild').disabled=!G;$('localRepair').disabled=!q.known||sc.warning||!model.hybridQuality||!!model.geometryQuality;$('autoEnvelope').disabled=!!(model.hybridQuality&&!model.hybridQuality.complete)||!q.known||sc.warning||!model.walls.length;
const local=model.geometryQuality;
$('reviewedLabel').textContent=local?'已复核主要空间小计':'主要空间净使用面积';
$('rightPanel').classList.toggle('unreviewed',!!local&&!model.outlines.length);
$('rightPanel').classList.toggle('noReviewed',!!local&&q.usable===null);
$('previewHint').hidden=!aiPreview;
$('autoInfo').textContent=local?model.walls.length+' 段墙带 · '+model.rooms.length+' 个区域 · '+q.rows.filter(r=>r.counted).length+' 已复核。'+(model.scaleProposed?'依据 '+sc.count+' 条标注暂估，点击下方核对。':q.known?'按当前比例估算。':'无可靠尺寸，暂不计算面积。'):'先提取正交墙带和闭合区域，同时识读标注。无需邀请码，图纸留在本机。';
$('focusDims').hidden=!model.scaleProposed;
if(model.scaleProposed&&q.known){
  $('stateBadge').textContent='尺寸估读 · 待核对';
  $('source').textContent=sc.count+' 条标注 · 横 '+model.scaleX.toFixed(3)+' / 纵 '+model.scaleY.toFixed(3)+' mm/px';
}
if(local){
  if(!model.openings.length)$('counts').textContent=model.walls.length+' 墙带 · '+(model.pixelClosures||[]).length+' 推断连接 · '+model.rooms.length+' 区域';
  $('quality').textContent=q.conflicts.length?'检测到区域重叠，合计可能重复。':'合计含附属区和可能的公共区域。点编号核对用途，套内面积需另画外墙轴线轮廓。';
  if(!q.known||sc.warning)$('quality').textContent='尺度未确定。核对横纵标注或用已知长度两点标定。';
}
quickReview();
let or=$('outlineRows');or.replaceChildren();for(let r of q.outlines){let b=El('button',null,'outlineRow'+(selected?.id===r.id?' chosen':'')),sub=El('div',r.name),v=El('small',(r.factor===.5?'半计':r.factor===-1?'扣除':'全计')+' '+fmt(r.area===null?null:r.area*r.factor)+'㎡');b.append(sub,v);b.onclick=()=>{selected={group:'outlines',id:r.id};$('showOutline').checked=true;setTool('select');if(mode==='source')changeMode('overlay');refresh()};or.append(b)}if(!q.outlines.length)or.append(El('p','核对比例后可沿外围墙轴绘制主体。','tiny'));
let rows=$('rows');rows.replaceChildren();for(let r of q.rows){let tr=El('tr',null,selected?.id===r.id?'chosen':'');let td=El('td',model.geometryQuality&&!r.counted?'—':r.factor===0?'0':r.factor===.5?'½':'1');let name=El('td'),dot=El('span',null,'sw');dot.style.background=(C.TYPES[r.kind]||C.TYPES.未分类)[1];name.append(dot,document.createTextNode((model.geometryQuality?String(q.rows.indexOf(r)+1).padStart(2,'0')+' · ':'')+(model.geometryQuality&&r.kind==='未分类'?'待分类':r.name)));tr.append(td,name,El('td',(model.geometryQuality&&r.area!==null&&!r.counted?'~':'')+fmt(r.area)));tr.onclick=()=>{selected={group:'rooms',id:r.id};setTool('select');if(mode==='source')changeMode('overlay');refresh()};rows.append(tr)}inspector();renderCandidates();draw()}
function load(m,data,r){if(window.ArchAI)clearAI();$('dimReview').open=false;$('showAxes').checked=false;dimensionCandidates=[];dimensionSource=null;if(D){$('dimList').replaceChildren();$('dimApply').disabled=true;$('dimInfo').textContent='本地识别总尺寸线和数字；核对后一次锁定。不上传图片。'}model=C.clone(m);model.outlines=model.outlines||[];if(model.hybridQuality)for(let r of model.rooms)if(!r.geometryEvidence)r.geometryEvidence=/本地闭合区域|本地闭合空间/.test(r.method)?'closed':r.method==='用户绘制'?'confirmed':'hint';model.grossArea=model.grossArea??null;model.scaleLocked=!!model.scaleLocked;imageData=data;roi=r||[0,0,m.width,m.height];history=[];draft=[];selected=null;candidates=[];checked.clear();img=new Image();img.onload=()=>fit();img.src=data;setTool('select');changeMode('overlay');refresh();fit();$('rightPanel').scrollTop=0}
function rect(a,b){return [[Math.min(a[0],b[0]),Math.min(a[1],b[1])],[Math.max(a[0],b[0]),Math.min(a[1],b[1])],[Math.max(a[0],b[0]),Math.max(a[1],b[1])],[Math.min(a[0],b[0]),Math.max(a[1],b[1])]]}
function finishRoom(){if(!['room','outline'].includes(tool))return;let p=draft.filter((q,i)=>!i||Math.hypot(q[0]-draft[i-1][0],q[1]-draft[i-1][1])>.15);if(p.length>2&&Math.hypot(p[0][0]-p.at(-1)[0],p[0][1]-p.at(-1)[1])<4/s)p.pop();if(!C.valid(p)){status('闭合边界无效，至少三个点且不可自交。');return}snapshot();if(tool==='outline'){let r={id:uid('F'),name:'轴线轮廓 '+(model.outlines.length+1),kind:'主体',points:p,factor:1,method:'用户按轴线绘制'};model.outlines.push(r);selected={group:'outlines',id:r.id};$('showOutline').checked=true;status('已新增套内轮廓，请在属性中区分主体、阳台或排除区。')}else{let r={id:uid('R'),name:'新空间 '+(model.rooms.length+1),en:'New room',kind:'未分类',points:p,include:true,method:'用户绘制',geometryEvidence:'confirmed'};model.rooms.push(r);selected={group:'rooms',id:r.id};status('已新增净空间。')}setTool('select');refresh()}
function handleClick(p){p=C.clipCoord(p,model.width,model.height);draft.push(p);if(['room','outline'].includes(tool)){draw();return}if(draft.length<2){draw();return}let [a,b]=draft;draft=[];if(Math.hypot(a[0]-b[0],a[1]-b[1])<1){status('两点间距离太短。');draw();return}
if(tool==='split'){
  let o=obj(),axis=Math.abs(a[0]-b[0])<Math.abs(a[1]-b[1])?'x':'y',k=axis==='x'?0:1;
  let parts=selected?.group==='rooms'&&o&&G.split(o.points,axis,(a[k]+b[k])/2);
  if(!parts){status('分区线需要横穿或纵穿选中区域一次，请重新点两端。');draw();return}
  snapshot();
  const index=model.rooms.indexOf(o),items=parts.map((points,i)=>({id:uid('R'),points,name:'空间 '+(index+1)+(i?'B':'A'),kind:'未分类',method:'人工分区 · 无实体墙',geometryEvidence:'closed'}));
  model.rooms.splice(index,1,...items);selected={group:'rooms',id:items[0].id};
  setTool('select');refresh();status('已划分两区，请分别确认用途。总面积未变，未新增墙体。');return
}
if(tool==='cal'){let axis=$('calAxis').value,mm=Number($('calMm').value);let len=axis==='x'?Math.abs(b[0]-a[0]):axis==='y'?Math.abs(b[1]-a[1]):Math.hypot(a[0]-b[0],a[1]-b[1]);if(!(mm>0&&len>0)){status('请输入有效尺寸，选择有距离的两点。');draw();return}snapshot();if(model.scaleProposed){model.scaleProposed=false;model.calibration=[];model.scaleX=model.scaleY=null;displayDims([])}let v=mm/len;model.scaleAssumed=axis==='both';if(axis==='x'||axis==='both')model.scaleX=v;if(axis==='y'||axis==='both')model.scaleY=v;if(!['x','y','both'].includes(axis)){model.scaleX=model.scaleY=v}model.calibration.push({axis,points:[a,b],mm});model.scaleLocked=false;status('已更新比例：'+v.toFixed(4)+' mm/px。')}
else if(tool==='roi'){snapshot();roi=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];candidates=[];checked.clear();status('已设定候选识别范围。')}
else if(tool==='wall'){let points=rect(a,b);if(!C.valid(points)){status('矩形无效。');return}snapshot();let w={id:uid('W'),points,method:'用户绘制'};model.walls.push(w);selected={group:'walls',id:w.id};status('已添加墙带。')}
else if(['door','window'].includes(tool)){snapshot();let o={id:uid('O'),kind:tool,points:[a,b],note:'用户绘制开口线'};model.openings.push(o);selected={group:'openings',id:o.id};status('已添加开口。')}setTool('select');refresh()}
const dist=(p,a,b)=>{let x=b[0]-a[0],y=b[1]-a[1],d=x*x+y*y,t=d?Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/d)):0;return Math.hypot(p[0]-a[0]-t*x,p[1]-a[1]-t*y)};
canvas.addEventListener('pointerdown',e=>{if(e.button!==0&&e.button!==1)return;e.preventDefault();let p=point(e);canvas.setPointerCapture?.(e.pointerId);if(tool==='pan'||e.button===1){drag={type:'pan',x:e.clientX,y:e.clientY,ox,oy};return}if(aiPreview){status('当前为候选预览，请先采纳或退出预览再编辑。');return}if(tool!=='select'){handleClick(p);return}if(mode==='source')changeMode('overlay');let o=obj(),tol=8/s;if(o){let i=o.points.findIndex(v=>Math.hypot(v[0]-p[0],v[1]-p[1])<tol);if(i>=0){drag={type:'vertex',i,o,old:C.clone(o.points),initial:{model:C.clone(model),roi:[...roi]}};return}}
let cand=[...candidates].reverse().find(c=>C.inside(p,c.points));if(cand){checked.has(cand.id)?checked.delete(cand.id):checked.add(cand.id);renderCandidates();draw();return}
selected=null;let outline=$('showOutline').checked&&[...(model.outlines||[])].reverse().find(v=>v.points.some((a,i)=>dist(p,a,v.points[(i+1)%v.points.length])<tol/1.6));if(outline){selected={group:'outlines',id:outline.id};refresh();return}for(let group of ['openings','walls','rooms']){let o=[...model[group]].reverse().find(a=>group==='openings'?dist(p,...a.points)<tol/1.5:C.inside(p,a.points));if(o){selected={group,id:o.id};break}}refresh()});
canvas.addEventListener('pointermove',e=>{let p=point(e);hover=C.clipCoord(p,model.width,model.height);if(drag?.type==='pan'){ox=drag.ox+e.clientX-drag.x;oy=drag.oy+e.clientY-drag.y;draw()}else if(drag?.type==='vertex'){drag.o.points[drag.i]=hover;draw()}else if(draft.length)draw()});
function endDrag(){if(drag?.type==='vertex'){let o=drag.o,valid=selected.group==='openings'?Math.hypot(o.points[0][0]-o.points[1][0],o.points[0][1]-o.points[1][1])>1:C.valid(o.points);if(valid){if(aiCandidate)clearAI();if(selected.group==='rooms'&&model.geometryQuality)o.geometryEvidence='closed';history.push(drag.initial);if(history.length>35)history.shift();o.method=selected.group==='openings'?undefined:'用户修订'+(o.method?.includes('估算')?' · 虚拟分区估算':'');status(selected.group==='walls'?'已更新墙体边界；独立套内轴线轮廓需同步复核。':'已更新边界。')}else{o.points=drag.old;status('边界无效，已还原。')}}drag=null;refresh()}
canvas.addEventListener('pointerup',endDrag);canvas.addEventListener('pointercancel',endDrag);canvas.addEventListener('wheel',e=>{e.preventDefault();let r=canvas.getBoundingClientRect();zoom(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top)},{passive:false});canvas.addEventListener('dblclick',e=>{if(['room','outline'].includes(tool)){e.preventDefault();finishRoom()}});
qa('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));qa('[data-view]').forEach(b=>b.onclick=()=>changeMode(b.dataset.view));$('opacity').oninput=draw;$('showAxes').onchange=draw;$('showOutline').onchange=draw;$('minus').onclick=()=>zoom(.8);$('plus').onclick=()=>zoom(1.25);$('fit').onclick=()=>fit();$('sheet').onclick=()=>fit(true);
$('focusDims').onclick=()=>{if(!dimensionCandidates.length)$('localDim').click();$('dimReview').open=true;fit(true);$('dimReview').scrollIntoView?.({block:'nearest'})};$('finish').onclick=finishRoom;$('undo').onclick=()=>{let h=history.pop();if(!h)return;clearAI();const sameDims=JSON.stringify(model.calibration)===JSON.stringify(h.model.calibration);model=h.model;roi=h.roi;if(!sameDims)displayDims([]);selected=null;draft=[];candidates=[];checked.clear();refresh();status('已撤销上一项操作。')};
window.addEventListener('keydown',e=>{if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(e.key==='Escape'){draft=[];setTool('select')}if(e.key==='Enter'&&['room','outline'].includes(tool))finishRoom();if((e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();$('undo').click()}});
for(let [id,k] of [['sx','scaleX'],['sy','scaleY']])$(id).onchange=()=>{if(model.scaleLocked){refresh();return}let v=Number($(id).value);snapshot();model.scaleProposed=false;model[k]=Number.isFinite(v)&&v>0?v:null;refresh()};
$('lockScale').onclick=()=>{if(model.scaleLocked){if(!confirm('解锁后可手动改动比例，面积与导出尺寸会同步变化。确认解锁？'))return;snapshot();model.scaleLocked=false}else{if(!(model.scaleX>0&&model.scaleY>0)){status('比例不完整，不能锁定。');return}if(A.scaleCheck(model).warning){status('比例校验异常，请先复核尺寸参考。');return}snapshot();model.scaleLocked=true;model.scaleProposed=false}refresh()};
$('restoreScale').onclick=()=>{let c=A.scaleCheck(model);if(!(c.x>0||c.y>0)){status('请先增加真实尺寸参考。');return}const one=!(c.x>0&&c.y>0);if(one&&!confirm('只有一个方向的尺寸。按图片横纵等比例估算？若图片被拉伸，结果可能有偏差。'))return;snapshot();model.scaleX=c.x||c.y;model.scaleY=c.y||c.x;model.scaleAssumed=one;model.scaleLocked=!A.scaleCheck(model).warning;if(model.scaleLocked)model.scaleProposed=false;refresh();status(model.scaleLocked?(one?'已按单一方向等比例估算并锁定，待独立尺寸复核。':'已按标注尺寸中位数重新计算并锁定。'):'标注尺寸互相冲突，暂不锁定。')};
$('grossArea').onchange=()=>{snapshot();let v=Number($('grossArea').value);model.grossArea=Number.isFinite(v)&&v>0?v:null;refresh()};
$('autoRebuild').onclick=()=>{
  if(!img.complete||!img.naturalWidth)return status('请等待图纸加载。');
  if(aiBusy)return status('请等待当前 AI 请求结束。');
  try{
    const c=document.createElement('canvas');c.width=model.width;c.height=model.height;
    const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0);
    let {model:next,lines}=G.rebuild(g.getImageData(0,0,c.width,c.height).data,model,roi),q=next.geometryQuality;
    if(!q.wallCandidates){status('未检测到可信直墙，原模型保持不变。请检查图像和识别范围。');return}
    if((model.rooms.length||model.walls.length||model.outlines.length)&&!confirm('检测到 '+q.wallCandidates+' 段墙带、'+q.closed+' 个闭合区域。将替换现有几何和套内轮廓，可撤销。继续？'))return;
    snapshot();clearAI();model=next;roi=q.roi;selected=null;candidates=[];checked.clear();
    $('showAxes').checked=false;changeMode('overlay');setTool('select');
    if(lines.length)displayDims(lines);
    refresh();fit();
    status(!q.closed?'找到墙带，未形成可信闭合区域。可补画边界。':q.scaleKnown?'点选区域核对用途。开敞空间可用「分区」划分，面积仅供估算。':'暂缺可靠尺寸。可两点标定，或导出无单位 DXF。')
  }catch(e){status('离线识别失败 '+e.message)}
};
$('autoEnvelope').onclick=()=>{if(model.hybridQuality&&!model.hybridQuality.complete){status('当前候选未证明完整户型闭合，不能将局部闭合区域当成套内。请沿外墙轴线绘制并划分附属空间。');return}if(model.outlines.length&&!confirm('将已有套内轮廓替换为待复核的自动外轮廓，继续？'))return;let f=A.autoOutline({...model,openings:[...model.openings,...(model.pixelClosures||[])]},roi);if(!f){status('没有可靠封闭轴网，现有轮廓未改动。可手工补齐局部边界。');return}snapshot();model.outlines=[f];selected={group:'outlines',id:f.id};$('showOutline').checked=true;refresh();status('已生成待复核轴线外轮廓；需划分阳台、排除设备和飘窗。')};$('thr').oninput=()=>$('thrText').textContent=$('thr').value;
function doDetect(kind){if(!img.complete||!img.naturalWidth){status('请等待图片载入。');return}candidateType=kind;checked.clear();try{if(kind==='walls'){let c=document.createElement('canvas');c.width=model.width;c.height=model.height;let g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0,c.width,c.height);candidates=C.wallCandidates(g.getImageData(0,0,c.width,c.height).data,c.width,c.height,roi,{threshold:Number($('thr').value),minLen:Math.max(10,Number($('minLen').value)||35)})}else{candidates=C.roomCandidates(model,roi,{gap:Math.max(0,Math.min(64,Number($('gap').value)||0))})}setTool('select');if(mode==='source')changeMode('overlay');renderCandidates();draw();status(candidates.length?'已提取 '+candidates.length+' 个候选。请复核；在已有轮廓上采纳可能重复。':'未识别到候选；请调整范围、阈值或补齐闭合边界。')}catch(err){status('识别失败：'+err.message)}}
$('detectWalls').onclick=()=>doDetect('walls');$('detectRooms').onclick=()=>doDetect('rooms');$('clearCandidates').onclick=()=>{candidates=[];checked.clear();renderCandidates();draw();status('候选已清除。')};$('accept').onclick=()=>{let values=candidates.filter(c=>checked.has(c.id));if(!values.length)return;let accepted=0,skipped=0;snapshot();for(let c of values){if(candidateType==='rooms'){if(model.rooms.some(r=>C.overlap(c.points,r.points))){skipped++;continue}model.rooms.push({...c,id:uid('R')});accepted++}else{if(model.walls.some(w=>C.overlap(c.points,w.points))){skipped++;continue}model.walls.push({...c,id:uid('W')});accepted++}}candidates=[];checked.clear();refresh();status('已采纳 '+accepted+' 个；为防止重复，跳过 '+skipped+' 个重叠候选。')};
$('sample').onclick=()=>{if(model.name!==window.CASE.name&&!confirm('恢复示例会替换当前模型，继续吗？'))return;load(window.CASE,window.CASE_IMAGE,[106,80,728,1075]);status('已恢复 E138 示例及锁定的尺寸比例。')};$('upload').onclick=()=>$('file').click();$('openProject').onclick=()=>$('projectFile').click();
$('file').onchange=async()=>{let f=$('file').files[0];$('file').value='';if(!f)return;try{let url=URL.createObjectURL(f),im=new Image();try{im.src=url;await im.decode();let z=Math.min(1,2400/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(im.naturalWidth*z);c.height=Math.round(im.naturalHeight*z);let g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);let data=c.toDataURL('image/png');load({version:'0.7',name:f.name.replace(/\.[^.]+$/,''),width:c.width,height:c.height,scaleX:null,scaleY:null,source:'新导入图片 · 待标定与候选识别',calibration:[],rooms:[],walls:[],openings:[]},data);status('已导入图片。点击「提取墙体与面积」读取尺寸和空间。')}finally{URL.revokeObjectURL(url)}}catch(err){status('无法读取图像：'+err.message)}};
function validProject(p){let m=p?.model;return m&&typeof m.name==='string'&&Number.isInteger(m.width)&&Number.isInteger(m.height)&&m.width>0&&m.height>0&&m.width<=4000&&m.height<=4000&&Array.isArray(m.calibration)&&['rooms','walls','openings'].every(k=>Array.isArray(m[k])&&m[k].length<2000&&m[k].every(o=>typeof o.id==='string'&&Array.isArray(o.points)&&o.points.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite))&&(k==='openings'?o.points.length===2:C.valid(o.points))&&(k!=='rooms'||typeof o.name==='string'&&typeof o.kind==='string'&&typeof o.method==='string')))&&[m.scaleX,m.scaleY].every(v=>v===null||Number.isFinite(v)&&v>0)&&(!m.outlines||Array.isArray(m.outlines)&&m.outlines.length<100&&m.outlines.every(o=>typeof o.id==='string'&&typeof o.name==='string'&&['主体','阳台','排除'].includes(o.kind)&&C.valid(o.points)))&&typeof p.image==='string'&&/^data:image\/(png|jpeg|webp);base64,/.test(p.image)&&p.image.length<40000000}
$('projectFile').onchange=async()=>{let f=$('projectFile').files[0];$('projectFile').value='';if(!f)return;try{let p=JSON.parse(await f.text());if(!validProject(p))throw Error('项目格式或几何无效');let im=new Image();im.src=p.image;await im.decode();if(im.naturalWidth!==p.model.width||im.naturalHeight!==p.model.height)throw Error('底图尺寸不一致');let r=Array.isArray(p.roi)&&p.roi.length===4&&p.roi.every(Number.isFinite)?p.roi:undefined;load(p.model,p.image,r);status('已载入本地项目。')}catch(err){status('载入失败：'+err.message)}};
function download(data,name,type){let a=document.createElement('a'),blob=data instanceof Blob?data:new Blob([data],{type});a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1200)}
function safeName(){return model.name.replace(/[^\p{L}\p{N}_-]+/gu,'_').slice(0,60)||'Plan'}
$('exportDxf').onclick=()=>{try{let q=C.summary(model),known=model.scaleX>0&&model.scaleY>0;if(q.invalid.length)throw Error('存在无效边界');if(q.conflicts.length&&!confirm('存在空间重叠，面积可能重复。仍然导出？'))return;if(known&&A.scaleCheck(model).warning)throw Error('请先核对比例异常');if(!known&&!confirm('未标定：按原图像素坐标导出无单位 DXF，不代表毫米或真实面积。后续须在 CAD 中标定。继续？'))return;if((model.hybridQuality||model.scaleProposed)&&!confirm('候选图纸的尺寸和边界尚需核对，可能缺失空间或门窗。确认导出待复核 DXF？'))return;download(C.dxf({...model,axes:A.axisEdges(model),virtual:[...(model.geometryQuality?[]:A.closureLines(model)),...(model.pixelClosures||[])]},{unitless:!known}),safeName()+(model.scaleProposed?'_estimate':'')+(known?'':'_unitless')+'.dxf','application/dxf');status(known?'DXF 已生成：毫米单位，可在 CAD 中继续编辑。':'无单位 DXF 已生成：原图像素坐标，需在 CAD 中校准。')}catch(err){status(err.message)}};
$('exportCsv').onclick=()=>download(A.csv(model),safeName()+'_areas.csv','text/csv;charset=utf-8');$('saveProject').onclick=()=>download(JSON.stringify({model,image:imageData,roi}),safeName()+'.archpilot.json','application/json');
$('exportPng').onclick=()=>{let c=document.createElement('canvas'),g=c.getContext('2d'),z=Math.min(2.4,2400/Math.max(model.width,model.height));c.width=Math.ceil(model.width*z+40);c.height=Math.ceil(model.height*z+40);drawScene(g,c.width,c.height,z,20,20,model,'cad',true);c.toBlob(b=>{if(b)download(b,safeName()+'_reconstruction.png','image/png')},'image/png')};
// Live AI only after explicit consent, verified invitation and a second review step.
let aiCandidate=null,aiPreview=false,aiAuthorized=false,aiBusy=false,aiGeneration=0;
function clearAI(){aiCandidate=null;aiPreview=false;aiGeneration++;$('aiApply').disabled=true;$('aiPreview').disabled=true;$('aiPreview').textContent='预览候选';$('aiNotes').textContent='';$('aiStatus').textContent=aiAuthorized?'已授权。本图尚未使用 AI。':'本图尚未使用 AI。';$('previewHint').hidden=true}
if(window.ArchAI){
 const AI=window.ArchAI,ui=t=>$('aiStatus').textContent=t;
 function sourcePixels(){let c=document.createElement('canvas');c.width=model.width;c.height=model.height;let g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0,c.width,c.height);return g.getImageData(0,0,c.width,c.height).data}
 if(D){
   let inputs=[];
   displayDims=(ds,show=false)=>{
     dimensionCandidates=ds;dimensionSource=imageData;inputs=[];$('dimList').replaceChildren();
     $('dimApply').disabled=!ds.length;
     $('dimReview').open=show;
     const voted=ds.filter(d=>d.suggestedMm).length;
     $('dimTitle').textContent=voted?'核对 '+voted+' 条标注尺寸':'核对原图尺寸';
     $('dimInfo').textContent=!ds.length?'未找到可信标注，可用两点标定。':voted?'对照下方原图核对横纵标注。清空可疑项再确认。':'填写原图毫米数，每个方向至少一条。';
     for(let d of ds){
       let l=El('div',null,'row'),t=El('label',d.id+' '+(d.axis==='x'?'横':'纵')+' · '+d.len+'px','tiny'),n=document.createElement('input');
       n.type='number';n.className='control';n.style.width='88px';n.min=200;n.placeholder='毫米';n.value=d.suggestedMm||'';n.setAttribute?.('aria-label',d.id+' 标注尺寸 mm');
       l.append(t,n);$('dimList').append(l);inputs.push({d,n});
       let patch=document.createElement('canvas');patch.width=144;patch.height=48;patch.style.width='100%';patch.style.maxWidth='162px';
       let g=patch.getContext('2d'),hor=d.axis==='x',p=d.points,mid=(p[0][hor?0:1]+p[1][hor?0:1])/2,at=p[0][hor?1:0];
       const {low,half,height}=d.patch||{low:at-30,half:48,height:32};
       g.fillStyle='#fff';g.fillRect(0,0,144,48);
       if(hor)g.drawImage(img,mid-half,low,2*half,height,0,0,144,48);
       else{
         g.save();
         if(d.patch){g.translate(0,48);g.rotate(-Math.PI/2)}
         else{g.translate(144,0);g.rotate(Math.PI/2)}
         g.drawImage(img,low,mid-half,height,2*half,0,0,48,144);g.restore()
       }
       $('dimList').append(patch)
     }
     draw()
   };
   $('dimReview').ontoggle=draw;
   $('localDim').onclick=()=>{if(aiBusy||!img.complete||!img.naturalWidth)return;try{
     const pixels=sourcePixels(),f=H.focus(pixels,model);
     let ds=D.detect(pixels,model,f);
     if(!ds.some(d=>d.suggestedMm)&&model.geometryQuality){
       const spans=D.spans(pixels,model,[...model.walls,...(model.pixelClosures||[])].map(w=>G.axis(w.points)),model.geometryQuality.characteristicWidthPx);
       if(spans.length)ds=spans
     }
     displayDims(ds,true);setTool('select');changeMode('overlay');fit(true)
   }catch(e){$('dimInfo').textContent='尺寸识别失败 '+e.message}};
   $('dimApply').onclick=()=>{if(aiBusy||dimensionSource!==imageData)return;try{let refs=inputs.filter(x=>String(x.n.value).trim()!=='').map(({d,n})=>({...d,mm:Number(n.value)}));if(model.scaleLocked&&!confirm('将以本次核对的真实尺寸替换已有比例。继续？'))return;let next=D.calibrate(refs,model);snapshot();clearAI();model=next;dimensionCandidates=[];dimensionSource=null;inputs=[];$('dimList').replaceChildren();$('dimApply').disabled=true;$('dimInfo').textContent='已核对 '+refs.length+' 条尺寸并锁定。';$('dimReview').open=false;refresh();fit();status('尺寸已锁定；可继续本地墙带识别或 AI 候选识别。')}catch(e){$('dimInfo').textContent=e.message}};
 }
 if(H){
   $('localRepair').onclick=()=>{if(aiBusy||!model.hybridQuality||A.scaleCheck(model).warning)return;if(!confirm('基于当前已采纳候选、锁定尺寸和原图重新计算墙带与闭合空间；不再次调用 AI，可撤销。继续？'))return;try{let pixels=sourcePixels(),f=H.focus(pixels,model),next=H.reconstruct(pixels,{...model,aiNotes:[]},f.roi);snapshot();clearAI();model=next;roi=f.roi;selected=null;setTool('select');changeMode('overlay');refresh();$('autoInfo').textContent=next.aiNotes.join('；');status('完成本地复核。未闭合房间仍为待确认语义候选，不计入面积。')}catch(e){status('本地复核失败：'+e.message)}};
   $('aiFocus').onclick=()=>{if(aiBusy||!img.complete||!img.naturalWidth)return;try{let f=H.focus(sourcePixels(),model);snapshot();roi=f.roi;clearAI();setTool('select');changeMode('overlay');refresh();ui(f.reason+'。黄线为发送范围，可用「识别范围」调整。')}catch(e){ui('范围建议失败，请手动框选。')}};
   $('aiPreview').onclick=()=>{if(!aiCandidate)return;if(imageData!==aiCandidate.source||JSON.stringify(model)!==aiCandidate.start){clearAI();draw();return ui('原项目已改变，候选已失效。')}aiPreview=!aiPreview;$('previewHint').hidden=!aiPreview;$('aiPreview').textContent=aiPreview?'退出候选预览':'预览候选';draw()};
 }

 let auth=null;
 function invalidate(){auth=null;aiAuthorized=false;aiGeneration++;$('aiAnalyze').disabled=true;clearAI();draw();ui('请验证邀请码。')}
 for(const id of ['aiEndpoint','aiCode'])$(id).oninput=invalidate;
 $('aiCheck').onclick=async()=>{
   if(aiBusy)return;aiBusy=true;$('aiCheck').disabled=true;invalidate();let gen=aiGeneration;
   try{const endpoint=AI.endpoint($('aiEndpoint').value.trim()),code=$('aiCode').value.trim();let q=await AI.request(endpoint,'/access',code);if(gen!==aiGeneration)return;auth={endpoint,code};aiAuthorized=q.remaining>0;$('aiAnalyze').disabled=!aiAuthorized;ui('已授权 · 剩余 '+q.remaining+' 次 · '+new Date(q.expiresAt).toLocaleDateString()+' 到期')}
   catch(e){if(gen===aiGeneration)ui('验证失败：'+e.message)}
   finally{aiBusy=false;$('aiCheck').disabled=false}
 };
 $('aiAnalyze').onclick=async()=>{
   if(aiBusy||!aiAuthorized||!auth)return;if(!img.complete||!img.naturalWidth)return ui('请等待图片载入。');
   let rgba=null,frame=[...roi];
   if(H){try{rgba=sourcePixels();if(H.full(frame,model.width,model.height)){const suggest=H.focus(rgba,model);frame=suggest.roi;}frame=H.bounds(frame,model.width,model.height);if(frame[2]-frame[0]<30||frame[3]-frame[1]<30)return ui('识别范围太小，请重新框选。');}catch(e){return ui('本地图像读取失败：'+e.message)}}
   if(H&&frame.some((v,i)=>v!==roi[i])){snapshot();roi=frame;setTool('select');changeMode('overlay');draw()}
   if(!confirm('将'+(H&&!H.full(frame,model.width,model.height)?'建议框选的图纸区域（包含外围尺寸，如有）':'当前户型图片')+'发送至配置的安全后端及阿里云百炼。每次请求扣除一次邀请码额度；请勿上传未经许可的图纸。继续？'))return;
   if(H){roi=frame;draw()}
   clearAI();let gen=aiGeneration,start=JSON.stringify(model),source=imageData,cfg=auth;
   aiBusy=true;$('aiCheck').disabled=true;$('aiAnalyze').disabled=true;ui('正在请求视觉模型，复杂图纸可能需要数分钟…');
   try{
     let c=document.createElement('canvas'),fw=frame[2]-frame[0],fh=frame[3]-frame[1],z=Math.min(1,1800/Math.max(fw,fh));c.width=Math.max(1,Math.round(fw*z));c.height=Math.max(1,Math.round(fh*z));let g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,frame[0],frame[1],fw,fh,0,0,c.width,c.height);let data=c.toDataURL('image/jpeg',.87);if(data.length>2650000)data=c.toDataURL('image/jpeg',.65);if(data.length>2650000)throw Error('图片压缩后仍过大，请裁剪');
     let q=await AI.request(cfg.endpoint,'/analyze',cfg.code,{image:data,...(H?{profile:'hybrid-v1'}:{})},p=>{if(gen!==aiGeneration)return;const phase={waiting:'等待百炼响应',connected:'已连接百炼，等待模型输出',generating:'模型正在生成复原数据'}[p.phase]||'正在识别';ui(phase+' · '+p.elapsed+' 秒（最长约5分钟）')});
     if(gen!==aiGeneration||imageData!==source||JSON.stringify(model)!==start){if(gen===aiGeneration)ui('图纸或编辑状态已改变，丢弃旧请求结果。请重新验证额度。');aiAuthorized=false;return}
     let next=AI.normalize(q.result,model,frame,{allowEmpty:!!H});if(G&&H){let geom=model.geometryQuality?C.clone(model):G.rebuild(rgba,model,frame).model;
     if(!geom.scaleX&&!geom.scaleY&&next.scaleX&&next.scaleY&&!A.scaleCheck(next).warning){geom.scaleX=next.scaleX;geom.scaleY=next.scaleY;geom.calibration=next.calibration;geom.scaleProposed=true}
     if(!geom.grossArea&&next.grossArea)geom.grossArea=next.grossArea;if(geom.rooms.length)next=G.attachSemantics(geom,next);else if(model.geometryQuality)throw Error('现有图纸没有闭合区域，请先补充边界');else next=H.reconstruct(rgba,next,frame)}else if(H)next=H.reconstruct(rgba,next,frame);
     if(!next.walls.length&&!next.rooms.length&&!next.openings.length&&!next.outlines.length&&!next.calibration.length)throw Error('无有效图纸候选，请调整范围');
     aiCandidate={next,start,source};$('aiApply').disabled=false;aiAuthorized=q.remaining>0;
     const incomplete=!next.rooms.length||!next.openings.length||!next.outlines.some(o=>o.kind==='主体')||A.scaleCheck(next).warning;
     ui((incomplete?'部分识别，未完成建筑复原':'候选就绪，仍需复核')+' · '+next.walls.length+'墙带 / '+next.rooms.length+'空间 / '+next.openings.length+'门窗 · 剩余 '+q.remaining+' 次');
     $('aiNotes').textContent=next.aiNotes.join('；')+'。画布显示候选；采纳后面积更新，可撤销。';
     if(H){aiPreview=true;$('previewHint').hidden=false;$('aiPreview').disabled=false;$('aiPreview').textContent='退出候选预览';changeMode('overlay');fit()}
   }catch(e){if(gen===aiGeneration){ui('识别失败：'+e.message+'。请重新验证剩余次数。');aiAuthorized=false}}
   finally{aiBusy=false;$('aiCheck').disabled=false;$('aiAnalyze').disabled=!aiAuthorized}
 };
 $('aiApply').onclick=()=>{
   if(!aiCandidate)return;if(imageData!==aiCandidate.source||JSON.stringify(model)!==aiCandidate.start){clearAI();return ui('当前项目已修改，候选已失效。')}
   if(!confirm(model.geometryQuality?'将采纳可匹配的用途建议并保留当前边界。继续？':'采纳候选将替换当前几何及估算轮廓，可撤销。继续？'))return;
   const next=aiCandidate.next;snapshot();model=next;selected=null;candidates=[];checked.clear();$('aiApply').disabled=true;$('aiPreview').disabled=true;$('aiPreview').textContent='预览候选';aiPreview=false;aiCandidate=null;setTool('select');changeMode('overlay');refresh();fit();status('已采纳建议，请核查用途和边界。');
 };
 // Optional deployment default, public URL only; never a secret.
 if(window.ARCHPILOT_AI_ENDPOINT)$('aiEndpoint').value=window.ARCHPILOT_AI_ENDPOINT;
}
new ResizeObserver(resize).observe(canvas);load(window.CASE,window.CASE_IMAGE,roi);resize();status('已载入视觉辅助案例：比例锁定，套内轮廓独立计量。');
})();
