import test from 'node:test';import assert from 'node:assert/strict';import {mockSQL} from './mock-snowflake.mjs';import {sqlCompletion} from '../electron/snowflake.mjs';
const key='MOCK_EMPTY_PAT_123456789';const base={key,config:{snowflakeHost:'https://fixture.snowflakecomputing.com'},model:'claude-opus-5-5',system:'',messages:[{role:'user',content:'test'}],maxTokens:8192};
const tool={name:'write_file',input_schema:{type:'object',properties:{path:{type:'string'},content:{type:'string'}},required:['path','content'],additionalProperties:false}};
async function reply(value,tools){const api=await mockSQL({error:{status:200,body:{code:'090001',data:[[JSON.stringify(value)]]}}});try{const result=await sqlCompletion({...base,testBaseURL:api.url,tools});assert.match(api.calls[0].body.statement,/return_error_details => TRUE/);return result;}finally{await api.close();}}
test('AI_COMPLETE error wrapper exposes real provider error without exposing the PAT',async()=>{
 await assert.rejects(reply({value:null,error:'max output tokens exceeded '+key}),e=>/max output tokens exceeded/.test(e.message)&&!e.message.includes(key));
});
test('AI_COMPLETE wrapped text envelope supports object and serialized value',async()=>{
 const value={choices:[{messages:'WRAPPED_OK'}],usage:{prompt_tokens:2,completion_tokens:3}};
 for(const input of [value,JSON.stringify(value)]){const r=await reply({value:input,error:null});assert.equal(r.content[0].text,'WRAPPED_OK');assert.equal(r.usage.output_tokens,3);}
});
test('AI_COMPLETE wrapped structured output is validated before tool execution',async()=>{
 const value={structured_output:[{raw_message:{message:'Creating file',calls:[{name:'write_file',arguments_json:JSON.stringify({path:'index.html',content:'<h1>OK</h1>'})}]}}],usage:{prompt_tokens:3,completion_tokens:5}};
 for(const input of [value,JSON.stringify(value)]){const r=await reply({value:input,error:null},[tool]);assert.equal(r.stop_reason,'tool_use');assert.equal(r.content[1].input.path,'index.html');}
 await assert.rejects(reply({error:null,value:{structured_output:[{raw_message:{message:'',calls:[{name:'write_file',arguments_json:'invalid'}]}}]}},[tool]),/JSON/);
});

test('Truncated provider JSON regenerates once with smaller output before returning executable tools',async()=>{
 const http=await import('node:http');let count=0;const requests=[];
 const api=http.createServer(async(req,res)=>{let text='';for await(const b of req)text+=b;requests.push(JSON.parse(text));count++;res.setHeader('content-type','application/json');const value=count===1?{value:null,error:'json mode output validation error: unexpected end of JSON input'}:{value:{structured_output:[{raw_message:{message:'',calls:[{name:'write_file',arguments_json:JSON.stringify({path:'part.js',content:'const x=1;'})}]}}]},error:null};res.end(JSON.stringify({code:'090001',data:[[JSON.stringify(value)]]}));});await new Promise(r=>api.listen(0,'127.0.0.1',r));
 try{const r=await sqlCompletion({...base,testBaseURL:'http://127.0.0.1:'+api.address().port,tools:[tool]});assert.equal(count,2);assert.equal(r.content.filter(b=>b.type==='tool_use').length,1);assert.match(requests[1].bindings['2'].value,/NO tool from it ran/);assert.match(requests[0].bindings['2'].value,/Output budget: 8192/);}finally{api.closeAllConnections();await new Promise(r=>api.close(r));}
});
test('Persistent truncated output stops after one regeneration',async()=>{
 const api=await mockSQL({error:{status:200,body:{code:'090001',data:[[JSON.stringify({value:null,error:'json mode output validation error: unexpected end of JSON input'})]]}}});
 try{await assert.rejects(sqlCompletion({...base,testBaseURL:api.url,tools:[tool]}),/unexpected end/);assert.equal(api.calls.length,2);}finally{await api.close();}
});
