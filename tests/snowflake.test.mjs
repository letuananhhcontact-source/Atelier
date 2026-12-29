import test from 'node:test';
import assert from 'node:assert/strict';
import { mockSQL } from './mock-snowflake.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { connectionConfig, snowflakeHost, validateCredential, sqlCompletion, sqlPrompt, testSnowflakeConnection, redactSecret } from '../electron/snowflake.mjs';
import { Store } from '../electron/store.mjs';
import { Engine } from '../electron/engine.mjs';
import { mockAPI } from './mock-api.mjs';

const config=connectionConfig({provider:'snowflake',snowflakeHost:'https://example-account.snowflakecomputing.com',snowflakeTransport:'sql',snowflakeWarehouse:'COMPUTE_WH'});
const key='MOCK_SNOWFLAKE_PAT_NOT_REAL_123456';
const handle='12345678-abcd-1234-abcd-123456789abc';
const args=api=>({key,config,model:'claude-sonnet-4-5',system:'SYSTEM',messages:[{role:'user',content:"Hello '); DROP TABLE x; --"}],maxTokens:100,testBaseURL:api.url,pollMs:5});
async function fixture(transport='sql') {
  await fs.mkdir('test-results',{recursive:true});const dir=await fs.mkdtemp(path.resolve('test-results','snowflake-'));
  const store=new Store(dir);Object.assign(store.state.settings,config,{snowflakeTransport:transport,model:'claude-sonnet-4-5'});const session=store.createSession('chat');return {store,session};
}

test('PAT and host validation rejects foreign hosts, HTTP, credentials, paths and wrong keys',()=>{
  assert.equal(snowflakeHost(config.snowflakeHost+'/'),config.snowflakeHost);
  for(const value of ['http://example.snowflakecomputing.com','https://snowflakecomputing.com.evil.invalid','https://app.snowflake.com/org/a','https://x.snowflakecomputing.com/path','https://x.snowflakecomputing.com?token=abc','https://user:pass@x.snowflakecomputing.com','https://x.snowflakecomputing.com:444'])assert.throws(()=>snowflakeHost(value));
  assert.throws(()=>validateCredential('sk-ant-not-a-snowflake-token','snowflake'));assert.throws(()=>validateCredential('Bearer '+key,'snowflake'));
  assert.equal(validateCredential(key,'snowflake'),key);assert.equal(validateCredential('sk-ant-test','anthropic'),'sk-ant-test');
});
test('Existing Snowflake profiles get Opus 5.5 without losing custom models or history',async()=>{
  const {store,session}=await fixture();session.title='Keep this history';store.state.models=[{id:'claude-custom-example',display_name:'Custom model'}];store.save();const restored=new Store(store.dir);assert.ok(restored.state.models.some(m=>m.id==='claude-opus-5-5'));assert.ok(restored.state.models.some(m=>m.id==='claude-custom-example'));assert.equal(restored.session(session.id).title,'Keep this history');
});
test('SQL sends bound input, PAT bearer only and parses usage from actual result envelope',async()=>{
  const api=await mockSQL();try{
    const result=await sqlCompletion(args(api));assert.equal(result.usage.output_tokens,8);assert.match(result.content[0].text,/SQL_MOCK_OK/);
    const sent=api.calls[0],url=new URL(sent.path,api.url);assert.equal(url.pathname,'/api/v2/statements');assert.equal(url.searchParams.get('async'),'true');assert.match(url.searchParams.get('requestId'),/^[a-f0-9-]{36}$/);assert.equal(sent.body.timeout,3600);assert.equal(sent.body.parameters.STATEMENT_TIMEOUT_IN_SECONDS,undefined);assert.equal(sent.headers.authorization,'Bearer '+key);assert.equal(sent.headers['x-snowflake-authorization-token-type'],'PROGRAMMATIC_ACCESS_TOKEN');assert.equal(sent.headers['x-api-key'],undefined);
    assert.ok(!sent.body.statement.includes('DROP'));assert.match(sent.body.bindings['2'].value,/DROP TABLE/);assert.equal(sent.body.bindings['1'].value,'claude-sonnet-4-5');assert.equal(sent.body.warehouse,'COMPUTE_WH');
  }finally{await api.close();}
});
test('SQL 202 polls same-account validated handle and ignores server supplied URLs',async()=>{
  const api=await mockSQL({pending:true});try{await sqlCompletion(args(api));assert.deepEqual(api.calls.map(c=>c.method),['POST','GET']);assert.equal(api.calls[1].path,'/api/v2/statements/'+handle);}finally{await api.close();}
});
test('SQL abort cancels a pending statement on server and preserves local abort',async()=>{
  const api=await mockSQL({pending:true,slow:true});const controller=new AbortController();
  try{const task=sqlCompletion({...args(api),signal:controller.signal,pollMs:10000});while(!api.calls.length)await new Promise(r=>setTimeout(r,5));setTimeout(()=>controller.abort(),20);await assert.rejects(task,/abort/i);assert.ok(api.calls.some(c=>c.path.endsWith('/cancel')));}finally{await api.close();}
});
test('SQL errors and empty responses never count as connection success and never leak PAT',async()=>{
  for(const error of [{status:403,body:{code:'003001',message:'bad '+key}},{status:200,body:{code:'000904',message:'SQL failed '+key}},{status:200,body:{code:'090001',data:[[JSON.stringify({error:'denied '+key,value:null})]]}}]){
    const api=await mockSQL({error});try{await assert.rejects(sqlCompletion(args(api)),e=>!e.message.includes(key));}finally{await api.close();}
  }
  const api=await mockSQL({empty:true});try{await assert.rejects(testSnowflakeConnection(key,config,'claude-sonnet-4-5',api.url),/rỗng/);}finally{await api.close();}
  assert.ok(!redactSecret('PAT '+key,key).includes(key));
});
test('SQL chat forwards complete history and system while rejecting images and tool history',()=>{
  const text=sqlPrompt('RULE',[{role:'user',content:'hello'},{role:'assistant',content:[{type:'text',text:'prior'}]},{role:'user',content:'next'}]);assert.match(text,/RULE/);assert.match(text,/prior/);assert.match(text,/next/);
  for(const block of [{type:'image'},{type:'document'},{type:'tool_use'}])assert.throws(()=>sqlPrompt('',[{role:'user',content:[block]}]),/Chat văn bản/);
});
test('Engine SQL chat persists real transport result with one completed delta and correct usage',async()=>{
  const api=await mockSQL();try{const {store,session}=await fixture();const events=[];const engine=new Engine({store,getKey:()=>key,emit:e=>events.push(e),testBaseURL:api.url});await engine.run(session.id,'Hello');assert.equal(session.status,'done');assert.match(session.messages.at(-1).text,/SQL_MOCK_OK/);assert.equal(events.filter(e=>e.type==='delta').length,1);assert.equal(session.usage.output,8);await engine.run(session.id,'Follow up');assert.match(api.calls[1].body.bindings['2'].value,/SQL_MOCK_OK/);}finally{await api.close();}
});
test('SQL blocks binary attachments before sending any network request',async()=>{
  const api=await mockSQL();try{const {store,session}=await fixture();const engine=new Engine({store,getKey:()=>key,emit:()=>{},testBaseURL:api.url});await assert.rejects(engine.run(session.id,'Read image',[{kind:'image',data:'BASE64'}]),/ảnh\/PDF/);assert.equal(api.calls.length,0);assert.equal(session.messages.length,0);}finally{await api.close();}
});
test('Sessions cannot silently switch providers or Snowflake accounts',async()=>{
  const {store,session}=await fixture();const engine=new Engine({store,getKey:()=>key,emit:()=>{}});store.state.settings.snowflakeHost='https://other-account.snowflakecomputing.com';await assert.rejects(engine.run(session.id,'Hello'),/kết nối khác/);store.state.settings.provider='anthropic';await assert.rejects(engine.run(session.id,'Hello'),/kết nối khác/);assert.equal(session.messages.length,0);
});
test('Native Snowflake uses Messages SSE and tool approvals with bearer auth and no Anthropic-only parameters',async()=>{
  const api=await mockAPI();try{const {store,session}=await fixture('native');session.mode='work';session.folder=await fs.mkdtemp(path.resolve('test-results','sf-project-'));let engine;engine=new Engine({store,getKey:()=>key,testBaseURL:api.url+'/api/v2/cortex',emit:e=>{if(e.type==='approval')setTimeout(()=>engine.resolve(e.approval.id,true),5);}});await engine.run(session.id,'TEST_WRITE');assert.equal(session.status,'done');assert.match(await fs.readFile(path.join(session.folder,'notes.txt'),'utf8'),/integration test/);assert.equal(api.httpRequests[0].path,'/api/v2/cortex/v1/messages');assert.equal(api.httpRequests[0].headers.authorization,'Bearer '+key);assert.equal(api.httpRequests[0].headers['x-api-key'],undefined);assert.equal(api.requests[0].thinking,undefined);assert.equal(api.requests[0].output_config,undefined);assert.ok(api.requests[1].messages.at(-1).content.some(b=>b.type==='tool_result'));}finally{await api.close();}
});
test('Native connection test requires actual text response',async()=>{
  const api=await mockAPI();try{const result=await testSnowflakeConnection(key,{...config,snowflakeTransport:'native'},'claude-sonnet-4-5',api.url);assert.equal(result.ok,true);assert.equal(result.count,1);assert.match(result.response,/kiểm thử/);}finally{await api.close();}
});
