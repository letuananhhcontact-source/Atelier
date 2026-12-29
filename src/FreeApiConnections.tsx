import {useEffect,useState} from 'react';
import type {Settings,Workspace} from './types';

const choices=[{provider:'pollinations',name:'Pollinations'},{provider:'llm7',name:'LLM7'}];
export function FreeApiConnections({ws,pending,onChange}:{ws:Workspace;pending:boolean;onChange:(settings:Settings)=>void}){
 const [enabled,setEnabled]=useState(ws.modelConnections?.map(c=>c.provider)||[]),[busy,setBusy]=useState(''),[status,setStatus]=useState('');
 useEffect(()=>setEnabled(ws.modelConnections?.map(c=>c.provider)||[]),[ws.modelConnections]);
 const action=async(provider:string,add:boolean)=>{setBusy(provider);setStatus('');try{const result=await window.atelier.invoke<{state?:Workspace;message:string}>(add?'freeApiAdd':'freeApiTest',{provider});if(result.state){setEnabled(result.state.modelConnections?.map(c=>c.provider)||[]);onChange(result.state.settings);}setStatus(result.message);}catch(error:any){setStatus(error.message);}finally{setBusy('');}};
 return <section className="api-account-manager" aria-label="API miễn phí"><h4>API miễn phí · GPT-OSS 20B</h4><p>Không cần khóa hoặc thẻ. Chưa có Claude/GPT thương mại miễn phí được xác nhận. Chỉ gửi nội dung bạn chọn tới kết nối đang dùng; không tự chuyển sang API khác khi lỗi.</p>
 {choices.map(({provider,name})=><div className="api-account-row" key={provider}><span><strong>{name}</strong><small>{enabled.includes(provider as Settings['provider'])?'Đã thêm · xóa bằng nút Xóa ở danh sách tài khoản':'Chưa thêm'}</small></span><button type="button" className="secondary" disabled={pending||!!busy} onClick={()=>void action(provider,!enabled.includes(provider as Settings['provider']))}>{busy===provider?'Đang kiểm tra…':enabled.includes(provider as Settings['provider'])?'Kiểm tra '+name:'Thêm '+name}</button></div>)}
 <p className="field-help">Có thể chậm, hết hạn mức hoặc trả lời sai. Ảnh/PDF chỉ dùng văn bản trích xuất; quyền dùng công cụ phụ thuộc model. Số dư không được nhà cung cấp công bố qua API.</p>{status&&<p role="status">{status}</p>}</section>;
}
