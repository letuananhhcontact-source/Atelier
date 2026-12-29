import {EventEmitter} from 'node:events';
import {nvidiaProvider,nvidiaSpec,nvidiaMaxOutput,nvidiaKey} from './nvidia.mjs';
import {alibabaProvider,alibabaSpec,alibabaMaxOutput,alibabaKey,alibabaEndpoint} from './alibaba.mjs';
import {fitLocalChatRequest,localResponseText} from './local-context.mjs';
import {acquireLocalCoding,installedLocalCodingModels,localCodingMaxOutput,localCodingProvider} from './local-coding.mjs';

// Curated anonymous routes only. Never attach credentials from another provider,
// discover paid models, retry another platform, or change a user's saved default.
export const freeApis = Object.freeze({
  pollinations: {name:'Pollinations · Miễn phí',url:'https://text.pollinations.ai/openai',site:'https://pollinations.ai',models:[{id:'openai-fast',display_name:'GPT-OSS 20B · Pollinations (miễn phí)'}],returned:['gpt-oss-20b']},
  llm7: {name:'LLM7 · Miễn phí',url:'https://api.llm7.io/v1/chat/completions',site:'https://llm7.io',models:[{id:'gpt-oss:20b',display_name:'GPT-OSS 20B · LLM7 (miễn phí)'}],returned:['gpt-oss:20b','gpt-oss-20b']},
});
export const isFreeApi = provider => provider===localCodingProvider||Object.hasOwn(freeApis,provider);
export function freeApiSpec(provider) {
  if(provider===localCodingProvider){const models=installedLocalCodingModels();return {name:'Atelier Local',models,returned:models.map(m=>m.id)};}
  if(!isFreeApi(provider))throw new Error('API miễn phí không hợp lệ.');
  return freeApis[provider];
}
const authenticatedApis = Object.freeze({[nvidiaProvider]:nvidiaSpec,[alibabaProvider]:alibabaSpec});
export const isAuthenticatedChatApi = provider => Object.hasOwn(authenticatedApis,provider);
export const isChatCompletionsApi = provider => isAuthenticatedChatApi(provider)||isFreeApi(provider);
export const chatCompletionsSpec = provider => isAuthenticatedChatApi(provider)?authenticatedApis[provider]:freeApiSpec(provider);
export function freeModelMatches(provider,requested,returned) {
  const spec=chatCompletionsSpec(provider);
  return spec.models.some(m=>m.id===requested)&&(provider===localCodingProvider?returned===requested:spec.returned.includes(returned));
}
export function freeChatRequest(request,provider,{toolReasoning,connectionTest=false}={}) {
  const spec=chatCompletionsSpec(provider);
  const nvidia=provider===nvidiaProvider;
  const local=provider===localCodingProvider,alibaba=provider===alibabaProvider;
  if(!spec.models.some(m=>m.id===request.model))throw new Error(local?'Model Atelier Local chưa được cài.':isAuthenticatedChatApi(provider)?'Model chưa được cấu hình cho '+spec.name+'.':'Chỉ hỗ trợ model miễn phí đã kiểm tra của '+spec.name+'.');
  const messages=[];
  if(request.system)messages.push({role:'system',content:request.system});
  for(const message of request.messages||[]) {
    const blocks=typeof message.content==='string'?[{type:'text',text:message.content}]:message.content||[];
    if(blocks.some(b=>['image','document'].includes(b.type)))throw new Error('Kết nối này chỉ nhận văn bản trích xuất; lịch sử ảnh/PDF gốc được giữ nguyên. Hãy dùng chat mới.');
    const text=blocks.filter(b=>b.type==='text').map(b=>b.text).join('\n'),calls=blocks.filter(b=>b.type==='tool_use');
    const reasoning=nvidia&&calls.length?toolReasoning?.get(calls[0].id):undefined;
    if(text||calls.length)messages.push({role:message.role,content:text||null,...(reasoning?{reasoning_content:reasoning}:{}),...(calls.length?{tool_calls:calls.map(b=>({id:b.id,type:'function',function:{name:b.name,arguments:JSON.stringify(b.input)}}))}:{})});
    for(const result of blocks.filter(b=>b.type==='tool_result'))messages.push({role:'tool',tool_call_id:result.tool_use_id,content:typeof result.content==='string'?result.content:(result.content||[]).filter(b=>b.type==='text').map(b=>b.text).join('\n')});
  }
  if(request.tools?.length>32)throw new Error('Kết nối này hỗ trợ tối đa 32 công cụ được nạp mỗi lượt.');
  return {model:request.model,messages,max_tokens:Math.max(1,Math.min(request.max_tokens||2048,local?localCodingMaxOutput:nvidia?nvidiaMaxOutput:alibaba?alibabaMaxOutput:2048)),stream:true,...(nvidia?{reasoning_effort:'low',stream_options:{include_usage:true}}:{}),...(alibaba?{enable_thinking:!connectionTest,stream_options:{include_usage:true}}:{}),...(local?{temperature:0.2,stream_options:{include_usage:true}}:{}),...(request.tools?.length?{tools:request.tools.map(t=>({type:'function',function:{name:t.name,description:t.description,parameters:t.input_schema}}))}:{})};
}
async function countLocalTokens(lease, body, signal, fetcher) {
  async function post(route, payload) {
    const response = await fetcher(new URL(route, lease.url), {
      method:'POST', headers:{...lease.headers,'Content-Type':'application/json'},
      body:JSON.stringify(payload), redirect:'error', signal,
    });
    if(!response.ok) throw new Error('Bộ đếm token Atelier Local trả lỗi HTTP '+response.status+'.');
    return response.json();
  }
  const {prompt} = await post('/apply-template', body);
  if(typeof prompt!=='string') throw new Error('Atelier Local chưa định dạng được ngữ cảnh.');
  const {tokens} = await post('/tokenize', {content:prompt,add_special:true,parse_special:true});
  if(!Array.isArray(tokens)) throw new Error('Atelier Local chưa đếm được ngữ cảnh.');
  return tokens.length;
}

export function freeApiClient(provider,{fetcher=fetch,testBaseURL,key,workspaceId,connectionTest=false}={}) {
  const spec=chatCompletionsSpec(provider);
  const nvidia=provider===nvidiaProvider;
  const alibaba=provider===alibabaProvider;
  const token=nvidia?nvidiaKey(key):alibaba?alibabaKey(key):'';
  const url=alibaba?alibabaEndpoint(workspaceId):spec.url;
  const authorization=token?{Authorization:'Bearer '+token}:{};
  const authorizationHelp=nvidia?'Kiểm tra API key và quyền dùng model trên NVIDIA Build.':'Kiểm tra Workspace ID, API key Singapore, Free Quota Only và hạn mức của model trên Alibaba Model Studio.';
  const toolReasoning=new Map();
  const providerError=message=>{
    const value=String(message);
    return (token?value.replaceAll(token,'[đã ẩn khóa]'):value).replace(/nvapi-[A-Za-z0-9_-]+/g,'[đã ẩn khóa]');
  };
  return {messages:{stream(request,{signal,localReport=false}={}) {
    const events=new EventEmitter();let promise;
    const run=async()=>{
      const local=provider===localCodingProvider;
      if(local)events.emit('status',{phase:'loading',label:'Đang nạp model trên máy'});
      const lease=local?await acquireLocalCoding(request.model,signal):null;
      try {
      const started=Date.now(),timing={},calls=new Map();let text='',reasoning='',returned,finish='',usage={},done=false;
      let published=0;
      const publish=complete=>{
        const output=local?localResponseText(text,complete,localReport):{text,rawTool:false};
        if(output.text.length>published){events.emit('text',output.text.slice(published));published=output.text.length;}
        return output;
      };
      const accept=chunk=>{
        if(chunk.error)throw new Error(providerError(chunk.error.message||spec.name+' trả lỗi.'));
        if(chunk.model){if(!freeModelMatches(provider,request.model,chunk.model))throw new Error(providerError(spec.name+' trả model khác yêu cầu: '+chunk.model+'. Chưa thực thi công cụ.'));returned=chunk.model;}
        usage=chunk.usage||usage;const choice=chunk.choices?.[0];if(!choice)return;
        finish=choice.finish_reason||finish;const delta=choice.delta||choice.message||{};
        if(delta.content){timing.firstTextMs??=Date.now()-started;text+=delta.content;publish(false);}
        if(delta.reasoning||delta.reasoning_content){
          if(nvidia)reasoning+=delta.reasoning_content||delta.reasoning;
          events.emit('status',{phase:'reasoning',label:'Model đang suy luận'});
        }
        for(const [position,call] of (delta.tool_calls||[]).entries()) {
          const index=call.index??position,entry=calls.get(index)||{id:'',name:'',arguments:''};
          entry.id=call.id||entry.id;entry.name+=call.function?.name||'';entry.arguments+=call.function?.arguments||'';calls.set(index,entry);
        }
      };
      const timeout=AbortSignal.timeout(local?300000:120000);
      const requestSignal=signal?AbortSignal.any([signal,timeout]):timeout;
      let body=freeChatRequest(request,provider,{toolReasoning,connectionTest});
      if(lease) body=await fitLocalChatRequest(body, candidate=>countLocalTokens(lease,candidate,requestSignal,fetcher));
      const response=await fetcher(lease?.url||testBaseURL||url,{method:'POST',headers:{'Content-Type':'application/json',Accept:'text/event-stream, application/json',...lease?.headers,...authorization},body:JSON.stringify(body),redirect:'error',signal:requestSignal});
      timing.headersMs=Date.now()-started;
      if(!response.ok)throw new Error(spec.name+' HTTP '+response.status+'. '+(response.status===429?'Đã chạm giới hạn miễn phí; thử lại sau. ':'')+(token?(response.status===401||response.status===403||alibaba&&response.status===402?authorizationHelp:''):providerError(await response.text()).slice(0,500)));
      const decoder=new TextDecoder();let buffer='',total=0;
      const sse=/text\/event-stream/i.test(response.headers.get('content-type')||'');
      const line=value=>{if(!value.startsWith('data:'))return;const raw=value.slice(5).trim();if(raw==='[DONE]'){done=true;return;}if(raw)accept(JSON.parse(raw));};
      for await(const bytes of response.body) {
        timing.firstByteMs??=Date.now()-started;total+=bytes.length;if(total>8*1024*1024)throw new Error('Phản hồi API vượt giới hạn.');
        buffer+=decoder.decode(bytes,{stream:true});
        if(sse){let n;while((n=buffer.indexOf('\n'))>=0){line(buffer.slice(0,n).trimEnd());buffer=buffer.slice(n+1);if(done)break;}if(done)break;}
      }
      buffer+=decoder.decode();if(sse){if(buffer.trim()&&!done)line(buffer.trim());if(!done&&!finish)throw new Error('Luồng API bị ngắt; chưa thực thi công cụ chưa hoàn chỉnh.');}else accept(JSON.parse(buffer));
      if(!returned)throw new Error('API không báo model đã dùng; chưa thực thi công cụ.');
      if(finish==='length'&&calls.size)throw new Error('Lệnh công cụ chưa hoàn tất do hết token; chưa thực thi.');
      const finalText=publish(true);
      const content=[];if(finalText.text)content.push({type:'text',text:finalText.text});
      for(const call of calls.values()){if(!call.id||!call.name)throw new Error('Phản hồi công cụ thiếu tên/ID.');content.push({type:'tool_use',id:call.id,name:call.name,input:JSON.parse(call.arguments||'{}')});}
      if(nvidia&&reasoning&&calls.size)toolReasoning.set(calls.values().next().value.id,reasoning);
      if(!content.length&&!finalText.rawTool)throw new Error('API chưa trả nội dung. Thử lại sau.');
      return {model:returned,content,...(finalText.rawTool?{unexpectedLocalToolText:true}:{}),stop_reason:calls.size?'tool_use':finish==='length'?'max_tokens':'end_turn',usage:{input_tokens:usage.prompt_tokens||0,output_tokens:usage.completion_tokens||0},timing:{...timing,totalMs:Date.now()-started}};
      } finally { lease?.release(); }
    };
    events.finalMessage=()=>promise||(promise=run());return events;
  }}};
}
