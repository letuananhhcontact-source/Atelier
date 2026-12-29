import {_electron as electron} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';

const root=await fs.mkdtemp(path.resolve('test-results','usage-popover-'));
let mode='ready',held=[];const calls=[],results=[],errors=[];
const rowset=rows=>{const names=rows.length?Object.keys(rows[0]):[];return{code:'090001',resultSetMetaData:{numRows:rows.length,rowType:names.map(name=>({name,type:'text'}))},data:rows.map(row=>names.map(name=>row[name]===null?null:String(row[name])))};};
const peer=http.createServer(async(req,res)=>{
  let text='';for await(const b of req)text+=b;const {statement=''}=text?JSON.parse(text):{};
  const kind=statement.includes('REMAINING_BALANCE_DAILY')?'balance':statement.includes('USAGE_IN_CURRENCY_DAILY')?'consumption':statement.includes('METERING_DAILY_HISTORY')?'credits':'unknown';
  calls.push({kind,mode});res.setHeader('content-type','application/json');
  const respond=()=>{
    if(mode==='denied'){res.writeHead(403);res.end(JSON.stringify({code:'002003',message:'Insufficient privileges on usage report'}));return;}
    let rows=[];
    if(mode!=='missing'){
      if(kind==='balance')rows=[{ORGANIZATION_NAME:'FIXTURE',CONTRACT_NUMBER:'FIXTURE',AS_OF:'2026-11-04',CURRENCY:'USD',FREE_USAGE_BALANCE:mode==='zero'?'0':'388.59',CAPACITY_BALANCE:null,ROLLOVER_BALANCE:'0'}];
      if(kind==='consumption')rows=[{CURRENCY:'USD',AMOUNT:mode==='zero'?'0':'11.41',ROWS_REPORTED:'3',PERIOD_START:'2026-11-01',PERIOD_END:'2026-11-04'}];
      if(kind==='credits')rows=[{USED:mode==='zero'?'0':'5.859595947',ROWS_REPORTED:'3',PERIOD_START:'2026-11-01',PERIOD_END:'2026-11-04'}];
    }
    res.end(JSON.stringify(rowset(rows)));
  };
  if(mode==='held')held.push(respond);else respond();
});
await new Promise(resolve=>peer.listen(0,'127.0.0.1',resolve));
const env={...process.env,ATELIER_TEST_MODE:'1',ATELIER_TEST_DATA:path.join(root,'data'),ATELIER_TEST_API:'http://127.0.0.1:'+peer.address().port};delete env.ELECTRON_RUN_AS_NODE;
let app,page;const ipc=(action,payload={})=>page.evaluate(({action,payload})=>window.atelier.invoke(action,payload),{action,payload});
const mark=name=>{results.push({name,passed:true});console.log('PASS '+name);};
const popup=()=>page.getByRole('dialog',{name:'Usage',exact:true});
const open=async(name='Usage')=>{await page.getByRole('button',{name,exact:true}).click();await popup().waitFor();};
const settle=async()=>page.waitForFunction(()=>document.querySelector('.usage-popover')?.getAttribute('aria-busy')==='false');
const chooseScope=async(role,nextMode)=>{mode=nextMode;const state=await ipc('state');await ipc('settingsSave',{...state.settings,snowflakeRole:role});};
try{
  app=await electron.launch({args:['.'],cwd:path.resolve('.'),env});page=await app.firstWindow();
  await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.webContents.setBackgroundThrottling(false);w.setIgnoreMouseEvents(true);w.setFocusable(false);});
  page.on('pageerror',error=>errors.push(error.message));await page.getByTestId('composer').waitFor();
  await ipc('connectionSave',{connection:{provider:'snowflake',snowflakeHost:'https://popover-fixture.snowflakecomputing.com',snowflakeTransport:'sql'},key:'MOCK_POPOVER_PAT_1234567890',model:'claude-opus-5-5'});await page.reload();await page.getByTestId('composer').waitFor();
  await page.getByTestId('composer').fill('Keep this unsent draft');await open();await settle();
  assert.equal(await page.getByRole('dialog',{name:'Cài đặt',exact:true}).count(),0);
  assert.match(await popup().innerText(),/Usage source: Snowflake/);
  assert.deepEqual(await popup().locator('dd').allTextContents(),['$388.59 left','$11.41 used','5.86 used']);
  assert.ok(!/5-hour|Weekly limit|65%|93%/.test(await popup().innerText()));assert.equal(calls.length,3);
  const style=await popup().evaluate(element=>{const s=getComputedStyle(element),b=element.getBoundingClientRect();return{width:b.width,height:b.height,borderRadius:s.borderRadius,background:s.backgroundColor,font:s.fontFamily};});
  assert.equal(style.width,324);assert.equal(style.borderRadius,'18px');assert.equal(style.background,'rgba(15, 20, 38, 0.94)');assert.ok(style.height>=240&&style.height<=270);
  await page.screenshot({path:path.join(root,'usage-full.png')});await popup().screenshot({path:path.join(root,'usage-popover.png')});mark('Reference-size charcoal popover shows actual Snowflake money and credit units without invented ChatGPT quotas');
  await page.keyboard.press('Escape');await popup().waitFor({state:'detached'});assert.equal(await page.getByRole('button',{name:'Usage',exact:true}).evaluate(e=>document.activeElement===e),true);assert.equal(await page.getByTestId('composer').inputValue(),'Keep this unsent draft');mark('Escape returns focus to its trigger and preserves the draft');
  assert.equal(await page.locator('.main-nav').getByRole('button',{name:'Usage · Số dư',exact:true}).count(),0);await open();await settle();assert.equal(calls.length,3);await page.getByTestId('composer').click();await popup().waitFor({state:'detached'});assert.equal(await page.getByTestId('composer').evaluate(e=>document.activeElement===e),true);mark('Only the bottom Usage entry remains; reopening uses cache and outside click leaves composer focused');
  await open();await settle();await page.keyboard.press('Tab');assert.equal(await popup().getByRole('button',{name:'Manage usage'}).evaluate(e=>document.activeElement===e),true);mark('Keyboard focus stays in the open popup');
  await popup().getByRole('button',{name:'Manage usage',exact:true}).click();await popup().waitFor({state:'detached'});await page.getByRole('dialog',{name:'Cài đặt',exact:true}).waitFor();await page.locator('.usage-panel .usage-balance-amount').getByText('388,59 USD',{exact:true}).waitFor();assert.equal(await page.getByTestId('composer').inputValue(),'Keep this unsent draft');await page.getByRole('dialog',{name:'Cài đặt',exact:true}).getByRole('button',{name:'Đóng',exact:true}).last().click();mark('Manage usage opens the full measured report while preserving the chat');
  await chooseScope('FIXTURE_ZERO','zero');await open();await settle();assert.deepEqual(await popup().locator('dd').allTextContents(),['$0.00 left','$0.00 used','0 used']);await page.keyboard.press('Escape');
  await chooseScope('FIXTURE_EMPTY','missing');await open();await settle();assert.deepEqual(await popup().locator('dd').allTextContents(),['Unavailable','Unavailable','Unavailable']);await page.keyboard.press('Escape');
  await chooseScope('FIXTURE_DENIED','denied');await open();await settle();assert.deepEqual(await popup().locator('dd').allTextContents(),['Unavailable','Unavailable','Unavailable']);await page.keyboard.press('Escape');mark('Measured zero stays zero; missing and denied reports stay unavailable');
  await chooseScope('FIXTURE_HELD','held');await open();const before=await popup().boundingBox();assert.deepEqual(await popup().locator('dd').allTextContents(),['—','—','—']);assert.equal(await popup().getAttribute('aria-busy'),'true');await page.waitForFunction(()=>document.querySelectorAll('.usage-popover-placeholder').length===3);while(held.length<3)await new Promise(r=>setTimeout(r,10));mode='ready';for(const respond of held.splice(0))respond();await settle();const after=await popup().boundingBox();assert.equal(before.height,after.height);mark('Loading placeholders keep the reference layout stable until real data arrives');
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(940,680));await page.waitForTimeout(150);const compact=await popup().boundingBox(),viewport=page.viewportSize()||await page.evaluate(()=>({width:innerWidth,height:innerHeight}));assert.ok(compact.x>=8&&compact.y>=8&&compact.x+compact.width<=viewport.width-7&&compact.y+compact.height<=viewport.height-7);await page.screenshot({path:path.join(root,'usage-940.png')});await page.keyboard.press('Escape');await page.getByRole('button',{name:'Ẩn thanh bên',exact:true}).click();assert.equal(await popup().count(),0);mark('Popover stays within the smallest app window and closes when sidebar is hidden');
  assert.deepEqual(errors,[]);assert.ok(!JSON.stringify(await ipc('state')).includes('MOCK_POPOVER_PAT_1234567890'));mark('No renderer exceptions or credential values exposed');
}catch(error){console.error(error);results.push({name:error.message,passed:false});process.exitCode=1;await page?.screenshot({path:path.join(root,'FAILURE.png')}).catch(()=>{});}
finally{for(const respond of held.splice(0))respond();await app?.close();await new Promise(resolve=>{peer.closeAllConnections();peer.close(resolve);});await fs.writeFile(path.join(root,'results.json'),JSON.stringify({root,results,errors,calls,source:'Isolated local billing fixture; no real provider calls'},null,2));console.log(root);}
process.exit(process.exitCode||0);
