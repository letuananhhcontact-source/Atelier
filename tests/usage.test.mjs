import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {UsageService, localTokens, parseUsage, readUsageRows, usageQueries} from '../electron/usage.mjs';

const key = 'MOCK_USAGE_PAT_NOT_REAL_1234567890';
const config = {provider:'snowflake',snowflakeHost:'https://usage-test.snowflakecomputing.com',snowflakeRole:'USAGE_READER',snowflakeWarehouse:'COMPUTE_WH'};
const handle = '12345678-abcd-1234-abcd-123456789abc';
const balanceRow = {ORGANIZATION_NAME:'TEST_ORG',CONTRACT_NUMBER:'TEST_CONTRACT',AS_OF:'2026-11-02',CURRENCY:'USD',FREE_USAGE_BALANCE:'321.45',CAPACITY_BALANCE:'0',ROLLOVER_BALANCE:'0'};
const consumptionRow = {CURRENCY:'USD',AMOUNT:'78.55',ROWS_REPORTED:'2',PERIOD_START:'2026-11-01',PERIOD_END:'2026-11-02'};
const creditsRow = {USED:'23.875',ROWS_REPORTED:'2',PERIOD_START:'2026-11-01',PERIOD_END:'2026-11-02'};
const complete = () => ({balance:[{...balanceRow}],consumption:[{...consumptionRow}],credits:[{...creditsRow}]});
const rowsFor = statement => structuredClone(complete()[Object.keys(usageQueries).find(name=>usageQueries[name]===statement)]);
const session = (provider, host, input, output) => ({provider,snowflakeHost:host,usage:{input,output}});

function resultTable(rows, names = Object.keys(rows[0] || {}), numRows = rows.length) {
  return {data:rows.map(row=>names.map(name=>row[name])),resultSetMetaData:{numRows,rowType:names.map(name=>({name}))}};
}

async function peer(handler) {
  const calls = [], errors = [];
  const server = http.createServer(async (req,res) => {
    try {
      const buffers=[];
      for await (const chunk of req) buffers.push(chunk);
      const raw=Buffer.concat(buffers).toString();
      const call={method:req.method,path:req.url,headers:req.headers,body:raw?JSON.parse(raw):undefined};
      calls.push(call);
      const json=(status,value,headers={})=>{res.writeHead(status,{'content-type':'application/json',...headers});res.end(JSON.stringify(value));};
      await handler(call,json,res);
    } catch(error) {
      errors.push(error);
      if(!res.headersSent)res.writeHead(500,{'content-type':'application/json'});
      res.end(JSON.stringify({message:'Mock fixture failed'}));
    }
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  return {calls,errors,url:'http://127.0.0.1:'+server.address().port,async close(){await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});assert.deepEqual(errors,[]);}};
}
const readerArgs = api => ({key,config,statement:usageQueries.balance,testBaseURL:api.url,pollMs:1,timeoutMs:2000});

test('Usage distinguishes measured zero from missing/null balance and zero reported usage',()=>{
  const zero=parseUsage({balance:[{...balanceRow,FREE_USAGE_BALANCE:'0',CAPACITY_BALANCE:null}],consumption:[{...consumptionRow,AMOUNT:'0'}],credits:[{...creditsRow,USED:'0'}]});
  assert.equal(zero.balance.amount,0);assert.equal(zero.balance.kind,'promotional');
  assert.equal(zero.consumption.amount,0);assert.equal(zero.computeCredits.used,0);assert.equal(zero.status,'ready');
  const unknown=parseUsage({balance:[{...balanceRow,FREE_USAGE_BALANCE:null,CAPACITY_BALANCE:null}],consumption:[{...consumptionRow,AMOUNT:null}],credits:[{...creditsRow,USED:null}]});
  assert.equal(unknown.balance,null);assert.equal(unknown.consumption,null);assert.equal(unknown.computeCredits,null);assert.equal(unknown.status,'unavailable');
  assert.equal(parseUsage({credits:[{...creditsRow,USED:'0',ROWS_REPORTED:'0'}]}).computeCredits,null);
});

test('Usage never fabricates a 400 USD grant or converts Snowflake credit units into currency',()=>{
  const absent=parseUsage({balance:[],consumption:[],credits:[]});
  assert.equal(absent.balance,null);assert.equal(absent.status,'unavailable');
  const metered=parseUsage({credits:[creditsRow]});
  assert.equal(metered.computeCredits.used,23.875);assert.equal(metered.balance,null);assert.equal(metered.consumption,null);
  assert.equal(metered.computeCredits.currency,undefined);assert.equal(metered.status,'partial');
  assert.match(metered.notes.join(' '),/khác USD/);
});

test('Usage refuses to sum multiple contracts and keeps prepaid/rollover separate from promotional balance',()=>{
  const multi=parseUsage({balance:[balanceRow,{...balanceRow,CONTRACT_NUMBER:'SECOND',FREE_USAGE_BALANCE:'100'}]});
  assert.equal(multi.balance,null);assert.match(multi.notes.join(' '),/nhiều hợp đồng/);
  const separate=parseUsage({balance:[{...balanceRow,CAPACITY_BALANCE:'500',ROLLOVER_BALANCE:'25'}]});
  assert.equal(separate.balance.amount,321.45);assert.equal(separate.balance.scope,'organization');
  assert.equal(separate.balance.delayHours,72);assert.match(separate.notes.join(' '),/500 USD/);assert.match(separate.notes.join(' '),/25 USD/);
  const prepaid=parseUsage({balance:[{...balanceRow,FREE_USAGE_BALANCE:null,CAPACITY_BALANCE:'500'}]});
  assert.equal(prepaid.balance.kind,'capacity');assert.equal(prepaid.balance.amount,500);
});

test('Usage keeps distinct currencies separate and rejects unusable money metadata',()=>{
  const multi=parseUsage({consumption:[consumptionRow,{...consumptionRow,CURRENCY:'EUR',AMOUNT:'99'}]});
  assert.equal(multi.consumption,null);assert.match(multi.notes.join(' '),/nhiều loại tiền tệ/);
  for(const row of [{...balanceRow,FREE_USAGE_BALANCE:'Infinity',CAPACITY_BALANCE:null},{...balanceRow,CURRENCY:'$'},{...balanceRow,AS_OF:'unknown'}])assert.equal(parseUsage({balance:[row]}).balance,null);
  const euro=parseUsage({balance:[{...balanceRow,CURRENCY:'EUR'}]});
  assert.equal(euro.balance.currency,'EUR');assert.equal(euro.balance.amount,321.45);
});

test('Local token totals include only the configured provider/account and clamp unusable values',()=>{
  const sessions=[session('snowflake',config.snowflakeHost,'12',8),session('snowflake',config.snowflakeHost,-7,Infinity),session('snowflake','https://other.snowflakecomputing.com',900,900),session('anthropic','',100,200)];
  assert.deepEqual(localTokens(sessions,config),{input:12,output:8,sessions:2});
  assert.deepEqual(localTokens(sessions,{provider:'anthropic'}),{input:100,output:200,sessions:1});
});

test('Unsupported providers and missing PAT never query a billing backend or invent balance',async()=>{
  let calls=0;const service=new UsageService({read:async()=>{calls++;throw new Error('must not run');}});
  for(const args of [{key,config:{provider:'anthropic'}},{key:'',config}]){
    const result=await service.get(args);assert.equal(result.status,'unavailable');assert.equal(result.balance,null);assert.equal(result.updatedAt,null);
  }
  assert.equal(calls,0);
});

test('Usage cache refreshes explicitly/at expiry, returns isolated snapshots, and recalculates local tokens',async()=>{
  let calls=0,now=Date.parse('2026-11-04T00:00:00Z');
  const service=new UsageService({ttlMs:1000,now:()=>now,read:async({statement})=>{calls++;return rowsFor(statement);}});
  const first=await service.get({key,config});assert.equal(calls,3);assert.equal(first.cached,false);
  first.balance.amount=999;first.notes.push('caller mutation');
  const cached=await service.get({key,config,sessions:[session('snowflake',config.snowflakeHost,10,20)]});
  assert.equal(calls,3);assert.equal(cached.cached,true);assert.equal(cached.balance.amount,321.45);assert.ok(!cached.notes.includes('caller mutation'));
  assert.deepEqual(cached.appTokens,{input:10,output:20,sessions:1});
  await service.get({key,config,refresh:true});assert.equal(calls,6);
  now+=1000;await service.get({key,config});assert.equal(calls,9);
});

test('Concurrent Usage and refresh requests deduplicate the same network read with caller-local token totals',async()=>{
  let release,calls=0;const gate=new Promise(resolve=>{release=resolve;});
  const service=new UsageService({read:async({statement})=>{calls++;await gate;return rowsFor(statement);}});
  const first=service.get({key,config,sessions:[session('snowflake',config.snowflakeHost,1,2)]});
  const second=service.get({key,config,refresh:true,sessions:[session('snowflake',config.snowflakeHost,3,4)]});
  assert.equal(calls,3);release();const [a,b]=await Promise.all([first,second]);
  assert.equal(calls,3);assert.equal(a.appTokens.input,1);assert.equal(b.appTokens.input,3);
  a.balance.amount=0;assert.equal(b.balance.amount,321.45);
});

test('Usage cached results are isolated by account, PAT, role, warehouse and test endpoint',async()=>{
  let calls=0;const service=new UsageService({read:async({statement})=>{calls++;return rowsFor(statement);}});
  const variants=[{key,config},{key,config:{...config,snowflakeHost:'https://different.snowflakecomputing.com'}},{key:key+'_SECOND',config},{key,config:{...config,snowflakeRole:'SECOND_ROLE'}},{key,config:{...config,snowflakeWarehouse:'SECOND_WH'}},{key,config,testBaseURL:'http://127.0.0.1:12345'}];
  for(const args of variants){const result=await service.get(args);assert.equal(result.cached,false);}
  assert.equal(calls,variants.length*3);
  assert.equal((await service.get({key,config})).cached,true);assert.equal(calls,variants.length*3);
});

test('Usage failures are independently reported, redact fake PATs and do not leak credentials in results',async()=>{
  const service=new UsageService({read:async({statement})=>{
    if(statement===usageQueries.balance){const error=new Error('mock error '+key);error.code='TEST_ERROR';throw error;}
    if(statement===usageQueries.consumption){const error=new Error('bad token '+key);error.status=401;throw error;}
    return [creditsRow];
  }});
  const result=await service.get({key,config});
  assert.equal(result.status,'partial');assert.equal(result.balance,null);assert.equal(result.consumption,null);assert.equal(result.computeCredits.used,23.875);
  assert.ok(!JSON.stringify(result).includes(key));assert.match(result.notes.join(' '),/đã ẩn khóa/);assert.match(result.notes.join(' '),/PAT bị từ chối/);
  const denied=new UsageService({read:async()=>{throw new Error('SQL compilation error: not authorized '+key);}});
  const blocked=await denied.get({key,config});assert.equal(blocked.status,'unavailable');assert.match(blocked.notes.join(' '),/chưa có quyền/);assert.ok(!JSON.stringify(blocked).includes(key));
});

test('Usage SQL reader accepts only fixed statements, sends explicit PAT/context, and maps column aliases',async()=>{
  const api=await peer((_call,json)=>json(200,resultTable([{currency:'USD',free_usage_balance:'0'}])));
  try{
    await assert.rejects(readUsageRows({...readerArgs(api),statement:'SELECT CURRENT_USER()'}),/định sẵn/);
    await assert.rejects(readUsageRows({...readerArgs(api),statement:usageQueries.balance+'; DROP DATABASE personal'}),/định sẵn/);
    assert.equal(api.calls.length,0);
    const result=await readUsageRows(readerArgs(api));assert.deepEqual(result,[{CURRENCY:'USD',FREE_USAGE_BALANCE:'0'}]);
    const call=api.calls[0];assert.equal(call.method,'POST');assert.equal(call.path,'/api/v2/statements');
    assert.equal(call.headers.authorization,'Bearer '+key);assert.equal(call.headers['x-snowflake-authorization-token-type'],'PROGRAMMATIC_ACCESS_TOKEN');assert.equal(call.headers['x-api-key'],undefined);
    assert.equal(call.body.statement,usageQueries.balance);assert.equal(call.body.role,config.snowflakeRole);assert.equal(call.body.warehouse,config.snowflakeWarehouse);
    assert.deepEqual(call.body.parameters,{QUERY_TAG:'atelier-usage-readonly',TIMEZONE:'UTC'});
  }finally{await api.close();}
});

test('Usage reader polls a validated 202 handle on the same endpoint and ignores supplied status URLs',async()=>{
  const api=await peer((call,json)=>call.method==='POST'?json(202,{statementHandle:handle,statementStatusUrl:'https://evil.invalid/token'}):json(200,resultTable([balanceRow])));
  try{assert.deepEqual(await readUsageRows(readerArgs(api)),[balanceRow]);assert.deepEqual(api.calls.map(c=>[c.method,c.path]),[['POST','/api/v2/statements'],['GET','/api/v2/statements/'+handle]]);}
  finally{await api.close();}
});

test('Usage reader refuses missing, URL and traversal statement handles without a follow-up request',async()=>{
  for(const statementHandle of [undefined,'https://evil.invalid/statement','../../other','not-a-uuid']){
    const api=await peer((_call,json)=>json(202,{statementHandle}));
    try{await assert.rejects(readUsageRows(readerArgs(api)),/handle.*không hợp lệ/);assert.equal(api.calls.length,1);}
    finally{await api.close();}
  }
});

test('Usage reader rejects incomplete partitions, malformed tables and provider errors with secret-safe messages',async()=>{
  const cases=[{status:200,body:resultTable([balanceRow],Object.keys(balanceRow),2),pattern:/chưa trả đủ/},{status:200,body:{data:[[1]]},pattern:/cấu trúc bảng/},{status:403,body:{code:'002003',message:'not authorized '+key},pattern:/not authorized/}];
  for(const item of cases){const api=await peer((_call,json)=>json(item.status,item.body));try{await assert.rejects(readUsageRows(readerArgs(api)),error=>{assert.match(error.message,item.pattern);assert.ok(!error.message.includes(key));return true;});}finally{await api.close();}}
});

test('Usage reader refuses HTTP redirects rather than forwarding its PAT to a second endpoint',async()=>{
  const target=await peer((_call,json)=>json(200,resultTable([balanceRow])));
  const origin=await peer((_call,json)=>json(302,{}, {location:target.url+'/collect'}));
  try{await assert.rejects(readUsageRows(readerArgs(origin)),/fetch failed|redirect/i);assert.equal(origin.calls.length,1);assert.equal(target.calls.length,0);}
  finally{await origin.close();await target.close();}
});
