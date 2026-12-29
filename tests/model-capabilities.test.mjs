import test from 'node:test';import assert from 'node:assert/strict';
import {getModelCapabilities,buildModelRequest,responseExecution} from '../electron/model-capabilities.mjs';
import {nativeRequest,sqlCompletion} from '../electron/snowflake.mjs';import {mockSQL} from './mock-snowflake.mjs';
const config={snowflakeHost:'https://example.snowflakecomputing.com',snowflakeTransport:'sql',snowflakeWarehouse:''};const key='MOCK_PROVIDER_CAPABILITY_PAT_123456';
const response=value=>({status:200,body:{code:'090001',statementHandle:'12345678-abcd-1234-abcd-123456789abc',data:[[JSON.stringify(value)]]}});
const args=api=>({key,config,model:'claude-opus-5-5',system:'',messages:[{role:'user',content:'test'}],maxTokens:128000,effort:'max',testBaseURL:api.url});
test('SQL capability differentiates prompt effort from API effort and accepted output ceiling',()=>{
 const c=getModelCapabilities({provider:'snowflake',transport:'sql',model:'claude-opus-5-5',effort:'max',maxTokens:128000});assert.equal(c.effort.mode,'prompt');assert.equal(c.effort.effective,null);assert.equal(c.effort.requested,'max');assert.equal(c.tokens.effective,128000);assert.equal(c.tokens.verified,true);assert.equal(c.streaming,false);
 const unknown=getModelCapabilities({provider:'snowflake',transport:'sql',model:'claude-custom',maxTokens:128000});assert.equal(unknown.tokens.effective,8192);assert.equal(unknown.tokens.verified,false);
});
test('Anthropic current model sends exact effort and enough room for thinking without sampling controls',()=>{
 for(const effort of ['low','medium','high','xhigh','max']){const r=buildModelRequest({model:'claude-opus-5-5',max_tokens:128000,output_config:{effort},thinking:{type:'adaptive',display:'summarized'},temperature:0,top_p:0.9});assert.equal(r.output_config.effort,effort);assert.equal(r.max_tokens,128000);assert.deepEqual(r.thinking,{type:'adaptive'});assert.equal(r.temperature,undefined);assert.equal(r.top_p,undefined);}
});
test('Snowflake native preserves real effort and does not silently translate unsupported xhigh',()=>{
 const request={model:'claude-opus-5-5',max_tokens:128000,output_config:{effort:'max'},thinking:{type:'adaptive'},messages:[]};const r=nativeRequest(request);assert.equal(r.output_config.effort,'max');assert.equal(r.thinking.type,'adaptive');assert.equal(r.max_tokens,128000);assert.throws(()=>nativeRequest({...request,output_config:{effort:'xhigh'}}),/không tự thay/);
});
test('Legacy models do not receive invalid adaptive thinking or an unsupported effort parameter',()=>{
 for(const model of ['claude-sonnet-4-5','claude-haiku-4-5']){const c=getModelCapabilities({model,effort:'high',maxTokens:128000});assert.equal(c.effort.mode,'unsupported');assert.equal(c.effort.effective,null);const r=buildModelRequest({model,max_tokens:128000,thinking:{type:'adaptive'},output_config:{effort:'high'}});assert.equal(r.thinking,undefined);assert.equal(r.output_config,undefined);assert.equal(r.max_tokens,64000);}
 const r=buildModelRequest({model:'claude-opus-4-5',max_tokens:64000,output_config:{effort:'high'}});assert.equal(r.output_config.effort,'high');assert.equal(r.thinking,undefined);
});
test('Metadata distinguishes provider identity from a requested alias and rejects model substitution',()=>{
 const a=responseExecution({response:{model:'claude-sonnet-4-5-20250929'},requestedModel:'claude-sonnet-4-5',provider:'anthropic',transport:'native'});assert.equal(a.modelVerified,true);
 const b=responseExecution({response:{},requestedModel:'claude-opus-5-5',provider:'snowflake',transport:'sql'});assert.equal(b.modelVerified,false);assert.equal(b.returnedModel,null);assert.equal(b.effort.effective,null);
 assert.throws(()=>responseExecution({response:{model:'claude-haiku-5-5'},requestedModel:'claude-opus-5-5',provider:'snowflake',transport:'sql'}),/khác model/);
});
test('SQL sends 128K ceiling, keeps provider metadata and never claims SQL effort API support',async()=>{
 const api=await mockSQL({error:response({model:'claude-opus-5-5',choices:[{messages:'OK'}],usage:{prompt_tokens:9,completion_tokens:2}})});try{const r=await sqlCompletion(args(api));assert.equal(api.calls[0].body.bindings['3'].value,'128000');assert.equal(r.model,'claude-opus-5-5');assert.equal(r.execution.modelVerified,true);assert.equal(r.execution.effort.requested,'max');assert.equal(r.execution.effort.effective,null);assert.equal(r.execution.tokens.effective,128000);assert.equal(r.execution.statementHandle,'12345678-abcd-1234-abcd-123456789abc');assert.equal(r.usage.output_tokens,2);}finally{await api.close();}
});
test('A substituted provider model never yields executable tools',async()=>{
 const value={model:'claude-haiku-5-5',structured_output:[{raw_message:{message:'',calls:[{name:'write_file',arguments_json:'{"path":"oops.txt","content":"oops"}'}]}}]};const api=await mockSQL({error:response(value)});try{await assert.rejects(sqlCompletion({...args(api),tools:[{name:'write_file',input_schema:{type:'object',properties:{path:{type:'string'},content:{type:'string'}},required:['path','content']}}]}),/khác model/);assert.equal(api.calls.length,1);}finally{await api.close();}
});
test('Unknown model capability stays unverified and invalid token/effort inputs fail explicitly',()=>{
 const c=getModelCapabilities({model:'claude-custom',provider:'anthropic',transport:'native'});assert.equal(c.effort.mode,'unknown');assert.equal(c.tokens.verified,false);
 for(const maxTokens of [-1,0,NaN,Infinity,128001,1.1])assert.throws(()=>getModelCapabilities({model:'claude-opus-5-5',maxTokens}));assert.throws(()=>getModelCapabilities({model:'claude-opus-5-5',effort:'extreme'}));
});
