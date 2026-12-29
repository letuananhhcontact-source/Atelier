import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {executeStatement} from '../electron/snowflake-statements.mjs';
import {sqlCompletion} from '../electron/snowflake.mjs';
import {Store} from '../electron/store.mjs';
import {Engine} from '../electron/engine.mjs';
const handle='12345678-abcd-1234-abcd-123456789abc',key='MOCK_RECOVERY_PAT_123456789';
const base={key,body:{statement:'SELECT test',timeout:3600},pollMs:10,retryDelayMs:5,requestTimeoutMs:1000,timeoutMs:3000};
async function server(handler){const calls=[];const api=http.createServer(async(req,res)=>{let text='';for await(const b of req)text+=b;const body=text?JSON.parse(text):undefined;calls.push({method:req.method,url:req.url,body});res.setHeader('content-type','application/json');await handler(req,res,body,calls);});await new Promise(r=>api.listen(0,'127.0.0.1',r));return {host:'http://127.0.0.1:'+api.address().port,calls,close:()=>new Promise(r=>{api.closeAllConnections();api.close(r);})};}
const send=(res,status,data)=>{res.writeHead(status);res.end(JSON.stringify(data));};
const pending=res=>send(res,202,{statementHandle:handle,statementStatusUrl:'https://untrusted.invalid/steal'});
const detail=(message='DONE',calls=[])=>({code:'090001',statementHandle:handle,data:[[JSON.stringify({model:'claude-opus-5-5',structured_output:[{raw_message:{message,calls}}],usage:{prompt_tokens:5,completion_tokens:3}})]]});

test('Wait deadline preserves the query; resume fetches its result without another submission',async()=>{
 let ready=false,checkpoint;const api=await server((req,res)=>req.method==='POST'||!ready?pending(res):send(res,200,{code:'090001',data:[['DONE']]}));
 try{await assert.rejects(executeStatement({...base,host:api.host,timeoutMs:800,onCheckpoint:c=>checkpoint=c}),e=>e.code==='SQL_PENDING');assert.equal(checkpoint.handle,handle);assert.equal(api.calls.filter(c=>c.method==='POST').length,1);assert(!api.calls.some(c=>c.url.endsWith('/cancel')));ready=true;const result=await executeStatement({...base,host:api.host,resume:JSON.parse(JSON.stringify(checkpoint)),onCheckpoint:c=>checkpoint=c});assert.equal(result.data.data[0][0],'DONE');assert.equal(checkpoint,null);assert.equal(api.calls.filter(c=>c.method==='POST').length,1);}finally{await api.close();}
});
test('Lost submission response retries with the same request ID and retry=true',async()=>{
 let posts=0;const api=await server((req,res)=>{if(req.method==='POST'&&++posts===1){res.destroy();return;}send(res,200,{code:'090001',data:[['OK']]});});
 try{await executeStatement({...base,host:api.host});const submits=api.calls.filter(c=>c.method==='POST');assert.equal(submits.length,2);const first=new URL(submits[0].url,api.host),second=new URL(submits[1].url,api.host);assert(first.searchParams.get('requestId'));assert.equal(first.searchParams.get('requestId'),second.searchParams.get('requestId'));assert.equal(second.searchParams.get('retry'),'true');assert.deepEqual(submits[0].body,submits[1].body);}finally{await api.close();}
});
test('Polling survives network, HTTP 503 and pending429 without creating another inference',async()=>{
 let polls=0;const api=await server((req,res)=>{if(req.method==='POST')return pending(res);switch(++polls){case 1:res.destroy();return;case 2:send(res,503,{message:'temporary'});return;case 3:send(res,429,{statementHandle:handle});return;default:send(res,200,{code:'090001',data:[['OK']]});}});
 try{await executeStatement({...base,host:api.host});assert.equal(api.calls.filter(c=>c.method==='POST').length,1);assert.equal(polls,4);}finally{await api.close();}
});
test('Uncertain submission persists its original body and ID across a process restart',async()=>{
 let available=false,checkpoint;const api=await server((req,res)=>{if(!available){res.destroy();return;}send(res,200,{code:'090001',data:[['OK']]});});
 try{await assert.rejects(executeStatement({...base,host:api.host,timeoutMs:80,onCheckpoint:c=>checkpoint=c}),e=>e.sqlPending);const saved=JSON.parse(JSON.stringify(checkpoint));available=true;await executeStatement({...base,host:api.host,body:{statement:'MUST NOT RUN'},resume:saved});const request=api.calls.at(-1);assert.deepEqual(request.body,base.body);assert.equal(new URL(request.url,api.host).searchParams.get('requestId'),saved.requestId);assert.match(request.url,/retry=true/);}finally{await api.close();}
});
test('Stop cancels and confirms the existing query before clearing its checkpoint',async()=>{
 const controller=new AbortController();let cancelled=false,checkpoint;const api=await server((req,res)=>{if(req.url.endsWith('/cancel')){cancelled=true;return send(res,200,{});}if(cancelled)return send(res,422,{code:'000604',message:'cancelled'});pending(res);});
 try{await assert.rejects(executeStatement({...base,host:api.host,signal:controller.signal,onCheckpoint:c=>{checkpoint=c;if(c?.handle&&!c.cancelRequested)setTimeout(()=>controller.abort(),5);}}),e=>e.code==='SQL_CANCELLED');assert(cancelled);assert.equal(checkpoint,null);assert.equal(api.calls.filter(c=>c.method==='POST'&&!c.url.endsWith('/cancel')).length,1);}finally{await api.close();}
});
test('Cancellation acknowledgement alone does not claim that the remote query stopped',async()=>{
 const controller=new AbortController();let checkpoint;const api=await server((req,res)=>req.url.endsWith('/cancel')?send(res,200,{}):pending(res));
 try{await assert.rejects(executeStatement({...base,host:api.host,signal:controller.signal,onCheckpoint:c=>{checkpoint=c;if(c?.handle&&!c.cancelRequested)setTimeout(()=>controller.abort(),5);}}),e=>e.code==='SQL_CANCELLED'&&e.sqlPending);assert.equal(checkpoint.cancelRequested,true);assert.equal(checkpoint.handle,handle);}finally{await api.close();}
});
test('Malformed query handles never become a polling URL',async()=>{
 const api=await server((_req,res)=>send(res,202,{statementHandle:'../../credentials'}));try{await assert.rejects(executeStatement({...base,host:api.host}),e=>e.sqlPending);assert.equal(api.calls.length,1);}finally{await api.close();}
});
test('A saved inference cannot be resumed with different credentials or conversation',async()=>{
 let checkpoint;const api=await server((_req,res)=>pending(res));const options={key,config:{snowflakeHost:'https://test.snowflakecomputing.com'},model:'claude-opus-5-5',effort:'max',maxTokens:128000,system:'',messages:[{role:'user',content:'Original'}],testBaseURL:api.host,pollMs:10};
 try{await assert.rejects(sqlCompletion({...options,timeoutMs:800,onCheckpoint:c=>checkpoint=c}),e=>e.sqlPending);const count=api.calls.length;await assert.rejects(sqlCompletion({...options,key:key+'DIFFERENT',resume:checkpoint}),e=>e.code==='SQL_PENDING');await assert.rejects(sqlCompletion({...options,messages:[{role:'user',content:'Different task'}],resume:checkpoint}),e=>e.code==='SQL_PENDING');assert.equal(api.calls.length,count);}finally{await api.close();}
});
test('A late successful response from a stop-requested query is never executed on resume',async()=>{
 let checkpoint,ready=false;const controller=new AbortController();const api=await server((req,res)=>req.url.endsWith('/cancel')?send(res,200,{}):ready?send(res,200,{code:'090001',data:[['MUST_NOT_EXECUTE']]}):pending(res));
 try{await assert.rejects(executeStatement({...base,host:api.host,signal:controller.signal,onCheckpoint:c=>{checkpoint=c;if(c?.handle&&!c.cancelRequested)setTimeout(()=>controller.abort(),5);}}),e=>e.sqlPending);ready=true;await assert.rejects(executeStatement({...base,host:api.host,resume:checkpoint,onCheckpoint:c=>checkpoint=c}),e=>e.code==='SQL_CANCELLED');assert.equal(checkpoint,null);assert.equal(api.calls.filter(c=>c.method==='POST'&&!c.url.endsWith('/cancel')).length,1);}finally{await api.close();}
});
test('Confirmed provider timeout retries one coherent action with unchanged model, effort and token ceiling',async()=>{
 const api=await server((_req,res,_body,calls)=>calls.length===1?send(res,422,{code:'000630',message:'Statement reached its statement or warehouse timeout'}):send(res,200,detail()));
 try{const result=await sqlCompletion({key,config:{snowflakeHost:'https://test.snowflakecomputing.com'},model:'claude-opus-5-5',system:'',messages:[{role:'user',content:'Create the complete deck'}],tools:[{name:'write_file',input_schema:{type:'object'}}],maxTokens:128000,effort:'max',testBaseURL:api.host,pollMs:10});assert.equal(result.content[0].text,'DONE');assert.equal(api.calls.length,2);for(const call of api.calls){assert.equal(call.body.bindings['1'].value,'claude-opus-5-5');assert.equal(call.body.bindings['3'].value,'128000');assert.equal(call.body.timeout,3600);}assert.match(api.calls[1].body.bindings['2'].value,/ONE complete, coherent/);assert.notEqual(new URL(api.calls[0].url,api.host).searchParams.get('requestId'),new URL(api.calls[1].url,api.host).searchParams.get('requestId'));}finally{await api.close();}
});
async function fixture(){const dir=await fs.mkdtemp(path.resolve('test-results','sql-recovery-'));const store=new Store(path.join(dir,'data'));Object.assign(store.state.settings,{provider:'snowflake',snowflakeHost:'https://test.snowflakecomputing.com',snowflakeTransport:'sql',maxSteps:5,maxTokens:128000,webSearch:false,autoFolders:false});const session=store.createSession('chat');session.folder=path.join(dir,'project');await fs.mkdir(session.folder);session.permissionMode='bypassPermissions';session.effort='max';return {dir,store,session};}
test('Engine resumes after reload without replaying the successful command or duplicating the user request',async()=>{
 let submitted=0,ready=false;const api=await server((req,res)=>{if(req.method==='POST'&&++submitted===1)return send(res,200,detail('Working',[{name:'run_command',arguments_json:JSON.stringify({command:"Add-Content -LiteralPath 'counter.log' -Value 'ONCE'",timeout_seconds:30})}]));if(!ready)return pending(res);send(res,200,detail('COMPLETE'));});
 try{const {dir,store,session}=await fixture();const engine=new Engine({store,getKey:()=>key,emit:()=>{},testBaseURL:api.host,sqlOptions:{timeoutMs:2000,pollMs:10}});await engine.run(session.id,'Create a deck');assert.equal(session.status,'interrupted');assert(session.sqlPending);const before=JSON.stringify(session.apiMessages),savedRequest=session.sqlPending.requestId;const publicSession=store.publicState(true).sessions[0];assert(!publicSession.sqlPending.body);assert.equal(publicSession.sqlPending.requestId,savedRequest);await assert.rejects(engine.run(session.id,'A different task'),/Còn truy vấn/);assert.equal(JSON.stringify(session.apiMessages),before);const restored=new Store(path.join(dir,'data')),current=restored.session(session.id);ready=true;const next=new Engine({store:restored,getKey:()=>key,emit:()=>{},testBaseURL:api.host,sqlOptions:{timeoutMs:2000,pollMs:10}});await next.run(current.id,'Create a deck',[],true);assert.equal(current.status,'done');assert.equal(current.messages.filter(m=>m.role==='user').length,1);assert.equal(current.messages.flatMap(m=>m.tools||[]).filter(t=>t.name==='run_command').length,1);assert.equal((await fs.readFile(path.join(current.folder,'counter.log'),'utf8')).trim(),'ONCE');assert.equal(submitted,2);assert.equal(current.sqlPending,undefined);assert.match(JSON.stringify(current.apiMessages),/tool_result/);}finally{await api.close();}
});
test('Legacy failed SQL turns preserve successful tool history when continuing',async()=>{
 const api=await server((_req,res)=>send(res,200,detail()));try{const {store,session}=await fixture();session.status='error';session.messages=[{id:'old-user',role:'user',text:'Original request',time:Date.now(),apiIndex:0}];session.apiMessages=[{role:'user',content:[{type:'text',text:'Original request'}]},{role:'assistant',content:[{type:'tool_use',id:'done-1',name:'run_command',input:{command:'already ran'}}]},{role:'user',content:[{type:'tool_result',tool_use_id:'done-1',content:'successful'}]}];const engine=new Engine({store,getKey:()=>key,emit:()=>{},testBaseURL:api.host});await engine.run(session.id,'Original request',[],true);assert.equal(session.status,'done');assert.equal(session.messages[0].id,'old-user');assert.equal(session.messages.filter(m=>m.role==='user').length,1);assert.match(api.calls[0].body.bindings['2'].value,/done-1/);assert.match(api.calls[0].body.bindings['2'].value,/Do not repeat successful commands/);}finally{await api.close();}
});
