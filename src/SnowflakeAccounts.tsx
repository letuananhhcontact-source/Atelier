import {currentModelConnection} from './ModelPicker';
import {useEffect,useState} from 'react';
import type {Settings,SnowflakeProfile,Workspace,Session} from './types';

export function SnowflakeAccounts({ws,settings,onChange,credential,onCredential}:{ws:Workspace;settings:Settings;onChange:(s:Settings)=>void;credential:string;onCredential:(s:string)=>void}) {
  const [accounts,setAccounts]=useState(ws.snowflakeProfiles||[]),[name,setName]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
  useEffect(()=>setAccounts(ws.snowflakeProfiles||[]),[ws.snowflakeProfiles]);
  const use=(p:SnowflakeProfile)=>{onChange({...settings,...p,snowflakeProfileId:p.id});onCredential('');setName(p.name);};
  const act=async(fn:()=>Promise<void>)=>{setBusy(true);setStatus('');try{await fn();}catch(e:any){setStatus(e.message);}finally{setBusy(false);}};
  return <section aria-label="Các tài khoản Snowflake">
    <label>Tài khoản đã lưu<select aria-label="Tài khoản Snowflake đã lưu" disabled={busy} value={settings.snowflakeProfileId||''} onChange={e=>{const id=e.target.value;void act(async()=>{if(!id){onChange({...settings,snowflakeProfileId:undefined,snowflakeHost:'',snowflakeTransport:'native',snowflakeRole:'',snowflakeWarehouse:''});onCredential('');setName('');return;}const next=await window.atelier.invoke<Workspace>('profileSelect',{id});setAccounts(next.snowflakeProfiles||[]);use(next.snowflakeProfiles!.find(p=>p.id===id)!);});}}>
      <option value="">+ Thêm tài khoản / PAT mới</option>{accounts.map(p=><option key={p.id} value={p.id}>{p.name}{p.hasKey?'':' · chưa có PAT'}</option>)}
    </select></label>
    <label>Tên hồ sơ<input aria-label="Tên hồ sơ Snowflake" value={name} onChange={e=>setName(e.target.value)} placeholder="Ví dụ: Tài khoản công việc"/></label>
    <div className="button-row"><button className="secondary" disabled={busy||!settings.snowflakeHost} onClick={()=>act(async()=>{const current=accounts.find(p=>p.id===settings.snowflakeProfileId);const next=await window.atelier.invoke<Workspace>('profileSave',{id:current?.snowflakeHost===settings.snowflakeHost?current.id:undefined,name,connection:settings,key:credential});setAccounts(next.snowflakeProfiles||[]);onChange(next.settings);onCredential('');setStatus('Đã lưu mã hóa. Mỗi chat chọn tài khoản riêng; lưu hồ sơ chưa xác nhận quyền Cortex REST.');})}>Lưu hồ sơ · không gọi API</button>
    </div>
    <p className="field-help">Mỗi PAT gắn với đúng Account URL. Chat cũ giữ tài khoản đã chọn; tối đa 3 chat chạy đồng thời. Chọn tài khoản ở thanh soạn tin để đổi cho chat đó. Credit dùng chung trong từng tài khoản.</p>
    {status&&<p role="status">{status}</p>}
  </section>;
}

export function SessionAccount({ws,session,busy,onChange}:{ws:Workspace;session?:Session;busy:boolean;onChange:(v:Record<string,unknown>)=>void}) {
  const connections=ws.modelConnections||[];if(!connections.length)return null;
  const selected=currentModelConnection(ws,session?.id?session:ws.settings);
  return <label><select aria-label="Tài khoản API của chat" disabled={busy} value={selected?.id||''} onChange={e=>onChange({connectionId:e.target.value})}>
    {!selected&&<option value="" disabled>Chọn kết nối API</option>}
    {connections.map(c=><option key={c.id} value={c.id} disabled={!c.hasKey}>{c.name}{c.hasKey?'':' · chưa có khóa'}</option>)}
  </select></label>;
}
