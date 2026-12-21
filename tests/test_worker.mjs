import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker,{jpegSize} from '../backend/worker.mjs';
const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../backend/schema.sql',import.meta.url),'utf8'));
// Batch executes in one transaction, simulating D1. Deliberately report changes=0 on
// every write to verify that reservation admission uses the actual written row.
const DB={withSession(policy){assert.equal(policy,'first-primary');return this},prepare(sql){return {bind(...args){return wrap(sql,args)},...wrap(sql,[])}},async batch(stmts){
  sqlite.exec('BEGIN');try{const rows=[];for(const s of stmts)rows.push(s.execute());sqlite.exec('COMMIT');return rows}catch(e){sqlite.exec('ROLLBACK');throw e}
}};
function wrap(sql,args){return {execute(){if(/^SELECT/i.test(sql))return {success:true,results:sqlite.prepare(sql).all(...args),meta:{changes:0}};sqlite.prepare(sql).run(...args);return {success:true,results:[],meta:{changes:0}}},async run(){return this.execute()},async first(){return sqlite.prepare(sql).get(...args)},async all(){return {results:sqlite.prepare(sql).all(...args)}}}}
const env={DB,ADMIN_TOKEN:'administrator-test-token-not-real',AI_ENABLED:'false',DASHSCOPE_API_KEY:'dummy-api-key-not-real',TOTAL_CAP:'3',DAILY_CAP:'30'};
const base='https://archpilot.example.workers.dev';
const call=(path,code,data,origin)=>worker.fetch(new Request(base+path,{method:data?'POST':'GET',headers:{...(code?{Authorization:'Bearer '+code}:{}),...(origin?{Origin:origin}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
const create=async(maxCalls=10)=>{let r=await call('/admin/invites',env.ADMIN_TOKEN,{maxCalls,days:30});assert.equal(r.status,201);return r.json()};
let upstream=0;globalThis.fetch=async()=>{upstream++;return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({dimensions:[],walls:[],rooms:[],openings:[],outlines:[]})}}],usage:{prompt_tokens:10,completion_tokens:2}}))};
assert.equal((await call('/analyze',null,{image:''})).status,503);
assert.equal((await call('/admin/invites','wrong')).status,401);
assert.equal((await call('/health',null,null,'https://evil.example')).status,403);
const a=await create(1),b=await create(),c=await create(),d=await create();
assert(!JSON.stringify(sqlite.prepare('SELECT * FROM invites').all()).includes(a.code));
env.AI_ENABLED='true';
assert.equal((await call('/access',null)).status,401);
assert.equal((await call('/analyze','AP-0000000000000000000000000000000000000000',{image:''})).status,403);
assert.equal((await call('/analyze',a.code,{image:'not a jpeg'})).status,400);
assert.equal(upstream,0);
const bytes=Uint8Array.from([255,216,255,192,0,11,8,0,100,0,100,1,1,17,0,255,217]);assert.deepEqual(jpegSize(bytes),{width:100,height:100});
const img='data:image/jpeg;base64,'+Buffer.from(bytes).toString('base64');
const requestData={image:img};let r=await call('/analyze',a.code,requestData);assert.equal(r.status,200,await r.clone().text());assert.equal((await r.json()).remaining,0);
assert.equal((await call('/analyze',a.code,requestData)).status,429);
let concurrent=await Promise.all([call('/analyze',b.code,requestData),call('/analyze',b.code,requestData)]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,429]);assert.match((await concurrent.find(r=>r.status===429).json()).error,/同一图片/);
await call('/admin/revoke',env.ADMIN_TOKEN,{id:c.id});assert.equal((await call('/analyze',c.code,requestData)).status,403);
r=await call('/analyze',d.code,requestData);assert.equal(r.status,200);
let e=await create();let capped=await call('/analyze',e.code,requestData);assert.equal(capped.status,429);assert.match((await capped.json()).error,/累计/);assert.equal(upstream,3);
let f=await create();sqlite.prepare('UPDATE invites SET expires_at=0 WHERE id=?').run(f.id);assert.equal((await call('/access',f.code)).status,403);
let list=await (await call('/admin/invites', env.ADMIN_TOKEN)).json();assert.equal(list.stats.calls,3);assert.equal(list.stats.ok,3);assert.equal(list.stats.reserved,0);assert.equal(list.stats.input_tokens,30);assert(!JSON.stringify(list).includes(a.code));
console.log('Worker: disabled mode, missing/invalid/revoked/expired invitation, admin protection, CORS, JPEG validation, concurrent reservation, no repeat calls, lifetime limit, usage audit passed');
env.TOTAL_CAP='10';env.DAILY_CAP='3';
let g=await create();assert.equal((await call('/analyze',g.code,requestData)).status,429);assert.equal(upstream,3);
env.DAILY_CAP='30';globalThis.fetch=async()=>{upstream++;return new Response('failure',{status:429})};
let h=await create(1);assert.equal((await call('/analyze',h.code,requestData)).status,502);
assert.equal((await call('/analyze',h.code,requestData)).status,429);assert.equal(upstream,4);
assert.equal(sqlite.prepare("SELECT status FROM attempts WHERE invite_id=?").get(h.id).status,'failed');
console.log('Worker: daily cap and conservative failed-call reservation passed');

let k=await create(1);globalThis.fetch=async()=>{upstream++;throw Error('private-secret-should-not-leak')};
let network=await call('/analyze',k.code,requestData);assert.equal(network.status,502);assert.match((await network.json()).error,/MODEL_CONNECT/);
const diag=await (await call('/admin/diagnose',env.ADMIN_TOKEN)).json();assert.equal(diag.revision,'0.5.0-alpha');assert.equal(diag.database,true);assert.equal(diag.provider,'dashscope.aliyuncs.com');assert(!JSON.stringify(diag).includes(env.DASHSCOPE_API_KEY));
assert.equal((await call('/admin/diagnose','invalid')).status,401);
console.log('Worker: explicit provider failure stage, admin-only no-cost diagnostics passed');

env.TOTAL_CAP='20';
const sample={dimensions:[],walls:[],rooms:[{name:'卧室'}],openings:[],outlines:[]},raw=JSON.stringify(sample);
const encoder=new TextEncoder();
function sse(events){
  const body=events.map(e=>'data: '+(e==='[DONE]'?e:JSON.stringify(e))+'\r\n\r\n').join('');
  const bytes=encoder.encode(body);let offset=0;
  return new Response(new ReadableStream({pull(c){if(offset>=bytes.length)return c.close();c.enqueue(bytes.slice(offset,offset+=7))}}),{headers:{'Content-Type':'text/event-stream'}});
}
let streamed=0;
globalThis.fetch=async(url,opts)=>{
  streamed++;const p=JSON.parse(opts.body);assert.equal(p.model,'qwen3-vl-plus');assert.equal(p.stream,true);assert.equal(p.stream_options.include_usage,true);assert.equal(p.max_tokens,8192);
  return sse([{choices:[{delta:{content:raw.slice(0,31)},finish_reason:null}]},{choices:[{delta:{content:raw.slice(31)},finish_reason:null}]},{choices:[{delta:{},finish_reason:'stop'}]},{choices:[],usage:{prompt_tokens:51,completion_tokens:27}},'[DONE]'])
};
let l=await create(1);let progressive=await call('/analyze',l.code,{...requestData,progress:true});
assert.equal(progressive.status,200);assert.match(progressive.headers.get('Content-Type'),/ndjson/);
let events=(await progressive.text()).trim().split('\n').map(JSON.parse);
assert.equal(events[0].type,'progress');assert(events.some(e=>e.phase==='connected'));assert(events.some(e=>e.phase==='generating'));
assert.deepEqual(events.at(-1).result,sample);assert.deepEqual(events.at(-1).usage,{input:51,output:27});
assert.equal(sqlite.prepare('SELECT status FROM attempts WHERE invite_id=?').get(l.id).status,'ok');
assert.equal((await call('/analyze',l.code,{...requestData,progress:true})).status,429);
globalThis.fetch=async()=>{streamed++;return sse([{choices:[{delta:{content:raw},finish_reason:null}]}])};
let m=await create(1);let partial=await call('/analyze',m.code,{...requestData,progress:true});
let failed=(await partial.text()).trim().split('\n').map(JSON.parse).at(-1);
assert.equal(failed.type,'error');assert.match(failed.error,/未完整结束/);assert.equal(sqlite.prepare('SELECT status FROM attempts WHERE invite_id=?').get(m.id).status,'failed');
assert.equal(streamed,2);
globalThis.fetch=async()=>{streamed++;return new Response(JSON.stringify({error:{code:'InvalidApiKey',message:'secret should not leak'}}),{status:401})};
let n=await create(1);let denied=(await (await call('/analyze',n.code,{...requestData,progress:true})).text()).trim().split('\n').map(JSON.parse).at(-1);
assert.equal(denied.type,'error');assert.match(denied.error,/401 \/ InvalidApiKey/);assert(!denied.error.includes('secret should not leak'));
assert.equal(streamed,3);
console.log('Worker: fragmented UTF-8 SSE, progress events, complete response, usage audit, truncated response rejection, no retry, safe provider errors passed');

globalThis.fetch=async(url,opts)=>{
  const p=JSON.parse(opts.body);assert.equal(p.max_tokens,4096);assert.equal(p.stream,true);assert.match(p.messages[0].content[1].text,/walls MUST be/);assert.match(p.messages[0].content[1].text,/Ignore advertising/);
  return sse([{choices:[{delta:{content:raw},finish_reason:'stop'}]},'[DONE]'])
};
let hybridInvite=await create(1);let hybridResponse=await call('/analyze',hybridInvite.code,{...requestData,profile:'hybrid-v1'});
assert.equal(hybridResponse.status,200);assert.deepEqual((await hybridResponse.json()).result,sample);
console.log('Worker: bounded fixed hybrid profile passed');
