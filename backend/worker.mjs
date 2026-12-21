import { PROMPT } from './prompt.mjs';
import { ADMIN_HTML } from './admin.mjs';
const MODEL='qwen3-vl-plus', MAX_BODY=2_850_000, MAX_IMAGE=2_000_000, MAX_SIDE=2000;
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
  const result=await env.DB.prepare(RESERVE_SQL).bind(id,hash,now,i.id,now,day,bound(env.DAILY_CAP,30,100),bound(env.TOTAL_CAP,50,500),now-10000,hash,now-60000).run();
  if(result.meta.changes!==1)fail(429,'Invitation/global limit reached or request repeated too quickly');
  return id
}
function decodeOutput(raw){
  if(typeof raw!=='string'||raw.length>150000)fail(502,'Unexpected model output');
  let out;try{out=JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''))}catch{fail(502,'Model did not return valid JSON')};
  if(!out||!['dimensions','walls','rooms','openings','outlines'].every(k=>Array.isArray(out[k])))fail(502,'Incomplete model response');
  return out
}
async function analyze(req,env){
  if(!config(env))fail(503,'Live AI is disabled; configure server secrets first');
  const url=endpoint(env),i=await findInvite(req,env),b=await body(req);
  if(i.used>=i.max_calls)fail(429,'Invitation quota exhausted');
  const bytes=imageBytes(b?.image),hash=await sha(bytes),id=await reserve(env,i,hash,Date.now());
  let usage={},state='failed';
  try{
    const res=await fetch(url,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+env.DASHSCOPE_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model:MODEL,messages:[{role:'user',content:[{type:'image_url',image_url:{url:b.image}},{type:'text',text:PROMPT}]}],max_tokens:8192,temperature:0.1,stream:false,enable_thinking:false}),signal:AbortSignal.timeout(90000)});
    if(!res.ok)fail(502,'Model service rejected request (HTTP '+res.status+'); check provider quota and configuration');
    const r=await res.json();usage=r.usage||{};
    if(r.choices?.[0]?.finish_reason==='length')fail(502,'Model output exceeded token limit; try a cropped drawing');
    const result=decodeOutput(r.choices?.[0]?.message?.content);state='ok';
    return json({result,model:MODEL,requestId:id,remaining:Math.max(0,i.max_calls-i.used-1),usage:{input:usage.prompt_tokens??null,output:usage.completion_tokens??null}})
  }finally{
    try{await env.DB.prepare('UPDATE attempts SET status=?,input_tokens=?,output_tokens=? WHERE id=?').bind(state,usage.prompt_tokens??null,usage.completion_tokens??null,id).run()}catch{/* reservation remains charged */}
  }
}
async function admin(req,env,path){
  await checkAdmin(req,env);
  if(path==='/admin/invites'&&req.method==='GET'){
    const rows=await env.DB.prepare('SELECT id,label,max_calls,expires_at,revoked,(SELECT COUNT(*) FROM attempts WHERE invite_id=invites.id) AS used FROM invites ORDER BY expires_at DESC LIMIT 100').all();
    const stats=await env.DB.prepare('SELECT COUNT(*) AS calls,COALESCE(SUM(input_tokens),0) AS input_tokens,COALESCE(SUM(output_tokens),0) AS output_tokens FROM attempts').first();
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
    else if(path==='/health'&&req.method==='GET')res=json({enabled:config(env),model:MODEL});
    else if(path==='/access'&&req.method==='GET'){if(!config(env))fail(503,'Live AI disabled');let i=await findInvite(req,env);res=json({remaining:Math.max(0,i.max_calls-i.used),expiresAt:i.expires_at})}
    else if(path==='/analyze'&&req.method==='POST')res=await analyze(req,env);
    else fail(404,'Not found');
    const h=new Headers(res.headers);for(const [k,v] of Object.entries(cors))h.set(k,v);return new Response(res.body,{status:res.status,headers:h});
  }catch(e){return json({error:e.status?e.message:'Server error'},e.status||500,cors)}
}};
