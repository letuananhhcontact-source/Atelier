import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {CSSProperties,RefObject} from 'react';
import {createPortal} from 'react-dom';
import './UsagePopover.css';
import './UsageAccounts.css';

type UsageMoney={amount:number;currency:string;asOf?:string;scope?:'organization'|'account';source?:string;delayHours?:number};
export type UsagePopoverData={provider:'snowflake'|'anthropic';accountName?:string;accountHost?:string;updatedAt?:string|null;status:'ready'|'partial'|'unavailable';balance:(UsageMoney&{kind:'promotional'|'capacity'})|null;consumption:UsageMoney|null;computeCredits:{used:number;delayHours?:number;source?:string}|null;notes?:string[];error?:string;cached:boolean};
export type UsagePopoverProps={profileId?:string;sessionId?:string;accountName?:string;accountHost?:string;onManage:()=>void;onClose:()=>void;triggerRef:RefObject<HTMLButtonElement|null>};

function money(value:number,currency:string){
  if(!Number.isFinite(value))return null;
  const unit=currency?.trim().toUpperCase();
  if(!unit)return new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(value);
  try{return new Intl.NumberFormat('en-US',{style:'currency',currency:unit,currencyDisplay:unit==='USD'?'narrowSymbol':'code',minimumFractionDigits:2,maximumFractionDigits:2}).format(value);}
  catch{return `${new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(value)} ${unit}`;}
}
function number(value:number){return Number.isFinite(value)?new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(value):null;}
function detail(data:UsagePopoverData|null){
  if(!data)return 'Reading provider usage';
  const pieces=[data.cached?'Cached provider report':'Provider report',data.accountHost||'',data.updatedAt?'Updated '+data.updatedAt:''];
  if(data.balance?.asOf)pieces.push('Balance as of '+data.balance.asOf);
  if(data.balance?.scope)pieces.push(data.balance.scope==='organization'?'Balance scope: organization':'Balance scope: account');
  if(data.balance?.delayHours)pieces.push('Reporting delay up to '+data.balance.delayHours+' hours');
  return pieces.filter(Boolean).join(' · ');
}

export function UsagePopover({onManage,onClose,triggerRef,profileId,sessionId,accountName,accountHost}:UsagePopoverProps){
  const [data,setData]=useState<UsagePopoverData|null>(null),[pending,setPending]=useState(true),[error,setError]=useState('');
  const [position,setPosition]=useState<CSSProperties>({left:8,top:8,visibility:'hidden'});
  const popoverRef=useRef<HTMLDivElement>(null),manageRef=useRef<HTMLButtonElement>(null),closeRef=useRef(onClose),manageRefCallback=useRef(onManage),restoreFocus=useRef(true);
  closeRef.current=onClose;manageRefCallback.current=onManage;
  useEffect(()=>{
    let active=true;setData(null);setPending(true);setError('');
    window.atelier.invoke<UsagePopoverData>('usage',{profileId,sessionId}).then(result=>{if(active)setData(result);}).catch(reason=>{if(active)setError(reason instanceof Error?reason.message:String(reason));}).finally(()=>{if(active)setPending(false);});
    return()=>{active=false;};
  },[profileId,sessionId]);
  useLayoutEffect(()=>{
    const place=()=>{
      const element=popoverRef.current;if(!element)return;
      const anchor=triggerRef.current?.getBoundingClientRect(),box=element.getBoundingClientRect(),gap=12,padding=8;
      let left=anchor?anchor.right+gap:padding;
      if(left+box.width>innerWidth-padding)left=anchor?anchor.left-box.width-gap:innerWidth-box.width-padding;
      left=Math.max(padding,Math.min(left,innerWidth-box.width-padding));
      const top=Math.max(padding,Math.min(anchor?anchor.bottom-box.height:padding,innerHeight-box.height-padding));
      setPosition({left,top,visibility:'visible'});
    };
    place();const observer=new ResizeObserver(place);if(popoverRef.current)observer.observe(popoverRef.current);
    window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
    return()=>{observer.disconnect();window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
  },[triggerRef]);
  useEffect(()=>{
    manageRef.current?.focus({preventScroll:true});
    const outside=(event:PointerEvent)=>{const target=event.target;if(target instanceof Node&&!popoverRef.current?.contains(target)&&!triggerRef.current?.contains(target)){restoreFocus.current=false;closeRef.current();}};
    const keyboard=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeRef.current();}
      else if(event.key==='Tab'){event.preventDefault();manageRef.current?.focus({preventScroll:true});}
    };
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',keyboard,true);
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',keyboard,true);if(restoreFocus.current&&triggerRef.current?.isConnected)triggerRef.current.focus({preventScroll:true});};
  },[triggerRef]);
  const balance=data?.balance?money(data.balance.amount,data.balance.currency):null;
  const monthly=data?.consumption?money(data.consumption.amount,data.consumption.currency):null;
  const credits=data?.computeCredits?number(data.computeCredits.used):null;
  const unavailable=error||data?.error||data?.notes?.join(' · ')||'Usage is not available for this account.';
  const value=(formatted:string|null,suffix:string)=>pending?<span className="usage-popover-placeholder" aria-label="Loading usage">—</span>:formatted===null?<span className="usage-popover-unavailable" title={unavailable}>Unavailable</span>:<>{formatted} {suffix}</>;
  return createPortal(<div id="atelier-usage-popover" ref={popoverRef} className="usage-popover" style={position} role="dialog" aria-label="Usage" aria-modal="true" aria-busy={pending}>
    <div className="usage-popover-source" title={detail(data)}>Usage source: {data?data.provider==='anthropic'?'Anthropic':'Snowflake':'Loading…'}<span className="usage-popover-account" title={data?.accountHost||accountHost}>{data?.accountName||accountName||(data?.accountHost||accountHost||'').replace(/^https?:\/\//,'').replace(/\.snowflakecomputing\.com\/?$/,'')||'Tài khoản đang chọn'}</span></div>
    <div className="usage-popover-divider"/>
    <dl className="usage-popover-rows" aria-live="polite">
      <div className="usage-popover-row"><dt>Credit balance</dt><dd>{value(balance,'left')}</dd></div>
      <div className="usage-popover-row"><dt>Monthly usage</dt><dd>{value(monthly,'used')}</dd></div>
      <div className="usage-popover-row"><dt>Snowflake credits</dt><dd>{value(credits,'used')}</dd></div>
    </dl>
    <div className="usage-popover-divider"/>
    <button ref={manageRef} type="button" className="usage-popover-manage" onClick={()=>{restoreFocus.current=false;manageRefCallback.current();}}>Manage usage</button>
    <span className="usage-popover-sr" role="status">{pending?'Loading provider usage':error?'Usage could not be loaded':data?.cached?'Cached usage report':data?.status==='partial'?'Some usage data is unavailable':data?.status==='unavailable'?'Usage data is unavailable':'Usage loaded'}</span>
  </div>,document.body);
}
