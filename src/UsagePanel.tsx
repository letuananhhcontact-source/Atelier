import {useEffect,useRef,useState} from 'react';
import {ArrowClockwise,Coins,Clock,Database,Info,WarningCircle,Wallet} from '@phosphor-icons/react';
import './UsagePanel.css';
import './UsageAccounts.css';
import type {SnowflakeProfile} from './types';

type Scope='organization'|'account';
type MoneyBalance={kind:'promotional'|'capacity';amount:number;currency:string;asOf:string;scope:Scope;source:string;delayHours:number};
type Consumption={amount:number;currency:string;periodStart:string;periodEnd:string;source:string;delayHours:number;scope:Scope};
type ComputeCredits={used:number;periodStart:string;periodEnd:string;source:string;delayHours:number};
type UsageData={provider:'snowflake'|'anthropic';accountHost:string;updatedAt:string|null;status:'ready'|'partial'|'unavailable';balance:MoneyBalance|null;consumption:Consumption|null;computeCredits:ComputeCredits|null;appTokens:{input:number;output:number;sessions:number};notes:string[];error?:string;cached:boolean};
const number=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const whole=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0});
function amount(value:number,currency:string){if(!Number.isFinite(value))return 'Chưa có dữ liệu';const unit=currency?.trim().toUpperCase();return unit?`${number.format(value)} ${unit}`:number.format(value);}
function time(value:string|null|undefined){if(!value)return 'Chưa xác định';const date=new Date(value);if(!Number.isFinite(date.getTime()))return 'Chưa xác định';return new Intl.DateTimeFormat('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Bangkok'}).format(date);}
function day(value:string){const date=new Date(value);return Number.isFinite(date.getTime())?new Intl.DateTimeFormat('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Bangkok'}).format(date):'Chưa xác định';}
function period(start:string,end:string){return `${day(start)} – ${day(end)}`;}
function scope(value:Scope){return value==='organization'?'Toàn tổ chức':'Tài khoản hiện tại';}
function delay(hours:number){return Number.isFinite(hours)&&hours>0?`Có thể trễ đến ${number.format(hours)} giờ`:'Theo thời điểm nguồn cung cấp';}
function sourceLabel(value:string){return value?.trim()||'Nguồn chưa được cung cấp';}
function Provenance({source,delayHours,scope:scopeValue}:{source:string;delayHours:number;scope?:Scope}){return <div className="usage-provenance">{scopeValue&&<span><Database size={13}/>{scope(scopeValue)}</span>}<span><Clock size={13}/>{delay(delayHours)}</span><code title={sourceLabel(source)}>{sourceLabel(source)}</code></div>;}

export function UsagePanel({accounts=[],onRefresh}:{accounts?:SnowflakeProfile[];onRefresh?:()=>void|Promise<void>}={}) {
  const unique=new Map<string,SnowflakeProfile>();
  for(const p of accounts){const old=unique.get(p.snowflakeHost);if(!old||(!old.hasKey&&p.hasKey))unique.set(p.snowflakeHost,p);}
  const list=[...unique.values()];
  if(!list.length)return <UsageAccountPanel onRefresh={onRefresh}/>;
  return <div className="usage-accounts" aria-label="Usage tất cả tài khoản"><header className="usage-accounts-heading"><span className="usage-eyebrow">SỐ DƯ & SỬ DỤNG</span><h3>Tài khoản Snowflake <span>{list.length}</span></h3><p>Số liệu riêng cho từng tài khoản từ Snowflake.</p></header><div className="usage-accounts-grid">{list.map(p=><UsageAccountPanel key={[p.id,p.snowflakeRole,p.snowflakeWarehouse].join(':')} profileId={p.id} accountName={p.name} accountHost={p.snowflakeHost} onRefresh={onRefresh}/>)}</div></div>;
}
function UsageAccountPanel({profileId,accountName,accountHost,onRefresh}:{profileId?:string;accountName?:string;accountHost?:string;onRefresh?:()=>void|Promise<void>}={}){
  const [data,setData]=useState<UsageData|null>(null),[pending,setPending]=useState(true),[error,setError]=useState('');
  const mounted=useRef(false),request=useRef(0),flight=useRef(false);
  const load=async(refresh=false)=>{
    if(flight.current)return;flight.current=true;const id=++request.current;setPending(true);setError('');
    try{const result=await window.atelier.invoke<UsageData>('usage',{refresh,profileId});if(!mounted.current||id!==request.current)return;setData(result);if(refresh)await onRefresh?.();}
    catch(reason){if(mounted.current&&id===request.current)setError(reason instanceof Error?reason.message:String(reason));}
    finally{flight.current=false;if(mounted.current&&id===request.current)setPending(false);}
  };
  useEffect(()=>{mounted.current=true;load();return()=>{mounted.current=false;request.current++;flight.current=false;};},[]);
  const isSnowflake=data?.provider==='snowflake';
  const status=pending?(data?'Đang làm mới…':'Đang đọc số dư…'):data?.status==='ready'?'Đã nhận dữ liệu':data?.status==='partial'?'Dữ liệu chưa đầy đủ':data?'Chưa lấy được dữ liệu':'Chưa có dữ liệu';
  const notes=[...new Set([...(data?.notes||[]),...(data?.error?[data.error]:[]),...(error?[error]:[])])];
  const balance=data?.balance,consumption=data?.consumption,credits=data?.computeCredits;
  return <section className="usage-panel" data-profile-id={profileId} aria-label={accountName?'Usage '+accountName:'Số dư và mức sử dụng'} aria-busy={pending}>
    <header className="usage-panel-header"><div><span className="usage-eyebrow">SỐ DƯ & SỬ DỤNG</span><h3>{accountName||(data?(isSnowflake?'Tài khoản Snowflake':'Tài khoản Anthropic'):'Tài khoản API')}</h3></div><button className="secondary compact usage-refresh" disabled={pending} onClick={()=>load(true)}><ArrowClockwise size={15} className={pending?'usage-refreshing':''}/>{pending?'Đang tải…':'Làm mới'}</button></header>
    {(data?.accountHost||accountHost)&&<p className="usage-account" title={data?.accountHost||accountHost}>{(data?.accountHost||accountHost||'').replace(/^https?:\/\//,'').replace(/\/$/,'')}</p>}
    <div className="usage-load-status" role="status" aria-live="polite"><span className={'usage-status-dot '+(data?.status||'unavailable')}/>{status}{data?.cached&&<span className="usage-cache">Bản lưu gần nhất</span>}</div>
    <article className={'usage-balance '+(!balance?'usage-missing':'')}>
      <div className="usage-metric-title"><Wallet size={20}/><h4>{balance?.kind==='promotional'?'Số dư khuyến mại':balance?.kind==='capacity'?'Số dư trả trước':'Số dư khả dụng'}</h4></div>
      <div className="usage-balance-amount">{balance?amount(balance.amount,balance.currency):pending?'Đang kiểm tra…':'Chưa lấy được số dư'}</div>
      {balance?<><p className="usage-asof">Số liệu ngày {day(balance.asOf)}</p><Provenance source={balance.source} delayHours={balance.delayHours} scope={balance.scope}/></>:<p className="usage-empty-copy">{data?.notes.some(note=>note.includes('chưa có quyền đọc'))?'PAT/role chưa có quyền đọc báo cáo số dư của tài khoản này.':isSnowflake?'Cần dữ liệu số dư từ Snowflake để hiển thị khoản còn lại.':'Nhà cung cấp chưa trả về thông tin số dư.'}</p>}
    </article>
    <div className="usage-metric-grid">
      <article className="usage-metric"><div className="usage-metric-title"><Coins size={17}/><h4>Chi phí đã ghi nhận</h4></div><div className={'usage-metric-amount '+(!consumption?'usage-muted':'')}>{consumption?amount(consumption.amount,consumption.currency):'Chưa có dữ liệu'}</div>{consumption?<><p className="usage-period">{period(consumption.periodStart,consumption.periodEnd)}</p><Provenance source={consumption.source} delayHours={consumption.delayHours} scope={consumption.scope}/></>:<p className="usage-empty-copy">Hiển thị theo kỳ báo cáo của nhà cung cấp.</p>}</article>
      <article className="usage-metric"><div className="usage-metric-title"><Database size={17}/><h4>Credit Snowflake đã dùng</h4></div><div className={'usage-metric-amount '+(!credits?'usage-muted':'')}>{credits&&Number.isFinite(credits.used)?`${number.format(credits.used)} credit Snowflake`:'Chưa có dữ liệu'}</div>{credits?<><p className="usage-period">{period(credits.periodStart,credits.periodEnd)}</p><Provenance source={credits.source} delayHours={credits.delayHours}/></>:<p className="usage-empty-copy">Đơn vị sử dụng Snowflake; không quy đổi sang USD.</p>}</article>
    </div>
    {data?.appTokens&&<div className="usage-app-tokens"><div><h4>Token ghi nhận trong Atelier</h4><p>Từ lịch sử phiên của tài khoản này trên máy; có thể trùng khi tạo nhánh hoặc nhập phiên.</p></div><dl><div><dt>Đầu vào</dt><dd>{whole.format(data.appTokens.input)}</dd></div><div><dt>Đầu ra</dt><dd>{whole.format(data.appTokens.output)}</dd></div><div><dt>Phiên</dt><dd>{whole.format(data.appTokens.sessions)}</dd></div></dl></div>}
    {notes.length>0&&<aside className="usage-notes" aria-label="Ghi chú dữ liệu">{data?.status==='unavailable'||error?<WarningCircle size={17}/>:<Info size={17}/>}<ul>{notes.map((note,index)=><li key={index}>{note}</li>)}</ul></aside>}
    <button className="secondary compact" onClick={()=>window.atelier.invoke('usageOpen',{profileId}).catch(reason=>setError(reason instanceof Error?reason.message:String(reason)))}>Mở trang số dư nhà cung cấp</button><footer className="usage-updated">Cập nhật: {time(data?.updatedAt)}{data?.cached?' · dữ liệu lưu tạm':''}</footer>
  </section>;
}
