import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const transient=status=>status===408||status===429||status>=500;
// A wait deadline is not proof that a remote query failed. Keep its identity so
// the next run retrieves this query rather than submitting another inference.
export async function executeStatement({host,key,body,signal,resume,onCheckpoint=()=>{},onProgress=()=>{},timeoutMs=1800000,requestTimeoutMs=30000,pollMs=1000,retryDelayMs=1000}){
 for(const value of [timeoutMs,requestTimeoutMs,pollMs])if(!Number.isSafeInteger(value)||value<1||value>604800000)throw new Error('Thời hạn Snowflake không hợp lệ.');
 if(resume&&(!uuid(resume.requestId)||resume.handle&&!uuid(resume.handle)))throw new Error('Điểm tiếp tục Snowflake không hợp lệ.');
 const checkpoint=resume?{...resume,body:resume.body||body}:{requestId:randomUUID(),handle:'',startedAt:Date.now(),submissionAttempts:0,body};
 const deadline=AbortSignal.timeout(timeoutMs),waiting=signal?AbortSignal.any([signal,deadline]):deadline;
 const headers={Authorization:'Bearer '+key,'X-Snowflake-Authorization-Token-Type':'PROGRAMMATIC_ACCESS_TOKEN','Content-Type':'application/json',Accept:'application/json'};
 const save=()=>onCheckpoint({...checkpoint});
 const safe=text=>String(text||'Lỗi Snowflake').replaceAll(key,'[đã ẩn khóa]').slice(0,1200);
 let terminal=false,polls=0;
 const progress=(phase,label,extra={})=>onProgress({phase,label,statementHandle:checkpoint.handle,requestId:checkpoint.requestId,elapsedMs:Date.now()-checkpoint.startedAt,...extra});
 const request=async(method,route,payload)=>{
  for(let attempt=0;attempt<5;attempt++){
   waiting.throwIfAborted();
   let url=route;
   if(method==='POST'){
    url='/api/v2/statements?async=true&requestId='+checkpoint.requestId+(checkpoint.submissionAttempts?'&retry=true':'');
    checkpoint.submissionAttempts++;checkpoint.state='submitting';save();
   }
   try{
    const response=await fetch(host+url,{method,headers,redirect:'error',signal:AbortSignal.any([waiting,AbortSignal.timeout(requestTimeoutMs)]),...(payload?{body:JSON.stringify(payload)}:{})});
    const data=await response.json();
    if(data.statementHandle){if(!uuid(data.statementHandle))throw Object.assign(new Error('Snowflake trả về statement handle không hợp lệ.'),{noRetry:true});if(checkpoint.handle&&checkpoint.handle!==data.statementHandle)throw Object.assign(new Error('Snowflake trả về mã truy vấn khác; chưa thực thi công cụ.'),{noRetry:true});const changed=checkpoint.handle!==data.statementHandle||checkpoint.state!=='waiting';checkpoint.handle=data.statementHandle;checkpoint.state='waiting';if(changed)save();}
    if(response.status===202||response.status===429&&checkpoint.handle){return {pending:true,data,status:response.status};}
    if(!response.ok||data.code&&data.code!=='090001'){
     const error=Object.assign(new Error(safe(data.message||'Snowflake HTTP '+response.status)),{status:response.status,code:data.code,noRetry:!transient(response.status),definitive:response.status===422||method==='POST'&&checkpoint.submissionAttempts===1&&!transient(response.status)});
     throw error;
    }
    return {pending:false,data,status:response.status};
   }catch(error){
    if(waiting.aborted||error.noRetry||attempt===4)throw error;
    progress('retrying','Kết nối gián đoạn; đang lấy lại cùng truy vấn',{networkAttempt:attempt+1});
    await delay(Math.min(retryDelayMs*2**attempt,10000),undefined,{signal:waiting});
   }
  }
 };
 const cancelAndConfirm=async()=>{
  checkpoint.cancelRequested=true;checkpoint.state='cancelling';save();
  if(!checkpoint.handle)return false;
  progress('cancelling','Đang xác nhận Snowflake đã dừng truy vấn');
  const cancelSignal=AbortSignal.timeout(10000);
  try{
   await fetch(host+'/api/v2/statements/'+checkpoint.handle+'/cancel',{method:'POST',headers,redirect:'error',body:'{}',signal:cancelSignal});
   for(let i=0;i<5;i++){
    const response=await fetch(host+'/api/v2/statements/'+checkpoint.handle,{headers,redirect:'error',signal:cancelSignal});
    if(response.status===200||response.status===422){terminal=true;onCheckpoint(null);return true;}
    await delay(Math.min(pollMs,1000),undefined,{signal:cancelSignal});
   }
  }catch{}return false;
 };
 try{
  save();progress(resume?'resuming':'sending',resume?'Đang lấy lại kết quả từ truy vấn đã lưu':'Đang gửi yêu cầu tới Snowflake');
  let result=checkpoint.handle?await request('GET','/api/v2/statements/'+checkpoint.handle):await request('POST','',checkpoint.body);
  if(checkpoint.cancelRequested){await cancelAndConfirm();throw Object.assign(new Error('Truy vấn cũ đã được yêu cầu dừng; không thực thi công cụ.'),{code:'SQL_CANCELLED'});}
  while(result.pending){
   if(!checkpoint.handle)throw Object.assign(new Error('Snowflake chưa trả mã truy vấn để theo dõi.'),{noRetry:true});
   const elapsed=Date.now()-checkpoint.startedAt;
   progress('waiting',elapsed>=180000?'Snowflake vẫn đang xử lý; đã lưu điểm tiếp tục':elapsed>=60000?'Snowflake đang xử lý lâu; vẫn theo dõi cùng truy vấn':'Đang chờ kết quả từ Snowflake',{polls:++polls});
   await delay(pollMs,undefined,{signal:waiting});
   result=await request('GET','/api/v2/statements/'+checkpoint.handle);
  }
  terminal=true;onCheckpoint(null);
  return {data:result.data,statementHandle:checkpoint.handle,requestId:checkpoint.requestId,startedAt:checkpoint.startedAt};
 }catch(error){
  if(signal?.aborted){await cancelAndConfirm();throw Object.assign(new Error(terminal?'Đã dừng truy vấn Snowflake.':'Đã yêu cầu dừng; chưa xác nhận trạng thái cuối của Snowflake. Điểm tiếp tục được giữ để kiểm tra lại.'),{code:'SQL_CANCELLED',sqlPending:!terminal});}
  if(error.definitive){terminal=true;onCheckpoint(null);throw error;}
  if(terminal)throw error;
  save();
  throw Object.assign(new Error(deadline.aborted?'Snowflake xử lý lâu; đã lưu truy vấn và các bước hoàn thành. Bấm Tiếp tục để lấy kết quả của cùng truy vấn, không chạy lại từ đầu.':'Chưa lấy được kết quả Snowflake; đã lưu truy vấn. Bấm Tiếp tục để kiểm tra lại cùng truy vấn. '+safe(error.message)),{code:'SQL_PENDING',sqlPending:true,cause:error});
 }
}
