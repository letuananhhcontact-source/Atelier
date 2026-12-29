import http from 'node:http';
import {randomUUID, timingSafeEqual} from 'node:crypto';
import {getModelCapabilities} from './model-capabilities.mjs';
import {responseProfile} from './workspace-runtime.mjs';

class GatewayError extends Error {
  constructor(message,status=400,type='invalid_request_error'){super(message);Object.assign(this,{status,type});}
}
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
export function gatewayRequest(body) {
  if(!object(body)||!/^claude-[a-z0-9.-]+$/.test(body.model)||!Array.isArray(body.messages)||!body.messages.length||!Number.isInteger(body.max_tokens)||body.max_tokens<1)throw new GatewayError('Expected a Claude model, messages and positive max_tokens.');
  const textBlocks=blocks=>typeof blocks==='string'?blocks:Array.isArray(blocks)&&blocks.every(b=>b.type==='text'&&typeof b.text==='string')?blocks.map(b=>b.text).join('\n'):null;
  let system=body.system===undefined?'':textBlocks(body.system);
  if(system===null)throw new GatewayError('SQL gateway accepts text system blocks only.');
  const messages=body.messages.flatMap(m=>{
    if(m.role==='system'){
      const text=textBlocks(m.content);if(text===null)throw new GatewayError('Inline system messages must contain text.');
      system+='\n'+text;return [];
    }
    if(!['user','assistant'].includes(m.role))throw new GatewayError('Unsupported message role.');
    if(typeof m.content==='string')return [{role:m.role,content:m.content}];
    if(!Array.isArray(m.content))throw new GatewayError('Invalid message content.');
    return [{role:m.role,content:m.content.flatMap(b=>{
      if(b.type==='text'&&typeof b.text==='string')return [{type:'text',text:b.text}];
      if(b.type==='tool_use'&&typeof b.id==='string'&&typeof b.name==='string'&&object(b.input))return [{type:'tool_use',id:b.id,name:b.name,input:b.input}];
      if(b.type==='tool_result'&&typeof b.tool_use_id==='string'){
        const content=textBlocks(b.content??'');if(content===null)throw new GatewayError('SQL gateway cannot process image, PDF or binary tool results. Send extracted text.');
        return [{type:'tool_result',tool_use_id:b.tool_use_id,content,is_error:!!b.is_error}];
      }
      if(['thinking','redacted_thinking'].includes(b.type))return [];
      throw new GatewayError('SQL gateway does not support content type: '+String(b.type));
    })}];
  });
  if(!messages.length)throw new GatewayError('At least one user or assistant message is required.');
  if(body.tools!==undefined&&!Array.isArray(body.tools))throw new GatewayError('tools must be an array.');
  const tools=(body.tools||[]).map(t=>{
    if(t.type&&t.type!=='custom'||!/^[-a-zA-Z0-9_]{1,128}$/.test(t.name)||!object(t.input_schema))throw new GatewayError('Only client tools with a name and input_schema are supported. Disable server tools and tool search.');
    return {name:t.name,description:typeof t.description==='string'?t.description:'',input_schema:t.input_schema};
  });
  if(new Set(tools.map(t=>t.name)).size!==tools.length)throw new GatewayError('Duplicate tool names.');
  if(body.tool_choice&& !['auto','none'].includes(body.tool_choice.type))throw new GatewayError('SQL gateway supports auto or none tool_choice.');
  // Reject features rather than silently pretending this adapter provides native REST parity.
  for(const key of ['mcp_servers','container','context_management','output_format'])if(body[key])throw new GatewayError('SQL gateway does not support '+key+'.');
  if(body.output_config?.format)throw new GatewayError('SQL gateway cannot combine a second structured output format with its action protocol.');
  const profile=responseProfile(body.output_config?.effort||'high',body.speed==='fast'?'fast':'standard',body.max_tokens);
  return {model:body.model,system:profile.instruction+'\n'+system,messages,tools:body.tool_choice?.type==='none'?[]:tools,maxTokens:getModelCapabilities({model:body.model,provider:'snowflake',transport:'sql',effort:profile.effort,maxTokens:profile.maxTokens}).tokens.effective,effort:profile.effort};
}

export function messageEnvelope(response,model){
  return {id:'msg_'+randomUUID().replaceAll('-',''),type:'message',role:'assistant',model:response.model||model,content:response.content,stop_reason:response.stop_reason||'end_turn',stop_sequence:null,usage:{input_tokens:response.usage?.input_tokens||0,output_tokens:response.usage?.output_tokens||0}};
}
export function writeEvents(res,message){
  const send=(event,data)=>res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  send('message_start',{type:'message_start',message:{...message,content:[],stop_reason:null,usage:{...message.usage,output_tokens:0}}});
  message.content.forEach((b,index)=>{
    send('content_block_start',{type:'content_block_start',index,content_block:b.type==='text'?{type:'text',text:''}:{type:'tool_use',id:b.id,name:b.name,input:{}}});
    const value=b.type==='text'?b.text:JSON.stringify(b.input);
    for(let offset=0;offset<value.length;offset+=2048)send('content_block_delta',{type:'content_block_delta',index,delta:b.type==='text'?{type:'text_delta',text:value.slice(offset,offset+2048)}:{type:'input_json_delta',partial_json:value.slice(offset,offset+2048)}});
    send('content_block_stop',{type:'content_block_stop',index});
  });
  send('message_delta',{type:'message_delta',delta:{stop_reason:message.stop_reason,stop_sequence:null},usage:message.usage});
  send('message_stop',{type:'message_stop'});res.end();
}

export class LocalGateway {
  constructor({token,infer,onChange=()=>{}}){Object.assign(this,{token,infer,onChange});this.server=null;this.controllers=new Set();this.stats={requests:0,completed:0,failed:0,active:0,lastModel:'',lastStatus:'',lastDurationMs:0,lastError:''};}
  status(){return {running:!!this.server?.listening,baseURL:this.server?.listening?'http://127.0.0.1:'+this.server.address().port:'',...this.stats};}
  async start(port=8787){
    if(this.server?.listening)return this.status();
    const server=http.createServer((req,res)=>this.handle(req,res));this.server=server;
    server.requestTimeout=30000;server.headersTimeout=10000;
    try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});}
    catch(e){this.server=null;throw new Error(e.code==='EADDRINUSE'?'Cổng 8787 đang được ứng dụng khác sử dụng. Hãy dừng bộ chuyển tiếp cũ.':e.message);}
    server.on('error',()=>{});this.onChange();return this.status();
  }
  async stop(){
    const server=this.server;this.server=null;for(const c of this.controllers)c.abort(new Error('Gateway stopped.'));
    if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});this.onChange();
  }
  async handle(req,res){
    let ping,controller,started;
    const json=(status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));};
    try{
      const host=req.headers.host||'';
      if(!/^(127\.0\.0\.1|localhost):\d+$/.test(host)||req.headers.origin)throw new GatewayError('Local CLI clients only.',403,'permission_error');
      const supplied=req.headers.authorization?.replace(/^Bearer /,'')||req.headers['x-api-key']||'';
      if(typeof supplied!=='string'||Buffer.byteLength(supplied)!==Buffer.byteLength(this.token)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(this.token)))throw new GatewayError('Invalid gateway credential.',401,'authentication_error');
      const route=new URL(req.url,'http://127.0.0.1').pathname;
      if(req.method==='GET'&&route==='/health'){json(200,{ok:true,...this.status(),transport:'sql-adapter',nativeREST:false});return;}
      if(req.method==='POST'&&route==='/v1/messages/count_tokens')throw new GatewayError('Exact token counting is unavailable on the SQL adapter; use the client estimate.',404,'not_found_error');
      if(req.method!=='POST'||route!=='/v1/messages')throw new GatewayError('Unknown endpoint.',404,'not_found_error');
      if(this.controllers.size>=2)throw new GatewayError('At most two gateway requests at once.',429,'rate_limit_error');
      const chunks=[];let bytes=0;
      for await(const chunk of req){bytes+=chunk.length;if(bytes>4*1024*1024)throw new GatewayError('Request exceeds 4 MB.',413);chunks.push(chunk);}
      let body;try{body=JSON.parse(Buffer.concat(chunks));}catch{throw new GatewayError('Invalid JSON.');}
      const request=gatewayRequest(body);
      if(this.controllers.size>=2)throw new GatewayError('At most two gateway requests at once.',429,'rate_limit_error');
      controller=new AbortController();this.controllers.add(controller);res.on('close',()=>{if(!res.writableEnded)controller.abort(new Error('Client disconnected.'));});
      started=Date.now();Object.assign(this.stats,{requests:this.stats.requests+1,active:this.controllers.size,lastModel:request.model,lastStatus:'running',lastError:''});this.onChange();
      if(body.stream){
        res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache','x-accel-buffering':'no'});res.flushHeaders();
        res.write('event: ping\ndata: {"type":"ping"}\n\n');
        ping=setInterval(()=>{if(!res.destroyed)res.write('event: ping\ndata: {"type":"ping"}\n\n');},10000);
      }
      const response=await this.infer({...request,signal:controller.signal});controller.signal.throwIfAborted();
      const message=messageEnvelope(response,request.model);
      if(body.stream)writeEvents(res,message);else json(200,message);
      this.stats.completed++;this.stats.lastStatus='done';
    }catch(e){
      const status=e.status&&e.status>=400&&e.status<=599?e.status:502;
      const data={type:'error',error:{type:e.type||'api_error',message:e.message||'Gateway request failed.'}};
      if(started){this.stats.failed++;this.stats.lastStatus=controller?.signal.aborted?'cancelled':'error';this.stats.lastError=data.error.message.slice(0,1200);}
      if(!res.destroyed){if(res.headersSent){res.write('event: error\ndata: '+JSON.stringify(data)+'\n\n');res.end();}else json(status,data);}
    }finally{
      clearInterval(ping);if(controller)this.controllers.delete(controller);
      if(started){this.stats.active=this.controllers.size;this.stats.lastDurationMs=Date.now()-started;this.onChange();}
    }
  }
}
