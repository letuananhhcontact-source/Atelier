import {useEffect,useRef,useState} from 'react';
import type {ContextStatus} from './types';
import './ContextWindow.css';
const fmt=(n:number)=>new Intl.NumberFormat('vi-VN').format(n);
const compact=(n:number)=>n>=1000000?`${n/1000000}M`:n>=1000?`${Math.round(n/1000)}K`:fmt(n);
type Props={id?:string;mode:string;revision:string;draft:string;attachments:{id:string}[];lifetime:number};
export function ContextWindow({id,mode,revision,draft,attachments,lifetime}:Props){
  const [result,setResult]=useState<{key:string;value:ContextStatus}|null>(null),[error,setError]=useState('');
  const root=useRef<HTMLDetailsElement>(null);
  const attachmentIds=attachments.map(a=>a.id).join(','),key=JSON.stringify([id,mode,revision,draft,attachmentIds]);
  const status=result?.key===key?result.value:null;
  useEffect(()=>{let current=true;setError('');const timer=setTimeout(()=>{
    void window.atelier.invoke<ContextStatus>('contextStatus',{id,mode,draft,attachments:attachmentIds?attachmentIds.split(',').map(id=>({id})):[]}).then(value=>{if(current)setResult({key,value});}).catch(()=>{if(current)setError('Chưa tính được context.');});
  },180);return()=>{current=false;clearTimeout(timer);};},[key]);
  useEffect(()=>{const close=(event:PointerEvent)=>{if(root.current&&!root.current.contains(event.target as Node))root.current.open=false;};const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&root.current?.open){root.current.open=false;root.current.querySelector('summary')?.focus();}};document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape);};},[]);
  const title=status?.limit?`Context ≈${fmt(status.used)} / ${fmt(status.limit)} token`:'Context chưa xác định';
  return <details ref={root} className={'context-window '+(status?.level||'unknown')} data-testid="context-window">
    <summary aria-label="Cửa sổ context" title={title}>
      <svg className="context-ring" viewBox="0 0 24 24" aria-hidden="true"><circle className="context-ring-track" cx="12" cy="12" r="9"/><circle className="context-ring-value" cx="12" cy="12" r="9" pathLength="100" strokeDasharray={`${status?.percent||0} 100`} transform="rotate(-90 12 12)"/></svg>
      <span>Context</span><strong>{status?status.limit?`≈${Math.round(status.percent||0)}% · ${compact(status.limit)}`:'Chưa xác định':error?'Chưa tính được':'Đang tính…'}</strong>
    </summary>
    <section className="context-popover" aria-label="Chi tiết context">
      <div className="context-heading"><strong>Cửa sổ context</strong><span>{({chat:'Chat',work:'Work / Cowork',code:'Code'} as Record<string,string>)[mode]}</span></div>
      {status?<>
        <p className="context-total">≈{fmt(status.used)} <span>/ {status.limit?fmt(status.limit):'chưa xác định'} token</span></p>
        <div className="context-track" role="progressbar" aria-label="Context đã dùng ước tính" aria-valuemin={0} aria-valuemax={100} aria-valuenow={status.percent===null?undefined:Math.round(status.percent)}><span style={{transform:`scaleX(${(status.percent||0)/100})`}}/></div>
        <dl className="context-breakdown">{[['Chỉ dẫn hệ thống',status.breakdown.system],['Công cụ & kết nối',status.breakdown.tools],['Lịch sử & file đã gửi',status.breakdown.history],['Bản nháp & file sắp gửi',status.breakdown.draft],['Dành cho đầu ra tối đa',status.reserved],['Còn lại sau khi dành đầu ra',status.remaining]] .map(([label,value])=><div key={String(label)}><dt>{label}</dt><dd>{value===null?'—':`≈${fmt(Number(value))}`}</dd></div>)}</dl>
        {status.level==='full'&&<p className="context-notice" role="status">Context ước tính đã đầy khi dành chỗ cho đầu ra. Giảm trần đầu ra hoặc tạo chat mới. Atelier kiểm tra token qua kết nối trước khi gửi khi gần giới hạn.</p>}
        {status.level==='warning'&&<p className="context-notice">Hội thoại đang gần giới hạn context.</p>}
        {status.windows&&<div className="context-modes">{Object.entries(status.windows).map(([name,value])=><span key={name} className={name===mode?'current':''}>{name==='work'?'Work':name==='code'?'Code':'Chat'} <b>{compact(value)}</b></span>)}</div>}
        <p>Giới hạn theo model và chế độ trên Claude trả phí. Số đang dùng là ước tính{status.media?', đặc biệt với ảnh/PDF':''}; gồm chỉ dẫn, công cụ và nội dung gửi model. Tổng token tích lũy: {fmt(lifetime)}.</p>
        {!status.providerVerified&&<p className="context-notice">Chưa xác minh trần context của model này trên kết nối hiện tại. Mức tham chiếu Claude không bảo đảm nhà cung cấp chấp nhận toàn bộ.</p>}
        {status.compactAt&&<p>Claude Cowork tự tóm tắt Sonnet 5 tại 500K. Atelier hiện giữ nguyên lịch sử và chưa tự tóm tắt.</p>}
        {status.lastRequest&&<p className="context-observed">API lượt gần nhất: {fmt(status.lastRequest.input)} token đầu vào · {fmt(status.lastRequest.output)} đầu ra. Đầu vào gồm token cache nếu API báo cáo.</p>}
        <div className="context-sources"><button type="button" onClick={()=>window.atelier.invoke('external',{url:status.source})}>{status.provider==='local-coding'?'Tài liệu llama.cpp ↗':'Giới hạn Claude ↗'}</button>{status.providerSource&&<button type="button" onClick={()=>window.atelier.invoke('external',{url:status.providerSource})}>Giới hạn kết nối ↗</button>}<span>Kiểm tra {status.verifiedAt}</span></div>
      </>:<p role="status">{error||'Đang tính context của hội thoại…'}</p>}
    </section>
  </details>;
}
