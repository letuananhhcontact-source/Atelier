import {useEffect,useRef,useState} from 'react';
import {Copy,Check,WarningCircle} from '@phosphor-icons/react';
import './CopyButton.css';
export function CopyButton({text,label='Sao chép',iconOnly=false}:{text:string;label?:string;iconOnly?:boolean}){
 const [status,setStatus]=useState<'idle'|'pending'|'done'|'error'>('idle');const [error,setError]=useState('');const mounted=useRef(true),pending=useRef(false),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(timer.current)clearTimeout(timer.current);};},[]);
 const copy=async()=>{if(pending.current)return;pending.current=true;if(timer.current)clearTimeout(timer.current);setError('');setStatus('pending');try{await window.atelier.invoke('clipboardWrite',{text});if(!mounted.current)return;setStatus('done');timer.current=setTimeout(()=>{if(mounted.current)setStatus('idle');},1800);}catch(e:any){if(mounted.current){setStatus('error');setError(e.message||'Không ghi được vào clipboard.');}}finally{pending.current=false;}};
 return <><button type="button" className={(iconOnly?'icon-button ':'')+'copy-button '+(status==='done'?'copy-done':'')} aria-label={label} title={status==='done'?'Đã sao chép':status==='error'?error:label} disabled={status==='pending'} onClick={()=>void copy()}>{status==='done'?<Check/>:status==='error'?<WarningCircle/>:<Copy/>}{!iconOnly&&<span>{status==='pending'?'Đang sao chép…':status==='done'?'Đã sao chép':label}</span>}<span className="copy-announcement" role="status" aria-live="polite">{status==='done'?'Đã sao chép vào clipboard.':''}</span></button>{status==='error'&&<span className="copy-error" role="alert">Không sao chép được. Bấm để thử lại.</span>}</>;
}
