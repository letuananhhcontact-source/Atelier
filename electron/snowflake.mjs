import {isChatCompletionsApi} from './free-apis.mjs';
import {nvidiaProvider,nvidiaKey} from './nvidia.mjs';
import {alibabaProvider,alibabaKey,alibabaWorkspaceId} from './alibaba.mjs';
import {databricksHost} from './databricks.mjs';
import Anthropic from '@anthropic-ai/sdk';
import {executeStatement} from './snowflake-statements.mjs';
import { createHash } from 'node:crypto';
import { agentFormat, agentPrompt, parseAgentResponse } from './sql-agent.mjs';
import {getModelCapabilities,buildModelRequest,responseExecution} from './model-capabilities.mjs';

export const snowflakeModels = [
  ['claude-sonnet-4-5','Claude Sonnet 4.5'], ['claude-opus-5-5','Claude Opus 5.5 · Public Preview'],
  ['claude-opus-5','Claude Opus 5'], ['claude-opus-4-8','Claude Opus 4.8'], ['claude-opus-4-7','Claude Opus 4.7'],
  ['claude-opus-4-6','Claude Opus 4.6'], ['claude-opus-4-5','Claude Opus 4.5'],
  ['claude-sonnet-5-5','Claude Sonnet 5.5 · Public Preview'], ['claude-sonnet-5','Claude Sonnet 5'],
  ['claude-sonnet-4-6','Claude Sonnet 4.6'], ['claude-haiku-5-5','Claude Haiku 5.5 · Public Preview'], ['claude-haiku-4-5','Claude Haiku 4.5']
].map(([id,display_name]) => ({id,display_name}));
export const connectionDefaults = { provider: 'anthropic', alibabaWorkspaceId:'', databricksHost:'', snowflakeHost: '', snowflakeTransport: 'auto', snowflakeWarehouse: 'COMPUTE_WH', snowflakeRole: '' };

export function snowflakeHost(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Nhập Account URL dạng https://org-account.snowflakecomputing.com.'); }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash || url.pathname !== '/' || !/^[a-z0-9][a-z0-9.-]*\.snowflakecomputing\.com$/i.test(url.hostname)) {
    throw new Error('Account URL phải là HTTPS trên snowflakecomputing.com, không kèm đường dẫn, token hoặc tham số.');
  }
  return url.origin;
}

export function connectionConfig(settings) {
  const config = Object.fromEntries(Object.keys(connectionDefaults).map(k => [k, settings[k] ?? connectionDefaults[k]]));
  if ((!['anthropic','snowflake','databricks'].includes(config.provider)&&!isChatCompletionsApi(config.provider)) || !['auto','sql','native'].includes(config.snowflakeTransport)) throw new Error('Kiểu kết nối không hợp lệ.');
  if(config.provider===alibabaProvider)config.alibabaWorkspaceId=alibabaWorkspaceId(config.alibabaWorkspaceId);
  if(isChatCompletionsApi(config.provider))return config;
  if(config.provider==='databricks'){config.databricksHost=databricksHost(config.databricksHost);return config;}
  config.snowflakeHost = config.snowflakeHost ? snowflakeHost(config.snowflakeHost.trim()) : '';
  if (config.provider === 'snowflake' && !config.snowflakeHost) throw new Error('Cần nhập Account URL Snowflake.');
  for (const k of ['snowflakeWarehouse','snowflakeRole']) {
    if (typeof config[k] !== 'string' || config[k].length > 255 || /[\r\n\x00]/.test(config[k])) throw new Error('Warehouse hoặc role không hợp lệ.');
    config[k] = config[k].trim();
  }
  return config;
}

export function validateCredential(key, provider) {
  if(provider===nvidiaProvider)return nvidiaKey(key);
  if(provider===alibabaProvider)return alibabaKey(key);
  if (typeof key !== 'string') throw new Error('Khóa không hợp lệ.');
  key = key.trim();
  if(provider==='databricks'){if(key.length<16||key.length>8192||!/^[-A-Za-z0-9._]+$/.test(key))throw new Error('Nhập PAT Databricks hợp lệ.');return key;}
  if (provider === 'snowflake') {
    if (key.length < 16 || key.length > 8192 || !/^[\x21-\x7e]+$/.test(key) || /^sk-ant-/.test(key)) throw new Error('Nhập giá trị PAT Snowflake, không kèm Bearer, dấu cách hoặc khóa Anthropic.');
  } else if (key.length > 500 || !/^sk-ant-[A-Za-z0-9_-]+$/.test(key)) throw new Error('Khóa Anthropic phải bắt đầu bằng sk-ant-.');
  return key;
}

export function redactSecret(text, key = '') {
  let result = String(text);
  if (key) result = result.replaceAll(key, '[đã ẩn khóa]');
  return result.replace(/sk-ant-[\w-]+/g, '[đã ẩn khóa]').replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[đã ẩn PAT]');
}

export function snowflakeError(error, key = '') {
  if (error.status === 401) return 'Snowflake từ chối PAT (401). Kiểm tra hạn token, Account URL và role của PAT.';
  if (String(error.code) === '000630' || /statement or warehouse timeout/i.test(error.message || '')) return 'Snowflake đã hủy truy vấn do giới hạn thời gian thực thi. Nếu đã cập nhật Atelier, hãy kiểm tra STATEMENT_TIMEOUT_IN_SECONDS của warehouse trong Snowflake; giới hạn warehouse có thể thấp hơn thời hạn ứng dụng.';
  if (String(error.code) === '003001') return 'Snowflake chưa cho tài khoản truy cập Cortex REST (003001). Chọn Tự động để Atelier dùng SQL cho Chat, Work và Code. Quyền REST cần Snowflake Support mở.';
  return redactSecret(error.message || error, key).slice(0,1200);
}

// The only endpoint override is supplied internally by the unpackaged test harness.
export function nativeClient(key, config, testBaseURL) {
  const host = snowflakeHost(config.snowflakeHost);
  return new Anthropic({ apiKey: null, authToken: key, baseURL: testBaseURL || host + '/api/v2/cortex',
    maxRetries: 0, timeout: 660000, defaultHeaders: { 'X-Snowflake-Authorization-Token-Type': 'PROGRAMMATIC_ACCESS_TOKEN' },
    fetch: (url, init) => fetch(url, { ...init, redirect: 'error' }) });
}

export function nativeRequest(request) {
  const body=buildModelRequest(request,{provider:'snowflake',transport:'native'});
  if (body.tools?.some(t => t.type?.startsWith('web_search'))) throw new Error('Kết nối Snowflake chưa hỗ trợ tìm kiếm web tích hợp. Tắt tìm kiếm web trong Cài đặt.');
  return body;
}

const routeCache=new Map();
export async function selectSnowflakeTransport({key,config,model,signal,testBaseURL,force=false}) {
  if(config.snowflakeTransport!=='auto')return {transport:config.snowflakeTransport,note:''};
  const scope=createHash('sha256').update(config.snowflakeHost+'\0'+key+'\0'+(testBaseURL||'')).digest('hex');
  const accountKey=scope+':gate',modelKey=scope+':'+model;
  if(!force)for(const k of [accountKey,modelKey]){const cached=routeCache.get(k);if(cached&&cached.expires>Date.now())return {...cached.route};}
  const remember=(k,route)=>{if(routeCache.size>100)routeCache.clear();routeCache.set(k,{expires:Date.now()+600000,route});return route;};
  try {
    const result=await nativeClient(key,config,testBaseURL).messages.create({model,max_tokens:16,messages:[{role:'user',content:'Reply only OK'}]},{signal});
    if(!result.content?.some(b=>b.type==='text'&&b.text?.trim()))throw new Error('Cortex REST chưa trả nội dung hợp lệ; chưa tự chuyển đường kết nối.');
    routeCache.delete(accountKey);
    return remember(modelKey,{transport:'native',note:'Đang dùng Cortex REST.'});
  } catch(error) {
    signal?.throwIfAborted();
    const code=String(error.error?.code||error.code||'');
    if(error.status===403&&code==='003001')return remember(accountKey,{transport:'sql',note:'Cortex REST chưa được cấp quyền (003001). Atelier tự dùng SQL cho Chat, Work và Code.'});
    throw error;
  }
}

export function sqlPrompt(system, messages) {
  const conversation = messages.map(message => ({ role: message.role, content: typeof message.content === 'string' ? message.content : message.content.map(block => {
    if (block.type !== 'text') throw new Error('SQL API chỉ hỗ trợ Chat văn bản. Dùng Cortex REST cho ảnh, PDF và công cụ.');
    return block.text;
  }).join('\n') }));
  return 'Continue the conversation represented by the JSON below. Follow the system instructions and answer the latest user message. Output only the assistant response.\n' + JSON.stringify({ system, conversation });
}

function decodeCompletion(data,tools,executionOptions) {
  let value = data?.data?.[0]?.[0];
  if (value === null || value === undefined) throw new Error('Snowflake trả về kết quả rỗng; chưa xác nhận được phản hồi Claude.');
  // Decode only the SQL result envelope. A model's text can itself contain JSON.
  if (typeof value === 'string') { try { const parsed = JSON.parse(value); if (parsed && typeof parsed === 'object' && ('choices' in parsed || 'error' in parsed || 'structured_output' in parsed)) value = parsed; } catch {} }
  if (value && typeof value === 'object' && 'error' in value) {
    if (value.error || value.value == null) throw new Error('AI_COMPLETE: ' + JSON.stringify(value.error || 'Không có kết quả.'));
    value = value.value;
    if (typeof value === 'string') { try { value = JSON.parse(value); } catch {} }
  }
  const execution=responseExecution({response:value,...executionOptions});
  const usage={input_tokens:Number(value?.usage?.prompt_tokens)||0,output_tokens:Number(value?.usage?.completion_tokens)||0};
  if(tools?.length) {
    const structured=value?.structured_output?.[0]?.raw_message;
    return {...parseAgentResponse(structured??(typeof value==='string'?value:value?.choices?.[0]?.messages),tools,usage),model:execution.returnedModel,execution};
  }
  const text = typeof value === 'string' ? value : value?.choices?.[0]?.messages;
  if (typeof text !== 'string' || !text.trim()) throw new Error('Snowflake trả về định dạng AI_COMPLETE không hợp lệ.');
  return { model:execution.returnedModel,execution,content: [{ type:'text', text }], stop_reason: value?.choices?.[0]?.finish_reason==='length'?'max_tokens':'end_turn', usage: {
    input_tokens: Number(value?.usage?.prompt_tokens) || 0, output_tokens: Number(value?.usage?.completion_tokens) || 0
  } };
}

export async function countSQLContext({key,config,model,system,messages,tools,maxTokens,signal,testBaseURL}) {
  const prompt=tools?.length?agentPrompt(system,messages,tools,maxTokens):sqlPrompt(system,messages);
  const body={statement:"SELECT AI_COUNT_TOKENS('ai_complete', ?, ?) AS TOKENS",timeout:30,bindings:{'1':{type:'TEXT',value:model},'2':{type:'TEXT',value:prompt}},parameters:{QUERY_TAG:'atelier-context-count'},...(config.snowflakeWarehouse?{warehouse:config.snowflakeWarehouse}:{}),...(config.snowflakeRole?{role:config.snowflakeRole}:{})};
  const result=await executeStatement({host:testBaseURL||snowflakeHost(config.snowflakeHost),key,body,signal,timeoutMs:30000,requestTimeoutMs:10000,pollMs:250});
  const raw=result.data?.data?.[0]?.[0],count=raw===null||raw===undefined?NaN:Number(raw);
  if(!Number.isSafeInteger(count)||count<0)throw new Error('Kết nối chưa trả được số token context.');
  return count;
}
export async function sqlCompletion({ key, config, model, system, messages, tools, maxTokens, signal, testBaseURL, pollMs = 1000, timeoutMs = 1800000, requestTimeoutMs=30000, retryDelayMs=1000, onProgress = () => {}, onCheckpoint=()=>{}, resume, effort='high' }) {
  if (!/^claude-[a-z0-9.-]+$/.test(model)) throw new Error('Model Snowflake phải là ID Claude, ví dụ claude-sonnet-4-5.');
  const host = testBaseURL || snowflakeHost(config.snowflakeHost);
  const capability=getModelCapabilities({model,provider:'snowflake',transport:'sql',effort,maxTokens:maxTokens??128000});
  const tokens=capability.tokens.effective;
  const scope=createHash('sha256').update(host+'\0'+key+'\0'+(config.snowflakeRole||'')+'\0'+(config.snowflakeWarehouse||'')).digest('hex');
  const contextHash=createHash('sha256').update(JSON.stringify({model,messages,effort,tokens})).digest('hex');
  if(resume&&(resume.scope!==scope||resume.contextHash!==contextHash))throw Object.assign(new Error('Truy vấn đã lưu thuộc ngữ cảnh hoặc kết nối khác. Khôi phục lựa chọn cũ để kiểm tra truy vấn trước khi gửi yêu cầu mới.'),{code:'SQL_PENDING',sqlPending:true});
  const prompt = tools?.length ? agentPrompt(system,messages,tools,tokens) : sqlPrompt(system, messages);
  const body = {
    statement: "SELECT AI_COMPLETE(model => ?, prompt => ?, model_parameters => OBJECT_CONSTRUCT('max_tokens', ?)" + (tools?.length ? ', response_format => PARSE_JSON(?)' : '') + ', show_details => TRUE, return_error_details => TRUE) AS RESPONSE',
    timeout: 3600, bindings: { '1': {type:'TEXT',value:model}, '2': {type:'TEXT',value:prompt}, '3': {type:'FIXED',value:String(tokens)} },
    parameters: { QUERY_TAG: 'atelier-snowflake-chat' },
    ...(config.snowflakeWarehouse ? { warehouse: config.snowflakeWarehouse } : {}), ...(config.snowflakeRole ? { role: config.snowflakeRole } : {})
  };
  if(tools?.length)body.bindings['4']={type:'TEXT',value:JSON.stringify(agentFormat(tools))};
  for(let generation=resume?.generation||0;generation<2;generation++){
    try{
      const result=await executeStatement({host,key,body,signal,resume,pollMs,timeoutMs,requestTimeoutMs,retryDelayMs,
        onCheckpoint:checkpoint=>onCheckpoint(checkpoint?{...checkpoint,scope,contextHash,generation}:null),
        onProgress:detail=>onProgress({...detail,attempt:generation+1})});
      onProgress({phase:'validating',label:'Đang kiểm tra phản hồi công cụ',attempt:generation+1});
      const completion=decodeCompletion(result.data,tools,{requestedModel:model,provider:'snowflake',transport:'sql',effort,maxTokens:capability.tokens.requested,statementHandle:result.statementHandle,durationMs:Date.now()-result.startedAt});
      if(tools?.length)completion.execution.outputValidation=(resume?.body||body).bindings['4']?'snowflake-and-application-schema':'application-schema';
      onProgress({phase:'received',label:'Đã nhận phản hồi',attempt:generation+1});return completion;
    }catch(error){
      signal?.throwIfAborted();
      const truncated=/json mode output validation error[\s\S]*unexpected end|maximum output tokens|max[_ ]tokens.*exceed/i.test(error.message);
      const invalidOutput=/json mode output validation error/i.test(error.message)||error.code==='SQL_AGENT_FORMAT';
      const timedOut=String(error.code)==='000630'||/statement or warehouse timeout/i.test(error.message);
      // Only a confirmed terminal failure permits a new inference. No tool from
      // this failed generation ran; successful earlier tool results stay intact.
      if(tools?.length&&generation===0&&!error.sqlPending&&(invalidOutput||truncated||timedOut)){
        onProgress({phase:'retrying',label:invalidOutput?'Model trả sai định dạng; đang yêu cầu tạo lại phản hồi':'Đang tiếp tục bằng một bước xử lý hoàn chỉnh',attempt:2});
        resume=undefined;
        // Some Snowflake models reject the envelope even after JSON prompting.
        // Retry without the provider's constrained decoder, then require the
        // SAME strict envelope and full tool-argument validation locally.
        if(invalidOutput&&!truncated){
          body.statement=body.statement.replace(', response_format => PARSE_JSON(?)','');
          delete body.bindings['4'];
        }
        body.bindings['2'].value=prompt+'\nRecovery: the preceding inference ended without executable tools; NO tool from it ran. All successful historical tool results remain authoritative. Return ONE complete, coherent tool action or implementation unit now, then continue after its tool result. Do not rebuild successful files, reduce the requested scope, lower effort, or attempt the entire remaining project in one generation. Keep JSON complete. Required root shape: {"message":"user-facing text, or empty string","calls":[]}. Always include BOTH message and calls, with NO extra root fields. A final answer uses calls: []; an action uses {"name":"an allowed tool name","arguments_json":"a JSON-encoded object"} inside calls. Never return the tool arguments themselves or the user-requested JSON at the root.';
        continue;
      }
      const safe=new Error(snowflakeError(error,key));safe.status=error.status;safe.code=error.code;safe.sqlPending=error.sqlPending;throw safe;
    }
  }
}

export async function testSnowflakeConnection(key, config, model, testBaseURL) {
  const route=await selectSnowflakeTransport({key,config,model,testBaseURL,force:true});
  if (route.transport === 'sql') {
    const response = await sqlCompletion({key, config, model, system:'', messages:[{role:'user',content:'Reply only OK'}], maxTokens:16, testBaseURL});
    return { ok:true, model, transport:'sql', response:response.content[0].text, count:1, message:'Claude đã phản hồi qua SQL API. Chat dùng văn bản; Work/Code dùng công cụ qua JSON có kiểm tra và duyệt thao tác. '+route.note };
  }
  try {
    const response = await nativeClient(key,config,testBaseURL).messages.create({model,max_tokens:16,messages:[{role:'user',content:'Reply only OK'}]});
    const text = response.content?.filter(b=>b.type==='text').map(b=>b.text).join('');
    if (!text) throw new Error('Cortex REST chưa trả về nội dung phản hồi.');
    return {ok:true,model,transport:'native',response:text,count:1,message:'Claude đã phản hồi qua Cortex REST. Kiểm tra này xác nhận model được chọn; chưa kiểm thử công cụ.'};
  } catch (error) { throw new Error(snowflakeError({ ...error, code:error.error?.code || error.code, message:error.message },key)); }
}
