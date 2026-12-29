import {useEffect,useRef,useState} from 'react';
import {ArrowCounterClockwise,Play,Stop,FileText,Code,CheckCircle,WarningCircle,CircleNotch} from '@phosphor-icons/react';
import {LiquidIndicator} from './LiquidGlass';
import type {Session} from './types';
const api=window.atelier;
type FileView={path:string;text:string;editable:boolean};
export function LiveWorkspace({session}:{session:Session}){
 const [file,setFile]=useState<FileView|null>(null),[paths,setPaths]=useState<string[]>([]),[preview,setPreview]=useState<any>(null),[tab,setTab]=useState<'preview'|'file'>('preview'),[command,setCommand]=useState('npm run dev -- --host 127.0.0.1 --port 5173'),[url,setUrl]=useState('http://127.0.0.1:5173'),[entry,setEntry]=useState('index.html'),[error,setError]=useState(''),[version,setVersion]=useState(0),[dirty,setDirty]=useState(false),[pending,setPending]=useState(false),[loaded,setLoaded]=useState(false),[issues,setIssues]=useState<string[]>([]),[updated,setUpdated]=useState(0);
 const dirtyRef=useRef(dirty);dirtyRef.current=dirty;const fileRef=useRef(file);fileRef.current=file;const liveTabsRef=useRef<HTMLDivElement>(null),frame=useRef<HTMLIFrameElement>(null),autoAttempted=useRef(false),generation=useRef(0);
 const agentBusy=['running','approval'].includes(session.status);
 useEffect(()=>{
  const g=++generation.current;let disposed=false;autoAttempted.current=false;setFile(null);setDirty(false);setPreview(null);setPaths([]);setError('');setIssues([]);setLoaded(false);setUpdated(0);setPending(false);setEntry('index.html');
  const current=()=>!disposed&&generation.current===g;
  const load=async(p?:string)=>{try{
   const all=await api.invoke<any[]>('files',{id:session.id});if(!current())return;
   const files=all.filter(f=>!f.directory).map(f=>f.path);setPaths(files);
   if(p&&!dirtyRef.current&&/\.(?:html?|css|[cm]?[jt]sx?|json|md|py|txt|sql)$/i.test(p)){const f=await api.invoke<FileView>('fileRead',{id:session.id,path:p});if(current())setFile(f);}
   const state=await api.invoke('previewState',{id:session.id});if(!current())return;setPreview(state);
   // Serve plain HTML automatically; package-based projects need their explicit dev command.
   const html=files.find(p=>p==='index.html')||files.find(p=>/\.html?$/i.test(p));
   if(!state&&!autoAttempted.current&&html&&!files.includes('package.json')){
    autoAttempted.current=true;setPending(true);setEntry(html);
    try{const started=await api.invoke('previewStart',{id:session.id,entry:html});if(current()){setPreview(started);setVersion(v=>v+1);}}finally{if(current())setPending(false);}
   }
  }catch(e:any){if(current())setError(e.message);}};
  void load();
  const off=api.onEvent(e=>{if(e.sessionId!==session.id||!current())return;
   if(e.type==='preview'){void api.invoke('previewState',{id:session.id}).then(s=>{if(current())setPreview(s);});}
   if(['files-changed','file-changed'].includes(e.type)){setUpdated(Date.now());void load(e.path||fileRef.current?.path);setLoaded(false);setIssues([]);setVersion(v=>v+1);}
  });return()=>{disposed=true;off();};
 },[session.id,session.folder]);
 useEffect(()=>{setLoaded(false);setIssues([]);},[preview?.url,version]);
 useEffect(()=>{const receive=(event:MessageEvent)=>{if(event.source!==frame.current?.contentWindow||!preview?.url||event.origin!==new URL(preview.url).origin||event.data?.type!=='atelier-preview-error')return;const text=String(event.data.text||'').slice(0,1500);setIssues(old=>[...old.filter(x=>x!==text),text].slice(-20));};window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);},[preview?.url]);
 const act=async(fn:()=>Promise<any>)=>{const g=generation.current;setError('');setPending(true);try{await fn();const state=await api.invoke('previewState',{id:session.id});if(g===generation.current){setPreview(state);setVersion(v=>v+1);}}catch(e:any){if(g===generation.current)setError(e.message);}finally{if(g===generation.current)setPending(false);}};
 const starting=pending||preview?.status==='starting';const ready=preview?.status==='running';const failed=!!error||!!preview?.error||preview?.status==='error'||issues.length>0;
 const label=failed?'Cần kiểm tra':starting?'Đang khởi động':ready?(loaded?'Trang đã tải':'Đang tải trang'):agentBusy?'Agent đang tạo ứng dụng':preview?.status==='stopped'?'Đã dừng':'Chưa chạy ứng dụng';
 const Icon=failed?WarningCircle:starting||agentBusy&&!ready?CircleNotch:ready&&loaded?CheckCircle:Play;
 return <div className="live-workspace">
  <div ref={liveTabsRef} className="live-tabs"><LiquidIndicator containerRef={liveTabsRef} activeKey={tab} selector=".active" axis="x" variant="tab"/><button className={tab==='preview'?'active':''} onClick={()=>setTab('preview')}><Play/>Preview</button><button className={tab==='file'?'active':''} onClick={()=>setTab('file')}><Code/>File đang sửa{dirty?' •':''}</button><button aria-label="Làm mới preview" onClick={()=>{setLoaded(false);setVersion(v=>v+1);}}><ArrowCounterClockwise/></button></div>
  <div className={'execution-status '+(failed?'failed':ready?'ready':'')} role="status" data-testid="preview-status"><Icon className={starting||agentBusy&&!ready?'spin':''}/><div><strong>{label}</strong><small>{ready?preview.url:starting?'Chờ server trả HTTP thành công…':agentBusy?'File mới sẽ hiện khi agent ghi xong.':''}{updated?' · cập nhật '+new Date(updated).toLocaleTimeString('vi-VN'):''}</small></div>{preview&&<button className="text-button" disabled={pending} onClick={()=>{autoAttempted.current=true;void act(()=>api.invoke('previewStop',{id:session.id}));}}><Stop/>Dừng</button>}</div>
  {tab==='preview'?<>
   <div className="preview-setup"><div className="preview-entry"><input aria-label="File HTML preview" value={entry} onChange={e=>setEntry(e.target.value)}/><button className="secondary compact" disabled={pending||!session.folder} onClick={()=>act(()=>api.invoke('previewStart',{id:session.id,entry}))}>Xem HTML</button></div><details><summary>Chạy dev server trong nền</summary><label>Lệnh<input aria-label="Lệnh dev server" value={command} onChange={e=>setCommand(e.target.value)}/></label><label>Local URL<input aria-label="URL dev server" value={url} onChange={e=>setUrl(e.target.value)}/></label><button className="secondary compact" disabled={pending||!session.folder} onClick={()=>act(()=>api.invoke('previewStart',{id:session.id,command,url}))}><Play/>Chạy nền</button></details></div>
   {ready&&preview.url?<iframe ref={frame} key={version+'-'+preview.url} title="Ứng dụng đang chạy" src={preview.url} onLoad={()=>setLoaded(true)} onError={()=>setError('Không tải được trang. Kiểm tra URL và log bên dưới.')} sandbox="allow-scripts allow-forms allow-same-origin" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"/>:<div className="live-empty"><Icon className={starting?'spin':''}/><h3>{starting?'Đang chuẩn bị bản xem trước':agentBusy?'Đang chờ file ứng dụng':paths.includes('package.json')?'Dự án cần dev server':'Chưa có bản xem trước'}</h3><p>{starting?'Log bên dưới cho biết server đã khởi động đến đâu.':paths.includes('package.json')?'Mở “Chạy dev server trong nền”, kiểm tra lệnh và bấm Chạy nền.':'HTML thuần sẽ tự mở khi có file. Bạn cũng có thể chọn file HTML ở trên.'}</p>{paths.length>0&&<small>Đã có {paths.length} file trong thư mục làm việc.</small>}</div>}
   {(preview?.output||preview?.error||issues.length>0||error)&&<details className="preview-log" open><summary>Log & lỗi ứng dụng{issues.length?' · '+issues.length+' lỗi':''}</summary><pre>{[error,preview?.error,...issues,preview?.output].filter(Boolean).join('\n')}</pre></details>}
  </>:<><div className="live-file-bar"><FileText/><select aria-label="File đang chỉnh sửa" value={file?.path||''} onChange={e=>act(async()=>{if(dirty&&!confirm('Bỏ bản sửa chưa lưu trong trình xem?'))return;setFile(await api.invoke('fileRead',{id:session.id,path:e.target.value}));setDirty(false);})}><option value="">Chọn file…</option>{paths.map(p=><option key={p}>{p}</option>)}</select><button className="primary compact" disabled={!dirty||!file?.editable||agentBusy} onClick={()=>act(async()=>{await api.invoke('fileSave',{id:session.id,path:file?.path,text:file?.text});setDirty(false);})}>Lưu</button></div><textarea className="live-editor" aria-label="Mã nguồn đang sửa" spellCheck={false} readOnly={!file?.editable} value={file?.text||''} onChange={e=>{if(file){setFile({...file,text:e.target.value});setDirty(true);}}}/><p className="field-help">Tự cập nhật khi agent ghi file. Bản sửa chưa lưu được giữ nguyên.</p></>}
 </div>;
}
