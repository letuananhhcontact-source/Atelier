import {isFreeApi,freeApiSpec,isChatCompletionsApi,isAuthenticatedChatApi,chatCompletionsSpec} from './free-apis.mjs';
import {nvidiaProvider,nvidiaSpec} from './nvidia.mjs';
import {alibabaProvider,alibabaSpec} from './alibaba.mjs';
import {installedLocalCodingModels,localCodingProvider} from './local-coding.mjs';
import {modelList} from './store.mjs';
import {snowflakeModels} from './snowflake.mjs';
import {databricksModels,databricksHost} from './databricks.mjs';
export const providerLabels={anthropic:'Anthropic',snowflake:'Snowflake',databricks:'Databricks',[nvidiaProvider]:nvidiaSpec.name,[alibabaProvider]:alibabaSpec.name,pollinations:'Pollinations',llm7:'LLM7',[localCodingProvider]:'Atelier Local'};
export const selectionKey=(connectionId,model)=>JSON.stringify([connectionId,model]);
export function modelsFromResponse(provider,data){
 const rows=provider==='databricks'?data.endpoints:Array.isArray(data)?data:data.models||data.data;
 if(!Array.isArray(rows))throw new Error('API không trả danh sách model hợp lệ.');
 const result=[],seen=new Set();
 for(const row of rows){
  const id=typeof row==='string'?row:row.id||row.name||row.model;
  if(typeof id!=='string'||!id.trim()||id.length>150||/[\r\n\0]/.test(id)||seen.has(id))continue;
  const task=typeof row==='object'?(row.task||row.config?.served_entities?.find(x=>x.external_model?.task)?.external_model?.task):'';
  if(task&&provider==='databricks'&&task!=='llm/v1/chat')continue;
  if(/embed|rerank|text-to-speech|transcrib/i.test(task||'')||/(?:embedding|embed-|^bge-|^gte-|^e5-)/i.test(id))continue;
  if(provider==='databricks'&&!task&&!/^databricks-(?:gpt|qwen|llama|meta-llama|gemma|claude|deepseek|mistral|grok|phi|kimi|glm)/i.test(id)&&!row.config?.served_entities?.some(x=>x.foundation_model))continue;
  seen.add(id);result.push({id,display_name:typeof row==='object'?String(row.display_name||id).slice(0,200):id});if(result.length>=1000)break;
 }return result;
}
export function buildModelCatalog({settings,profiles=[],keyFor,databricksSavedHost,alibabaSavedWorkspaceId,cache={},legacyModels=[],freeApiConnections=[]}){
 const connections=[{id:'anthropic',name:'Anthropic trực tiếp',provider:'anthropic'}];
 for(const p of profiles)connections.push({id:'snowflake:'+p.id,name:'Snowflake · '+p.name,provider:'snowflake',profileId:p.id,snowflakeHost:p.snowflakeHost,snowflakeTransport:p.snowflakeTransport,snowflakeWarehouse:p.snowflakeWarehouse,snowflakeRole:p.snowflakeRole});
 if(settings.snowflakeHost&&!profiles.some(p=>p.snowflakeHost===settings.snowflakeHost))connections.push({id:'snowflake:legacy',name:'Snowflake · '+new URL(settings.snowflakeHost).hostname.split('.')[0],provider:'snowflake',snowflakeHost:settings.snowflakeHost,snowflakeTransport:settings.snowflakeTransport,snowflakeWarehouse:settings.snowflakeWarehouse,snowflakeRole:settings.snowflakeRole});
 const host=databricksSavedHost||settings.databricksHost;
 if(host){try{const normalized=databricksHost(host);connections.push({id:'databricks:'+normalized,name:'Databricks · '+new URL(normalized).hostname.split('.')[0],provider:'databricks',databricksHost:normalized});}catch{}}
 if(installedLocalCodingModels().length)connections.push({id:'free:'+localCodingProvider,name:'Atelier Local',provider:localCodingProvider,anonymous:true});
 for(const provider of freeApiConnections){if(provider!==localCodingProvider&&isFreeApi(provider))connections.push({id:'free:'+provider,name:freeApiSpec(provider).name,provider,anonymous:true});}
 connections.push({id:nvidiaProvider,name:nvidiaSpec.name,provider:nvidiaProvider});
 connections.push({id:alibabaProvider,name:alibabaSpec.name,provider:alibabaProvider,alibabaWorkspaceId:alibabaSavedWorkspaceId||settings.alibabaWorkspaceId||''});
 const catalog=[];
 for(const c of connections){
  c.hasKey=isFreeApi(c.provider)||!!keyFor(c);
  const saved=cache[c.id];const defaults=isChatCompletionsApi(c.provider)?chatCompletionsSpec(c.provider).models:c.provider==='anthropic'?modelList:c.provider==='snowflake'?snowflakeModels:databricksModels;
  let models=isChatCompletionsApi(c.provider)?defaults:saved?.models??defaults;
  // Retain known, manually configured models independently of the active platform.
  if(!saved&&c.provider!==localCodingProvider&&!isAuthenticatedChatApi(c.provider)&&c.provider===settings.provider&&(c.provider!=='snowflake'||(c.profileId||'')===(settings.snowflakeProfileId||'')))models=[...models,...legacyModels.filter(m=>c.provider==='databricks'?m.id.startsWith('databricks-'):m.id.startsWith('claude-'))];
  const seen=new Set();for(const m of models){if(!m?.id||seen.has(m.id))continue;seen.add(m.id);
   const unsupported=c.provider==='snowflake'&&!m.id.startsWith('claude-');
   catalog.push({key:selectionKey(c.id,m.id),id:m.id,display_name:m.display_name||m.id,provider:c.provider,connectionId:c.id,connectionName:c.name,profileId:c.profileId,hasKey:c.hasKey,disabledReason:!c.hasKey?'Chưa có API key/PAT':unsupported?'Bộ kết nối Snowflake hiện hỗ trợ model Claude':'',source:saved?.source||'configured',updatedAt:saved?.updatedAt||null});
  }
 }return {connections,catalog};
}
export function selectCatalogModel({state,catalog,connections,key,session}){
 const item=catalog.find(m=>m.key===key);if(!item)throw new Error('Model không còn trong danh sách. Hãy làm mới.');if(item.disabledReason)throw new Error(item.disabledReason);
 const connection=connections.find(c=>c.id===item.connectionId);if(!connection)throw new Error('Kết nối không tồn tại.');
 if(session?.sqlPending)throw new Error('Hãy hoàn tất hoặc dừng truy vấn Snowflake đang chờ trước khi đổi model.');
 if(session&&(connection.provider==='databricks'||isChatCompletionsApi(connection.provider))&&session.apiMessages.some(m=>Array.isArray(m.content)&&m.content.some(b=>b.type==='image'||b.type==='document'||b.type==='tool_result'&&Array.isArray(b.content)&&b.content.some(x=>x.type==='image'||x.type==='document'))))throw new Error('Chat có ảnh/PDF gốc mà kết nối văn bản hiện chưa đọc được. Hãy dùng chat mới hoặc tiếp tục bằng kết nối hiện tại; lịch sử được giữ nguyên.');
 const target=session||state.settings;delete target.apiAccountRemoved;target.provider=connection.provider;target.model=item.id;
 if(connection.provider==='snowflake'){Object.assign(target,{snowflakeHost:connection.snowflakeHost,snowflakeTransport:connection.snowflakeTransport,snowflakeWarehouse:connection.snowflakeWarehouse,snowflakeRole:connection.snowflakeRole});if(connection.profileId)target.snowflakeProfileId=connection.profileId;else delete target.snowflakeProfileId;}
 else{delete target.snowflakeProfileId;if(connection.provider==='databricks')target.databricksHost=connection.databricksHost;if(connection.provider===alibabaProvider)target.alibabaWorkspaceId=connection.alibabaWorkspaceId;}
 if(session){delete target.transportUsed;delete target.connectionNote;delete target.lastInference;delete target.capabilities;}else if(connection.provider!=='anthropic')target.webSearch=false;
 return {item,connection};
}
export async function refreshCatalogConnection(connection,key,{fetcher=fetch,anthropicList,testBaseURL}={}){
 if(isChatCompletionsApi(connection.provider))return chatCompletionsSpec(connection.provider).models.map(m=>({...m}));
 if(!key)throw new Error('Chưa có API key/PAT.');
 if(connection.provider==='anthropic')return modelsFromResponse('anthropic',{data:await anthropicList(key)});
 const host=connection.provider==='snowflake'?connection.snowflakeHost:databricksHost(connection.databricksHost);
 const url=(testBaseURL||host)+(connection.provider==='databricks'?'/api/2.0/serving-endpoints':'/api/v2/cortex/models');
 const headers={Authorization:'Bearer '+key,Accept:'application/json'};if(connection.provider==='snowflake')headers['X-Snowflake-Authorization-Token-Type']='PROGRAMMATIC_ACCESS_TOKEN';
 const response=await fetcher(url,{method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(20000)});if(!response.ok)throw new Error('Không lấy được danh sách từ API (HTTP '+response.status+').');
 return modelsFromResponse(connection.provider,await response.json());
}
