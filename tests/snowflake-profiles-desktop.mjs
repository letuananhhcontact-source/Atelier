import {_electron as electron} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {mockAPI} from './mock-api.mjs';

const root=await fs.mkdtemp(path.resolve('test-results','multi-account-')),mock=await mockAPI(),results=[],errors=[];
const env={...process.env,ATELIER_TEST_MODE:'1',ATELIER_TEST_DATA:path.join(root,'data'),ATELIER_TEST_API:mock.url};delete env.ELECTRON_RUN_AS_NODE;
let app,page;const ipc=(action,payload={})=>page.evaluate(({action,payload})=>window.atelier.invoke(action,payload),{action,payload});
const mark=name=>{results.push({name,passed:true});console.log('PASS '+name);};
const launch=async()=>{app=await electron.launch({args:['.'],cwd:path.resolve('.'),env});page=await app.firstWindow();await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.setFocusable(false);w.setIgnoreMouseEvents(true);w.webContents.setBackgroundThrottling(false);});page.on('pageerror',e=>errors.push(e.message));await page.getByTestId('composer').waitFor();};
const conf=host=>({provider:'snowflake',snowflakeHost:`https://${host}.snowflakecomputing.com`,snowflakeTransport:'native',snowflakeRole:'PUBLIC',snowflakeWarehouse:''});
try {
  await launch();
  const aState=await ipc('profileSave',{name:'Account A',connection:conf('fixture-a'),key:'DESKTOP_MOCK_PAT_A_123456789'}),a=aState.settings.snowflakeProfileId;
  const sa=await ipc('sessionCreate');await ipc('sessionUpdate',{id:sa.id,title:'Concurrent A'});
  const bState=await ipc('profileSave',{name:'Account B',connection:conf('fixture-b'),key:'DESKTOP_MOCK_PAT_B_123456789'}),b=bState.settings.snowflakeProfileId;
  const sb=await ipc('sessionCreate');await ipc('sessionUpdate',{id:sb.id,title:'Concurrent B'});
  await Promise.all([ipc('run',{id:sa.id,prompt:'Hello A',attachments:[]}),ipc('run',{id:sb.id,prompt:'Hello B',attachments:[]})]);
  await ipc('profileSelect',{id:a});
  await page.waitForFunction(async()=>{const ws=await window.atelier.invoke('state');return ws.sessions.length===2&&ws.sessions.every(s=>s.status==='done');});
  assert.deepEqual(new Set(mock.httpRequests.map(r=>r.headers.authorization)),new Set(['Bearer DESKTOP_MOCK_PAT_A_123456789','Bearer DESKTOP_MOCK_PAT_B_123456789']));assert.ok(mock.httpRequests.every(r=>r.path==='/v1/messages'));mark('Actual Electron IPC routes simultaneous REST chats to separate PATs while the default changes');
  let ws=await ipc('state');assert.equal(ws.sessions.find(s=>s.id===sb.id).snowflakeProfileId,b);assert.ok(!JSON.stringify(ws).includes('DESKTOP_MOCK_PAT'));
  const before=JSON.parse(await fs.readFile(path.join(root,'data','workspace.json'),'utf8'));
  for(const id of [a,b]){const encrypted=await fs.readFile(path.join(root,'data','snowflake-accounts',id+'.enc'));assert.ok(!encrypted.toString().includes('DESKTOP_MOCK_PAT'));}
  assert.ok(!JSON.stringify(before).includes('DESKTOP_MOCK_PAT'));mark('Windows encrypts each PAT; IPC and workspace contain no token values');
  await page.getByRole('button',{name:'Concurrent B',exact:false}).first().click();await page.getByLabel('Tài khoản API của chat').waitFor();assert.equal(await page.getByLabel('Tài khoản API của chat').inputValue(),b);
  await page.getByLabel('Tài khoản API của chat').selectOption(a);await page.waitForFunction(async({id,a})=>(await window.atelier.invoke('state')).sessions.find(s=>s.id===id).snowflakeProfileId===a,{id:sb.id,a});
  ws=await ipc('state');assert.deepEqual(ws.sessions.find(s=>s.id===sb.id).messages,before.sessions.find(s=>s.id===sb.id).messages);mark('Per-chat account selector changes only the explicit binding and preserves all messages');
  await page.locator('.connection-pill').click();await page.getByLabel('Tài khoản Snowflake đã lưu').waitFor();assert.equal(await page.getByLabel('Tài khoản Snowflake đã lưu').locator('option').count(),3);
  await page.getByLabel('Tài khoản Snowflake đã lưu').selectOption(b);await page.waitForFunction(()=>document.querySelector('[data-testid="snowflake-host"]').value==='https://fixture-b.snowflakecomputing.com');assert.equal(await page.getByTestId('snowflake-transport').inputValue(),'native');
  await page.getByLabel('Tài khoản Snowflake đã lưu').selectOption('');await page.getByLabel('Tên hồ sơ Snowflake').fill('Account C');await page.getByTestId('snowflake-host').fill('https://fixture-c.snowflakecomputing.com');await page.getByTestId('api-key').fill('DESKTOP_MOCK_PAT_C_123456789');
  await page.getByRole('button',{name:'Lưu hồ sơ · không gọi API',exact:true}).click();await page.getByText('Đã lưu mã hóa.',{exact:false}).waitFor();assert.equal((await ipc('state')).snowflakeProfiles.length,3);assert.equal(mock.httpRequests.length,2);mark('Settings add a third encrypted account without consuming inference credit');
  await page.screenshot({path:path.join(root,'multi-account-settings.png')});await page.getByRole('button',{name:'Đóng',exact:true}).last().click();
  const preserved=JSON.parse(await fs.readFile(path.join(root,'data','workspace.json'),'utf8')).sessions;
  await app.close();await launch();ws=await ipc('state');assert.equal(ws.snowflakeProfiles.length,3);assert.ok(ws.snowflakeProfiles.every(p=>p.hasKey));
  const restored=JSON.parse(await fs.readFile(path.join(root,'data','workspace.json'),'utf8'));assert.deepEqual(restored.sessions,preserved);await ipc('run',{id:sa.id,prompt:'Follow-up after restart',attachments:[]});await page.waitForFunction(async id=>(await window.atelier.invoke('state')).sessions.find(s=>s.id===id).status==='done',sa.id);assert.equal(mock.httpRequests.at(-1).headers.authorization,'Bearer DESKTOP_MOCK_PAT_A_123456789');mark('Restart retains all chat/protocol data, account bindings and usable encrypted credentials');
  assert.deepEqual(errors,[]);mark('No renderer exceptions');
}catch(e){console.error(e);results.push({name:e.message,passed:false});process.exitCode=1;await page?.screenshot({path:path.join(root,'FAILURE.png')}).catch(()=>{});}
finally{await app?.close();await mock.close();await fs.writeFile(path.join(root,'results.json'),JSON.stringify({root,results,errors,source:'Isolated Electron + local native REST fixture; not Snowflake entitlement proof'},null,2));console.log(root);}
process.exit(process.exitCode||0);
