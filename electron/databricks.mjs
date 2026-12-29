import {databricksModelMatches,databricksEffort} from './databricks-models.mjs';
import {EventEmitter} from 'node:events';
export const databricksModels=['gpt-oss-120b','gpt-oss-20b','qwen35-122b-a10b','qwen3-next-80b-a3b-instruct','llama-4-maverick','meta-llama-3-3-70b-instruct','meta-llama-3-1-8b-instruct','gemma-3-12b'].map(n=>({id:'databricks-'+n,display_name:n+' · Databricks'}));
export function databricksHost(value){const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/'||!/^dbc-[a-z0-9-]+\.cloud\.databricks\.com$/i.test(u.hostname))throw new Error('Nhập Workspace URL HTTPS Databricks, không kèm đường dẫn hoặc tham số.');return u.origin;}
export function chatRequest(request){
 // Gemma's constrained decoder rejects these validation keywords. Keep the
 // original tool schemas intact; adapt only the wire representation.
 const gemmaConstraints={array:['maxItems','minItems','uniqueItems'],integer:['minimum','maximum','exclusiveMinimum','exclusiveMaximum','multipleOf'],number:['minimum','maximum','exclusiveMinimum','exclusiveMaximum','multipleOf'],string:['minLength','maxLength','pattern','format'],object:['minProperties','maxProperties']};
 const wireSchema=value=>{
  if(Array.isArray(value))return value.map(wireSchema);
  if(!value||typeof value!=='object')return value;
  return Object.fromEntries(Object.entries(value).filter(([key])=>request.model!=='databricks-gemma-3-12b'||!gemmaConstraints[value.type]?.includes(key)).map(([key,v])=>[key,wireSchema(v)]));
 };
 const messages=[{role:'system',content:request.system||''}];
 for(const m of request.messages){const blocks=typeof m.content==='string'?[{type:'text',text:m.content}]:m.content||[];const text=blocks.filter(b=>b.type==='text').map(b=>b.text).join('\n');const calls=blocks.filter(b=>b.type==='tool_use');const results=blocks.filter(b=>b.type==='tool_result');
  if(blocks.some(b=>['image','document'].includes(b.type)))throw new Error('Kết nối Databricks này chỉ gửi văn bản; hãy dùng nội dung OCR/trích xuất.');
  if(text||calls.length)messages.push({role:m.role,content:text||null,...(calls.length?{tool_calls:calls.map(b=>({id:b.id,type:'function',function:{name:b.name,arguments:JSON.stringify(b.input)}}))}:{})});
  for(const b of results)messages.push({role:'tool',tool_call_id:b.tool_use_id,content:typeof b.content==='string'?b.content:(b.content||[]).filter(x=>x.type==='text').map(x=>x.text).join('\n')||'[Kết quả ảnh chưa được gửi qua kết nối Databricks văn bản.]'});
 }
 if(request.reasoning_effort&&!databricksEffort(request.model).includes(request.reasoning_effort))throw new Error('Model Databricks chưa hỗ trợ effort '+request.reasoning_effort+'.');
 if(request.tools?.length>32)throw new Error('Databricks chỉ hỗ trợ tối đa 32 công cụ mỗi lượt. Hãy nạp MCP theo nhu cầu.');
 return {model:request.model,messages,...(request.reasoning_effort?{reasoning_effort:request.reasoning_effort}:{}),max_tokens:Math.min(request.max_tokens||8192,8192),stream:true,stream_options:{include_usage:true},...(request.tools?.length?{tools:request.tools.map(t=>({type:'function',function:{name:t.name,description:t.description,parameters:wireSchema(t.input_schema)}}))}:{})};
}
// ChatMessage.content can be a string or structured content blocks. Never let
// JavaScript coerce a block into "[object Object]", or expose reasoning as text.
export function databricksContent(value){
 if(value==null)return {text:'',reasoning:false};
 if(typeof value==='string')return {text:value,reasoning:false};
 if(Array.isArray(value))return value.reduce((result,part)=>{const next=databricksContent(part);result.text+=next.text;result.reasoning ||= next.reasoning;return result;},{text:'',reasoning:false});
 if(typeof value==='object'){
  if(['reasoning','thinking','redacted_thinking'].includes(value.type))return {text:'',reasoning:true};
  if(['text','output_text'].includes(value.type)&&(value.text==null||typeof value.text==='string'))return {text:value.text||'',reasoning:false};
  if(value.type==='refusal'&&typeof value.refusal==='string')return {text:value.refusal,reasoning:false};
 }
 throw new Error('Databricks trả nội dung không đúng định dạng văn bản hỗ trợ; chưa chuyển dữ liệu này thành câu trả lời.');
}
export function databricksClient(key,config,fetcher=fetch){
 const host=databricksHost(config.databricksHost);
 return {messages:{stream(request,{signal}={}){const events=new EventEmitter();let promise;
 let pendingText='',textTimer;const flush=()=>{clearTimeout(textTimer);textTimer=undefined;if(pendingText){events.emit('text',pendingText);pendingText='';}};
 const run=async()=>{const started=Date.now();try{const response=await fetcher(host+'/serving-endpoints/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(chatRequest(request)),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(900000)]):AbortSignal.timeout(900000),redirect:'error'});
  if(!response.ok)throw new Error('Databricks HTTP '+response.status+': '+(await response.text()).slice(0,1200));
  const timing={headersMs:Date.now()-started};let done=false;
 let buffer='',text='',returned=null,finish='',usage={},calls=new Map();const decoder=new TextDecoder();
  const accept=line=>{if(!line.startsWith('data:'))return;const raw=line.slice(5).trim();if(!raw)return;if(raw==='[DONE]'){done=true;return;}const chunk=JSON.parse(raw);if(chunk.error)throw new Error(chunk.error.message||'Databricks stream error');if(chunk.model){if(!databricksModelMatches(request.model,chunk.model))throw new Error('Databricks trả model khác yêu cầu: '+chunk.model);returned=chunk.model;}usage=chunk.usage||usage;const choice=chunk.choices?.[0];if(!choice)return;finish=choice.finish_reason||finish;const d=choice.delta||{};const normalized=databricksContent(d.content);if((d.reasoning_content||normalized.reasoning)&&!text)events.emit('status',{phase:'reasoning',label:'Model đang suy luận'});if(normalized.text){timing.firstTextMs??=Date.now()-started;text+=normalized.text;pendingText+=normalized.text;if(text===normalized.text)flush();else if(!textTimer)textTimer=setTimeout(flush,32);}for(const t of d.tool_calls||[]){const entry=calls.get(t.index)||{id:'',name:'',arguments:''};entry.id=t.id||entry.id;entry.name+=t.function?.name||'';entry.arguments+=t.function?.arguments||'';calls.set(t.index,entry);}};
  for await(const bytes of response.body){timing.firstByteMs??=Date.now()-started;buffer+=decoder.decode(bytes,{stream:true});let n;while((n=buffer.indexOf('\n'))>=0){accept(buffer.slice(0,n).trimEnd());buffer=buffer.slice(n+1);if(done){buffer='';break;}}if(done)break;if(buffer.length>2000000)throw new Error('Khối streaming Databricks quá lớn.');}buffer+=decoder.decode();if(buffer.trim())accept(buffer.trim());
  if(!done&&!finish)throw new Error('Luồng Databricks bị ngắt trước khi hoàn tất. Nội dung đã nhận được giữ lại; chưa thực thi công cụ chưa hoàn chỉnh.');
  if(returned&&!databricksModelMatches(request.model,returned))throw new Error('Databricks trả model khác yêu cầu: '+returned);
  const content=[];if(text)content.push({type:'text',text});for(const c of calls.values()){if(!c.id||!c.name)throw new Error('Databricks trả công cụ thiếu ID/tên.');content.push({type:'tool_use',id:c.id,name:c.name,input:JSON.parse(c.arguments||'{}')});}if(!content.length)throw new Error(finish==='length'?'Model đã dùng hết ngân sách token trước khi có câu trả lời. Chọn effort thấp hơn hoặc tăng trần đầu ra trong giới hạn kết nối.':'Databricks trả phản hồi rỗng.');
  return {model:returned||undefined,timing:{...timing,totalMs:Date.now()-started},content,stop_reason:finish==='length'?'max_tokens':calls.size?'tool_use':'end_turn',usage:{input_tokens:usage.prompt_tokens||0,output_tokens:usage.completion_tokens||0}};
 }catch(e){throw new Error(String(e.message).replaceAll(key,'[đã ẩn PAT]'));}finally{flush();}};
 events.finalMessage=()=>promise||(promise=run());return events;
 }}};
}
