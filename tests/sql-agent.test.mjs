import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {parseAgentResponse,agentFormat} from '../electron/sql-agent.mjs';
import {selectSnowflakeTransport,connectionConfig} from '../electron/snowflake.mjs';
import {toolDefs} from '../electron/tools.mjs';
import {Store} from '../electron/store.mjs';
import {Engine} from '../electron/engine.mjs';
import {mockSQL} from './mock-snowflake.mjs';
import {mockAPI} from './mock-api.mjs';
const key='MOCK_SQL_AGENT_PAT_1234567890';
const config=connectionConfig({provider:'snowflake',snowflakeHost:'https://example.snowflakecomputing.com',snowflakeTransport:'auto'});
const call=(name,args)=>({name,arguments_json:JSON.stringify(args)});
async function fixture(){await fs.mkdir('test-results',{recursive:true});const root=await fs.mkdtemp(path.resolve('test-results','sql-agent-'));const store=new Store(path.join(root,'data'));Object.assign(store.state.settings,{autoFolders:false,permissionMode:'default',workspaceRoot:path.join(root,'workspaces')});Object.assign(store.state.settings,config,{model:'claude-opus-5-5',maxSteps:3});const session=store.createSession('work');session.folder=path.join(root,'project');await fs.mkdir(session.folder);return{root,store,session};}

test('Structured output protocol validates complete action batch before any tool is returned',()=>{
  const response={message:'Working',calls:[call('list_files',{}),call('write_file',{path:'note.md',content:'hello'})]};
  const parsed=parseAgentResponse(response,toolDefs);assert.equal(parsed.stop_reason,'tool_use');assert.equal(parsed.content.filter(c=>c.type==='tool_use').length,2);
  for(const calls of [[call('unknown',{})],[call('write_file',{path:'x'})],[call('run_command',{command:42})],[call('list_files',{}),call('write_file',{path:'x',content:'ok',extra:'bad'})],Array.from({length:9},()=>call('list_files',{}))])assert.throws(()=>parseAgentResponse({message:'',calls},toolDefs));
  assert.throws(()=>parseAgentResponse({message:'',calls:[{name:'write_file',arguments_json:'{"__proto__":{"evil":true},"path":"x","content":"x"}'}]},toolDefs));
  assert.throws(()=>parseAgentResponse('{bad JSON',toolDefs));assert.throws(()=>parseAgentResponse({message:'',calls:[],extra:'bad'},toolDefs));
  assert.ok(agentFormat(toolDefs).schema.properties.calls.items.properties.name.enum.includes('write_file'));
});
test('Auto routing falls back only on explicit 003001 and caches account gate across modes/models',async()=>{
  const api=await mockSQL();try{
    const first=await selectSnowflakeTransport({key,config,model:'claude-opus-5-5',testBaseURL:api.url});assert.equal(first.transport,'sql');assert.match(first.note,/003001/);
    const second=await selectSnowflakeTransport({key,config,model:'claude-sonnet-4-5',testBaseURL:api.url});assert.equal(second.transport,'sql');assert.equal(api.calls.length,1);
    await selectSnowflakeTransport({key,config,model:'claude-opus-5-5',testBaseURL:api.url,force:true});assert.equal(api.calls.length,2);
  }finally{await api.close();}
});
test('Auto routing does not hide invalid PATs, throttling or unrelated permission failures',async()=>{
  for(const [nativeStatus,nativeCode] of [[401,'INVALID_TOKEN'],[429,'LIMIT'],[403,'OTHER_DENIAL'],[404,'NOT_FOUND']]){
    const api=await mockSQL({nativeStatus,nativeCode});try{await assert.rejects(selectSnowflakeTransport({key,config,model:'claude-opus-5-5',testBaseURL:api.url,force:true}));assert.equal(api.calls.length,1);}finally{await api.close();}
  }
});
test('Auto routing chooses native Messages when actual native text is available',async()=>{
  const api=await mockAPI();try{const route=await selectSnowflakeTransport({key,config,model:'claude-opus-5-5',testBaseURL:api.url,force:true});assert.equal(route.transport,'native');}finally{await api.close();}
});
test('SQL Work requests approval, writes an actual file, returns tool result and finishes',async()=>{
  const api=await mockSQL({agent:true});try{const f=await fixture();let engine,approvals=0;engine=new Engine({store:f.store,getKey:()=>key,testBaseURL:api.url,emit:e=>{if(e.type==='approval'){approvals++;setTimeout(()=>engine.resolve(e.approval.id,true),5);}}});await engine.run(f.session.id,'TEST_WRITE');assert.equal(f.session.status,'done');assert.equal(f.session.transportUsed,'sql');assert.equal(approvals,1);assert.match(await fs.readFile(path.join(f.session.folder,'sql-note.txt'),'utf8'),/SQL agent/);assert.match(f.session.messages.at(-1).text,/SQL_MOCK_WORK_DONE/);assert.ok(api.calls.some(c=>c.body?.bindings?.['4']));assert.equal(f.session.usage.output,40);}finally{await api.close();}
});
test('Denied SQL tool is reported to Claude and creates no file',async()=>{
  const api=await mockSQL({agent:true});try{const f=await fixture();let engine;engine=new Engine({store:f.store,getKey:()=>key,testBaseURL:api.url,emit:e=>{if(e.type==='approval')setTimeout(()=>engine.resolve(e.approval.id,false),5);}});await engine.run(f.session.id,'TEST_WRITE');await assert.rejects(fs.access(path.join(f.session.folder,'sql-note.txt')));assert.equal(f.session.status,'done');assert.ok(f.session.apiMessages.some(m=>Array.isArray(m.content)&&m.content.some(b=>b.type==='tool_result'&&b.is_error)));}finally{await api.close();}
});
test('SQL Code executes approved PowerShell and shows actual output',async()=>{
  const api=await mockSQL({agent:true});try{const f=await fixture();f.session.mode='code';let engine;engine=new Engine({store:f.store,getKey:()=>key,testBaseURL:api.url,emit:e=>{if(e.type==='approval')setTimeout(()=>engine.resolve(e.approval.id,true),5);}});await engine.run(f.session.id,'TEST_COMMAND');assert.equal(f.session.status,'done');assert.ok(f.session.messages.some(m=>m.tools?.some(t=>t.result?.includes('SQL_AGENT_COMMAND_OK'))));}finally{await api.close();}
});
test('Unknown SQL action fails closed, stop cancels approval and max steps still limits runs',async()=>{
  const api=await mockSQL({agent:true});try{const f=await fixture();let engine=new Engine({store:f.store,getKey:()=>key,testBaseURL:api.url,emit:()=>{}});await engine.run(f.session.id,'TEST_INVALID_TOOL');assert.equal(f.session.status,'error');assert.equal(f.session.revisions.length,0);
    const s=f.store.createSession('work');s.folder=f.session.folder;engine=new Engine({store:f.store,getKey:()=>key,testBaseURL:api.url,emit:e=>{if(e.type==='approval')setTimeout(()=>engine.cancel(s.id),5);}});await engine.run(s.id,'TEST_WRITE');assert.equal(s.status,'stopped');await assert.rejects(fs.access(path.join(s.folder,'sql-note.txt')));
    const loop=f.store.createSession('work');loop.folder=s.folder;await engine.run(loop.id,'LOOP_FOREVER');assert.equal(loop.status,'limited');
  }finally{await api.close();}
});
