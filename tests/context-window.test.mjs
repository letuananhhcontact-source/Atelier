import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {getContextLimits,contextStatus,estimateContent,estimateMessages,usageInput,assertContextFits} from '../electron/context-window.mjs';
import {Store} from '../electron/store.mjs';
import {Engine} from '../electron/engine.mjs';
import {mockAPI} from './mock-api.mjs';
import {countSQLContext} from '../electron/snowflake.mjs';

test('Paid Claude context limits match the separate Chat, Cowork and Code tables',()=>{
  const cases=[['claude-opus-5-5',[1000000,1000000,1000000]],['claude-sonnet-5-5',[1000000,1000000,1000000]],['claude-opus-5',[1000000,1000000,1000000]],['claude-fable-5-1',[1000000,1000000,1000000]],['claude-fable-5',[500000,1000000,1000000]],['claude-opus-4-8',[500000,1000000,1000000]],['claude-opus-4-7',[500000,1000000,1000000]],['claude-opus-4-6',[500000,200000,1000000]],['claude-sonnet-4-6',[500000,200000,1000000]],['claude-haiku-5-5',[1000000,500000,1000000]],['claude-sonnet-4-5',[200000,200000,200000]]];
  for(const [model,windows]of cases)for(const [i,mode]of ['chat','work','code'].entries())assert.equal(getContextLimits({model,mode}).limit,windows[i],model+' '+mode);
  assert.equal(getContextLimits({model:'claude-sonnet-5',mode:'work'}).compactAt,500000);
});
test('Dated model IDs resolve without claiming new or non-Claude models have a verified window',()=>{
  assert.equal(getContextLimits({model:'claude-sonnet-4-5-20250929'}).limit,200000);
  assert.equal(getContextLimits({model:'claude-opus-4-6[1m]',mode:'chat'}).limit,500000);
  for(const model of ['claude-future-42','databricks-gpt-oss-120b','my-custom-model'])assert.equal(getContextLimits({model}).limit,null);
  const sql=getContextLimits({model:'claude-opus-5-5',provider:'snowflake',transport:'sql'});assert.equal(sql.limit,1000000);assert.equal(sql.providerVerified,true);
  assert.equal(getContextLimits({model:'claude-haiku-5-5',provider:'snowflake'}).providerVerified,false);
});
test('Context includes tools, system, drafts, tool results, Unicode and attachment content',()=>{
  const status=contextStatus({model:'claude-opus-5-5',systemTokens:500,toolTokens:1000,messages:[{role:'user',content:'Xin chào tiếng Việt 👋'},{role:'assistant',content:[{type:'tool_use',id:'x',name:'read_file',input:{path:'large.txt'}}]},{role:'user',content:[{type:'tool_result',tool_use_id:'x',content:'actual tool data '.repeat(100)}]}],draft:'Nội dung đang soạn',attachments:[{type:'text',text:'File text '.repeat(100)}]});
  assert(status.breakdown.history>500);assert(status.breakdown.draft>100);assert.equal(status.used,Object.values(status.breakdown).reduce((a,b)=>a+b,0));assert.equal(status.remaining,1000000-status.used-128000);assert.equal(status.estimated,true);
  assert(estimateContent([{type:'tool_result',tool_use_id:'x',content:'hello'}]).tokens>0);
});
test('Media is labeled estimated and base64 is not counted as literal conversation text',()=>{
  const value=estimateMessages([{role:'user',content:[{type:'image',source:{data:'a'.repeat(1000000)}}]}]);assert.equal(value.media,true);assert(value.tokens<2000);
  assert(estimateContent([{type:'document',source:{data:'a'.repeat(100000)}}]).tokens>20000);
});
test('Last-request cache counters are added once; cumulative session usage is never the context meter',()=>{
  assert.equal(usageInput({input_tokens:10,cache_read_input_tokens:200,cache_creation_input_tokens:50}),260);
  const lastRequest={model:'claude-opus-5-5',input:260,output:20};const value=contextStatus({model:'claude-opus-5-5',lastRequest});assert.equal(value.used,0);assert.equal(value.lastRequest.input,260);
  assert.equal(contextStatus({model:'claude-sonnet-4-5',lastRequest}).lastRequest,null);
});
test('Input plus output reservation is enforced at the selected product boundary',()=>{
  const limits=getContextLimits({model:'claude-opus-4-6',mode:'chat'});assert.doesNotThrow(()=>assertContextFits(372000,limits,128000));assert.throws(()=>assertContextFits(372001,limits,128000),{code:'CONTEXT_LIMIT'});
});
async function fixture(model='claude-opus-5-5'){
 const dir=await fs.mkdtemp(path.resolve('test-results','context-'));const store=new Store(dir);Object.assign(store.state.settings,{model,webSearch:false,maxSteps:2});const session=store.createSession('chat');return {store,session};
}
test('Existing histories are read without migration or writes and context ignores lifetime usage',async()=>{
 const {store,session}=await fixture();session.usage={input:9000000,output:4000000};session.apiMessages=[{role:'user',content:'Old history'}];store.save();const before=await fs.readFile(store.file,'utf8');const engine=new Engine({store,getKey:()=>'',emit:()=>{}});const status=engine.contextStatus(session,{draft:'new draft'});assert(status.used<50000);assert(status.breakdown.draft>0);assert.equal(await fs.readFile(store.file,'utf8'),before);
});
test('Requests retain original full history and the API response gets a separate context observation',async()=>{
 const api=await mockAPI();try{const {store,session}=await fixture();session.apiMessages=[{role:'user',content:'Earlier message'},{role:'assistant',content:[{type:'text',text:'Earlier answer'}]}];const engine=new Engine({store,getKey:()=>'MOCK_CONTEXT_KEY_123456789',emit:()=>{},testBaseURL:api.url});await engine.run(session.id,'Hello');assert.equal(session.status,'done');assert.equal(api.requests[0].messages[0].content,'Earlier message');assert.equal(session.apiMessages.length,4);assert.deepEqual({input:session.contextLastRequest.input,output:session.contextLastRequest.output},{input:100,output:45});assert(engine.contextStatus(session).breakdown.system>1000);}finally{await api.close();}
});
test('Provider-counted overflow blocks inference while keeping complete history',async()=>{
 let inferences=0,counts=0;const server=http.createServer(async(req,res)=>{let raw='';for await(const bytes of req)raw+=bytes;res.setHeader('content-type','application/json');if(req.url.includes('count_tokens')){counts++;res.end(JSON.stringify({input_tokens:480000}));}else{inferences++;res.writeHead(500);res.end('{}');}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const {store,session}=await fixture('claude-opus-4-6');const old='old history '.repeat(65000);session.apiMessages=[{role:'user',content:old},{role:'assistant',content:'retained answer'}];const engine=new Engine({store,getKey:()=>'MOCK_CONTEXT_KEY_123456789',emit:()=>{},testBaseURL:'http://127.0.0.1:'+server.address().port});await engine.run(session.id,'continue');assert.equal(session.status,'limited');assert.equal(counts,1);assert.equal(inferences,0);assert.equal(session.apiMessages[0].content,old);assert.equal(session.apiMessages.length,3);assert.match(session.error,/500[.\s,]?000/);}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('SQL tokenizer counts the actual serialized tool protocol with bound parameters and the selected role',async()=>{
 let captured;const server=http.createServer(async(req,res)=>{let raw='';for await(const bytes of req)raw+=bytes;captured=JSON.parse(raw);res.setHeader('content-type','application/json');res.end(JSON.stringify({code:'090001',data:[['123456']]}));});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const value=await countSQLContext({key:'MOCK_CONTEXT_PAT',config:{snowflakeRole:'CONTEXT_QA',snowflakeWarehouse:'QA_WH'},model:'claude-opus-5-5',system:'system',messages:[{role:'user',content:'user data'}],tools:[{name:'read_file',input_schema:{type:'object'}}],maxTokens:128000,testBaseURL:'http://127.0.0.1:'+server.address().port});assert.equal(value,123456);assert.match(captured.statement,/AI_COUNT_TOKENS/);assert.equal(captured.role,'CONTEXT_QA');assert.equal(captured.warehouse,'QA_WH');assert.match(captured.bindings['2'].value,/Atelier SQL action protocol/);assert.match(captured.bindings['2'].value,/user data/);assert.match(captured.bindings['2'].value,/read_file/);assert.equal(captured.bindings['1'].value,'claude-opus-5-5');}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
