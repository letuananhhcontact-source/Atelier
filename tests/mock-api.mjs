import http from 'node:http';
import { modelList } from '../electron/store.mjs';
export async function mockAPI() {
  const requests=[]; const httpRequests=[]; const sockets=new Set();
  const server=http.createServer(async(req,res)=>{
    if(req.url.startsWith('/v1/models')){res.setHeader('content-type','application/json');res.end(JSON.stringify({data:modelList.map(m=>({...m,type:'model',created_at:'2026-09-01T00:00:00Z'})),has_more:false,first_id:modelList[0].id,last_id:modelList.at(-1).id}));return;}
    if(req.url==='/browser'){res.setHeader('content-type','text/html');res.end('<html><head><title>Atelier browser test</title></head><body><h1>Browser fixture</h1><input aria-label="Name"><button onclick="document.querySelector(\'h1\').textContent=\'Clicked\'">Confirm</button></body></html>');return;}
    if(req.method!=='POST'){res.writeHead(404);res.end();return;}
    let input='';for await(const chunk of req)input+=chunk;const body=JSON.parse(input);requests.push(body);httpRequests.push({path:req.url,headers:req.headers});
    const start=body.messages.findLastIndex(m=>m.role==='user'&&(typeof m.content==='string'||m.content?.some(b=>b.type==='text')));const turn=body.messages.slice(Math.max(start,0));const first=turn[0];const text=JSON.stringify(first?.content||'');
    for(const code of [401,402,404,429])if(text.includes('ERROR_'+code)){res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify({type:'error',error:{type:'api_error',message:'test status '+code}}));return;}
    const emit=(type,data)=>res.write(`event: ${type}\ndata: ${JSON.stringify({type,...data})}\n\n`);
    const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const toolsDone=turn.some(m=>m.role==='user'&&Array.isArray(m.content)&&m.content.some(b=>b.type==='tool_result'));
    let content=[{type:'text',text:'Đây là phản hồi từ máy chủ kiểm thử. **Kết nối luồng hoạt động.**'}];let stop='end_turn';
    if(text.includes('TEST_WRITE')&&!toolsDone){content=[{type:'text',text:'Tôi sẽ tạo file và chờ bạn duyệt.'},{type:'tool_use',id:'tool_plan',name:'update_plan',input:{tasks:[{title:'Tạo ghi chú',status:'running'}]}},{type:'tool_use',id:'tool_write',name:'write_file',input:{path:'notes.txt',content:'Atelier integration test\nDữ liệu được ghi thật.'}}];stop='tool_use';}
    if(text.includes('TEST_DOCUMENT')&&!toolsDone){content=[{type:'tool_use',id:'tool_document',name:'create_document',input:{path:'report.docx',format:'docx',data:{title:'Báo cáo',paragraphs:['Một báo cáo kiểm thử.']}}}];stop='tool_use';}
    if(text.includes('TEST_COMMAND')&&!toolsDone){content=[{type:'tool_use',id:'tool_command',name:'run_command',input:{command:"Write-Output 'ATELIER_TERMINAL_OK'",timeout_seconds:5}}];stop='tool_use';}
    if(text.includes('TEST_MCP')&&!toolsDone){content=[{type:'tool_use',id:'tool_mcp',name:'mcp_qa_echo',input:{text:'Atelier MCP test'}}];stop='tool_use';}
    if(text.includes('TEST_BROWSER')){
      const completed=turn.flatMap(m=>m.role==='user'&&Array.isArray(m.content)?m.content.filter(b=>b.type==='tool_result'):[]).length;
      const steps=[{name:'browser_navigate',input:{url:'http://127.0.0.1:'+server.address().port+'/browser'}},{name:'browser_type',input:{selector:'input',text:'Atelier browser test'}},{name:'browser_click',input:{selector:'button'}},{name:'browser_read',input:{}},{name:'browser_screenshot',input:{}}];
      if(completed<steps.length){content=[{type:'tool_use',id:'browser_'+completed,...steps[completed]}];stop='tool_use';}
    }
    if(text.includes('LOOP_FOREVER')){content=[{type:'tool_use',id:'tool_'+requests.length,name:'list_files',input:{}}];stop='tool_use';}
    if(text.includes('SLOW_STREAM')){content=[{type:'text',text:'Đang nhận một phần…'}];}
    if(text.includes('LONG_ANSWER')){stop='max_tokens';}
    if(body.stream===false||body.stream===undefined){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({id:'msg_test',type:'message',role:'assistant',model:body.model,content,stop_reason:stop,usage:{input_tokens:100,output_tokens:45}}));return;}
    res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache','connection':'keep-alive'});
    emit('message_start',{message:{id:'msg_test_'+requests.length,type:'message',role:'assistant',model:body.model,content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:100,output_tokens:0}}});
    for(const [index,block] of content.entries()){
      if(block.type==='text'){
        emit('content_block_start',{index,content_block:{type:'text',text:''}});
        for(const piece of block.text.match(/.{1,14}/gu)||[]){emit('content_block_delta',{index,delta:{type:'text_delta',text:piece}});await delay(8);}
      }else{
        emit('content_block_start',{index,content_block:{type:'tool_use',id:block.id,name:block.name,input:{}}});emit('content_block_delta',{index,delta:{type:'input_json_delta',partial_json:JSON.stringify(block.input)}});
      }
      emit('content_block_stop',{index});
    }
    if(text.includes('SLOW_STREAM')){const timer=setInterval(()=>res.write(': ping\n\n'),300);res.on('close',()=>clearInterval(timer));return;}
    emit('message_delta',{delta:{stop_reason:stop,stop_sequence:null},usage:{output_tokens:45}});emit('message_stop',{});res.end();
  });
  server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {url:'http://127.0.0.1:'+server.address().port,requests,httpRequests,close:async()=>{for(const s of sockets)s.destroy();await new Promise(resolve=>server.close(resolve));}};
}
