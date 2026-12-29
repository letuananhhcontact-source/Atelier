import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {sqlCompletion,snowflakeError} from '../electron/snowflake.mjs';
const handle='12345678-abcd-1234-abcd-123456789abc';
const base={key:'MOCK_TIMEOUT_PAT_123456789',config:{snowflakeHost:'https://test.snowflakecomputing.com',snowflakeWarehouse:''},model:'claude-sonnet-4-5',system:'',messages:[{role:'user',content:'test'}],pollMs:20};
async function server({duration=0,omitHandle=false}={}){
 let start,body,cancelled=false,polls=0;
 const api=http.createServer(async(req,res)=>{
  let text='';for await(const b of req)text+=b;res.setHeader('content-type','application/json');
  if(req.url.endsWith('/cancel')){cancelled=true;res.end('{}');return;}
  if(req.method==='POST'){start=Date.now();body=JSON.parse(text);assert.match(req.url,/async=true/);res.writeHead(202);res.end(JSON.stringify({statementHandle:handle}));return;}
  polls++;
  if(Date.now()-start<duration){res.writeHead(202);res.end(JSON.stringify(omitHandle?{}:{statementHandle:handle}));return;}
  res.end(JSON.stringify({code:'090001',data:[[JSON.stringify({choices:[{messages:'LONG_COMPLETION_OK'}]})]]}));
 });await new Promise(r=>api.listen(0,'127.0.0.1',r));
 return {url:'http://127.0.0.1:'+api.address().port,get body(){return body},get cancelled(){return cancelled},get polls(){return polls},close:()=>new Promise(r=>{api.closeAllConnections();api.close(r)})};
}
test('SQL inference survives beyond the old 60-second server deadline',{timeout:80000},async()=>{
 const api=await server({duration:61000,omitHandle:true});try{
  const result=await sqlCompletion({...base,testBaseURL:api.url,pollMs:1000});
  assert.equal(result.content[0].text,'LONG_COMPLETION_OK');assert.equal(api.body.timeout,3600);assert.equal(api.body.parameters.STATEMENT_TIMEOUT_IN_SECONDS,undefined);assert(api.polls>50);assert.equal(api.cancelled,false);
 }finally{await api.close();}
});
test('Local wait deadline preserves the query instead of cancelling useful inference',async()=>{
 const api=await server({duration:10000,omitHandle:true});try{await assert.rejects(sqlCompletion({...base,testBaseURL:api.url,timeoutMs:150}),/đã lưu truy vấn/);assert.equal(api.cancelled,false);assert.equal(api.body.timeout,3600);}finally{await api.close();}
});
test('Warehouse deadline has an actionable error and timeout inputs are bounded',async()=>{
 assert.match(snowflakeError(new Error('Statement reached its statement or warehouse timeout of 60 second(s) and was canceled.')),/STATEMENT_TIMEOUT_IN_SECONDS/);
 for(const timeoutMs of [0,-1,NaN,Infinity])await assert.rejects(sqlCompletion({...base,timeoutMs}),/không hợp lệ/);
});
