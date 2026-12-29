import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import ExcelJS from 'exceljs';
import {Store} from '../electron/store.mjs';
import {Engine} from '../electron/engine.mjs';
import {registerArtifact,artifactPath,inspectArtifact,artifactForLink} from '../electron/artifacts.mjs';
import {extractText} from '../electron/tools.mjs';

await fs.mkdir(path.resolve('test-results'),{recursive:true});
const sandbox=await fs.mkdtemp(path.resolve('test-results','artifacts-'));
let sequence=0;
async function fixture(provider='snowflake'){
  const root=path.join(sandbox,String(sequence++));
  const store=new Store(path.join(root,'data'));
  Object.assign(store.state.settings,{provider,snowflakeHost:provider==='snowflake'?'https://artifact-fixture.snowflakecomputing.com':'',snowflakeTransport:'sql',workspaceRoot:path.join(root,'workspaces'),autoFolders:true,permissionMode:'bypassPermissions',maxSteps:4,mcpServers:{}});
  const session=store.createSession('chat');
  return {root,store,session};
}
const timesheetCall={name:'create_document',input:{path:'cham-cong.xlsx',format:'xlsx',data:{template:'timesheet',year:2028,month:2,employees:[{name:'Nguyễn An',department:'Kinh doanh',days:{1:'X',2:'N',3:'P',29:'L'}},{name:'Trần Bình',department:'Kho',days:{1:'X',2:'X'}}]}}};
const callsFor=value=>Array.isArray(value)?value:[value];

/** Local protocol peer; the actual app Engine/SDK/SQL/document/filesystem run unchanged. */
async function artifactModel(protocol,firstCalls=timesheetCall,{finalText='Tool results received.'}={}){
  const requests=[];
  const server=http.createServer(async(req,res)=>{
    try{
      let raw='';for await(const chunk of req)raw+=chunk;
      const body=JSON.parse(raw||'{}');requests.push({path:req.url,body});
      let conversation;
      if(protocol==='sql'){
        if(!body.bindings?.['4']){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({code:'090001',data:[[JSON.stringify({choices:[{messages:'No tool protocol supplied.'}],usage:{prompt_tokens:10,completion_tokens:4}})]]}));return;}
        const prompt=body.bindings['2'].value;conversation=JSON.parse(prompt.slice(prompt.indexOf('{"system":'))).conversation;
      }else conversation=body.messages;
      const completed=conversation.some(m=>Array.isArray(m.content)&&m.content.some(b=>b.type==='tool_result'));
      const calls=completed?[]:callsFor(firstCalls).filter(Boolean);
      if(protocol==='sql'){
        const detail={structured_output:[{type:'json',raw_message:{message:completed?finalText:'Creating output.',calls:calls.map(call=>({name:call.name,arguments_json:JSON.stringify(call.input)}))}}],usage:{prompt_tokens:40,completion_tokens:20}};
        res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({code:'090001',data:[[JSON.stringify(detail)]]}));return;
      }
      const content=calls.length?calls.map((call,index)=>({type:'tool_use',id:'artifact_tool_'+requests.length+'_'+index,name:call.name,input:call.input})):[{type:'text',text:finalText}];
      res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache'});
      const send=(type,data)=>res.write(`event: ${type}\ndata: ${JSON.stringify({type,...data})}\n\n`);
      send('message_start',{message:{id:'artifact_message_'+requests.length,type:'message',role:'assistant',model:body.model,content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:40,output_tokens:0}}});
      for(const [index,block]of content.entries()){
        if(block.type==='tool_use'){
          send('content_block_start',{index,content_block:{type:'tool_use',id:block.id,name:block.name,input:{}}});
          send('content_block_delta',{index,delta:{type:'input_json_delta',partial_json:JSON.stringify(block.input)}});
        }else{
          send('content_block_start',{index,content_block:{type:'text',text:''}});
          send('content_block_delta',{index,delta:{type:'text_delta',text:block.text}});
        }
        send('content_block_stop',{index});
      }
      send('message_delta',{delta:{stop_reason:calls.length?'tool_use':'end_turn',stop_sequence:null},usage:{output_tokens:20}});
      send('message_stop',{});res.end();
    }catch(e){res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:{type:'api_error',message:e.message}}));}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {url:'http://127.0.0.1:'+server.address().port,requests,close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();})};
}
function engineFor(f,model,emit=()=>{}){
  return new Engine({store:f.store,getKey:()=>f.store.state.settings.provider==='snowflake'?'MOCK_ARTIFACT_PAT_NOT_REAL_123456':'sk-ant-artifact-local-test',getMcpServers:()=>({}),testBaseURL:model.url,emit});
}
const cards=session=>session.messages.flatMap(m=>m.files||[]);
async function assertTimesheet(session){
  assert.ok(session.folder,'Chat lazily provisions a real output workspace');
  const file=path.join(session.folder,'cham-cong.xlsx');
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.readFile(file);
  const sheet=workbook.getWorksheet('Chấm công');assert.ok(sheet);
  assert.ok(workbook.getWorksheet('Hướng dẫn'));
  assert.equal(sheet.getCell('C6').value,'Nguyễn An');
  assert.deepEqual(Array.from({length:29},(_,i)=>sheet.getCell(4,i+5).value),Array.from({length:29},(_,i)=>i+1));
  assert.equal(sheet.getCell(4,34).value,'Đủ ngày (X)','February 2028 has 29 date columns');
  assert.match(sheet.getCell(6,34).formula,/COUNTIF\(E6:AG6,"X"\)/);
  assert.equal(sheet.getCell(6,34).result,1);
  assert.equal(sheet.getCell(6,39).result,1.5,'Actual work includes half-days');
  assert.equal(sheet.getCell(6,40).result,3.5,'Paid total includes configured paid leave/holiday');
  assert.match(sheet.getCell('E6').dataValidation.formulae.join(','),/X,N,P,KP,L/);
  assert.equal(sheet.views[0].state,'frozen');assert.equal(sheet.views[0].ySplit,5);
  const stat=await fs.stat(file);assert.equal(session.artifacts.length,1);assert.equal(cards(session).length,1);assert.equal(cards(session)[0].size,stat.size);assert.equal(cards(session)[0].format,'xlsx');assert.equal(cards(session)[0].folder,undefined);
  return file;
}

for(const protocol of ['sql','native'])test(`Chat creates and attaches a real timesheet XLSX through ${protocol==='sql'?'the SQL action protocol':'native Messages SSE'}`,async()=>{
  const f=await fixture(protocol==='sql'?'snowflake':'anthropic'),model=await artifactModel(protocol);
  try{
    assert.equal(f.session.folder,'');
    await engineFor(f,model).run(f.session.id,'Hãy tạo file Excel chấm công, chỉ tạo file, không gửi hướng dẫn.');
    assert.equal(f.session.status,'done',f.session.error);
    await assertTimesheet(f.session);
    const first=model.requests[0].body;
    if(protocol==='sql')assert.ok(first.bindings['4'],'SQL structured tool protocol is used for Chat');
    else assert.ok(first.tools.some(tool=>tool.name==='create_document'),'Chat exposes the real file tool to the native model');
  }finally{await model.close();}
});

test('Verified output metadata and final-message cards survive a Store restart',async()=>{
  const f=await fixture(),model=await artifactModel('sql');
  try{
    await engineFor(f,model).run(f.session.id,'Create the timesheet.');
    const id=cards(f.session)[0].id;const restored=new Store(f.store.dir),session=restored.session(f.session.id);
    assert.equal(session.artifacts[0].id,id);assert.equal(cards(session)[0].id,id);
    const opened=await artifactPath(session,id);assert.equal(path.basename(opened.file),'cham-cong.xlsx');
    const preview=await inspectArtifact(session,id);assert.equal(preview.kind,'spreadsheet');assert.ok(preview.sheets.some(sheet=>sheet.rows.some(row=>row.includes('Nguyễn An'))));
    assert.equal(preview.file.folder,undefined);
  }finally{await model.close();}
});

test('Publishing the same existing path twice and retrying keeps one stable artifact id',async()=>{
  const f=await fixture();f.session.folder=path.join(f.root,'existing');await fs.mkdir(f.session.folder);await fs.writeFile(path.join(f.session.folder,'output.csv'),'Name,Value\nReal,42\n');
  const model=await artifactModel('sql',[{name:'publish_file',input:{path:'output.csv'}},{name:'publish_file',input:{path:'output.csv'}}]);
  try{
    const engine=engineFor(f,model);await engine.run(f.session.id,'Publish the existing file.');const id=f.session.artifacts[0].id;
    assert.equal(f.session.artifacts.length,1);assert.equal(cards(f.session).length,1);
    await engine.run(f.session.id,'Publish the existing file.',[],true);
    assert.equal(f.session.artifacts.length,1);assert.equal(f.session.artifacts[0].id,id);assert.equal(cards(f.session).length,1);
    assert.equal(await fs.readFile((await artifactPath(f.session,id)).file,'utf8'),'Name,Value\nReal,42\n');
  }finally{await model.close();}
});

test('Unregistered ids and invented download links never resolve to existing files',async()=>{
  const f=await fixture();f.session.folder=path.join(f.root,'workspace');await fs.mkdir(f.session.folder);await fs.writeFile(path.join(f.session.folder,'unregistered.txt'),'Real but not published');
  const unknown=randomUUID();await assert.rejects(artifactPath(f.session,unknown),/chưa được/);
  assert.equal(artifactForLink(f.session,'atelier-artifact://'+unknown),null);assert.equal(artifactForLink(f.session,'sandbox:/mnt/data/unregistered.txt'),null);
  const known=await registerArtifact(f.session,'unregistered.txt');assert.equal(artifactForLink(f.session,'atelier-artifact://'+known.id),known.id);assert.equal(artifactForLink(f.session,'sandbox:/mnt/data/unregistered.txt'),known.id);assert.equal(artifactForLink(f.session,'https://example.invalid/unregistered.txt'),null);
});

test('Artifact registration rejects traversal, absolute outside paths and junction escapes',async()=>{
  const f=await fixture();f.session.folder=path.join(f.root,'workspace');const outside=path.join(f.root,'outside');await fs.mkdir(f.session.folder);await fs.mkdir(outside);await fs.writeFile(path.join(outside,'private.txt'),'Must not publish');
  await assert.rejects(registerArtifact(f.session,'../outside/private.txt'));
  await assert.rejects(registerArtifact(f.session,path.join(outside,'private.txt')));
  await fs.symlink(outside,path.join(f.session.folder,'external'),'junction');await assert.rejects(registerArtifact(f.session,'external/private.txt'));
  assert.equal((f.session.artifacts||[]).length,0);
});

test('Artifact access revalidates the registered file and refuses a later junction substitution',async()=>{
  const f=await fixture();f.session.folder=path.join(f.root,'workspace');const sub=path.join(f.session.folder,'sub'),old=path.join(f.session.folder,'sub-original'),outside=path.join(f.root,'outside');await fs.mkdir(sub,{recursive:true});await fs.mkdir(outside);await fs.writeFile(path.join(sub,'file.txt'),'Originally inside');await fs.writeFile(path.join(outside,'file.txt'),'Outside replacement');const record=await registerArtifact(f.session,'sub/file.txt');
  for(const target of [sub,old])assert.ok(path.resolve(target).startsWith(path.resolve(f.root)+path.sep));
  await fs.rename(sub,old);await fs.symlink(outside,sub,'junction');await assert.rejects(artifactPath(f.session,record.id));
});

test('A failed document generation never registers output or a success card',async()=>{
  const f=await fixture(),model=await artifactModel('sql',{...timesheetCall,input:{...timesheetCall.input,data:{template:'timesheet',year:2028,month:13}}});
  try{await engineFor(f,model).run(f.session.id,'Create invalid test document.');assert.equal((f.session.artifacts||[]).length,0);assert.deepEqual(cards(f.session),[]);await assert.rejects(fs.access(path.join(f.session.folder,'cham-cong.xlsx')));assert.ok(f.session.apiMessages.some(m=>m.content?.some?.(block=>block.type==='tool_result'&&block.is_error)));}finally{await model.close();}
});

test('A denied Chat write never registers output or a success card',async()=>{
  const f=await fixture(),model=await artifactModel('sql');f.session.permissionMode='default';let engine,approvals=0;
  try{engine=engineFor(f,model,event=>{if(event.type==='approval'){approvals++;queueMicrotask(()=>engine.resolve(event.approval.id,false));}});await engine.run(f.session.id,'Create the timesheet.');assert.equal(approvals,1);assert.deepEqual(cards(f.session),[]);assert.equal((f.session.artifacts||[]).length,0);await assert.rejects(fs.access(path.join(f.session.folder,'cham-cong.xlsx')));}finally{await model.close();}
});

test('Stopping Chat while awaiting approval leaves no file and no output card',async()=>{
  const f=await fixture(),model=await artifactModel('sql');f.session.permissionMode='default';let engine;
  try{engine=engineFor(f,model,event=>{if(event.type==='approval')queueMicrotask(()=>engine.cancel(f.session.id));});await engine.run(f.session.id,'Create the timesheet.');assert.equal(f.session.status,'stopped');assert.deepEqual(cards(f.session),[]);assert.equal((f.session.artifacts||[]).length,0);assert.equal(engine.runs.size,0);assert.equal(engine.pending().length,0);await assert.rejects(fs.access(path.join(f.session.folder,'cham-cong.xlsx')));}finally{await model.close();}
});

test('Text alone cannot manufacture an output card or register an invented file',async()=>{
  const f=await fixture(),model=await artifactModel('sql',[],{finalText:'[Download](sandbox:/mnt/data/invented.xlsx)'});
  try{await engineFor(f,model).run(f.session.id,'Only a model link, no actual tool write.');assert.equal(f.session.status,'done');assert.equal((f.session.artifacts||[]).length,0);assert.deepEqual(cards(f.session),[]);assert.equal(artifactForLink(f.session,'sandbox:/mnt/data/invented.xlsx'),null);}finally{await model.close();}
});

test('A verified PNG produces an image preview; removing the file invalidates later access',async()=>{
  const f=await fixture();f.session.folder=path.join(f.root,'workspace');await fs.mkdir(f.session.folder);
  const data=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jV3sAAAAASUVORK5CYII=','base64');const name=path.join(f.session.folder,'pixel.png');await fs.writeFile(name,data);const record=await registerArtifact(f.session,'pixel.png'),preview=await inspectArtifact(f.session,record.id);assert.equal(preview.kind,'image');assert.equal(preview.dataURL,'data:image/png;base64,'+data.toString('base64'));await fs.unlink(name);await assert.rejects(artifactPath(f.session,record.id));
});

test('Workbook preview avoids repeated merged headers and model inspection reports real formula and dropdown metadata',async()=>{
  const f=await fixture(),model=await artifactModel('sql');
  try{await engineFor(f,model).run(f.session.id,'Create the timesheet.');const record=f.session.artifacts[0],preview=await inspectArtifact(f.session,record.id);assert.match(preview.sheets[0].rows[0][0],/CHẤM CÔNG/);assert.equal(preview.sheets[0].rows[0][1],null);const text=await extractText(path.join(f.session.folder,record.path));const meta=JSON.parse(text.split('\n')[1]);assert.ok(meta.formulas>0);assert.ok(meta.validationRuleCount>0);assert.equal(meta.validationExamples[0].type,'list');assert.ok(meta.views.some(v=>v.state==='frozen'));}finally{await model.close();}
});
