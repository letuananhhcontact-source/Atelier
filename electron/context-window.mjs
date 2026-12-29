import {localCodingContext,localCodingProvider} from './local-coding.mjs';
import {nvidiaContext,nvidiaModel,nvidiaProvider} from './nvidia.mjs';
import {alibabaContext,alibabaModel,alibabaProvider} from './alibaba.mjs';

// Paid Claude Chat / Cowork / Code limits, checked 2026-11-06.
// Product limits differ from the raw Messages API window.
export const contextSources = {
  claude:'https://support.claude.com/en/articles/8606394-how-large-is-the-context-window-on-paid-claude-plans',
  api:'https://platform.claude.com/docs/en/build-with-claude/context-windows',
  snowflake:'https://docs.snowflake.com/en/user-guide/snowflake-cortex/aisql-regional-availability#model-restrictions',
};
const million=1000000;
const modern={
  'claude-fable-5-1':[million,million,million],
  'claude-fable-5':[500000,million,million],
  'claude-opus-5-5':[million,million,million],
  'claude-opus-5':[million,million,million],
  'claude-opus-4-8':[500000,million,million],
  'claude-opus-4-7':[500000,million,million],
  'claude-opus-4-6':[500000,200000,million],
  'claude-sonnet-5-5':[million,million,million],
  'claude-sonnet-5':[million,million,million],
  'claude-sonnet-4-6':[500000,200000,million],
  'claude-haiku-5-5':[million,500000,million],
};
const legacy=new Set(['claude-opus-4-5','claude-opus-4-1','claude-opus-4','claude-sonnet-4-5','claude-sonnet-4','claude-haiku-4-5','claude-3-7-sonnet','claude-3-5-sonnet','claude-3-5-haiku','claude-3-opus','claude-3-sonnet','claude-3-haiku','claude-2.1']);
const snowflakeKnown=new Set(['claude-opus-5-5','claude-opus-5','claude-sonnet-5','claude-opus-4-8','claude-opus-4-7','claude-opus-4-6','claude-sonnet-4-6','claude-opus-4-5','claude-sonnet-4-5','claude-haiku-4-5']);
export function contextModel(model){return String(model||'').replace(/^databricks-/,'').replace(/\[1m\]$/,'').replace(/-\d{8}$/,'');}
export function getContextLimits({model,mode='chat',provider='anthropic',transport='native'}={}){
  if(provider===localCodingProvider){
    const limit=localCodingContext;
    return {model,mode,provider,transport:'chat-completions',reference:limit,providerWindow:limit,limit,windows:{chat:limit,work:limit,code:limit},verifiedAt:'2026-11-19',providerVerified:true,source:'https://github.com/ggml-org/llama.cpp/tree/master/tools/server',providerSource:null,compactAt:null};
  }
  const nvidia=provider===nvidiaProvider&&model===nvidiaModel,alibaba=provider===alibabaProvider&&model===alibabaModel;
  if(nvidia||alibaba){
    const limit=nvidia?nvidiaContext:alibabaContext;
    const source=nvidia?'https://build.nvidia.com/moonshotai/kimi-k3_1-pro/modelcard':'https://www.alibabacloud.com/help/en/model-studio/text-generation-model';
    return {model,mode,provider,transport:'chat-completions',reference:limit,providerWindow:limit,limit,windows:{chat:limit,work:limit,code:limit},verifiedAt:'2026-11-19',providerVerified:true,source,providerSource:source,compactAt:null};
  }
  const id=contextModel(model),windows=modern[id]||(legacy.has(id)?[200000,200000,200000]:null);
  const index={chat:0,work:1,code:2}[mode]??0;
  const reference=windows?.[index]??null;
  const apiWindow=modern[id]?million:legacy.has(id)?200000:null;
  // Do not invent a provider ceiling for a model absent from its published table.
  const providerWindow=provider==='anthropic'?apiWindow:provider==='snowflake'&&snowflakeKnown.has(id)?apiWindow:null;
  return {model,mode,provider,transport,reference,providerWindow,limit:reference===null?null:Math.min(reference,providerWindow??reference),windows:windows?{chat:windows[0],work:windows[1],code:windows[2]}:null,
    verifiedAt:'2026-11-06',providerVerified:providerWindow!==null,source:contextSources.claude,providerSource:provider==='snowflake'?contextSources.snowflake:provider==='anthropic'?contextSources.api:null,
    compactAt:id==='claude-sonnet-5'&&mode==='work'?500000:null};
}
// This is an explicitly labeled local estimate, never an exact tokenizer.
export function estimateText(value){return Math.ceil(Buffer.byteLength(typeof value==='string'?value:JSON.stringify(value??''),'utf8')/3);}
export function estimateContent(content){
  if(typeof content==='string')return {tokens:estimateText(content),media:false};
  let tokens=0,media=false;
  for(const block of content||[]){
    if(block.type==='image'){tokens+=1600;media=true;}
    else if(block.type==='document'){tokens+=Math.max(2400,Math.ceil((block.source?.data?.length||0)*.75/3));media=true;}
    else if(block.type==='tool_result'){const result=estimateContent(block.content);tokens+=result.tokens+estimateText(block.tool_use_id||'')+8;media||=result.media;}
    else if(block.type==='text')tokens+=estimateText(block.text||'')+4;
    else if(block.type==='thinking'||block.type==='redacted_thinking')continue;
    else tokens+=estimateText(block)+8;
  }
  return {tokens,media};
}
export function estimateMessages(messages=[]){
  return messages.reduce((total,message)=>{const value=typeof message.content==='string'?{tokens:estimateText(message.content),media:false}:estimateContent(message.content);return {tokens:total.tokens+value.tokens+8,media:total.media||value.media};},{tokens:0,media:false});
}
export function usageInput(usage={}){return ['input_tokens','cache_read_input_tokens','cache_creation_input_tokens'].reduce((n,key)=>n+(Number(usage[key])||0),0);}
export function contextStatus({model,mode,provider,transport,maxTokens=128000,messages=[],systemTokens=0,toolTokens=0,draft='',attachments=[],lastRequest}={}){
  const limits=getContextLimits({model,mode,provider,transport}),history=estimateMessages(messages);
  const pending=estimateContent(attachments),draftTokens=estimateText(draft)+(pending.tokens||0);
  const breakdown={system:systemTokens,tools:toolTokens,history:history.tokens,draft:draftTokens};
  const used=Object.values(breakdown).reduce((a,b)=>a+b,0),reserved=Math.min(maxTokens,limits.limit??maxTokens);
  const percent=limits.limit?Math.min(100,used/limits.limit*100):null;
  return {...limits,used,reserved,remaining:limits.limit===null?null:Math.max(0,limits.limit-used-reserved),percent,breakdown,estimated:true,media:history.media||pending.media,lastRequest:lastRequest?.model===model?lastRequest:null,
    level:limits.limit===null?'unknown':used+reserved>=limits.limit?'full':used+reserved>=limits.limit*.8?'warning':'normal'};
}
export function assertContextFits(inputTokens,limits,reserved){
  if(limits.limit&&inputTokens+reserved>limits.limit)throw Object.assign(new Error('Context của '+limits.model+' trong '+({chat:'Chat',work:'Work / Cowork',code:'Code'}[limits.mode]||'Chat')+' vượt '+limits.limit.toLocaleString('vi-VN')+' token khi dành '+reserved.toLocaleString('vi-VN')+' token cho đầu ra. Hãy giảm trần đầu ra, rút gọn nội dung hoặc tạo cuộc trò chuyện mới. Lịch sử hiện tại được giữ nguyên.'),{code:'CONTEXT_LIMIT'});
}
