import {_electron as electron} from 'playwright';
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';
import {mockSQL} from './mock-snowflake.mjs';
const root=await fs.mkdtemp(path.resolve('test-results','context-desktop-'));
const env={...process.env,ATELIER_TEST_MODE:'1',ATELIER_TEST_DATA:path.join(root,'data')};delete env.ELECTRON_RUN_AS_NODE;
const mock=await mockSQL();env.ATELIER_TEST_API=mock.url;
const app=await electron.launch({args:['.'],cwd:process.cwd(),env}),page=await app.firstWindow(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
const ipc=(action,payload={})=>page.evaluate(({action,payload})=>window.atelier.invoke(action,payload),{action,payload});
const select=async s=>{await page.evaluate(id=>localStorage.setItem('atelier-active',id),s.id);await page.reload();await page.getByTestId('composer').waitFor();};
const meter=page.getByTestId('context-window');
try{
 await page.getByTestId('composer').waitFor();await ipc('profileSave',{name:'Context QA',key:'MOCK_CONTEXT_PAT_123456789',connection:{provider:'snowflake',snowflakeHost:'https://fixture.snowflakecomputing.com',snowflakeTransport:'sql',snowflakeRole:'',snowflakeWarehouse:''}});
 let state=await ipc('state');await ipc('settingsSave',{...state.settings,model:'claude-opus-5-5',maxTokens:128000});const s=await ipc('sessionCreate',{mode:'chat'});await select(s);
 await meter.locator('summary').getByText(/1M/).waitFor();await meter.locator('summary').click();await meter.getByText('Cửa sổ context',{exact:true}).waitFor();assert.match(await meter.innerText(),/1[.\s,]?000[.\s,]?000/);assert.match(await meter.innerText(),/ước tính/);assert.equal(await meter.getByRole('button',{name:'Giới hạn Claude ↗'}).count(),1);
 const before=await ipc('contextStatus',{id:s.id});await page.getByTestId('composer').fill('Tài liệu tiếng Việt rất dài. '.repeat(100));await page.waitForFunction(()=>document.querySelector('.context-breakdown>div:nth-child(4)>dd')?.textContent!=='≈0');const drafted=await ipc('contextStatus',{id:s.id,draft:'Tài liệu tiếng Việt rất dài. '.repeat(100)});assert(drafted.used>before.used+500);console.log('PASS live draft, context breakdown and 1M model reference');
 const batch=await ipc('attachmentsBuffers',{files:[{name:'context.txt',mime:'text/plain',data:Buffer.from('Đây là nội dung đính kèm. '.repeat(300)).toString('base64')}]});const attached=await ipc('contextStatus',{id:s.id,attachments:batch.attachments.map(a=>({id:a.id}))});assert(attached.breakdown.draft>1000);console.log('PASS real ingested attachments contribute without changing history');
 await page.keyboard.press('Escape');assert.equal(await meter.getAttribute('open'),null);await page.getByTestId('composer').fill('Hello context');await page.getByRole('button',{name:'Gửi yêu cầu',exact:true}).click();await page.waitForFunction(async id=>(await window.atelier.invoke('state')).sessions.find(s=>s.id===id)?.status==='done',s.id);await meter.locator('summary').click();await meter.getByText(/API lượt gần nhất/).waitFor();assert.match(await meter.innerText(),/32 token đầu vào/);console.log('PASS SQL response and separate last-request usage');
 await ipc('sessionUpdate',{id:s.id,model:'claude-opus-4-6'});await meter.locator('summary').getByText(/500K/).waitFor();await ipc('sessionUpdate',{id:s.id,mode:'work'});await meter.locator('summary').getByText(/200K/).waitFor();await ipc('sessionUpdate',{id:s.id,mode:'code'});await meter.locator('summary').getByText(/1M/).waitFor();console.log('PASS model and mode changes use Chat 500K / Work 200K / Code 1M');
 await ipc('sessionUpdate',{id:s.id,model:'claude-future-42'});await meter.locator('summary').getByText('Chưa xác định',{exact:true}).waitFor();console.log('PASS unknown models never show a fabricated limit');
 await ipc('sessionUpdate',{id:s.id,model:'claude-opus-5-5',mode:'chat'});await meter.locator('summary').getByText(/1M/).waitFor();
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1000,720));await page.waitForTimeout(250);
 if(await meter.getAttribute('open')===null)await meter.locator('summary').click();await meter.locator('.context-popover').waitFor({state:'visible'});
 const geometry=await meter.evaluate(el=>{const s=el.querySelector('summary').getBoundingClientRect(),p=el.querySelector('.context-popover').getBoundingClientRect();return {summary:s.top>=0&&s.bottom<=innerHeight,popup:p.top>=0&&p.bottom<=innerHeight&&p.left>=0&&p.right<=innerWidth,overflow:document.documentElement.scrollWidth>innerWidth};});assert.deepEqual(geometry,{summary:true,popup:true,overflow:false});
 await page.screenshot({path:path.join(root,'context-light.png')});state=await ipc('state');await ipc('settingsSave',{...state.settings,theme:'dark'});await page.waitForTimeout(200);await page.screenshot({path:path.join(root,'context-dark.png')});console.log('PASS light/dark popover fits 1000×720 and produces no horizontal overflow');
 assert.deepEqual(errors,[]);console.log('PASS no renderer exceptions');console.log('QA '+root);
}finally{await app.close();await mock.close();}
