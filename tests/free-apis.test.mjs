import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {freeApiClient,freeChatRequest} from '../electron/free-apis.mjs';
import {buildModelCatalog,selectCatalogModel,refreshCatalogConnection} from '../electron/model-catalog.mjs';
import {buildModelRequest,responseExecution} from '../electron/model-capabilities.mjs';
import {Store} from '../electron/store.mjs';import {Engine} from '../electron/engine.mjs';import {connectionConfig} from '../electron/snowflake.mjs';import {removeApiAccount} from '../electron/api-account-removal.mjs';
const response=(model,choice)=>new Response(JSON.stringify({model,choices:[choice],usage:{prompt_tokens:12,completion_tokens:4}}),{headers:{'Content-Type':'application/json'}});
test('Anonymous catalogs are opt-in, curated, and do not alter any existing route or default',async()=>{
 const settings={provider:'snowflake',snowflakeHost:'https://a-b.snowflakecomputing.com',model:'claude-opus-5-5'},before=structuredClone(settings),keyFor=c=>{assert(!['pollinations','llm7'].includes(c.provider));return true;};
 const old=buildModelCatalog({settings,keyFor}),all=buildModelCatalog({settings,keyFor,freeApiConnections:['pollinations','llm7'],cache:{'free:llm7':{models:[{id:'claude-paid'}]}}});
 assert.deepEqual(settings,before);assert.deepEqual(all.catalog.filter(m=>!m.connectionId.startsWith('free:')),old.catalog);assert.equal(all.catalog.filter(m=>m.connectionId.startsWith('free:')).length,2);assert(!all.catalog.some(m=>m.id==='claude-paid'));
 assert.deepEqual(await refreshCatalogConnection(all.connections.find(c=>c.provider==='pollinations'),null,{fetcher:()=>{throw new Error('No network discovery expected');}}),[{id:'openai-fast',display_name:'GPT-OSS 20B · Pollinations (miễn phí)'}]);
 const session={...settings,messages:[{text:'keep'}],apiMessages:[{role:'user',content:'keep'}],usage:{input:42,output:1}};
 selectCatalogModel({state:{settings},...all,session,key:all.catalog.find(m=>m.provider==='pollinations').key});assert.equal(session.provider,'pollinations');assert.equal(session.messages[0].text,'keep');assert.deepEqual(settings,before);
});
test('Free request never sends Claude effort/thinking or credentials; binds to a fixed endpoint',async()=>{
 let call;const request=buildModelRequest({model:'openai-fast',system:'Hello',messages:[{role:'user',content:'Hi'}],max_tokens:128000,output_config:{effort:'max'},thinking:{type:'adaptive'}},{provider:'pollinations'});
 assert.equal(request.max_tokens,2048);assert(!request.output_config);assert(!request.thinking);
 const client=freeApiClient('pollinations',{fetcher:async(url,init)=>{call={url,init};return response('gpt-oss-20b',{message:{content:'Hello'},finish_reason:'stop'});}});
 assert.equal((await client.messages.stream(request).finalMessage()).content[0].text,'Hello');assert.equal(call.url,'https://text.pollinations.ai/openai');assert.deepEqual(Object.keys(call.init.headers).sort(),['Accept','Content-Type']);assert.equal(call.init.redirect,'error');
 assert.equal(responseExecution({response:{model:'gpt-oss-20b'},requestedModel:'openai-fast',provider:'pollinations'}).returnedModel,'gpt-oss-20b');
 assert.throws(()=>freeChatRequest({...request,model:'claude-opus-5-5'},'pollinations'),/miễn phí/);
});
test('Fragmented streams parse real tool calls and preserve tool-result history',async()=>{
 const chunks=[{model:'gpt-oss:20b',choices:[{delta:{tool_calls:[{index:0,id:'call-1',function:{name:'write_file',arguments:'{"path":"'}}]}}]},{choices:[{delta:{tool_calls:[{index:0,function:{arguments:'note.txt","content":"Hi"}'}}]},finish_reason:'tool_calls'}]}];
 const bytes=new TextEncoder().encode(chunks.map(x=>'data: '+JSON.stringify(x)+'\r\n\r\n').join('')+'data: [DONE]\n\n');
 const stream=new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.slice(i,i+7));c.close();}});
 const result=await freeApiClient('llm7',{fetcher:async()=>new Response(stream,{headers:{'Content-Type':'text/event-stream'}})}).messages.stream({model:'gpt-oss:20b',messages:[]}).finalMessage();assert.equal(result.stop_reason,'tool_use');assert.deepEqual(result.content[0].input,{path:'note.txt',content:'Hi'});
 const converted=freeChatRequest({model:'gpt-oss:20b',messages:[{role:'assistant',content:result.content},{role:'user',content:[{type:'tool_result',tool_use_id:'call-1',content:'saved'}]}]},'llm7');assert.equal(converted.messages[1].role,'tool');assert.equal(converted.messages[1].tool_call_id,'call-1');
});
test('Model mismatch, broken stream, 429 and cancellation never fall back or return executable tools',async()=>{
 for(const fixture of [()=>response('claude-mislabeled',{message:{content:'no'},finish_reason:'stop'}),()=>new Response('data: '+JSON.stringify({model:'gpt-oss:20b',choices:[{delta:{tool_calls:[{index:0,id:'bad',function:{name:'write_file',arguments:'{'}}]}}]})+'\n\n',{headers:{'Content-Type':'text/event-stream'}}),()=>new Response('rate limited',{status:429})]){let calls=0;await assert.rejects(()=>freeApiClient('llm7',{fetcher:async()=>{calls++;return fixture();}}).messages.stream({model:'gpt-oss:20b',messages:[]}).finalMessage());assert.equal(calls,1);}
 const controller=new AbortController();controller.abort();await assert.rejects(()=>freeApiClient('llm7',{fetcher:async(_,init)=>{init.signal.throwIfAborted();}}).messages.stream({model:'gpt-oss:20b',messages:[]},{signal:controller.signal}).finalMessage());
});
test('Removing one free API persists across restart, keeps chat and credentials, leaves other providers untouched',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'atelier-free-delete-')),store=new Store(dir);store.state.freeApiConnections=['llm7','pollinations'];store.state.settings.provider='snowflake';store.state.settings.snowflakeHost='https://a-b.snowflakecomputing.com';const old=store.createSession();store.state.settings.provider='llm7';store.state.settings.model='gpt-oss:20b';const chat=store.createSession();chat.messages=[{role:'user',text:'Keep history'}];store.state.schedules=[{sessionId:chat.id,enabled:true},{sessionId:old.id,enabled:true}];
 for(const name of ['api-key.enc','snowflake-pat.enc','databricks-pat.enc'])fs.writeFileSync(path.join(dir,name),'ciphertext');const oldBefore=structuredClone(old);
 removeApiAccount({store,connection:{provider:'llm7',id:'free:llm7'}});assert.deepEqual(old,oldBefore);assert.equal(chat.messages[0].text,'Keep history');assert(chat.apiAccountRemoved);assert(!store.state.schedules[0].enabled);assert(store.state.schedules[1].enabled);
 const restored=new Store(dir);assert.deepEqual(restored.state.freeApiConnections,['pollinations']);for(const name of ['api-key.enc','snowflake-pat.enc','databricks-pat.enc'])assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),'ciphertext');
});
test('Actual Engine handles Chat, Work and Code with isolated free routes and approved real file tools',async()=>{
 const original=globalThis.fetch;let toolCall=false,observed=[];
 globalThis.fetch=async(url,init)=>{observed.push({url,headers:init.headers});const req=JSON.parse(init.body);assert.equal(req.model,'gpt-oss:20b');assert(req.tools.length<=32);const hasResult=req.messages.some(m=>m.role==='tool');if(toolCall&&!hasResult)return response('gpt-oss:20b',{message:{tool_calls:[{id:'file-call',type:'function',function:{name:'write_file',arguments:JSON.stringify({path:'hello.txt',content:'Created through free API fixture'})}}]},finish_reason:'tool_calls'});return response('gpt-oss:20b',{message:{content:hasResult?'File created':'Hello'},finish_reason:'stop'});};
 try{for(const mode of ['chat','work','code']){toolCall=mode!=='chat';const dir=fs.mkdtempSync(path.join(os.tmpdir(),'atelier-free-engine-')),store=new Store(dir);Object.assign(store.state.settings,{provider:'llm7',model:'gpt-oss:20b',autoFolders:false,maxSteps:3,permissionMode:'bypassPermissions'});const s=store.createSession(mode);s.folder=dir;const engine=new Engine({store,getKey:()=> 'anonymous',getConnection:session=>connectionConfig(session),emit:()=>{},getMcpServers:()=>({})});await engine.run(s.id,'Please complete the task');assert.equal(s.status,'done',s.error);assert.equal(s.lastInference.returnedModel,'gpt-oss:20b');if(toolCall)assert.equal(fs.readFileSync(path.join(dir,'hello.txt'),'utf8'),'Created through free API fixture');}assert(observed.every(r=>r.url==='https://api.llm7.io/v1/chat/completions'&&!r.headers.Authorization));}finally{globalThis.fetch=original;}
});
