import {useEffect,useState} from 'react';
import {CircleNotch} from '@phosphor-icons/react';
import type {Message} from './types';
const labels:Record<string,string>={list_files:'Đang đọc thư mục',read_file:'Đang đọc file',search_files:'Đang tìm trong mã nguồn',write_file:'Đang ghi file',edit_file:'Đang sửa file',run_command:'Đang chạy lệnh',update_plan:'Đang lập kế hoạch',create_document:'Đang tạo tài liệu',preview_start:'Đang mở bản xem trước',browser_navigate:'Đang mở trang',browser_screenshot:'Đang chụp ảnh'};
export function TurnStatus({parts,startedAt,approval}:{parts:Message[];startedAt:number;approval:boolean}){
 const [now,setNow]=useState(Date.now());useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(id);},[]);
 const latest=parts.at(-1);const tool=latest?.tools?.findLast(t=>t.status==='running');
 const label=approval?'Đang chờ bạn duyệt':tool?(labels[tool.name]||'Đang thực hiện thao tác'):latest?.progress?.status==='running'?latest.progress.label:'Đang xử lý yêu cầu';
 const path=tool?.input.path?String(tool.input.path):'';const seconds=Math.max(0,Math.floor((now-startedAt)/1000));
 return <div className="turn-status" role="status" data-testid="turn-status"><CircleNotch className="spin"/><div><strong>{label}</strong>{path&&<span>{path}</span>}</div><time>{seconds<60?seconds+'s':Math.floor(seconds/60)+'m '+seconds%60+'s'}</time></div>;
}
