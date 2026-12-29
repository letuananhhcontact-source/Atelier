import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {sqlCompletion} from '../electron/snowflake.mjs';
import {Store} from '../electron/store.mjs';
import {Engine} from '../electron/engine.mjs';
const key='MOCK_FORMAT_PAT_1234567890',model='claude-opus-5';
const error='json mode output validation error: json mode output validation error: root level "message" value is required, root level "calls" value is required, root level additional properties are not allowed';
const tool={name:'write_file',input_schema:{type:'object',properties:{path:{type:'string'},content:{type:'string'}},required:['path','content'],additionalProperties:false}};
const base={key,config:{snowflakeHost:'https://test.snowflakecomputing.com'},model,system:'Keep original instructions',messages:[{role:'user',content:'Keep original task'}],tools:[tool],maxTokens:8192,effort:'medium',retryDelayMs:1,pollMs:5};
const detail=raw=>({code:'090001',data:[[JSON.stringify({value:{model,structured_output:[{raw_message:raw}],usage:{prompt_tokens:2,completion_tokens:3}},error:null})]]});
const failure={code:'090001',data:[[JSON.stringify({value:null,error})]]};
async function server(handler){const requests=[];const s=http.createServer(async(req,res)=>{let text='';for await(const bytes of req)text+=bytes;const body=text?JSON.parse(text):undefined;requests.push({method:req.method,url:req.url,body});res.setHeader('content-type','application/json');handler(req,res,requests);});await new Promise(r=>s.listen(0,'127.0.0.1',r));return {url:'http://127.0.0.1:'+s.address().port,requests,close:()=>new Promise(r=>{s.closeAllConnections();s.close(r);})};}
const send=(res,value,status=200)=>{res.writeHead(status);res.end(JSON.stringify(value));};

for(const kind of ['error-wrapper','HTTP422','invalid-envelope','invalid-json'])test('Confirmed '+kind+' regenerates once, preserving task/model/limits and exact protocol',async()=>{
 const api=await server((_req,res,requests)=>{if(requests.length===1){if(kind==='HTTP422')return send(res,{code:'100351',message:error},422);if(kind==='invalid-envelope')return send(res,detail({answer:'Wrong root'}));if(kind==='invalid-json')return send(res,detail('{"message":'));return send(res,failure);}send(res,detail({message:'Recovered',calls:[]}));});
 try{const progress=[];const result=await sqlCompletion({...base,testBaseURL:api.url,onProgress:e=>progress.push(e)});assert.equal(result.content[0].text,'Recovered');assert.equal(api.requests.length,2);const [first,second]=api.requests;assert.notEqual(new URL(first.url,api.url).searchParams.get('requestId'),new URL(second.url,api.url).searchParams.get('requestId'));assert.deepEqual(first.body.bindings['1'],second.body.bindings['1']);assert.deepEqual(first.body.bindings['3'],second.body.bindings['3']);assert(first.body.bindings['4']);assert.equal(second.body.bindings['4'],undefined);assert(!second.body.statement.includes('response_format'));assert.equal(result.execution.outputValidation,'application-schema');assert(second.body.bindings['2'].value.startsWith(first.body.bindings['2'].value));assert.match(second.body.bindings['2'].value,/NO tool from it ran/);assert.match(second.body.bindings['2'].value,/Always include BOTH message and calls/);assert(progress.some(e=>e.phase==='retrying'&&e.attempt===2));}finally{await api.close();}
});

test('Persistent output schema failure stops after exactly one regeneration and clears terminal checkpoints',async()=>{
 let checkpoint;const api=await server((_req,res)=>send(res,failure));try{await assert.rejects(sqlCompletion({...base,testBaseURL:api.url,onCheckpoint:c=>checkpoint=c}),/root level/);assert.equal(api.requests.length,2);assert.equal(checkpoint,null);}finally{await api.close();}
});

test('Decoder fallback accepts a valid text JSON envelope and still rejects a partially invalid action batch',async()=>{
 for(const valid of [true,false]){
  const raw={message:'Recovered as text',calls:valid?[]:[{name:'write_file',arguments_json:'{"path":"first.txt","content":"must not run"}'},{name:'unlisted_tool',arguments_json:'{}'}]};
  const api=await server((_req,res,requests)=>send(res,requests.length===1?failure:{code:'090001',data:[[JSON.stringify({model,choices:[{messages:JSON.stringify(raw)}]})]]}));
  try{if(valid){const result=await sqlCompletion({...base,testBaseURL:api.url});assert.equal(result.content[0].text,'Recovered as text');assert.equal(result.execution.outputValidation,'application-schema');}else await assert.rejects(sqlCompletion({...base,testBaseURL:api.url}),/không hợp lệ/);assert.equal(api.requests.length,2);}finally{await api.close();}
 }
});

test('Input-schema errors and invalid tool arguments do not trigger output regeneration',async()=>{
 for(const response of [{code:'090001',data:[[JSON.stringify({value:null,error:'input schema validation error: unsupported keyword'})]]},detail({message:'',calls:[{name:'write_file',arguments_json:'{"path":"missing-content.txt"}'}]})]){
  const api=await server((_req,res)=>send(res,response));try{await assert.rejects(sqlCompletion({...base,testBaseURL:api.url}));assert.equal(api.requests.length,1);}finally{await api.close();}
 }
});

test('Pending regeneration resumes the same second query after restart without a third inference',async()=>{
 let ready=false,checkpoint;const handle='22345678-abcd-1234-abcd-123456789abc';const api=await server((req,res,requests)=>{if(requests.length===1)return send(res,failure);if(!ready)return send(res,{statementHandle:handle},202);assert.equal(req.method,'GET');send(res,{...detail({message:'Resumed',calls:[]}),statementHandle:handle});});
 try{await assert.rejects(sqlCompletion({...base,testBaseURL:api.url,timeoutMs:150,onCheckpoint:c=>checkpoint=c}),e=>e.sqlPending);assert.equal(checkpoint.generation,1);const saved=JSON.parse(JSON.stringify(checkpoint));ready=true;const result=await sqlCompletion({...base,testBaseURL:api.url,resume:saved,onCheckpoint:c=>checkpoint=c});assert.equal(result.content[0].text,'Resumed');assert.equal(api.requests.filter(r=>r.method==='POST').length,2);assert.equal(checkpoint,null);}finally{await api.close();}
});

test('Engine executes only one valid action after envelope recovery and keeps the original user turn',async()=>{
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'atelier-sql-format-'));const store=new Store(path.join(folder,'data'));Object.assign(store.state.settings,{...base.config,provider:'snowflake',snowflakeTransport:'sql',model,maxTokens:8192,permissionMode:'bypassPermissions',mcpServers:{},maxSteps:3});const session=store.createSession('work');session.folder=folder;
 const api=await server((_req,res,requests)=>send(res,requests.length===1?failure:detail(requests.length===2?{message:'',calls:[{name:'write_file',arguments_json:JSON.stringify({path:'verified.txt',content:'Valid action once'})}]}:{message:'Done',calls:[]})));
 try{const engine=new Engine({store,getKey:()=>key,emit:()=>{},testBaseURL:api.url});await engine.run(session.id,'Create verified.txt');assert.equal(session.status,'done',session.error);assert.equal(await fs.readFile(path.join(folder,'verified.txt'),'utf8'),'Valid action once');assert.equal(session.messages.filter(m=>m.role==='user').length,1);assert.equal(session.messages.flatMap(m=>m.tools||[]).filter(t=>t.name==='write_file'&&t.status==='done').length,1);assert.equal(api.requests.length,3);assert(!session.sqlPending);}finally{await api.close();await fs.rm(folder,{recursive:true,force:true});}
});
