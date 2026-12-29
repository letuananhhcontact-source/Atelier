import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {snowflakeHost,redactSecret} from './snowflake.mjs';

// Fixed read-only queries. Never accept SQL, a role, or an endpoint from the renderer.
export const usageQueries={
  balance:`SELECT ORGANIZATION_NAME, CONTRACT_NUMBER, TO_CHAR(DATE, 'YYYY-MM-DD') AS AS_OF, CURRENCY,
    FREE_USAGE_BALANCE, CAPACITY_BALANCE, ROLLOVER_BALANCE
    FROM SNOWFLAKE.ORGANIZATION_USAGE.REMAINING_BALANCE_DAILY
    WHERE DATE >= DATEADD(day, -14, CURRENT_DATE())
    QUALIFY ROW_NUMBER() OVER (PARTITION BY ORGANIZATION_NAME, CONTRACT_NUMBER, CURRENCY ORDER BY DATE DESC) = 1
    ORDER BY DATE DESC LIMIT 100`,
  consumption:`SELECT CURRENCY, SUM(USAGE_IN_CURRENCY) AS AMOUNT, COUNT(*) AS ROWS_REPORTED,
    TO_CHAR(DATE_TRUNC('month', CURRENT_DATE()), 'YYYY-MM-DD') AS PERIOD_START,
    TO_CHAR(MAX(USAGE_DATE), 'YYYY-MM-DD') AS PERIOD_END
    FROM SNOWFLAKE.ORGANIZATION_USAGE.USAGE_IN_CURRENCY_DAILY
    WHERE ACCOUNT_LOCATOR = CURRENT_ACCOUNT() AND USAGE_DATE >= DATE_TRUNC('month', CURRENT_DATE())
    GROUP BY CURRENCY LIMIT 10`,
  credits:`SELECT SUM(CREDITS_BILLED) AS USED, COUNT(*) AS ROWS_REPORTED,
    TO_CHAR(DATE_TRUNC('month', CURRENT_DATE()), 'YYYY-MM-DD') AS PERIOD_START,
    TO_CHAR(MAX(USAGE_DATE), 'YYYY-MM-DD') AS PERIOD_END
    FROM SNOWFLAKE.ACCOUNT_USAGE.METERING_DAILY_HISTORY
    WHERE USAGE_DATE >= DATE_TRUNC('month', CURRENT_DATE())`
};
const sources={balance:'SNOWFLAKE.ORGANIZATION_USAGE.REMAINING_BALANCE_DAILY',consumption:'SNOWFLAKE.ORGANIZATION_USAGE.USAGE_IN_CURRENCY_DAILY',credits:'SNOWFLAKE.ACCOUNT_USAGE.METERING_DAILY_HISTORY'};
const validHandle=value=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value||'');
const numeric=value=>value!==null&&value!==undefined&&String(value).trim()!==''&&Number.isFinite(Number(value))?Number(value):null;
const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')?value:null;
const currency=value=>/^[A-Z]{3}$/.test(value||'')?value:null;

export async function readUsageRows({key,config,statement,signal,testBaseURL,timeoutMs=45000,pollMs=500}){
  if(!Object.values(usageQueries).includes(statement))throw new Error('Chỉ cho phép truy vấn thống kê đã định sẵn.');
  const host=testBaseURL||snowflakeHost(config.snowflakeHost),timeout=AbortSignal.timeout(timeoutMs);
  const combined=signal?AbortSignal.any([signal,timeout]):timeout;let handle='';
  const request=async(path,method,body,requestSignal=combined)=>{
    const response=await fetch(host+path,{method,signal:requestSignal,redirect:'error',headers:{Authorization:'Bearer '+key,'X-Snowflake-Authorization-Token-Type':'PROGRAMMATIC_ACCESS_TOKEN','Content-Type':'application/json',Accept:'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    let data;try{data=await response.json();}catch{throw new Error('Snowflake trả dữ liệu thống kê không hợp lệ (HTTP '+response.status+').');}
    if(!response.ok||(response.status!==202&&data.code&&data.code!=='090001')){const error=new Error(redactSecret(data.message||'Snowflake HTTP '+response.status,key).slice(0,600));error.code=data.code;error.status=response.status;throw error;}
    return {response,data};
  };
  try{
    let result=await request('/api/v2/statements','POST',{statement,timeout:30,parameters:{QUERY_TAG:'atelier-usage-readonly',TIMEZONE:'UTC'},...(config.snowflakeWarehouse?{warehouse:config.snowflakeWarehouse}:{}),...(config.snowflakeRole?{role:config.snowflakeRole}:{})});
    if(validHandle(result.data.statementHandle))handle=result.data.statementHandle;
    while(result.response.status===202){if(!validHandle(result.data.statementHandle))throw new Error('Statement handle thống kê không hợp lệ.');handle=result.data.statementHandle;await delay(pollMs,undefined,{signal:combined});result=await request('/api/v2/statements/'+handle,'GET');}
    const data=result.data;
    if(!Array.isArray(data.data)||!Array.isArray(data.resultSetMetaData?.rowType))throw new Error('Thiếu cấu trúc bảng thống kê Snowflake.');
    // Queries are capped/aggregated. Never silently return a partial partition.
    if(Number(data.resultSetMetaData.numRows)>data.data.length)throw new Error('Snowflake chưa trả đủ dữ liệu thống kê; chưa tính số dư.');
    const columns=data.resultSetMetaData.rowType.map(c=>String(c.name).toUpperCase());
    return data.data.map(row=>Object.fromEntries(columns.map((name,i)=>[name,row[i]])));
  }catch(error){
    if(handle&&combined.aborted)try{await request('/api/v2/statements/'+handle+'/cancel','POST',{},AbortSignal.timeout(3000));}catch{}
    if(timeout.aborted)throw new Error('Hết thời gian đọc thống kê Snowflake; chưa xác nhận số dư.');
    throw error;
  }
}

export function parseUsage(results){
  let balance=null,consumption=null,computeCredits=null;const notes=[];
  const b=results.balance;
  if(b?.length===1){const row=b[0],free=numeric(row.FREE_USAGE_BALANCE),capacity=numeric(row.CAPACITY_BALANCE),asOf=date(row.AS_OF),unit=currency(row.CURRENCY);
    if(asOf&&unit&&(free!==null||capacity!==null)){
      balance={kind:free!==null?'promotional':'capacity',amount:free??capacity,currency:unit,asOf,scope:'organization',source:sources.balance,delayHours:72};
      notes.push('Số dư là ảnh chụp cuối ngày của tổ chức/hợp đồng, không phải số dư thời gian thực riêng tài khoản.');
      if(free!==null&&capacity>0)notes.push('Ngoài số dư khuyến mại, nguồn báo cáo còn có '+capacity+' '+unit+' trả trước; các khoản được giữ riêng.');
      if(numeric(row.ROLLOVER_BALANCE)>0)notes.push('Số dư chuyển tiếp: '+numeric(row.ROLLOVER_BALANCE)+' '+unit+'; chưa gộp vào số dư khuyến mại.');
    }
  }else if(b?.length>1)notes.push('Có nhiều hợp đồng/số dư tổ chức; chưa tự cộng hoặc chọn thay bạn. Xem số dư áp dụng trong Snowsight.');
  if(b&&!balance&&!b.length)notes.push('Snowflake chưa có bản ghi số dư tổ chức trong 14 ngày gần đây.');
  const c=results.consumption;
  if(c?.length===1){const row=c[0],amount=numeric(row.AMOUNT),unit=currency(row.CURRENCY),start=date(row.PERIOD_START),end=date(row.PERIOD_END);if(numeric(row.ROWS_REPORTED)>0&&amount!==null&&unit&&start&&end)consumption={amount,currency:unit,periodStart:start,periodEnd:end,source:sources.consumption,delayHours:72,scope:'account'};}
  if(c?.length>1)notes.push('Chi phí có nhiều loại tiền tệ, chưa tự quy đổi hoặc cộng gộp.');
  const r=results.credits?.[0],used=numeric(r?.USED),start=date(r?.PERIOD_START),end=date(r?.PERIOD_END);
  if(numeric(r?.ROWS_REPORTED)>0&&used!==null&&start&&end)computeCredits={used,periodStart:start,periodEnd:end,source:sources.credits,delayHours:3};
  if(results.credits&&!computeCredits)notes.push('Chưa có bản ghi credit hợp lệ trong tháng này; chưa kết luận mức dùng bằng 0.');
  notes.push('Credit Snowflake là đơn vị sử dụng dịch vụ, khác USD khuyến mại. Token trong Atelier không dùng để suy ra số tiền còn lại.');
  return {balance,consumption,computeCredits,notes,status:balance&&consumption&&computeCredits?'ready':balance||consumption||computeCredits?'partial':'unavailable'};
}

export function localTokens(sessions,config){
  const current=sessions.filter(s=>s.provider===config.provider&&(config.provider!=='snowflake'||s.snowflakeHost===config.snowflakeHost)&&(config.provider!=='alibaba'||s.alibabaWorkspaceId===config.alibabaWorkspaceId));
  return current.reduce((total,s)=>({input:total.input+Math.max(0,numeric(s.usage?.input)||0),output:total.output+Math.max(0,numeric(s.usage?.output)||0),sessions:total.sessions+1}),{input:0,output:0,sessions:0});
}

export class UsageService{
  constructor({ttlMs=600000,now=()=>Date.now(),read=readUsageRows}={}){this.ttlMs=ttlMs;this.now=now;this.read=read;this.cache=new Map();this.flights=new Map();}
  async get({key,config,sessions=[],refresh=false,testBaseURL}){
    const base={provider:config.provider,accountHost:config.provider==='snowflake'?config.snowflakeHost:'',updatedAt:null,status:'unavailable',balance:null,consumption:null,computeCredits:null,notes:[],cached:false};
    const finish=data=>({...structuredClone(data),appTokens:localTokens(sessions,config)});
    if(config.provider!=='snowflake')return finish({...base,notes:[config.provider==='local-coding'?'Atelier Local chạy trên máy; các token ghi lại chỉ để theo dõi hội thoại.':['pollinations','llm7'].includes(config.provider)?'Kết nối miễn phí không cung cấp API số dư. Không quy đổi số token thành tiền hoặc credit.':config.provider==='alibaba'?'Xem hạn mức miễn phí và số dư trong Alibaba Model Studio Singapore.':config.provider==='nvidia'?'Số token ghi lại trong Atelier. Hạn mức truy cập do NVIDIA Build quản lý.':config.provider==='databricks'?'Số token nội bộ không phải số dư Databricks. Xem chi phí trong workspace.':'Khóa Anthropic Messages API không cung cấp endpoint số dư billing cho Atelier. Xem số dư tại Claude Console.']});
    if(!key)return finish({...base,notes:['Lưu PAT cho tài khoản Snowflake hiện tại trước khi đọc số dư.']});
    const id=createHash('sha256').update([config.snowflakeHost,config.snowflakeRole||'',config.snowflakeWarehouse||'',key,testBaseURL||''].join('\0')).digest('hex');
    const hit=this.cache.get(id);if(!refresh&&hit&&this.now()-hit.time<this.ttlMs)return finish({...hit.data,cached:true});
    if(this.flights.has(id))return finish(await this.flights.get(id));
    const flight=(async()=>{
      const entries=Object.entries(usageQueries),settled=await Promise.allSettled(entries.map(([,statement])=>this.read({key,config,statement,testBaseURL})));
      const rows={},failures=[];settled.forEach((result,i)=>{const name=entries[i][0];if(result.status==='fulfilled')rows[name]=result.value;else{const error=result.reason;const code=error?.code?' ('+String(error.code).slice(0,20)+')':'';const reason=error?.status===401?'PAT bị từ chối/hết hạn':/not authorized|does not exist|insufficient|privilege/i.test(error?.message||'')?'PAT/role chưa có quyền đọc nguồn báo cáo này':redactSecret(error?.message||error,key).slice(0,300);failures.push(sources[name]+': '+reason+code+'.');}});
      const data={...base,...parseUsage(rows),updatedAt:new Date(this.now()).toISOString()};data.notes.push(...failures);
      if(!data.balance)data.notes.push('Số dư trial chính xác hiển thị tại Snowsight → Admin → Billing & Cost Management (hoặc ô số dư trial). Atelier không mặc định tài khoản vẫn còn 400 USD.');
      data.notes.push('Thống kê được đọc khi mở Usage, lưu tạm 10 phút. Truy vấn có thể sử dụng warehouse hiện đã cấu hình.');
      if(this.cache.size>=10)this.cache.delete(this.cache.keys().next().value);this.cache.set(id,{time:this.now(),data});return data;
    })();
    this.flights.set(id,flight);try{return finish(await flight);}finally{this.flights.delete(id);}
  }
}
