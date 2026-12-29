import {_electron as electron} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';

// The billing values are labelled fixture data; no real account or credit is used.
const root=await fs.mkdtemp(path.resolve('test-results','usage-ui-'));
const calls=[];let mode='ready';
const rowset=rows=>{const names=rows.length?Object.keys(rows[0]):[];return{code:'090001',resultSetMetaData:{numRows:rows.length,rowType:names.map(name=>({name,type:'text'}))},data:rows.map(row=>names.map(name=>row[name]===null?null:String(row[name])))};};
const mock=http.createServer(async(req,res)=>{
  let text='';for await(const chunk of req)text+=chunk;const body=text?JSON.parse(text):{};
  const statement=body.statement||'';const kind=statement.includes('REMAINING_BALANCE_DAILY')?'balance':statement.includes('USAGE_IN_CURRENCY_DAILY')?'consumption':statement.includes('METERING_DAILY_HISTORY')?'credits':'unknown';
  calls.push({method:req.method,path:req.url,kind,mode});res.setHeader('content-type','application/json');
  if(mode==='partial'&&kind==='balance'){res.writeHead(403);res.end(JSON.stringify({code:'002003',message:'SQL access control error: Insufficient privileges to operate on organization usage.'}));return;}
  if(kind==='unknown'){res.writeHead(400);res.end(JSON.stringify({code:'000904',message:'Unexpected test query'}));return;}
  let rows=[];
  if(mode!=='missing'){
    if(kind==='balance')rows=[{ORGANIZATION_NAME:'UI_FIXTURE',CONTRACT_NUMBER:'FIXTURE-CONTRACT',AS_OF:'2026-11-04',CURRENCY:'USD',FREE_USAGE_BALANCE:mode==='capacity'?null:mode==='zero'?'0':'124.75',CAPACITY_BALANCE:mode==='capacity'?'315.2':null,ROLLOVER_BALANCE:'0'}];
    if(kind==='consumption')rows=[{CURRENCY:'USD',AMOUNT:mode==='zero'||mode==='partial'?'0':'12.5',ROWS_REPORTED:'3',PERIOD_START:'2026-11-01',PERIOD_END:'2026-11-04'}];
    if(kind==='credits')rows=[{USED:mode==='zero'||mode==='partial'?'0':'0.625',ROWS_REPORTED:'2',PERIOD_START:'2026-11-01',PERIOD_END:'2026-11-04'}];
  }
  res.end(JSON.stringify(rowset(rows)));
});
await new Promise(resolve=>mock.listen(0,'127.0.0.1',resolve));
const env={...process.env,ATELIER_TEST_MODE:'1',ATELIER_TEST_DATA:path.join(root,'data'),ATELIER_TEST_API:'http://127.0.0.1:'+mock.address().port};delete env.ELECTRON_RUN_AS_NODE;
const results=[],errors=[];let app,page;
const mark=name=>{results.push({name,passed:true});console.log('PASS '+name);};
const ipc=(action,payload={})=>page.evaluate(({action,payload})=>window.atelier.invoke(action,payload),{action,payload});
const panel=()=>page.locator('.usage-panel');
async function settle(label){await panel().locator('.usage-load-status').filter({hasText:label}).waitFor({timeout:15000});await page.waitForFunction(()=>document.querySelector('.usage-panel')?.getAttribute('aria-busy')==='false');}
async function refresh(nextMode,label){mode=nextMode;await panel().getByRole('button',{name:'Làm mới',exact:true}).click();await settle(label);}
async function closeUsage(){await page.getByRole('dialog',{name:'Cài đặt',exact:true}).getByRole('button',{name:'Đóng',exact:true}).last().click();}
async function openUsage(label){await page.getByRole('button',{name:'Usage',exact:true}).click();await page.getByRole('button',{name:'Manage usage',exact:true}).click();await settle(label);}
try{
  app=await electron.launch({args:['.'],cwd:path.resolve('.'),env});page=await app.firstWindow();
  await app.evaluate(({BrowserWindow,shell})=>{const w=BrowserWindow.getAllWindows()[0];w.webContents.setBackgroundThrottling(false);w.setIgnoreMouseEvents(true);w.setFocusable(false);globalThis.__usageExternalOriginal=shell.openExternal;globalThis.__usageExternalURLs=[];shell.openExternal=async url=>{globalThis.__usageExternalURLs.push(url);};});
  page.on('pageerror',e=>errors.push(e.message));await page.getByTestId('mode-chat').waitFor();
  await openUsage('Chưa lấy được dữ liệu');assert.equal(calls.length,0);assert.match(await panel().innerText(),/Anthropic.*Messages API không cung cấp/s);assert.equal(await panel().locator('.usage-balance-amount').innerText(),'Chưa lấy được số dư');
  await panel().getByRole('button',{name:'Mở trang số dư nhà cung cấp',exact:true}).click();let opened=await app.evaluate(()=>globalThis.__usageExternalURLs);assert.equal(opened.at(-1),'https://platform.claude.com/settings/billing');mark('Sidebar Usage opens without a key, reports unavailable Anthropic balance and opens only the official billing URL');
  await closeUsage();await ipc('connectionSave',{connection:{provider:'snowflake',snowflakeHost:'https://usage-fixture.snowflakecomputing.com',snowflakeTransport:'sql'},key:'MOCK_USAGE_PAT_NOT_REAL_1234567890',model:'claude-opus-5-5'});await page.reload();await page.getByTestId('mode-chat').waitFor();await openUsage('Đã nhận dữ liệu');
  assert.equal(await panel().locator('.usage-balance-amount').innerText(),'124,75 USD');assert.match(await panel().innerText(),/Số dư khuyến mại/);assert.match(await panel().innerText(),/12,5 USD/);assert.match(await panel().innerText(),/0,63 credit Snowflake/);assert.match(await panel().innerText(),/Toàn tổ chức/);assert.match(await panel().innerText(),/Tài khoản hiện tại/);assert.match(await panel().innerText(),/72 giờ/);assert.match(await panel().innerText(),/3 giờ/);assert.match(await panel().innerText(),/REMAINING_BALANCE_DAILY/);assert.equal(calls.length,3);mark('Actual usage IPC renders provider currency, compute-credit units, scopes, sources and reporting delays');
  await panel().getByRole('button',{name:'Mở trang số dư nhà cung cấp',exact:true}).click();opened=await app.evaluate(()=>globalThis.__usageExternalURLs);assert.equal(opened.at(-1),'https://usage-fixture.snowflakecomputing.com');await closeUsage();await openUsage('Đã nhận dữ liệu');assert.equal(calls.length,3);await panel().getByText('Bản lưu gần nhất',{exact:true}).waitFor();mark('Reopening Usage uses the cached account snapshot and billing links use the current provider host');
  await refresh('zero','Đã nhận dữ liệu');assert.equal(calls.length,6);assert.equal(await panel().locator('.usage-balance-amount').innerText(),'0 USD');const metrics=await panel().locator('.usage-metric-amount').allTextContents();assert.deepEqual(metrics,['0 USD','0 credit Snowflake']);assert.equal(await panel().getByText('Bản lưu gần nhất',{exact:true}).count(),0);mark('Explicit Refresh bypasses cache and valid zero balances and usage remain zero');
  await refresh('partial','Dữ liệu chưa đầy đủ');assert.equal(calls.length,9);assert.equal(await panel().locator('.usage-balance-amount').innerText(),'Chưa lấy được số dư');assert.deepEqual(await panel().locator('.usage-metric-amount').allTextContents(),['0 USD','0 credit Snowflake']);assert.match(await panel().innerText(),/chưa có quyền đọc nguồn báo cáo/);assert.ok(!(await panel().locator('.usage-balance-amount').innerText()).includes('400'));mark('Permission failure shows partial data and a missing balance rather than a fabricated trial amount');
  await refresh('missing','Chưa lấy được dữ liệu');assert.equal(calls.length,12);assert.equal(await panel().locator('.usage-balance-amount').innerText(),'Chưa lấy được số dư');assert.deepEqual(await panel().locator('.usage-metric-amount').allTextContents(),['Chưa có dữ liệu','Chưa có dữ liệu']);mark('Empty provider reports stay unavailable and never become zero USD or zero compute credits');
  await refresh('capacity','Đã nhận dữ liệu');assert.equal(calls.length,15);await panel().getByRole('heading',{name:'Số dư trả trước',exact:true}).waitFor();assert.equal(await panel().locator('.usage-balance-amount').innerText(),'315,2 USD');await page.screenshot({path:path.join(root,'usage-capacity.png')});mark('Capacity balance is labelled separately from promotional credit and displays its real currency amount');
  const publicState=await ipc('state');assert.ok(!JSON.stringify(publicState).includes('MOCK_USAGE_PAT_NOT_REAL_1234567890'));assert.deepEqual(errors,[]);mark('Usage leaves PAT out of renderer state and produces no renderer exceptions');
}catch(error){console.error(error);results.push({name:error.message,passed:false});process.exitCode=1;await page?.screenshot({path:path.join(root,'FAILURE.png')}).catch(()=>{});}
finally{if(app)await app.evaluate(({shell})=>{if(globalThis.__usageExternalOriginal)shell.openExternal=globalThis.__usageExternalOriginal;}).catch(()=>{});await app?.close();await new Promise(resolve=>{mock.closeAllConnections();mock.close(resolve);});await fs.writeFile(path.join(root,'results.json'),JSON.stringify({results,errors,root,calls,api:'Local read-only billing fixture. No real account, token or credit used.'},null,2));console.log(root);}
process.exit(process.exitCode||0);
