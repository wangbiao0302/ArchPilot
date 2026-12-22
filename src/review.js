/* Reference polygons are used for evaluation only, after blind extraction. */
(function(root){
'use strict';
const C=typeof module!=='undefined'?require('./core'):root.Recon;
const A=typeof module!=='undefined'?require('./architecture'):root.Arch;
const G=typeof module!=='undefined'?require('./geometry'):root.ArchGeometry;
function evaluate(reference,regions){
  const pairs=[];
  function box(p){
    return p.reduce(([l,t,r,b],[x,y])=>[Math.min(l,x),Math.min(t,y),Math.max(r,x),Math.max(b,y)],[Infinity,Infinity,-Infinity,-Infinity])
  }
  reference.forEach((gt,i)=>regions.forEach((r,j)=>{
    const p=gt.points,q=r.points,b=box(p),d=box(q);
    if(b[2]<=d[0]||d[2]<=b[0]||b[3]<=d[1]||d[3]<=b[1])return;
    const [x,y,X,Y]=box([...p,...q]);let area=0,shared=0;
    for(let v=y+.5;v<Y;v+=3)for(let u=x+.5;u<X;u+=3){
      const a=C.inside([u,v],p),b=C.inside([u,v],q);
      if(a||b)area++;if(a&&b)shared++
    }
    if(area&&shared/area>=.70)pairs.push({i,j,iou:shared/area})
  }));
  const used=new Set(),taken=new Set();
  return pairs.sort((a,b)=>b.iou-a.iou).filter(p=>{
    if(used.has(p.i)||taken.has(p.j))return false;
    used.add(p.i);taken.add(p.j);return true
  })
}
function extract(data,width,height){
  const base={width,height,rooms:[],walls:[],openings:[],outlines:[],calibration:[],scaleX:null,scaleY:null,grossArea:null};
  return G.rebuild(data,base).model
}
if(typeof module!=='undefined'){module.exports={extract,evaluate};return}
const $=id=>document.getElementById(id),ref=root.CASE,original=root.CASE_IMAGE;
const names=['Equipment','Kitchen','North bedroom','Entry','Dining','Living','Living bay','Bath 1','Bath 2','Hall','South bedroom','Study','Wardrobe','Main bedroom','Balcony','Bedroom bay'];
const palette={'公共':'#d6e9d7','交通':'#edf0df','卧室':'#bbdcd3','储藏':'#d6e4e7','厨卫':'#c5dce7','设备':'#dedfdc','飘窗':'#e0e5e6','阳台':'#f0d6a8'};
let active=ref,reviewed=true,external=false,raster=original,links=[],selected=5,sheet,view,ready=false;
const id=i=>String(i+1).padStart(2,'0'),fmt=n=>n==null?'—':n.toFixed(2);
const area=r=>C.mm2(r.points,active);
const title=i=>reviewed?names[i]:'Region '+id(i);
const hit=i=>links.find(l=>l.j===i);
const color=i=>reviewed?palette[active.rooms[i].kind]||'#e0e5e6':external||hit(i)?'#b9e0d3':'#f3dab9';
const el=(type,parent,text,cls)=>{
  const e=document.createElement(type);if(text!=null)e.textContent=text;if(cls)e.className=cls;parent.append(e);return e
};
function svg(parent,tag,attrs){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(let [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
  parent.append(node);return node
}
const pts=r=>r.points.map(p=>p.join(',')).join(' ');
function message(t,err=false){
  $('status').textContent=t;$('status').hidden=!t;$('status').classList.toggle('error',err)
}
function focusBox(m){
  const p=[...m.walls,...m.rooms].flatMap(r=>r.points);
  if(!p.length)return sheet;
  const [x,y,X,Y]=p.reduce(([a,b,c,d],[x,y])=>[Math.min(a,x),Math.min(b,y),Math.max(c,x),Math.max(d,y)],[m.width,m.height,0,0]);
  const pad=.045*Math.max(X-x,Y-y);
  return [x-pad,y-pad,X-x+2*pad,Y-y+2*pad]
}
function select(i,scroll=false){
  if(!active.rooms[i])return;
  selected=i;
  for(let j=0;j<active.rooms.length;j++){
    $('zone'+j).classList.toggle('active',i===j);
    $('row'+j).setAttribute('aria-pressed',String(i===j))
  }
  const r=active.rooms[i],d=$('detail'),a=area(r);
  $('highlight').setAttribute('points',pts(r));d.replaceChildren();
  const f=el('div',d,null,'flex');el('b',f,title(i));el('b',f,a==null?'Unscaled':fmt(a)+' m²','area');
  const why=reviewed?({
    '设备':'Equipment platform. Excluded from both the main net area and the suite outline.',
    '飘窗':'Window ledge. Its footprint is traced separately and excluded from the suite estimate.',
    '阳台':'The net footprint is shown here. The suite estimate uses half the balcony axis area.',
    '公共':'Open-plan use. The reviewer divided the space by function without adding a wall.',
    '交通':'Circulation space. Its functional boundary is a reviewer decision.'
  }[r.kind]||'Reviewed inner face area. The suite is traced independently along the outer wall axes.'):
    external?'Local geometry only. Check the use, the scale and any inferred edges in the source.':
    hit(i)?'Matched to '+names[hit(i).i]+' at '+(100*hit(i).iou).toFixed(1)+'% overlap (IoU). The name comes from the review.':'No single reference zone reached the overlap threshold. Inspect the highlighted extent.';
  el('p',d,why);
  if(scroll){
    const row=$('row'+i),list=$('schedule'),br=row.getBoundingClientRect(),bl=list.getBoundingClientRect();
    if(br.top<bl.top||br.bottom>bl.bottom)list.scrollTop+=br.top-bl.top-list.clientHeight/2+br.height/2
  }
}
function layers(){
  const s=$('source'),g=$('drawing'),vb=($('full').checked?sheet:view).join(' ');
  s.setAttribute('viewBox',vb);g.setAttribute('viewBox',vb);
  $('underlay').setAttribute('opacity',$('overlay').checked?'.76':'0');
  $('regions').setAttribute('opacity',$('overlay').checked?'.53':'1');
}
function draw(){
  const m=active,s=$('source'),g=$('drawing');
  sheet=[0,0,m.width,m.height];view=focusBox(m);s.replaceChildren();g.replaceChildren();$('schedule').replaceChildren();
  const image={x:0,y:0,width:m.width,height:m.height,href:raster};
  svg(s,'image',image);svg(g,'image',{...image,id:'underlay'});
  const group=svg(g,'g',{id:'regions'});
  m.rooms.forEach((r,i)=>{
    const shape=svg(group,'polygon',{points:pts(r),fill:color(i),class:'zone',id:'zone'+i});
    shape.addEventListener('click',()=>select(i,true));
    svg(shape,'title',{}).textContent=title(i);
    const src=svg(s,'polygon',{points:pts(r),fill:'transparent',cursor:'pointer'});
    src.addEventListener('click',()=>select(i,true));
    const b=el('button',$('schedule'));b.id='row'+i;b.onclick=()=>select(i);
    const tag=el('span',b,id(i),'code');tag.style.setProperty('--key',color(i));
    el('span',b,reviewed?names[i]:external?'Region '+id(i):hit(i)?names[hit(i).i]:'Check extent');
    el('span',b,fmt(area(r)));
  });
  svg(s,'polygon',{id:'highlight',fill:'#f9b84c',stroke:'#b06609','fill-opacity':.29,'stroke-width':2,'vector-effect':'non-scaling-stroke',class:'ink'});
  const ink=svg(g,'g',{class:'ink'});
  m.walls.forEach(w=>svg(ink,'polygon',{points:pts(w),fill:'#233f39'}));
  for(let o of [...m.openings,...(m.pixelClosures||[])])
    svg(ink,'polyline',{points:pts(o),stroke:o.kind==='window'?'#1689a1':'#a66216','stroke-dasharray':o.kind==='window'?'none':'4 3','stroke-width':1.6,'vector-effect':'non-scaling-stroke',fill:'none'});
  m.outlines.forEach(o=>svg(ink,'polygon',{points:pts(o),stroke:o.kind==='阳台'?'#b06d19':'#188461','stroke-dasharray':'6 4','stroke-width':1.65,'vector-effect':'non-scaling-stroke',fill:'none'}));
  const size=Math.max(view[2]/28,view[3]/44);
  const labels=[];
  m.rooms.forEach((r,i)=>{
    const p=G.labelPoint(r.points);
    if(!p||labels.some(t=>Math.hypot(t[0]-p[0],t[1]-p[1])<1.54*size))return;
    const [x,y]=p;labels.push(p);
    svg(ink,'rect',{x:x-.79*size,y:y-.62*size,width:1.58*size,height:1.24*size,fill:'white',opacity:.92,rx:size*.2});
    svg(ink,'text',{x,y:y+.31*size,fill:'#153e33','font-size':size*.87,'font-weight':600,'text-anchor':'middle','font-family':'monospace'}).textContent=id(i)
  });
  if(m.rooms.length)select(Math.min(selected,m.rooms.length-1),true);
  else $('detail').textContent='No closed region found. Check the wall bands or trace a boundary in the editor.';
  layers()
}
function facts(){
  const m=active,q=A.stats(m),sc=A.scaleCheck(m),n=m.rooms.length,meter=$('metrics');
  $('key').replaceChildren();$('evidence').replaceChildren();meter.replaceChildren();
  $('sourceNote').textContent=external?m.width+' × '+m.height+' px · Processed on this device':'E138  /  138 m² advertised gross area';
  $('mode').textContent=reviewed?'Reviewed drawing':'Local extraction';
  $('listTitle').textContent=reviewed?'Reviewed zones':external?'Detected regions':'Overlap check';
  $('unit').textContent=n+' '+(reviewed?'zones':'regions')+(q.known?' · m²':' · px');
  $('saveLabel').textContent='Export '+(reviewed?'reviewed':'candidate')+' DXF · '+(q.known?'mm':'unitless');
  $('dxf').disabled=!m.walls.length&&!n;
  $('reference').setAttribute('aria-pressed',String(reviewed));$('run').setAttribute('aria-pressed',String(!reviewed&&!external));
  $('run').textContent=external?'Run E138':reviewed?'▷ Run extraction':'↻ Run again';
  $('subtitle').textContent=external?'Your plan · Computed locally from pixels. No account or cloud model is involved.':'E138 · Compare the reviewed drawing with a fresh extraction from the same pixels.';
  function key(text,color,line=false){const k=el('span',$('key'),text,'key'+(line?' line':''));k.style.setProperty('--key',color)}
  function metric(label,value,desc){const b=el('div',meter);el('span',b,label);el('b',b,value);el('small',b,desc)}
  function note(label,desc){let b=el('article',$('evidence'));el('h3',b,label);el('p',b,desc)}
  if(reviewed){
    key('Wall','#233f39');key('Window','#1689a1');key('Suite axis','#188461',true);key('Balcony','#f0d6a8');
    metric('Main net area',fmt(q.usable)+' m²','Inside finished room boundaries');
    metric('Main outline',fmt(q.outlines[0].area)+' m²','External wall centrelines');
    metric('Suite estimate',fmt(q.shell)+' m²','Main outline + ½ balcony outline');
    metric('Suite / gross',fmt(q.yieldRate)+'%','Compared with the 138 m² label');
    note('01   ·   Human review','A reviewer traced the wall bands, openings and functional divisions in this drawing. Click a region to compare its extent with the original. Run extraction to test the same image without those corrections.');
    note('02   ·   Scale evidence','The printed horizontal spans are 7,800 and 9,500 mm. The vertical spans are 14,100 and 15,000 mm. Select Full sheet to check the original dimensions.');
    note('03   ·   Area convention','The main net figure excludes the balcony, bay windows and equipment platform. The separate suite estimate adds half the '+fmt(q.outlines[1].area)+' m² balcony outline to the main outline.');
  }else{
    key('Wall band','#233f39');key(external?'Region':'Matched','#b9e0d3');if(!external)key('Check','#f3dab9');key('Inferred','#a66216',true);
    metric('Wall bands',m.walls.length,'Straight segments only');
    metric('Closed regions',n,'Before functional review');
    metric('Scale references',sc.count,q.known?m.scaleX.toFixed(2)+' × '+m.scaleY.toFixed(2)+' mm/px':'No verified physical dimensions');
    if(!external)metric('Reference zones matched',links.length+' / '+ref.rooms.length,'One-to-one · IoU ≥ 0.70');
    else metric('Candidate footprint',q.total==null?'Unscaled':fmt(q.total)+' m²','May include common areas');
    note('01   ·   Pixel evidence','The browser extracts straight bands, tests connections and closes supported gaps. Dashed lines indicate possible continuity. Door and window types require review.');
    note('02   ·   Printed dimensions',q.known?'Proposed spans in mm. '+['x','y'].map(axis=>axis.toUpperCase()+' — '+m.calibration.filter(d=>d.axis===axis).map(d=>d.mm).join(', ')).join('. ')+'. Verify against the original before using CAD dimensions.':'There is too little consistent dimension evidence. The DXF uses image units. In the editor, pick both ends of a known span to establish a scale.');
    note('03   ·   Interpretation',external?'No use, suite outline or gross area is assumed. The suggested area may contain annexes or shared space. The editor lets you assign uses and split regions.':'We sample polygon intersection over union every 3 pixels. Matches are unique and use the reviewed names only after extraction. A single example cannot establish accuracy on unseen plans.');
  }
}
function display(m,url,isRef,own=false){
  active=m;raster=url;reviewed=isRef;external=own;links=isRef||own?[]:evaluate(ref.rooms,m.rooms);
  selected=isRef?5:own?0:m.rooms.reduce((b,r,i)=>C.area(r.points)>C.area(m.rooms[b].points)?i:b,0);
  $('full').checked=false;$('overlay').checked=false;
  message(isRef?'':own?'Local candidates only. Check the scale and boundaries before using these figures.':'Computed from pixels only. '+links.length+' of '+ref.rooms.length+' reviewed zones matched. Open-plan uses can merge into a single region. Click Reviewed to compare.');
  facts();draw()
}
function busy(value){
  $('upload').disabled=value;$('reference').disabled=value;$('run').disabled=value||!ready;
  $('run').textContent=value?'Extracting…':external?'Run E138':reviewed?'▷ Run extraction':'↻ Run again'
}
async function run(file){
  busy(true);message('Reading the drawing on this device…');
  let objectUrl;
  try{
    if(file&&(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>24000000))throw Error('Choose a PNG, JPEG or WebP up to 24 MB.');
    let image=new Image();image.src=file?(objectUrl=URL.createObjectURL(file)):original;await image.decode();
    const z=Math.min(1,2400/Math.max(image.naturalWidth,image.naturalHeight));
    const c=document.createElement('canvas');c.width=Math.round(image.naturalWidth*z);c.height=Math.round(image.naturalHeight*z);
    if(c.width<80||c.height<80)throw Error('The plan is too small. Choose a clearer image.');
    let ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);
    await new Promise(resolve=>setTimeout(resolve,35));
    const m=extract(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
    display(m,file?c.toDataURL('image/png'):original,false,!!file)
  }catch(e){message('Extraction failed. '+e.message,true)}
  finally{if(objectUrl)URL.revokeObjectURL(objectUrl);busy(false)}
}
$('run').onclick=()=>run(null);
$('reference').onclick=()=>display(ref,original,true);
$('upload').onclick=()=>$('file').click();
$('file').onchange=()=>{const f=$('file').files[0];$('file').value='';if(f)return run(f)};
$('overlay').onchange=$('full').onchange=layers;
$('dxf').onclick=()=>{
  const m=active,unitless=!(m.scaleX&&m.scaleY);
  const rooms=m.rooms.map((r,i)=>({...r,name:title(i)}));
  const data=C.dxf({...m,rooms,axes:A.axisEdges(m),virtual:m.pixelClosures||[]},{unitless});
  const link=document.createElement('a');link.download='ArchPilot-'+(external?'local':'E138')+(reviewed?'-reviewed':'-candidate')+(unitless?'-unitless':'-mm')+'.dxf';
  link.href=URL.createObjectURL(new Blob([data],{type:'application/dxf'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),15000)
};
display(ref,original,true);ready=true;busy(false)
})(typeof window==='undefined'?globalThis:window);
