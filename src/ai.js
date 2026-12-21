(function(root){'use strict';
const C=typeof module!=='undefined'?require('./core.js'):root.Recon;
const A=typeof module!=='undefined'?require('./architecture.js'):root.Arch;
const arr=(v,n)=>Array.isArray(v)?v.slice(0,n):[];
const isnum=v=>typeof v==='number'&&Number.isFinite(v);
function normalize(raw,base,frame=[0,0,base.width,base.height],options={}){
  if(!raw||!['dimensions','walls','rooms','openings','outlines'].every(k=>Array.isArray(raw[k])))throw Error('模型缺少必要的结构化字段');
  let m={...C.clone(base),version:'0.4',source:'Qwen3-VL-Plus AI 候选 · 未人工核验',calibration:[],walls:[],rooms:[],openings:[],outlines:[],scaleX:null,scaleY:null,scaleLocked:false,aiReview:true};
  delete m.geometryQuality;delete m.hybridQuality;delete m.pixelClosures;let notes=[],dropped=0; const [fx,fy,tx,ty]=frame;
  const pt=p=>Array.isArray(p)&&p.length===2&&p.every(v=>isnum(v)&&v>=0&&v<=1000)?[fx+p[0]*(tx-fx)/1000,fy+p[1]*(ty-fy)/1000]:null;
  function boxPoints(b){if(!Array.isArray(b)||b.length!==4||!b.every(isnum)||b[0]>=b[2]||b[1]>=b[3])return null;return points([[b[0],b[1]],[b[2],b[1]],[b[2],b[3]],[b[0],b[3]]],4,4)}
  function points(v,min,max){if(!Array.isArray(v)||v.length<min||v.length>max)return null;let p=v.map(pt);if(p.some(x=>!x))return null;if(p.length>min&&p[0][0]===p.at(-1)[0]&&p[0][1]===p.at(-1)[1])p.pop();return p.length>=min?p:null}
  const name=(v,f)=>typeof v==='string'&&v.trim()?v.trim().slice(0,60):f;
  for(const d of arr(raw.dimensions,12)){
    let p=points(d?.p,2,2),mm=typeof d?.mm==='string'&&/^\d+(?:\.\d+)?$/.test(d.mm)?Number(d.mm):d?.mm,axis=d?.axis;
    if(!p||!['x','y'].includes(axis)||!isnum(mm)||mm<50||mm>100000){dropped++;continue}
    let dx=Math.abs(p[0][0]-p[1][0]),dy=Math.abs(p[0][1]-p[1][1]),along=axis==='x'?dx:dy,off=axis==='x'?dy:dx;
    if(along<8||off>Math.max(3,along*.035)){dropped++;continue}
    m.calibration.push({axis,mm,points:p})
  }
  // Preserve an existing validated human calibration. Otherwise require independent x/y readings.
  const prior=A.scaleCheck(base);
  if((base.scaleLocked||base.calibration?.length)&&!prior.warning){m.scaleX=base.scaleX;m.scaleY=base.scaleY;m.calibration=C.clone(base.calibration);m.scaleLocked=!!base.scaleLocked;notes.push('保留既有有效比例。')}
  else {
    const q=A.scaleCheck(m);
    if(q.x&&q.y){m.scaleX=q.x;m.scaleY=q.y;const check=A.scaleCheck(m);if(check.warning){m.scaleX=m.scaleY=null;notes.push('AI 尺寸不一致，比例留空；请核对参考线。')}else notes.push('根据横纵标注估算比例，尚未人工锁定。')}
    else notes.push('缺少独立横纵尺寸，比例留空；请手动两点标定。')
  }
  for(const w of arr(raw.walls,140)){
    let b=w?.box;if(!Array.isArray(b)||b.length!==4){dropped++;continue}let a=pt(b.slice(0,2)),z=pt(b.slice(2));if(!a||!z||z[0]<=a[0]||z[1]<=a[1]){dropped++;continue}
    let p=[a,[z[0],a[1]],z,[a[0],z[1]]],dx=z[0]-a[0],dy=z[1]-a[1];
    if(!C.valid(p)||Math.max(dx,dy)<5||Math.max(dx,dy)/Math.min(dx,dy)<1.8){dropped++;continue}
    let o={id:'AIW'+(m.walls.length+1),points:p,method:'AI 墙带候选 · 待复核',axisSide:['low','high'].includes(w.axisSide)?w.axisSide:'center'};
    if(m.walls.some(x=>JSON.stringify(x.points)===JSON.stringify(p))){dropped++;continue}m.walls.push(o)
  }
  for(const r of arr(raw.rooms,50)){
    let p=points(r?.p,3,40)||boxPoints(r?.box);if(!p||!C.valid(p)||m.rooms.some(x=>C.overlap(x.points,p))){dropped++;continue}
    let kind=Object.hasOwn(C.TYPES,r.kind)?r.kind:'未分类';let o={id:'AIR'+(m.rooms.length+1),name:name(r.name,kind),kind,points:p,method:'AI 净空间估算 · 待复核'};
    o.factor=A.factor(o);o.include=o.factor>0;m.rooms.push(o)
  }
  for(const o of arr(raw.openings,80)){
    let p=points(o?.p,2,2);if(!p||!['door','window'].includes(o.kind)||Math.hypot(p[0][0]-p[1][0],p[0][1]-p[1][1])<2){dropped++;continue}m.openings.push({id:'AIO'+(m.openings.length+1),kind:o.kind,points:p,note:'AI 开口 · 待复核'})
  }
  for(const o of arr(raw.outlines,12)){
    let p=points(o?.p,3,40);if(!p||!C.valid(p)||!['主体','阳台','排除'].includes(o.kind)){dropped++;continue}m.outlines.push({id:'AIF'+(m.outlines.length+1),name:o.kind+'轴线候选',kind:o.kind,points:p,method:'AI 轴线轮廓估算 · 待复核',provisional:true})
  }
  if(!options.allowEmpty&&!m.rooms.length&&!m.walls.length)throw Error('无有效候选，未替换原图');
  const gross=typeof raw.grossArea==='string'&&/^\d+(?:\.\d+)?$/.test(raw.grossArea)?Number(raw.grossArea):raw.grossArea;
  m.grossArea=base.grossArea??(isnum(gross)&&gross>0&&gross<10000?gross:null);
  if(dropped)notes.push('已过滤 '+dropped+' 个无效/重复/重叠候选（可能漏检短墙或柱）。');
  const unusual=m.walls.filter(w=>m.scaleX>0&&m.scaleY>0&&!A.midAxis(w,m).nominal).length;
  if(unusual)notes.push(unusual+' 个墙带不符合100/200mm常用厚度，请检查，未强制改厚。');
  let q=A.stats(m);if(q.outlineIssues.length)notes.push('套内轮廓：'+q.outlineIssues.join('；'));if(q.yieldRate>100)notes.push('估算得房率超过100%，须核查。');
  if(!m.outlines.some(x=>x.kind==='主体'))notes.push('缺少主体轴线轮廓，不能估算套内面积。');
  if(!m.rooms.length)notes.push('未识别净空间。');
  // Do not display model-transcribed marketing text or unrelated personal information.
  if(options.allowEmpty)notes=notes.filter(x=>!x.startsWith('未识别净空间')&&!x.startsWith('缺少主体轴线轮廓'));
  m.aiNotes=notes;return m
}
function endpoint(v){let u;try{u=new URL(v)}catch{throw Error('请输入有效的后端 HTTPS 地址')};if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/'||!u.hostname.endsWith('.workers.dev'))throw Error('仅允许 Cloudflare Workers 的 HTTPS 根地址');return u.origin}
async function request(url,path,code,data,onProgress){
  const isAnalysis=path==='/analyze'&&!!data;
  let r=await fetch(endpoint(url)+path,{method:data?'POST':'GET',headers:{Authorization:'Bearer '+code,'Content-Type':'application/json'},body:data?JSON.stringify(isAnalysis?{...data,progress:true}:data):undefined,cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(isAnalysis?330000:15000)});
  if(r.ok&&(r.headers.get('Content-Type')||'').includes('application/x-ndjson')){
    const reader=r.body.getReader(),decoder=new TextDecoder();let buffer='',size=0,result=null;
    try{
      while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>400000)throw Error('后端返回内容过长');
        buffer+=decoder.decode(value,{stream:true});let at;
        while((at=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,at);buffer=buffer.slice(at+1);if(!line.trim())continue;
          const event=JSON.parse(line);if(event.type==='progress')onProgress?.(event);
          else if(event.type==='error')throw Error(event.error||'识别失败');
          else if(event.type==='result')result=event;
        }
      }
      buffer+=decoder.decode();if(buffer.trim()||!result)throw Error('识别连接意外结束，请核对额度');
      return result;
    }finally{try{await reader.cancel()}catch{}reader.releaseLock()}
  }
  let j;try{j=await r.json()}catch{throw Error('后端返回异常 (HTTP '+r.status+')')};if(!r.ok)throw Error(j.error||'HTTP '+r.status);return j
}
const api={normalize,request,endpoint};if(typeof module!=='undefined')module.exports=api;else root.ArchAI=api
})(typeof window!=='undefined'?window:globalThis);
