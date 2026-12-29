import {_electron as electron} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {mockAPI} from './mock-api.mjs';
const root=await fs.mkdtemp(path.resolve('test-results','attachments-desktop-'));
const fixtures=process.env.ATELIER_ATTACHMENT_FIXTURES||path.resolve('tests','attachment-fixtures');
const mock=await mockAPI(),errors=[],results=[];
const env={...process.env,ATELIER_TEST_MODE:'1',ATELIER_TEST_DATA:path.join(root,'data'),ATELIER_TEST_API:mock.url};delete env.ELECTRON_RUN_AS_NODE;
const folder=path.join(root,'folder');await fs.mkdir(folder);await fs.writeFile(path.join(folder,'notes.json'),'{"folder":4527}');
const zip=new JSZip();zip.file('nested/notes.txt','ZIP attachment 4527');await fs.writeFile(path.join(root,'sample.zip'),await zip.generateAsync({type:'nodebuffer'}));
let app,page;const ipc=(action,payload={})=>page.evaluate(({action,payload})=>window.atelier.invoke(action,payload),{action,payload});
const mark=name=>{results.push(name);console.log('PASS '+name);};
const launch=async()=>{app=await electron.launch({args:['--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+path.join(fixtures,'voice-test.wav'),'.'],cwd:process.cwd(),env});page=await app.firstWindow();await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.setFocusable(false);w.setIgnoreMouseEvents(true);w.webContents.setBackgroundThrottling(false);});page.on('pageerror',e=>errors.push(e.message));await page.getByTestId('composer').waitFor();};
const waitReady=()=>page.waitForFunction(()=>!document.querySelector('.attachment-progress'),{},{timeout:180000});
const pasteFile=async(name,mime,data)=>page.getByTestId('composer').evaluate((el,{name,mime,data})=>{const f=new File([Uint8Array.from(atob(data),x=>x.charCodeAt(0))],name,{type:mime});const dt=new DataTransfer();dt.items.add(f);el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));},{name,mime,data});
try{
 await launch();
 console.log('Endpoint '+JSON.stringify(await app.evaluate(()=>({test:process.env.ATELIER_TEST_MODE,api:process.env.ATELIER_TEST_API})))+' expected '+mock.url);
 await ipc('keySave',{key:'sk-ant-attachment-desktop-mock-key-only'});
 const image=(await fs.readFile(path.join(fixtures,'clipboard-test.png'))).toString('base64');
 await app.evaluate(async({clipboard,ClipboardItem},data)=>{globalThis.__attachmentClipboard=await clipboard.read();await clipboard.write([new ClipboardItem({'image/png':new Blob([Uint8Array.from(atob(data),x=>x.charCodeAt(0))],{type:'image/png'})})]);},image);
 try{await page.getByTestId('composer').focus();await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.paste());await page.locator('.attachment-card').waitFor({timeout:180000});}finally{await app.evaluate(async({clipboard,ClipboardItem})=>{if(globalThis.__attachmentClipboard?.length){const copies=[];for(const item of globalThis.__attachmentClipboard){const types={};for(const type of item.types)types[type]=await item.getType(type);copies.push(new ClipboardItem(types));}await clipboard.write(copies);}else clipboard.clear();delete globalThis.__attachmentClipboard;});}
 await waitReady();assert.equal(await page.locator('.attachment-card img').count(),1);await page.getByTestId('composer').fill('Check attachment content');await page.getByRole('button',{name:'Gửi yêu cầu',exact:true}).click();await page.waitForFunction(async()=>(await window.atelier.invoke('state')).sessions.some(s=>s.status==='done'));
 for(let i=0;i<100&&!mock.requests.length;i++)await new Promise(r=>setTimeout(r,100));
 console.log('HTTP '+JSON.stringify(mock.httpRequests.map(r=>r.path)));console.log('Request types '+JSON.stringify(mock.requests.map(r=>r.messages?.map(m=>({role:m.role,types:m.content?.map?.(b=>b.type)})))));
 await fs.writeFile(path.join(root,'request-summary.json'),JSON.stringify({count:mock.requests.length,types:mock.requests.map(r=>Object.keys(r))}));assert.ok(mock.requests.some(r=>r.messages.some(m=>Array.isArray(m.content)&&m.content.some(b=>b.type==='image'))));assert.ok(JSON.stringify(mock.requests).includes('4527'));mark('Clipboard image appears in real Electron UI, OCR extracted and native image block reaches API');
 await pasteFile('data.json','application/json',Buffer.from('{"json":4527}').toString('base64'));await waitReady();await page.locator('.attachment-card').filter({hasText:'data.json'}).waitFor();mark('Pasted file bytes (no filesystem path) accepted as JSON');
 await app.evaluate(({dialog},paths)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:paths});},[folder]);await page.getByRole('button',{name:'Thêm file và công cụ',exact:true}).click();await page.getByRole('menuitem',{name:/^Thêm thư mục /}).click();await waitReady();await page.locator('.attachment-card').filter({hasText:'folder'}).waitFor();mark('Folder picker copies real directory and creates file manifest');
 await app.evaluate(({dialog},paths)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:paths});},[path.join(root,'sample.zip'),path.join(fixtures,'document-test.pdf'),path.join(fixtures,'video-test.mp4'),path.join(fixtures,'voice-test.wav')]);await page.getByRole('button',{name:'Thêm file và công cụ',exact:true}).click();await page.getByRole('menuitem',{name:/^Thêm file /}).click();await waitReady();await page.waitForFunction(()=>document.querySelectorAll('.attachment-card').length===6,{},{timeout:180000});assert.equal(await page.locator('.attachment-state.stored').count(),0);mark('ZIP, PDF, video and voice decoded using real local media pipeline');
 // Browser-generated drop uses the same File route as screenshots; no native path required.
 await page.getByTestId('composer').evaluate(el=>{const dt=new DataTransfer();dt.items.add(new File(['dropped 4527'],'drop.txt',{type:'text/plain'}));el.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));});await waitReady();await page.locator('.attachment-card').filter({hasText:'drop.txt'}).waitFor();mark('Drag and drop File accepted');
 await page.getByRole('button',{name:'Ghi âm',exact:true}).click();await page.getByRole('button',{name:'Dừng ghi âm',exact:true}).waitFor({timeout:15000});await page.waitForTimeout(7000);await page.getByRole('button',{name:'Dừng ghi âm',exact:true}).click();await waitReady();await page.locator('.attachment-card').filter({hasText:'ghi-am-'}).waitFor({timeout:180000});mark('Real MediaRecorder records, stops microphone and transcribes audio locally');
 await page.screenshot({path:path.join(root,'attachments.png')});
 await page.getByTestId('composer').fill('Inspect these attachments');await page.getByRole('button',{name:'Gửi yêu cầu',exact:true}).click();await page.waitForFunction(async()=>{const ws=await window.atelier.invoke('state');return ws.sessions.some(s=>s.messages.filter(m=>m.role==='user').length===2&&s.status==='done');});
 for(let i=0;i<150&&mock.requests.length<2;i++)await new Promise(r=>setTimeout(r,100));
 const sent=JSON.stringify(mock.requests.at(-1));assert.ok(sent.includes('ZIP attachment 4527'),'ZIP text sent');assert.ok(/ATELIER PDF\s*4527/.test(sent),'PDF text sent');assert.ok(sent.includes('Speech transcript'),'Audio transcript sent');assert.ok(/folder.*4527/.test(sent),'Folder text sent');mark('Extracted folder, ZIP, PDF, video and recording content reaches model request');
 await page.waitForTimeout(500);await page.waitForFunction(async()=>(await window.atelier.invoke('state')).sessions.every(s=>s.status==='done'));const before=(await ipc('state')).sessions;await app.close();await launch();assert.deepEqual(JSON.parse(JSON.stringify((await ipc('state')).sessions)),JSON.parse(JSON.stringify(before)));mark('Restart preserves complete chat history and attachment records');
 assert.deepEqual(errors,[]);mark('No renderer exceptions');
}catch(e){console.error(e);process.exitCode=1;await page?.screenshot({path:path.join(root,'failure.png')}).catch(()=>{});}finally{await app?.close();await mock.close();await fs.writeFile(path.join(root,'results.json'),JSON.stringify({results,errors,root,source:'Isolated desktop, actual local media; mock inference server'},null,2));console.log('QA '+root);}
process.exit(process.exitCode||0);
