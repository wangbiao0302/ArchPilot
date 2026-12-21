import { PROMPT, HYBRID_PROMPT } from './prompt.mjs';
import { ADMIN_HTML } from './admin.mjs';
const REVISION='0.5.0-alpha', MODEL='qwen3-vl-plus', MAX_BODY=2_850_000, MAX_IMAGE=2_000_000, MAX_SIDE=2000, MODEL_TIMEOUT_MS=300000, MAX_STREAM_BYTES=2_000_000;
const SECRET_RE=/^[A-Za-z0-9_-]{24,128}$/;
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
async function sha(s){return hex(await crypto.subtle.digest('SHA-256',typeof s==='string'?enc.encode(s):s))}
function randomCode(){return 'AP-'+hex(crypto.getRandomValues(new Uint8Array(24)))}
function checkSecret(s){return typeof s==='string'&&SECRET_RE.test(s)}
function bound(v,def,max){let n=Number(v);return Number.isInteger(n)&&n>=1&&n<=max?n:def}
function json(obj,status=200,headers={}){return new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers}})}
function fail(status,message){throw Object.assign(new Error(message),{status})}
async function body(req,max=MAX_BODY){
  const length=Number(req.headers.get('Content-Length'));
  if(length>max)fail(413,'Request too large');
  if(!req.body)fail(400,'Missing body');
  const reader=req.body.getReader();let chunks=[],n=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();fail(413,'Request too large')}chunks.push(value)}}
  finally{reader.releaseLock()}
  const all=new Uint8Array(n);let at=0;for(const c of chunks){all.set(c,at);at+=c.length}
  try{return JSON.parse(new TextDecoder().decode(all))}catch{fail(400,'Invalid JSON')}
}
export function jpegSize(bytes){
  if(bytes.length<4||bytes[0]!==255||bytes[1]!==216)return null;
  let i=2;while(i<bytes.length-3){
    if(bytes[i++]!==255)return null;
    while(bytes[i]===255)i++;
    const m=bytes[i++];if(m===217||m===218)return null;
    if(m===1||(m>=208&&m<=215))continue;
    const len=bytes[i]*256+bytes[i+1];if(len<2||i+len>bytes.length)return null;
    if([192,193,194].includes(m)&&len>=8)return {height:bytes[i+3]*256+bytes[i+4],width:bytes[i+5]*256+bytes[i+6]};
    i+=len
  }return null
}
function imageBytes(img){
  if(typeof img!=='string'||img.length>MAX_BODY||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(img))fail(400,'Only JPEG data URLs accepted');
  let bytes;try{bytes=Uint8Array.from(atob(img.slice(23)),c=>c.charCodeAt(0))}catch{fail(400,'Invalid image encoding')}
  if(bytes.length>MAX_IMAGE)fail(413,'Image exceeds 2 MB');
  const d=jpegSize(bytes);if(!d||!d.width||!d.height||Math.max(d.width,d.height)>MAX_SIDE)fail(400,'Invalid JPEG size; max 2000 pixels per side');
  return bytes
}
function endpoint(env){
  const raw=env.QWEN_BASE_URL||'https://dashscope.aliyuncs.com/compatible-mode/v1';
  let u;try{u=new URL(raw)}catch{fail(503,'Invalid provider configuration')}
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash||u.pathname.replace(/\/$/,'')!=='/compatible-mode/v1'||!(u.hostname==='dashscope.aliyuncs.com'||/^[a-z0-9-]+\.cn-beijing\.maas\.aliyuncs\.com$/.test(u.hostname)))fail(503,'Invalid Beijing provider endpoint');
  return u.origin+'/compatible-mode/v1/chat/completions'
}
function config(env){
  return env.AI_ENABLED==='true'&&typeof env.DASHSCOPE_API_KEY==='string'&&env.DASHSCOPE_API_KEY.length>12&&!!env.DB
}
function bearer(req){return (req.headers.get('Authorization')||'').replace(/^Bearer /,'')}
async function checkAdmin(req,env){
  let a=bearer(req);if(!checkSecret(env.ADMIN_TOKEN)||!checkSecret(a))fail(401,'Admin authorization required');
  // Compare fixed-length hashes rather than revealing raw token.
  const x=await sha(a),y=await sha(env.ADMIN_TOKEN);let diff=0;for(let i=0;i<x.length;i++)diff|=x.charCodeAt(i)^y.charCodeAt(i);if(diff)fail(401,'Admin authorization required')
}
async function findInvite(req,env){
  const code=bearer(req);if(!checkSecret(code))fail(401,'Invitation code required');
  const i=await env.DB.prepare('SELECT id, max_calls, expires_at, revoked, (SELECT COUNT(*) FROM attempts WHERE invite_id=invites.id) AS used FROM invites WHERE code_hash=?').bind(await sha(code)).first();
  if(!i||i.revoked||i.expires_at<=Date.now())fail(403,'Invalid, expired or revoked invitation');return i
}
// Atomic single statement: checks all remaining limits and reserves a slot before the upstream fetch.
// Failed and uncertain upstream calls count conservatively; no automatic retries.
export const RESERVE_SQL=`INSERT INTO attempts(id,invite_id,image_hash,created_at) SELECT ?,id,?,? FROM invites
WHERE id=? AND revoked=0 AND expires_at>? 
AND (SELECT COUNT(*) FROM attempts WHERE invite_id=invites.id)<max_calls
AND (SELECT COUNT(*) FROM attempts WHERE created_at>=?)<?
AND (SELECT COUNT(*) FROM attempts)<?
AND NOT EXISTS(SELECT 1 FROM attempts WHERE invite_id=invites.id AND created_at>?)
AND NOT EXISTS(SELECT 1 FROM attempts WHERE invite_id=invites.id AND image_hash=? AND created_at>?)`;
async function reserve(env,i,hash,now){
  const id=crypto.randomUUID(),day=Math.floor(now/86400000)*86400000;
  const daily=bound(env.DAILY_CAP,30,100),total=bound(env.TOTAL_CAP,50,500);
  // The single conditional INSERT is the atomic quota gate. Verify the immutable
  // unique ID in a subsequent session read, not batch/write-count metadata.
  // Missing/ambiguous proof fails closed, without calling the model.
  let proof;
  try {
    const db=typeof env.DB.withSession==='function'?env.DB.withSession('first-primary'):env.DB;
    await db.prepare(RESERVE_SQL).bind(id,hash,now,i.id,now,day,daily,total,now-10000,hash,now-60000).run();
    proof=await db.prepare('SELECT id FROM attempts WHERE id=? AND invite_id=?').bind(id,i.id).first();
  } catch(e) {
    fail(503,'D1_PRECHECK：数据库预扣或确认失败；本次未调用模型');
  }
  if(proof?.id===id)return id;
  // These diagnostic reads do not grant access; the atomic reservation above is the only gate.
  const q=await env.DB.prepare(`SELECT revoked,expires_at,max_calls,
    (SELECT COUNT(*) FROM attempts WHERE invite_id=invites.id) AS used,
    (SELECT COUNT(*) FROM attempts WHERE created_at>=?) AS daily_used,
    (SELECT COUNT(*) FROM attempts) AS total_used,
    (SELECT MAX(created_at) FROM attempts WHERE invite_id=invites.id) AS last_call,
    (SELECT MAX(created_at) FROM attempts WHERE invite_id=invites.id AND image_hash=?) AS last_image
    FROM invites WHERE id=?`).bind(day,hash,i.id).first();
  if(!q||q.revoked||q.expires_at<=now)fail(403,'邀请码已撤销或过期');
  if(q.used>=q.max_calls)fail(429,'邀请码使用次数已用完');
  if(q.total_used>=total)fail(429,'全站累计调用上限已达到');
  if(q.daily_used>=daily)fail(429,'全站每日调用上限已达到');
  if(q.last_image!=null&&q.last_image>now-60000)fail(429,'同一图片请求过于频繁，请等待至少60秒再试');
  if(q.last_call!=null&&q.last_call>now-10000)fail(429,'请求过于频繁，请等待至少10秒再试');
  fail(503,'数据库未确认预扣，请联系管理员；本次未调用模型')
}
function decodeOutput(raw){
  if(typeof raw!=='string'||raw.length>150000)fail(502,'Unexpected model output');
  let out;try{out=JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''))}catch{fail(502,'Model did not return valid JSON')};
  if(!out||!['dimensions','walls','rooms','openings','outlines'].every(k=>Array.isArray(out[k])))fail(502,'Incomplete model response');
  return out
}
async function analyze(req,env){
  if(!config(env))fail(503,'Live AI is disabled; configure server secrets first');
  const url=endpoint(env);let i,b;
  try{i=await findInvite(req,env);b=await body(req)}catch(e){if(e.status)throw e;fail(503,'REQUEST_PRECHECK：邀请码或上传读取异常；本次未调用模型')}
  if(i.used>=i.max_calls)fail(429,'Invitation quota exhausted');
  const bytes=imageBytes(b?.image);let hash,id;
  try{hash=await sha(bytes);id=await reserve(env,i,hash,Date.now())}catch(e){if(e.status)throw e;fail(503,'D1_RESERVE：预扣检查异常；本次未调用模型')}
  const abort=new AbortController();
  const run=async(report)=>modelRequest(env,url,b,i,id,abort,report);
  // Old clients still get a single JSON response. Updated clients receive
  // safe progress heartbeats, never partial geometry or provider secrets.
  if(b.progress!==true)return json(await run(()=>{}));
  let closed=false,heartbeat,phase='waiting',started=Date.now();
  const stream=new ReadableStream({
    start(controller){
      const send=(event)=>{if(!closed)try{controller.enqueue(enc.encode(JSON.stringify(event)+'\n'))}catch{closed=true;abort.abort()}};
      const status=()=>send({type:'progress',phase,elapsed:Math.floor((Date.now()-started)/1000)});
      status();heartbeat=setInterval(status,10000);
      (async()=>{
        try{const result=await run(p=>{phase=p;status()});send({type:'result',...result})}
        catch(e){send({type:'error',error:e.status?e.message:'Server error',status:e.status||500})}
        finally{clearInterval(heartbeat);if(!closed){closed=true;controller.close()}}
      })();
    },
    cancel(){closed=true;clearInterval(heartbeat);abort.abort()}
  });
  return new Response(stream,{headers:{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store, no-transform'}});
}
// Parse OpenAI-compatible SSE incrementally. Handle chunk fragmentation and
// usage-only events, enforce a strict bound and reject truncated geometry.
export async function readModelStream(res,onUsage=()=>{},onContent=()=>{}){
  if(!res.body)fail(502,'MODEL_PARSE：百炼返回空响应');
  const reader=res.body.getReader(),decoder=new TextDecoder();
  let buffer='',data=[],raw='',finish=null,done=false,size=0,usage={},announced=false;
  const flush=()=>{
    if(!data.length)return;
    const line=data.join('\n');data=[];
    if(line==='[DONE]'){done=true;return}
    let event;try{event=JSON.parse(line)}catch{fail(502,'MODEL_PARSE：百炼流式响应格式异常')}
    if(event.error)fail(502,'MODEL_HTTP：百炼返回流式错误');
    if(event.usage){usage=event.usage;onUsage(usage)}
    const c=event.choices?.[0],delta=c?.delta?.content;
    if(c?.finish_reason)finish=c.finish_reason;
    if(typeof delta==='string'&&delta.length){raw+=delta;if(raw.length>150000)fail(502,'MODEL_PARSE：模型响应过长');if(!announced){announced=true;onContent()}}
  };
  const consume=line=>{line=line.replace(/\r$/,'');if(!line)flush();else if(line.startsWith('data:'))data.push(line.slice(5).replace(/^ /,''))};
  try{
    while(!done){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>MAX_STREAM_BYTES)fail(502,'MODEL_PARSE：流式响应超过限制');
      buffer+=decoder.decode(r.value,{stream:true});
      let at;while((at=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,at);buffer=buffer.slice(at+1);consume(line);if(done)break}
    }
    if(!done){buffer+=decoder.decode();if(buffer)consume(buffer);flush()}
  }finally{try{await reader.cancel()}catch{}reader.releaseLock()}
  if(finish==='length')fail(502,'Model output exceeded token limit; try a cropped drawing');
  if(finish!=='stop')fail(502,'MODEL_PARSE：百炼输出未完整结束，请重新验证额度');
  return {raw,usage};
}
async function modelRequest(env,url,b,i,id,abort,report){
  let usage={},state='failed',stage='MODEL_CONNECT';
  const timer=setTimeout(()=>abort.abort(),MODEL_TIMEOUT_MS);
  try{
    const res=await fetch(url,{method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+env.DASHSCOPE_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model:MODEL,messages:[{role:'user',content:[{type:'image_url',image_url:{url:b.image}},{type:'text',text:b.profile==='hybrid-v1'?HYBRID_PROMPT:PROMPT}]}],max_tokens:b.profile==='hybrid-v1'?4096:8192,temperature:0.1,stream:true,stream_options:{include_usage:true},enable_thinking:false}),signal:abort.signal});
    stage='MODEL_HTTP';
    if(!res.ok){
      let code='';try{const e=await res.json(),c=e?.error?.code||e?.code;if(typeof c==='string'&&/^[A-Za-z0-9_.-]{1,80}$/.test(c))code=' / '+c}catch{}
      if(abort.signal.aborted)throw Error('aborted');
      fail(502,'百炼服务拒绝请求 (HTTP '+res.status+code+')；请核对模型额度、密钥及接入地址')
    }
    stage='MODEL_STREAM';report('connected');let raw;
    if((res.headers.get('Content-Type')||'').includes('text/event-stream')){
      const r=await readModelStream(res,u=>{usage=u},()=>report('generating'));raw=r.raw;
    }else{
      const r=await res.json();usage=r.usage||{};
      if(r.choices?.[0]?.finish_reason==='length')fail(502,'Model output exceeded token limit; try a cropped drawing');
      raw=r.choices?.[0]?.message?.content;
    }
    stage='MODEL_PARSE';const result=decodeOutput(raw);state='ok';
    return {result,model:MODEL,requestId:id,remaining:Math.max(0,i.max_calls-i.used-1),usage:{input:usage.prompt_tokens??null,output:usage.completion_tokens??null}}
  }catch(e){
    if(e.status)throw e;
    if(abort.signal.aborted)fail(504,'MODEL_TIMEOUT ('+stage+')：5分钟内未完成或连接已取消；本次请求可能已经消耗额度');
    if(stage==='MODEL_CONNECT')fail(502,'MODEL_CONNECT：Cloudflare 无法与百炼 API 建立连接；检查北京接入地址及网络');
    if(stage==='MODEL_STREAM'||stage==='MODEL_PARSE')fail(502,'MODEL_PARSE：百炼响应解析或传输失败；请联系管理员');
    fail(502,'MODEL_HTTP：百炼 HTTP 请求异常；请联系管理员')
  }finally{
    clearTimeout(timer);
    try{await env.DB.prepare('UPDATE attempts SET status=?,input_tokens=?,output_tokens=? WHERE id=?').bind(state,usage.prompt_tokens??null,usage.completion_tokens??null,id).run()}catch{/* reservation remains charged */}
  }
}

async function admin(req,env,path){
  await checkAdmin(req,env);
  if(path==='/admin/diagnose'&&req.method==='GET'){
    const diag={revision:REVISION,enabled:config(env),provider:null,database:false,session:typeof env.DB?.withSession==='function',recent:[]};
    try{diag.provider=new URL(endpoint(env)).hostname}catch{diag.provider='invalid'}
    try{const db=typeof env.DB.withSession==='function'?env.DB.withSession('first-primary'):env.DB;
      const row=await db.prepare('SELECT COUNT(*) AS calls FROM attempts').first();diag.database=Number.isInteger(row?.calls);
      const q=await db.prepare('SELECT created_at,status,input_tokens,output_tokens FROM attempts ORDER BY created_at DESC LIMIT 5').all();diag.recent=q.results||[]
    }catch{}
    return json(diag)
  }
  if(path==='/admin/invites'&&req.method==='GET'){
    const rows=await env.DB.prepare('SELECT id,label,max_calls,expires_at,revoked,(SELECT COUNT(*) FROM attempts WHERE invite_id=invites.id) AS used FROM invites ORDER BY expires_at DESC LIMIT 100').all();
    const stats=await env.DB.prepare(`SELECT COUNT(*) AS calls,COALESCE(SUM(input_tokens),0) AS input_tokens,COALESCE(SUM(output_tokens),0) AS output_tokens, COALESCE(SUM(status='reserved'),0) AS reserved, COALESCE(SUM(status='failed'),0) AS failed, COALESCE(SUM(status='ok'),0) AS ok FROM attempts`).first();
    return json({invites:rows.results,stats,enabled:config(env),dailyCap:bound(env.DAILY_CAP,30,100),totalCap:bound(env.TOTAL_CAP,50,500)})
  }
  if(req.method!=='POST')fail(405,'Method not allowed');
  const b=await body(req,4096);
  if(path==='/admin/invites'){
    const code=randomCode(),id=crypto.randomUUID(),label=String(b?.label||'Guest').slice(0,80),max=bound(b?.maxCalls,10,50),days=bound(b?.days,30,90),expiry=Date.now()+days*86400000;
    await env.DB.prepare('INSERT INTO invites(id,code_hash,label,max_calls,expires_at) VALUES (?,?,?,?,?)').bind(id,await sha(code),label,max,expiry).run();
    return json({id,code,label,maxCalls:max,expiresAt:expiry},201)
  }
  if(path==='/admin/revoke'){
    await env.DB.prepare('UPDATE invites SET revoked=1 WHERE id=?').bind(String(b?.id||'').slice(0,60)).run();return json({ok:true})
  }
  fail(404,'Not found')
}
export default {async fetch(req,env){
  const url=new URL(req.url),path=url.pathname,origin=req.headers.get('Origin'),allowed=env.ALLOWED_ORIGIN||'https://wangbiao0302.github.io';
  const cors=origin===allowed?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Vary':'Origin'}:{};
  try{
    if(origin&&origin!==allowed&&origin!==url.origin)fail(403,'Origin not allowed');
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
    let res;
    if(path==='/admin'&&req.method==='GET')res=new Response(ADMIN_HTML,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
    else if(path.startsWith('/admin/'))res=await admin(req,env,path);
    else if(path==='/health'&&req.method==='GET')res=json({enabled:config(env),model:MODEL,revision:REVISION});
    else if(path==='/access'&&req.method==='GET'){if(!config(env))fail(503,'Live AI disabled');let i=await findInvite(req,env);res=json({remaining:Math.max(0,i.max_calls-i.used),expiresAt:i.expires_at})}
    else if(path==='/analyze'&&req.method==='POST')res=await analyze(req,env);
    else fail(404,'Not found');
    const h=new Headers(res.headers);for(const [k,v] of Object.entries(cors))h.set(k,v);return new Response(res.body,{status:res.status,headers:h});
  }catch(e){return json({error:e.status?e.message:'Server error'},e.status||500,cors)}
}};
