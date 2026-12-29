import {useEffect,useId,useRef,useState} from 'react';
import {ArrowSquareOut,DownloadSimple,Eye,FileText,FolderOpen,Table} from '@phosphor-icons/react';
import './GeneratedFiles.css'; import {LiquidIndicator} from './LiquidGlass';

export type GeneratedFileRecord={
  id:string;
  name:string;
  path:string;
  size:number;
  format:string;
  createdAt:number;
  updatedAt:number;
};
export type DocumentPreviewData=
  | {kind:'spreadsheet';name:string;sheets:{name:string;rows:(string|number|boolean|null)[][];rowCount:number;columnCount:number}[]}
  | {kind:'text';name:string;text:string}
  | {kind:'html';name:string;text:string}
  | {kind:'image';name:string;dataURL:string};

type FileAction=(id:string)=>void|Promise<unknown>;
type GeneratedFilesProps={files:GeneratedFileRecord[];onPreview:FileAction;onOpen:FileAction;onSave:FileAction;onReveal:FileAction};
const numberFormat=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:1});
function sizeLabel(size:number){
  if(!Number.isFinite(size)||size<0)return '';
  if(size<1024)return `${numberFormat.format(size)} B`;
  if(size<1024*1024)return `${numberFormat.format(size/1024)} KB`;
  return `${numberFormat.format(size/(1024*1024))} MB`;
}
function formatLabel(format:string){return format.replace(/^\./,'').toUpperCase()||'FILE';}

/** These records are verified by the backend, never inferred from Markdown paths. */
export function GeneratedFiles({files,onPreview,onOpen,onSave,onReveal}:GeneratedFilesProps){
  const [pending,setPending]=useState<string[]>([]);
  const [error,setError]=useState('');
  if(!files.length)return null;
  const invoke=async(file:GeneratedFileRecord,action:FileAction)=>{
    setError('');setPending(values=>[...values,file.id]);
    try{await action(file.id);}catch(e){setError(e instanceof Error?e.message:String(e));}
    finally{setPending(values=>values.filter(id=>id!==file.id));}
  };
  return <section className="generated-files" aria-label="File đầu ra">
    <div className="generated-files-heading">File đầu ra <span>{files.length}</span></div>
    <ul className="generated-file-list">{files.map(file=>{
      const busy=pending.includes(file.id);
      const Icon=['xlsx','xls','csv'].includes(file.format.replace(/^\./,'').toLowerCase())?Table:FileText;
      return <li className="generated-file" key={file.id} data-file-id={file.id} aria-busy={busy}>
        <div className="generated-file-summary"><div className="generated-file-symbol"><Icon aria-hidden="true"/></div>
          <div className="generated-file-info"><strong title={file.name}>{file.name}</strong><span>{formatLabel(file.format)}{sizeLabel(file.size)&&<> · {sizeLabel(file.size)}</>}</span><small title={file.path}>{file.path}</small></div>
        </div>
        <div className="generated-file-actions">
          <button type="button" aria-label={'Xem trước '+file.name} disabled={busy} onClick={()=>invoke(file,onPreview)}><Eye aria-hidden="true"/>Xem trước</button>
          <button type="button" aria-label={'Mở file '+file.name} disabled={busy} onClick={()=>invoke(file,onOpen)}><ArrowSquareOut aria-hidden="true"/>Mở file</button>
          <button type="button" aria-label={'Lưu bản sao '+file.name} disabled={busy} onClick={()=>invoke(file,onSave)}><DownloadSimple aria-hidden="true"/>Lưu bản sao</button>
          <button type="button" aria-label={'Mở thư mục '+file.name} disabled={busy} onClick={()=>invoke(file,onReveal)}><FolderOpen aria-hidden="true"/>Mở thư mục</button>
        </div>
      </li>;
    })}</ul>
    {error&&<div className="generated-file-error" role="alert">{error}</div>}
  </section>;
}

const MAX_ROWS=100,MAX_COLUMNS=40,MAX_CELL_CHARS=1000,MAX_TEXT_CHARS=500000;
function columnLabel(index:number){let value=index+1,result='';while(value>0){value--;result=String.fromCharCode(65+value%26)+result;value=Math.floor(value/26);}return result;}
function cellText(value:string|number|boolean|null|undefined){return value===null||value===undefined?'':typeof value==='boolean'?(value?'TRUE':'FALSE'):String(value);}
function htmlPreview(text:string){
  const policy="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><style>body{margin:20px;font-family:system-ui,sans-serif;color:#292b25;background:#fff}a{pointer-events:none}</style>${text.slice(0,MAX_TEXT_CHARS)}`;
}

export function DocumentPreview({data}:{data:DocumentPreviewData}){
  const instance=useId(); const workbookTabsRef=useRef<HTMLDivElement>(null);
  const [selectedSheet,setSelectedSheet]=useState('');
  useEffect(()=>setSelectedSheet(''),[data.name,data.kind]);
  if(data.kind==='spreadsheet'){
    const index=Math.max(0,data.sheets.findIndex(sheet=>sheet.name===selectedSheet));
    const sheet=data.sheets[index];
    if(!sheet)return <section className="document-preview"><div className="document-preview-empty">{data.name}: file không có trang tính để hiển thị.</div></section>;
    const rows=sheet.rows.slice(0,MAX_ROWS);
    const columns=Math.min(MAX_COLUMNS,Math.max(0,sheet.columnCount,...rows.map(row=>row.length)));
    const totalRows=Math.max(sheet.rowCount,sheet.rows.length);
    const totalColumns=Math.max(sheet.columnCount,...rows.map(row=>row.length));
    const longCells=rows.some(row=>row.slice(0,MAX_COLUMNS).some(value=>typeof value==='string'&&value.length>MAX_CELL_CHARS));
    return <section className="document-preview document-preview-workbook" aria-label={'Xem trước '+data.name}>
      <div className="document-preview-title"><Table aria-hidden="true"/><strong>{data.name}</strong></div>
      <div ref={workbookTabsRef} className="workbook-tabs" role="tablist" aria-label="Trang tính"><LiquidIndicator containerRef={workbookTabsRef} activeKey={String(index)} selector='[aria-selected="true"]' axis="x" variant="tab"/>{data.sheets.map((item,i)=><button key={i} type="button" role="tab" id={`${instance}-tab-${i}`} aria-controls={`${instance}-sheet-${i}`} aria-selected={i===index} tabIndex={i===index?0:-1} onClick={()=>setSelectedSheet(item.name)} onKeyDown={event=>{
        let next=i;if(event.key==='ArrowRight')next=(i+1)%data.sheets.length;else if(event.key==='ArrowLeft')next=(i-1+data.sheets.length)%data.sheets.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=data.sheets.length-1;else return;
        event.preventDefault();setSelectedSheet(data.sheets[next].name);event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
      }}>{item.name}</button>)}</div>
      <div className="workbook-grid" role="tabpanel" id={`${instance}-sheet-${index}`} aria-labelledby={`${instance}-tab-${index}`} tabIndex={0}>
        {rows.length&&columns?<table aria-label={data.name+' · '+sheet.name}><thead><tr><th className="workbook-corner" scope="col" aria-label="Dòng"/>{Array.from({length:columns},(_,col)=><th scope="col" key={col}>{columnLabel(col)}</th>)}</tr></thead><tbody>{rows.map((row,rowIndex)=><tr key={rowIndex}><th scope="row">{rowIndex+1}</th>{Array.from({length:columns},(_,col)=>{
          const value=cellText(row[col]);return <td key={col} title={value.length>MAX_CELL_CHARS?value.slice(0,2000):undefined}>{value.slice(0,MAX_CELL_CHARS)}{value.length>MAX_CELL_CHARS?'…':''}</td>;
        })}</tr>)}</tbody></table>:<div className="document-preview-empty">Trang tính trống.</div>}
      </div>
      <div className="document-preview-meta">{numberFormat.format(totalRows)} dòng · {numberFormat.format(totalColumns)} cột{totalRows>rows.length||totalColumns>columns?<span>Hiển thị {rows.length} dòng × {columns} cột đầu. Mở file để xem đầy đủ.</span>:null}{longCells&&<span>Ô có nội dung dài được rút gọn trong bản xem trước.</span>}</div>
    </section>;
  }
  if(data.kind==='image'){
    const valid=data.dataURL.length<=7*1024*1024&&/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data.dataURL);
    return <section className="document-preview document-preview-image" aria-label={'Xem trước '+data.name}><div className="document-preview-title"><FileText aria-hidden="true"/><strong>{data.name}</strong></div>{valid?<div className="document-preview-image-content"><img src={data.dataURL} alt={data.name}/></div>:<div className="document-preview-empty">Không thể hiển thị ảnh này trong bản xem trước.</div>}</section>;
  }
  const text=data.text.slice(0,MAX_TEXT_CHARS);
  return <section className={'document-preview document-preview-'+data.kind} aria-label={'Xem trước '+data.name}>
    <div className="document-preview-title"><FileText aria-hidden="true"/><strong>{data.name}</strong></div>
    {data.kind==='html'?<><div className="document-preview-meta">Bản xem trước tĩnh · script và tài nguyên mạng bị chặn</div><iframe title={'Xem trước '+data.name} sandbox="" referrerPolicy="no-referrer" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'" srcDoc={htmlPreview(text)}/></>:<div className="document-preview-text-content" tabIndex={0}>{text||'File không có nội dung văn bản.'}</div>}
    {data.text.length>MAX_TEXT_CHARS&&<div className="document-preview-meta">Nội dung xem trước được rút gọn. Mở file để xem đầy đủ.</div>}
  </section>;
}
