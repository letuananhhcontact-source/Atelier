import test from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import http from 'node:http';
import {LocalGateway,gatewayRequest} from '../electron/gateway.mjs';
import {parseAgentResponse} from '../electron/sql-agent.mjs';

const token='local-test-credential-not-a-snowflake-pat';
const body={model:'claude-opus-5-5',max_tokens:1024,messages:[{role:'user',content:'Create a file'}],tools:[{name:'Write',input_schema:{type:'object',properties:{file_path:{type:'string'},content:{type:'string'}},required:['file_path','content']}}]};
const response={content:[{type:'text',text:'Creating the file.'},{type:'tool_use',id:'sql_test_call',name:'Write',input:{file_path:'test.txt',content:'Tiếng Việt'}}],stop_reason:'tool_use',usage:{input_tokens:123,output_tokens:45}};
async function setup(t,infer=async()=>response){const gateway=new LocalGateway({token,infer});await gateway.start(0);t.after(()=>gateway.stop());return {gateway,url:gateway.status().baseURL,client:new Anthropic({baseURL:gateway.status().baseURL,apiKey:null,authToken:token,maxRetries:0})};}

test('gateway normalizes text and tool history and rejects unsupported binary/server tools',()=>{
  const request=gatewayRequest({...body,system:[{type:'text',text:'system',cache_control:{type:'ephemeral'}}],messages:[...body.messages,{role:'assistant',content:response.content},{role:'user',content:[{type:'tool_result',tool_use_id:'sql_test_call',content:[{type:'text',text:'written'}]}]}]});
  assert.ok(request.system.endsWith('\nsystem'));assert.equal(request.messages.at(-1).content[0].content,'written');
  for(const content of [[{type:'image',source:{type:'base64',data:'x'}}],[{type:'tool_result',tool_use_id:'x',content:[{type:'image'}]}]])assert.throws(()=>gatewayRequest({...body,messages:[{role:'user',content}]}));
  assert.throws(()=>gatewayRequest({...body,tools:[{type:'web_search_20260318',name:'web_search'}]}));
  assert.throws(()=>gatewayRequest({...body,tool_choice:{type:'tool',name:'Write'}}));
  const inline=gatewayRequest({...body,system:'base',messages:[...body.messages,{role:'system',content:'additional system instruction'}]});assert.equal(inline.messages.length,1);assert.match(inline.system,/base\nadditional system instruction/);
});
test('Claude Code draft 2020-12 and 2019-09 tool schemas validate actual arguments',()=>{
  for(const draft of ['2020-12','2019-09']){
    const tools=[{name:'Read',input_schema:{$schema:`https://json-schema.org/draft/${draft}/schema`,type:'object',properties:{file_path:{type:'string'}},required:['file_path'],additionalProperties:false}}];
    const make=input=>parseAgentResponse({message:'',calls:[{name:'Read',arguments_json:JSON.stringify(input)}]},tools);
    assert.equal(make({file_path:'calc.mjs'}).content[0].name,'Read');assert.throws(()=>make({file_path:42}));
  }
});
test('Anthropic SDK consumes JSON tool calls and usage through the actual HTTP gateway',async t=>{
  let seen;const {client,gateway}=await setup(t,async request=>{seen=request;return response;});
  const result=await client.messages.create(body);assert.equal(result.stop_reason,'tool_use');assert.deepEqual(result.content,response.content);assert.equal(result.usage.input_tokens,123);assert.equal(seen.tools[0].name,'Write');assert.equal(gateway.status().completed,1);assert.ok(!JSON.stringify(gateway.status()).includes(token));
});
test('Anthropic SDK reconstructs SSE text and full tool arguments',async t=>{
  const {client}=await setup(t);const result=await client.messages.stream(body).finalMessage();assert.deepEqual(result.content,response.content);assert.equal(result.stop_reason,'tool_use');assert.equal(result.usage.output_tokens,45);
});
test('gateway rejects missing auth, DNS rebinding hosts and browser origins before inference',async t=>{
  let calls=0;const {url}=await setup(t,async()=>{calls++;return response;});
  for(const headers of [{},{authorization:'Bearer wrong'},{authorization:'Bearer '+token,origin:'https://untrusted.example'}]){
    const result=await fetch(url+'/v1/messages',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});assert.ok([401,403].includes(result.status));
  }
  const status=await new Promise((resolve,reject)=>{const req=http.request(url+'/health',{headers:{authorization:'Bearer '+token,host:'untrusted.example'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);req.end();});assert.equal(status,403);assert.equal(calls,0);
});
test('count_tokens reports unsupported so clients can estimate; health requires auth',async t=>{
  const {url}=await setup(t);const headers={authorization:'Bearer '+token};
  assert.equal((await fetch(url+'/health')).status,401);
  const health=await (await fetch(url+'/health',{headers})).json();assert.equal(health.nativeREST,false);
  assert.equal((await fetch(url+'/v1/messages/count_tokens',{method:'POST',headers,body:'{}'})).status,404);
});
test('disconnect aborts upstream work and releases request capacity',async t=>{
  let aborted=false,entered;const ready=new Promise(r=>entered=r);
  const {url,gateway}=await setup(t,request=>new Promise((_,reject)=>{entered();request.signal.addEventListener('abort',()=>{aborted=true;reject(request.signal.reason);},{once:true});}));
  const controller=new AbortController();const result=await fetch(url+'/v1/messages',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({...body,stream:true}),signal:controller.signal});
  await ready;assert.equal(result.status,200);controller.abort();
  for(let i=0;i<50&&!aborted;i++)await new Promise(r=>setTimeout(r,20));assert.equal(aborted,true);assert.equal(gateway.status().active,0);
});
test('upstream errors are valid SSE error frames and never become successful messages',async t=>{
  const {client,gateway}=await setup(t,async()=>{throw new Error('Warehouse unavailable');});
  await assert.rejects(client.messages.stream(body).finalMessage(),/Warehouse unavailable/);assert.equal(gateway.status().failed,1);
});
