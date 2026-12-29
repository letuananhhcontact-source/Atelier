import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {databricksClient,databricksContent} from '../electron/databricks.mjs';
import {Store} from '../electron/store.mjs';
import {Engine} from '../electron/engine.mjs';
const model='databricks-qwen35-122b-a10b',host='https://dbc-test.cloud.databricks.com';
const sse=chunks=>chunks.map(delta=>'data: '+JSON.stringify({model:'qwen35-122b-a10b',choices:[{delta}]})+'\n\n').join('')+'data: [DONE]\n\n';

test('String, null, structured text and mixed reasoning blocks keep exact Unicode text without object coercion',()=>{
 assert.deepEqual(databricksContent(null),{text:'',reasoning:false});
 assert.deepEqual(databricksContent('Nguyên văn'),{text:'Nguyên văn',reasoning:false});
 assert.deepEqual(databricksContent([{type:'reasoning',summary:[{type:'text',text:'PRIVATE REASONING'}]},{type:'text',text:'Xin '},{type:'text',text:'chào 🌏'},null]),{text:'Xin chào 🌏',reasoning:true});
 assert.equal(databricksContent({type:'text',text:'[object Object] là một chuỗi được trích dẫn'}).text,'[object Object] là một chuỗi được trích dẫn');
 for(const value of [{unexpected:'payload'},23,{type:'text',text:{value:'bad'}}])assert.throws(()=>databricksContent(value),/định dạng/);
});

test('Fragmented structured SSE streams only answer text, signals reasoning and retains complete tool calls',async()=>{
 const body=sse([{content:[{type:'reasoning',summary:[{type:'text',text:'PRIVATE'}]}]},{content:[{type:'text',text:'Xin '}]},{content:{type:'text',text:'chào 🌏'},tool_calls:[{index:0,id:'probe',function:{name:'read_file',arguments:'{"path":"probe.txt"}'}}]}]);
 const bytes=new TextEncoder().encode(body);
 const stream=databricksClient('test',{databricksHost:host},async()=>new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.slice(i,i+7));c.close();}}))).messages.stream({model,messages:[]});
 let visible='';const statuses=[];stream.on('text',text=>{assert.equal(typeof text,'string');visible+=text;});stream.on('status',s=>statuses.push(s.phase));
 const response=await stream.finalMessage();assert.equal(visible,'Xin chào 🌏');assert.equal(response.content[0].text,visible);assert.deepEqual(response.content[1].input,{path:'probe.txt'});assert(statuses.includes('reasoning'));assert(!visible.includes('PRIVATE'));
});

test('Unknown content fails explicitly without displaying object text or executing a tool',async()=>{
 const stream=databricksClient('test',{databricksHost:host},async()=>new Response(sse([{content:[{unexpected:'payload'}],tool_calls:[{index:0,id:'probe',function:{name:'write_file',arguments:'{}'}}]}]))).messages.stream({model,messages:[]});let visible='';stream.on('text',t=>visible+=t);await assert.rejects(()=>stream.finalMessage(),/định dạng/);assert.equal(visible,'');
});

test('Structured Databricks answer renders and persists as text, then reaches the next request intact',async()=>{
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'atelier-db-content-'));const store=new Store(folder);Object.assign(store.state.settings,{provider:'databricks',databricksHost:host,model,webSearch:false,mcpServers:{}});const session=store.createSession('chat');
 const original=globalThis.fetch;let calls=0;const events=[];
 globalThis.fetch=async(_u,init)=>{const request=JSON.parse(init.body);if(calls++)assert(request.messages.some(m=>m.role==='assistant'&&m.content==='Xin chào từ Qwen.'));return new Response(sse([{content:[{type:'reasoning',summary:[]}]},{content:[{type:'text',text:'Xin chào '}]},{content:[{type:'text',text:'từ Qwen.'}]}]));};
 try{const engine=new Engine({store,getKey:()=> 'test',emit:e=>events.push(e)});await engine.run(session.id,'Chào');assert.equal(session.status,'done',session.error);assert.equal(session.messages.at(-1).text,'Xin chào từ Qwen.');assert.equal(session.apiMessages.at(-1).content[0].text,'Xin chào từ Qwen.');assert(!events.some(e=>e.type==='delta'&&e.text?.includes('[object Object]')));await engine.run(session.id,'Tiếp');assert.equal(session.status,'done',session.error);assert.equal(calls,2);}finally{globalThis.fetch=original;await fs.rm(folder,{recursive:true,force:true});}
});
