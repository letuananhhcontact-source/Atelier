import {useEffect,useRef,useState} from 'react';
import type {ClipboardEvent,DragEvent} from 'react';
import {FileText,FolderOpen,Microphone,Stop,X,Spinner} from '@phosphor-icons/react';
import type {Attachment} from './types';
import './AttachmentInput.css';
type Batch={attachments:Attachment[];errors:{name:string;message:string}[]};
const kindNames:Record<string,string>={image:'Ảnh',audio:'Âm thanh',video:'Video',pdf:'PDF',folder:'Thư mục',archive:'ZIP',file:'File'};
const fileData=(file:File)=>new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Không đọc được file '+file.name));reader.readAsDataURL(file);});

export function useAttachmentInput(add:(a:Attachment[])=>void,notice:(s:string)=>void){
  const [busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[recording,setRecording]=useState(false);
  const active=useRef(false),recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),disposed=useRef(false),recordingLock=useRef(false);
  useEffect(()=>{disposed.current=false;const off=window.atelier.onEvent(e=>{if(e.type==='attachment-progress'&&active.current)setProgress(e.stage);});return()=>{disposed.current=true;off();if(timer.current)clearTimeout(timer.current);if(recorder.current?.state==='recording')recorder.current.stop();stream.current?.getTracks().forEach(t=>t.stop());};},[]);
  const action=async(fn:()=>Promise<Batch>)=>{if(active.current||recordingLock.current){notice('Đang xử lý file hoặc ghi âm; vui lòng chờ.');return;}active.current=true;setBusy(true);setProgress('Đang nhập file…');try{const r=await fn();if(!disposed.current){if(r.attachments.length)add(r.attachments);if(r.errors.length)notice(r.errors.map(e=>e.name+': '+e.message).join('\n'));}}catch(e:any){notice(e.message);}finally{active.current=false;if(!disposed.current){setBusy(false);setProgress('');}}};
  const receive=async(files:File[])=>action(async()=>{
    const native:File[]=[],buffers:File[]=[];for(const f of files){if(f.size>200*1024*1024)throw new Error(f.name+' vượt giới hạn 200 MB.');if(window.atelier.filePath(f))native.push(f);else buffers.push(f);}
    const result:Batch={attachments:[],errors:[]};if(native.length){const r=await window.atelier.files(native);result.attachments.push(...r.attachments);result.errors.push(...r.errors);}
    if(buffers.length){const files=await Promise.all(buffers.map(async f=>({name:f.name||'clipboard.png',mime:f.type,data:await fileData(f)})));const r=await window.atelier.invoke<Batch>('attachmentsBuffers',{files});result.attachments.push(...r.attachments);result.errors.push(...r.errors);}return result;
  });
  const choose=(folder=false)=>action(()=>window.atelier.invoke<Batch>('attachmentsChoose',{folder}));
  const onPaste=(e:ClipboardEvent)=>{const files=Array.from(e.clipboardData.files);if(!files.length)return;e.preventDefault();void receive(files);};
  const onDrop=(e:DragEvent)=>{if(!e.dataTransfer.types.includes('Files'))return;e.preventDefault();e.stopPropagation();void receive(Array.from(e.dataTransfer.files));};
  const onDragOver=(e:DragEvent)=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='copy';}};
  const toggleRecording=async()=>{
    if(recording){if(recorder.current?.state==='recording')recorder.current.stop();return;}
    if(active.current||recordingLock.current)return;
    recordingLock.current=true;
    try{
      const audio=await navigator.mediaDevices.getUserMedia({audio:true,video:false});if(disposed.current){audio.getTracks().forEach(t=>t.stop());recordingLock.current=false;return;}stream.current=audio;
      const mime=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));const rec=new MediaRecorder(audio,mime?{mimeType:mime}:undefined);recorder.current=rec;const chunks:BlobPart[]=[];let bytes=0;
      rec.ondataavailable=e=>{if(e.data.size){chunks.push(e.data);bytes+=e.data.size;if(bytes>100*1024*1024&&rec.state==='recording')rec.stop();}};
      rec.onstop=()=>{if(timer.current)clearTimeout(timer.current);audio.getTracks().forEach(t=>t.stop());stream.current=null;recorder.current=null;recordingLock.current=false;if(disposed.current)return;setRecording(false);if(chunks.length)void receive([new File(chunks,'ghi-am-'+new Date().toISOString().replace(/[:.]/g,'-')+(rec.mimeType.includes('ogg')?'.ogg':'.webm'),{type:rec.mimeType})]);};
      rec.onerror=()=>{recordingLock.current=false;if(timer.current)clearTimeout(timer.current);audio.getTracks().forEach(t=>t.stop());setRecording(false);notice('Không thể tiếp tục ghi âm.');};
      rec.start(1000);setRecording(true);timer.current=setTimeout(()=>{if(rec.state==='recording')rec.stop();},10*60*1000);
    }catch(e:any){recordingLock.current=false;notice('Không mở được micro: '+e.message);stream.current?.getTracks().forEach(t=>t.stop());}
  };
  return {busy,progress,recording,choose,receive,onPaste,onDrop,onDragOver,toggleRecording};
}

export function AttachmentTray({items,remove}:{items:Attachment[];remove:(id:string)=>void}){
  if(!items.length)return null;
  return <div className="attachments-tray" aria-label="File đính kèm">{items.map(a=><article className="attachment-card" key={a.id} data-attachment-id={a.id}>
    {a.preview?<img src={a.preview} alt={'Ảnh xem trước '+a.name}/>:<FileText size={24}/>}
    <div className="attachment-details"><strong title={a.name}>{a.name}</strong><small>{kindNames[a.originalKind||a.kind]||'File'} · {(a.size/1024).toLocaleString('vi-VN',{maximumFractionDigits:0})} KB</small><span className={'attachment-state '+(a.status==='stored'?'stored':'')}>{a.status==='stored'?'Đã lưu · chưa đọc được nội dung':a.status==='partial'?'Đã trích xuất · có giới hạn':'Sẵn sàng'}</span>{a.notes?.length?<details><summary>Chi tiết xử lý</summary><p>{a.notes.join(' ')}</p></details>:null}<button type="button" onClick={()=>window.atelier.invoke('attachmentOpen',{id:a.id})}>Mở file gốc</button></div>
    <button type="button" className="attachment-remove" aria-label={'Bỏ '+a.name} onClick={()=>remove(a.id)}><X/></button>
  </article>)}</div>;
}
export function AttachmentTools({input}:{input:ReturnType<typeof useAttachmentInput>}){
  return <><button type="button" className={'icon-button '+(input.recording?'attachment-recording':'')} aria-label={input.recording?'Dừng ghi âm':'Ghi âm'} title={input.recording?'Dừng và đính kèm ghi âm':'Ghi âm từ micro'} disabled={input.busy} onClick={()=>input.toggleRecording()}>{input.recording?<Stop size={19}/>:<Microphone size={19}/>}</button></>;
}
export function AttachmentStatus({input}:{input:ReturnType<typeof useAttachmentInput>}){
  return input.busy||input.recording?<div className="attachment-progress" role="status">{input.busy?<Spinner className="spin"/>:<span className="attachment-recording-dot"/>}{input.recording?'Đang ghi âm · bấm Dừng để đính kèm':input.progress}</div>:null;
}
