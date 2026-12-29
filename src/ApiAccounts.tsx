import {useEffect,useState} from 'react';import {Trash} from '@phosphor-icons/react';import type {Settings,Workspace} from './types';
import './ApiAccounts.css';
export function ApiAccounts({ws,pending,onChange,onCredential}:{ws:Workspace;pending:boolean;onChange:(s:Settings)=>void;onCredential:(s:string)=>void}){
 const [connections,setConnections]=useState(ws.modelConnections||[]),[busy,setBusy]=useState(''),[status,setStatus]=useState('');
 useEffect(()=>setConnections(ws.modelConnections||[]),[ws.modelConnections]);
 return <section className="api-account-manager" aria-label="Quản lý tài khoản API"><h4>Tài khoản đã lưu</h4><p>Xóa tài khoản không dùng hoặc khóa đã hết hạn. Lịch sử trò chuyện được giữ lại.</p>
 {connections.map(c=><div className="api-account-row" key={c.id}><span><strong>{c.name}</strong><small>{c.provider==='local-coding'?'Chạy trên máy':['pollinations','llm7'].includes(c.provider)?'Miễn phí · không dùng token':c.hasKey?'Đã lưu khóa trên máy':'Chưa có khóa'}</small></span>{c.provider!=='local-coding'&&<button type="button" className="api-account-delete" aria-label={'Xóa tài khoản '+c.name} disabled={pending||!!busy} onClick={async()=>{setBusy(c.id);setStatus('');try{const r=await window.atelier.invoke<{canceled?:boolean;state?:Workspace}>('apiAccountRemove',{connectionId:c.id});if(r.state){setConnections(r.state.modelConnections||[]);onChange(r.state.settings);onCredential('');setStatus('Đã xóa tài khoản khỏi Atelier. Lịch sử chat vẫn được giữ lại.');}}catch(e:any){setStatus(e.message);}finally{setBusy('');}}}><Trash size={16}/>{busy===c.id?'Đang xử lý…':'Xóa'}</button>}</div>)}
 {!connections.length&&<p>Chưa có tài khoản đã lưu.</p>}{status&&<p role="status">{status}</p>}</section>;
}
