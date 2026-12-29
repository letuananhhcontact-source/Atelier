import http from 'node:http';
const handle='12345678-abcd-1234-abcd-123456789abc';
export async function mockSQL({pending=false,slow=false,error=null,empty=false,agent=false,nativeStatus=403,nativeCode='003001'}={}) {
  const calls=[];
  let pendingBody;
  const server=http.createServer(async(req,res)=>{
    let text='';for await(const b of req)text+=b;
    const body=text?JSON.parse(text):null;calls.push({path:req.url,method:req.method,headers:req.headers,body});
    if(body?.bindings)pendingBody=body;
    const query=req.method==='GET'?pendingBody:body;
    res.setHeader('content-type','application/json');
    if(req.url.endsWith('/v1/messages')){res.writeHead(nativeStatus);res.end(JSON.stringify({code:nativeCode,message:'This account is not allowed to access this endpoint.'}));return;}
    if(req.url.endsWith('/cancel')){res.end('{}');return;}
    if(error){res.writeHead(error.status||200);res.end(JSON.stringify(error.body));return;}
    if(req.method==='POST'&&pending||req.method==='GET'&&slow){res.writeHead(202);res.end(JSON.stringify({statementHandle:handle,statementStatusUrl:'https://untrusted.invalid/steal'}));return;}
    let detail={choices:[{messages:'SQL_MOCK_OK — đây là phản hồi kiểm thử.'}],usage:{prompt_tokens:32,completion_tokens:8}};
    if(query?.bindings?.['4']) {
      const prompt=query.bindings['2'].value;
      const input=JSON.parse(prompt.slice(prompt.indexOf('{"system":')));
      const start=input.conversation.findLastIndex(m=>m.role==='user'&&(typeof m.content==='string'||m.content?.some(b=>b.type==='text')));const turn=input.conversation.slice(Math.max(start,0));const latest=JSON.stringify(turn[0]?.content||'');const done=JSON.stringify(turn).includes('tool_result');
      let calls=[];
      if(agent&&!done&&latest.includes('TEST_WRITE'))calls=[{name:'write_file',arguments_json:JSON.stringify({path:'sql-note.txt',content:'SQL agent wrote this real test file.'})}];
      if(agent&&!done&&latest.includes('TEST_COMMAND'))calls=[{name:'run_command',arguments_json:JSON.stringify({command:"Write-Output 'SQL_AGENT_COMMAND_OK'",timeout_seconds:5})}];
      if(latest.includes('TEST_INVALID_TOOL'))calls=[{name:'unlisted_tool',arguments_json:'{}'}];
      if(latest.includes('LOOP_FOREVER'))calls=[{name:'list_files',arguments_json:'{}'}];
      detail={structured_output:[{type:'json',raw_message:{message:calls.length?'SQL mock requests a tool.':!agent||input.system.includes('Mode: chat.')?'SQL_MOCK_OK — đây là phản hồi kiểm thử.':'SQL_MOCK_WORK_DONE',calls}}],usage:agent?{prompt_tokens:50,completion_tokens:20}:{prompt_tokens:32,completion_tokens:8}};
    }
    res.end(JSON.stringify({code:'090001',data:[[empty?null:JSON.stringify(detail)]]}));
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  return {url:'http://127.0.0.1:'+server.address().port,calls,close:()=>new Promise(r=>{server.closeAllConnections();server.close(r);})};
}
