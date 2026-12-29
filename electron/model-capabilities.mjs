import {isFreeApi,isChatCompletionsApi,freeModelMatches} from './free-apis.mjs';
import {nvidiaProvider,nvidiaMaxOutput} from './nvidia.mjs';
import {alibabaProvider,alibabaMaxOutput} from './alibaba.mjs';
import {localCodingMaxOutput,localCodingProvider} from './local-coding.mjs';
import {databricksModelMatches,databricksEffort} from './databricks-models.mjs';
// Provider capabilities are explicit. SQL prompt guidance is never labeled API effort.
// Sources checked 2026-11-05: platform.claude.com/docs/en/models/overview,
// /build-with-claude/effort and docs.snowflake.com/.../cortex-rest-api.
import {getContextLimits} from './context-window.mjs';
export const EFFORT_LEVELS = ['low','medium','high','xhigh','max'];
const FOUR = ['low','medium','high','max'];
const THREE = ['low','medium','high'];
const ALL = [...EFFORT_LEVELS];
const catalog = {
  'claude-fable-5-1':{maxOutput:128000,thinking:'adaptive',efforts:ALL},
  'claude-opus-5-5':{maxOutput:128000,thinking:'adaptive',efforts:ALL,sqlMax:128000,sqlVerified:true},
  'claude-sonnet-5-5':{maxOutput:128000,thinking:'adaptive',efforts:ALL,sqlMax:128000,sqlVerified:true},
  'claude-haiku-5-5':{maxOutput:128000,thinking:'adaptive',efforts:ALL},
  'claude-opus-5':{maxOutput:128000,thinking:'adaptive',efforts:ALL},
  'claude-sonnet-5':{maxOutput:128000,thinking:'adaptive',efforts:ALL},
  'claude-opus-4-8':{maxOutput:128000,thinking:'adaptive',efforts:ALL},
  'claude-opus-4-7':{maxOutput:128000,thinking:'adaptive',efforts:ALL},
  'claude-opus-4-6':{maxOutput:128000,thinking:'adaptive',efforts:FOUR},
  'claude-sonnet-4-6':{maxOutput:128000,thinking:'adaptive',efforts:FOUR},
  'claude-opus-4-5':{maxOutput:64000,thinking:'extended',efforts:THREE},
  'claude-sonnet-4-5':{maxOutput:64000,thinking:'extended',efforts:[]},
  'claude-haiku-4-5':{maxOutput:64000,thinking:'extended',efforts:[]},
};
export function canonicalModel(model){return String(model||'').replace(/-\d{8}$/,'');}
export function getModelCapabilities({model,mode:workspaceMode='chat',provider='anthropic',transport='native',effort='high',maxTokens=128000}={}){
 const spec=catalog[canonicalModel(model)];
 if(!EFFORT_LEVELS.includes(effort))throw new Error('Mức effort không hợp lệ.');
 const requested=Number(maxTokens);
 if(!Number.isSafeInteger(requested)||requested<1||requested>128000)throw new Error('Giới hạn output phải là số nguyên từ 1 đến 128000.');
 if(provider===localCodingProvider){
  const maxOutput=localCodingMaxOutput;
  return {model,provider,transport:'chat-completions',context:getContextLimits({model,mode:workspaceMode,provider,transport}),thinking:'off',effort:{mode:'unsupported',levels:[],requested:effort,effective:null,note:'Model đang chạy trên máy với chế độ phản hồi trực tiếp.'},tokens:{requested,maxOutput,effective:Math.min(requested,maxOutput),source:'Giới hạn cấu hình Atelier Local cho mỗi lượt',verified:true},streaming:true};
 }
 if(provider===nvidiaProvider)return {model,provider,transport:'chat-completions',context:getContextLimits({model,mode:workspaceMode,provider,transport}),thinking:'reasoning',effort:{mode:'unsupported',levels:[],requested:effort,effective:null,note:'Atelier dùng reasoning_effort low theo mẫu NVIDIA Build.'},tokens:{requested,maxOutput:nvidiaMaxOutput,effective:Math.min(requested,nvidiaMaxOutput),source:'Giới hạn Atelier theo mẫu NVIDIA Build',verified:true},streaming:true};
 if(provider===alibabaProvider)return {model,provider,transport:'chat-completions',context:getContextLimits({model,mode:workspaceMode,provider,transport}),thinking:'reasoning',effort:{mode:'unsupported',levels:[],requested:effort,effective:null,note:'Atelier bật chế độ suy luận của Qwen3.7-Max.'},tokens:{requested,maxOutput:alibabaMaxOutput,effective:Math.min(requested,alibabaMaxOutput),source:'Giới hạn Atelier cho mỗi lượt dùng thử',verified:true},streaming:true};
 if(isFreeApi(provider))return {model,provider,transport:'chat-completions',context:getContextLimits({model,mode:workspaceMode,provider,transport}),thinking:'unknown',effort:{mode:'unsupported',levels:[],requested:effort,effective:null,note:'API miễn phí chưa xác minh tham số effort; không gửi tham số riêng của Claude.'},tokens:{requested,maxOutput:2048,effective:Math.min(requested,2048),source:'Giới hạn thận trọng của kết nối miễn phí; chưa kiểm chứng đầu ra dài hơn.',verified:false},streaming:true};
 if(provider==='databricks'){const levels=databricksEffort(model);return {model,provider,transport:'chat-completions',context:getContextLimits({model,mode:workspaceMode,provider,transport}),thinking:levels.length?'reasoning':'unknown',effort:{mode:levels.length?'api':'unknown',levels,requested:effort,effective:levels.includes(effort)?effort:null,note:levels.length?'Gửi chính xác reasoning_effort qua Databricks Chat Completions (low, medium, high).':'Chưa xác minh tham số effort cho model Databricks này; không tự gửi tham số của Claude.'},tokens:{requested,maxOutput:8192,effective:Math.min(requested,8192),source:'Giới hạn tương thích Databricks hiện tại; chưa kiểm chứng đầu ra dài hơn.',verified:false},streaming:true};}
 const sql=provider==='snowflake'&&transport==='sql',pending=provider==='snowflake'&&transport==='auto';
 const levels=spec?(provider==='snowflake'?spec.efforts.filter(e=>e!=='xhigh'):spec.efforts):[];
 let mode=sql?'prompt':pending||!spec?'unknown':levels.length?'api':'unsupported';
 let note=sql?'SQL chỉ nhận hướng dẫn bằng lời nhắc; không có tham số effort chính thức.':pending?'Chờ xác định đường kết nối trước khi xác nhận effort.':!spec?'Chưa có thông tin khả năng đã xác minh cho model này.':!levels.length?'Model này không hỗ trợ tham số effort.':provider==='snowflake'?'Gửi output_config.effort qua Cortex Messages; xhigh chưa được Snowflake xác nhận.':'Gửi chính xác output_config.effort qua Anthropic Messages.';
 const maxOutput=sql?(spec?.sqlMax||8192):pending?spec?.sqlMax||8192:spec?.maxOutput||8192;
 const source=sql?(spec?.sqlVerified?'SQL max_tokens được chấp nhận qua kiểm tra thật 2026-11-05; chưa đo output dài tối đa':'SQL: giới hạn tương thích 8192; model chưa được kiểm tra giới hạn cao hơn'):pending?'Chờ xác định transport':spec?'Giới hạn model theo tài liệu Anthropic 2026-11-05':'Giới hạn thận trọng cho model chưa biết';
 return {model,provider,transport,context:getContextLimits({model,mode:workspaceMode,provider,transport}),thinking:spec?.thinking||'unknown',effort:{mode,levels:sql?ALL:[...levels],requested:effort,effective:mode==='api'&&levels.includes(effort)?effort:null,note},tokens:{requested,maxOutput,effective:Math.min(requested,maxOutput),source,verified:sql?!!spec?.sqlVerified:!!spec},streaming:!sql&&!pending};
}
export function buildModelRequest(request,{provider='anthropic',transport='native'}={}){
 const body={...request};const effort=body.output_config?.effort||'high';
 const caps=getModelCapabilities({model:body.model,provider,transport,effort,maxTokens:body.max_tokens??128000});
 body.max_tokens=caps.tokens.effective;
 if(caps.effort.mode==='api'){
  if(!caps.effort.levels.includes(effort))throw new Error('Model/đường kết nối này chưa hỗ trợ effort '+effort+'. Chọn một mức được hỗ trợ; Atelier không tự thay mức.');
  if(provider==='databricks'){body.reasoning_effort=effort;delete body.output_config;}else body.output_config={...body.output_config,effort};
 }else if(body.output_config){body.output_config={...body.output_config};delete body.output_config.effort;if(!Object.keys(body.output_config).length)delete body.output_config;}
 if(caps.thinking==='adaptive')body.thinking={type:'adaptive'};
 else {
  // Legacy extended thinking cannot be controlled accurately by adaptive effort.
  // Keep an explicitly supplied valid manual budget; otherwise use model defaults.
  if(body.thinking?.type!=='enabled')delete body.thinking;
 }
 if(caps.thinking==='adaptive'){delete body.temperature;delete body.top_p;delete body.top_k;}
 return body;
}
export function responseExecution({response,requestedModel,provider,transport,effort='high',maxTokens=128000,statementHandle,durationMs}={}){
 const caps=getModelCapabilities({model:requestedModel,provider,transport,effort,maxTokens});
 const returnedModel=typeof response?.model==='string'?response.model:null;
 const modelVerified=!!returnedModel&&(isChatCompletionsApi(provider)?freeModelMatches(provider,requestedModel,returnedModel):provider==='databricks'?databricksModelMatches(requestedModel,returnedModel):canonicalModel(returnedModel)===canonicalModel(requestedModel));
 if(returnedModel&&!modelVerified)throw new Error('Model trả về '+returnedModel+' khác model yêu cầu '+requestedModel+'. Chưa thực thi công cụ từ phản hồi này.');
 return {requestedModel,returnedModel,modelVerified,provider,transport,effort:caps.effort,tokens:caps.tokens,...(statementHandle?{statementHandle}:{}),...(durationMs!==undefined?{durationMs}:{}),observedAt:Date.now()};
}
