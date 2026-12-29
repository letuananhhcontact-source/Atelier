import {useEffect,useState} from 'react';
import type {ModelCapabilities} from './types';
import './ModelControls.css';
const api=window.atelier;
export type CapabilityRequest={id?:string;model?:string;provider?:string;transport?:string;effort?:string;maxTokens?:number;speed?:string};
export function useModelCapabilities(request:CapabilityRequest|null){
 const [capability,setCapability]=useState<ModelCapabilities|null>(null),[error,setError]=useState('');
 const serialized=JSON.stringify(request);
 useEffect(()=>{let active=true;setCapability(null);setError('');if(!request?.model)return;
  void api.invoke<ModelCapabilities>('modelCapabilities',request).then(value=>{if(active)setCapability(value);}).catch(()=>{if(active)setError('Chưa xác định được khả năng của kết nối.');});
  return()=>{active=false;};
 },[serialized]);
 return {capability,error};
}
const levels=['low','medium','high','xhigh','max'];
export function EffortSelect({capability,value,busy=false,onChange,settings=false}:{capability:ModelCapabilities|null;value:string;busy?:boolean;onChange:(value:string)=>void;settings?:boolean}){
 const mode=capability?.effort.mode;
 const available=capability?.effort.levels||[];
 const supported=mode==='api'||mode==='prompt';
 const configurable=mode!=='unsupported';
 const items=supported?available:levels;
 const selectedSupported=!supported||available.includes(value);
 const label=mode==='prompt'?'Chỉ dẫn suy luận':mode==='unknown'?'Effort yêu cầu':'Effort';
 return <label className={'effort-control '+(settings?'settings-effort':'')} title={capability?.effort.note||'Lưu mức effort yêu cầu; khả năng áp dụng được xác định khi chọn đường kết nối.'}><span>{label}</span><select aria-label="Mức suy nghĩ" disabled={busy||!configurable} value={value} onChange={e=>onChange(e.target.value)}>{!selectedSupported&&<option value={value} disabled>{value} · không hỗ trợ</option>}{items.map(level=><option key={level} value={level}>{level}</option>)}</select></label>;
}
const fmt=(n:number)=>new Intl.NumberFormat('vi-VN').format(n);
export function CapabilitySummary({capability,error='',requestedEffort,lastInference}:{capability:ModelCapabilities|null;error?:string;requestedEffort?:string;lastInference?:{returnedModel?:string;effectiveEffort?:string|null;effortMode?:string;maxOutputTokens?:number}}){
 if(!capability)return <div className="model-capability-status" data-testid="model-capabilities" role="status">{error||'Đang xác định effort và giới hạn đầu ra…'}</div>;
 const {effort,tokens,transport}=capability;
 const exact=effort.mode==='api';
 const headline=exact?`Effort gửi API: ${effort.effective||'chưa xác định'}`:effort.mode==='prompt'?`Chỉ dẫn suy luận: ${requestedEffort||effort.requested}`:effort.mode==='unsupported'?'Model chưa hỗ trợ effort qua API':'Effort chưa xác định trước khi chọn đường kết nối';
 return <details className={'model-capability-status '+(exact?'api-effort':effort.mode==='prompt'?'prompt-effort':'')} data-testid="model-capabilities"><summary><span>{headline}</span><span>Trần đầu ra: {fmt(tokens.effective)} token / lượt</span></summary><div className="capability-details"><p>{effort.note}</p><p>{tokens.source}</p><dl><div><dt>Effort đã chọn</dt><dd>{requestedEffort||effort.requested}</dd></div><div><dt>Effort gửi qua API</dt><dd>{exact?effort.effective||'Chưa có':effort.mode==='prompt'?'Không hỗ trợ trên SQL':'Chưa xác định'}</dd></div><div><dt>Token yêu cầu</dt><dd>{fmt(tokens.requested)}</dd></div><div><dt>Token tối đa của kết nối</dt><dd>{fmt(tokens.maxOutput)}</dd></div><div><dt>Đầu ra áp dụng mỗi lượt</dt><dd>{fmt(tokens.effective)}</dd></div><div><dt>Kết nối</dt><dd>{transport==='sql'?'Snowflake SQL':capability?.provider==='databricks'?'Databricks Chat Completions':transport==='native'?'Messages API':transport}</dd></div></dl>{lastInference?.returnedModel&&<p className="last-inference">Lượt gần nhất: model trả về <code>{lastInference.returnedModel}</code>{lastInference.effortMode==='api'&&lastInference.effectiveEffort?' · đã gửi effort '+lastInference.effectiveEffort:lastInference.effortMode==='prompt'?' · effort chỉ là chỉ dẫn':''}{lastInference.maxOutputTokens?' · trần '+fmt(lastInference.maxOutputTokens)+' token':''}.</p>}<p className="field-help">Giới hạn đầu ra là trần cho một lượt, không phải số token model sẽ luôn sử dụng. Với API suy luận, trần có thể gồm cả thinking. Speed chỉ điều chỉnh cách trả lời, giữ nguyên effort và trần token.</p></div></details>;
}
export function ModelSettingsControls({request,onEffort,onTokens,busy=false}:{request:CapabilityRequest;onEffort:(value:string)=>void;onTokens:(value:number)=>void;busy?:boolean}){
 const {capability,error}=useModelCapabilities(request);const maximum=capability?.tokens.maxOutput;
 const candidates=[4096,8192,16384,32768,65536,128000];
 const values=[...new Set([...candidates,...(request.maxTokens?[request.maxTokens]:[]),...(maximum?[maximum]:[])])].sort((a,b)=>a-b);
 return <div className="model-settings-controls"><EffortSelect settings capability={capability} value={request.effort||'high'} busy={busy} onChange={onEffort}/><label>Trần token yêu cầu mỗi lượt<div className="token-control"><select aria-label="Token tối đa mỗi lượt" value={request.maxTokens||128000} disabled={busy} onChange={e=>onTokens(Number(e.target.value))}>{values.map(value=><option key={value} value={value}>{fmt(value)}{maximum&&value>maximum?' · vượt trần kết nối':''}</option>)}</select><button type="button" className="secondary compact" disabled={busy||!maximum} onClick={()=>maximum&&onTokens(maximum)}>Dùng tối đa</button></div></label><CapabilitySummary capability={capability} error={error} requestedEffort={request.effort}/></div>;
}
