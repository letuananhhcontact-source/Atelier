import {authoringEnv} from './authoring-runtime.mjs';
import {powerShellOutput} from './powershell-output.mjs';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import {spawn} from 'node:child_process';
import os from 'node:os';
const scopedPath=async(...args)=>(await import('./tools.mjs')).scopedPath(...args);

export const runtimeDefaults={workspaceRoot:path.join(os.homedir(),'Documents','Atelier','Workspace'),autoFolders:true,permissionMode:'acceptEdits',speed:'standard',allowAppLaunch:true,preferBackground:true,startAtLogin:true,runInBackground:true};
export function rootFolder(value){
  if(typeof value!=='string'||!path.isAbsolute(value)||value.length>1000||/[\x00-\x1f]/.test(value))throw new Error('Cần đường dẫn thư mục gốc tuyệt đối.');
  const root=path.resolve(value);if(root===path.parse(root).root||/^(?:[a-z]:\\)?(?:Windows|Program Files(?: \(x86\))?)(?:\\|$)/i.test(root))throw new Error('Chọn thư mục công việc riêng, không chọn thư mục hệ thống hoặc cả ổ đĩa.');
  return root;
}
export function allocateFolder(settings,id,label='work'){
  const root=rootFolder(settings.workspaceRoot);fs.mkdirSync(root,{recursive:true});
  const slug=label.replace(/[^\p{L}\p{N}_-]+/gu,'-').slice(0,55)||'work';
  const folder=path.join(root,new Date().toISOString().slice(0,10)+'-'+slug+'-'+id.slice(0,8));
  if(!path.relative(root,folder)||path.relative(root,folder).startsWith('..'))throw new Error('Thư mục tự tạo không hợp lệ.');
  fs.mkdirSync(folder,{recursive:true});return folder;
}
export function approvalDecision(session,details,settings){
  const mode=session.permissionMode||settings.permissionMode||'default';
  const readOnly=['list_files','read_file','search_files','update_plan','list_apps','environment_info','inspect_artifact'];
  if(mode==='plan')return readOnly.includes(details.name)?'allow':'deny';
  if(mode==='bypassPermissions')return 'allow';
  if(details.name==='app_launch'&&settings.allowAppLaunch)return 'allow';
  if(mode==='acceptEdits'&&['write_file','edit_file','create_document','edit_spreadsheet','design_workspace','render_artifact'].includes(details.name))return 'allow';
  return 'ask';
}
export function responseProfile(effort='high',speed='standard',maxTokens=32768){
  if(!['low','medium','high','xhigh','max'].includes(effort)||!['standard','fast'].includes(speed))throw new Error('Effort hoặc Speed không hợp lệ.');
  const effective=effort;
  const guidance={low:'Answer directly with minimal exploration. Verify only what is needed.',medium:'Use balanced reasoning and practical checks.',high:'Reason carefully and verify important assumptions.',xhigh:'Invest extra reasoning in edge cases and independent verification.',max:'Use thorough reasoning, inspect alternatives and verify the result carefully.'};
  return {effort:effective,maxTokens:Math.min(Math.max(1,maxTokens),128000),instruction:guidance[effective]+(speed==='fast'?' Prefer concise progress updates and avoid repeated planning. Preserve the selected reasoning effort, complete the requested scope and verify results.':''),speed};
}
export function localPreviewURL(value){
  let url;try{url=new URL(value);}catch{throw new Error('Nhập URL preview trên localhost.');}
  if(url.protocol!=='http:'||!['localhost','127.0.0.1'].includes(url.hostname)||url.username||url.password)throw new Error('Preview chỉ nhận http://localhost hoặc http://127.0.0.1.');return url.href;
}
export async function launchWindowsApp({application,args=[],background=true},cwd){
  if(typeof application!=='string'||!application.trim()||application.length>1500||/[\r\n\0]/.test(application)||!Array.isArray(args)||args.some(a=>typeof a!=='string'||a.length>10000))throw new Error('Ứng dụng hoặc tham số không hợp lệ.');
  const quote=s=>"'"+s.replaceAll("'","''")+"'";
  const winArg=s=>'"'+s.replace(/(\\*)"/g,'$1$1\\"').replace(/(\\+)$/,'$1$1')+'"';
  const cmd="$ErrorActionPreference='Stop'; $p=Start-Process -FilePath "+quote(application)+" -WorkingDirectory "+quote(cwd)+(args.length?' -ArgumentList @('+args.map(s=>quote(winArg(s))).join(',')+')':'')+(background?' -WindowStyle Hidden':' -WindowStyle Normal')+' -PassThru; $p.Id';
  const child=spawn('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-OutputFormat','Text','-EncodedCommand',Buffer.from(cmd,'utf16le').toString('base64')],{cwd,windowsHide:true,env:cleanEnv(),stdio:['ignore','pipe','pipe']});
  let output='',error='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>error+=b);
  return new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',code=>code===0?resolve({pid:Number(output.trim()),application,backgroundRequested:background,note:'Ứng dụng GUI có thể tự hiển thị cửa sổ nếu không hỗ trợ chạy nền.'}):reject(new Error(error.slice(0,1000)||'Không mở được ứng dụng.')));});
}
export function cleanEnv(extra={}){return authoringEnv(extra);}

export class WorkspaceRuntime{
  constructor({emit=()=>{}}={}){this.emit=emit;this.items=new Map();this.watchers=new Map();}
  state(id){const item=this.items.get(id);return item?{kind:item.kind,status:item.status,url:item.url||'',command:item.command||'',output:item.output||'',error:item.error||'',entry:item.entry||'',exitCode:item.exitCode,startedAt:item.startedAt,pid:item.child?.pid}:null;}
  watch(session){
    if(!session.folder||this.watchers.get(session.id)?.folder===session.folder)return;
    this.watchers.get(session.id)?.watcher.close();let timer;
    try{const watcher=fs.watch(session.folder,{recursive:true},(_event,name)=>{if(!name||/(?:^|[\\/])(?:node_modules|\.git|\.next|\.env(?:\.|$))/.test(name))return;clearTimeout(timer);timer=setTimeout(()=>this.emit({type:'files-changed',sessionId:session.id,path:String(name).replaceAll('\\','/')}),160);});watcher.on('error',()=>{});watcher.unref();this.watchers.set(session.id,{folder:session.folder,watcher});}catch{}
  }
  async staticPreview(session,entry='index.html'){
    const file=await scopedPath(session.folder,entry);if(!/\.html?$/i.test(file))throw new Error('Chọn file HTML để xem trước.');if(!(await fsp.stat(file)).isFile())throw new Error('File HTML chưa tồn tại.');await this.stop(session.id);this.watch(session);
    const item={kind:'static',status:'running',entry,startedAt:Date.now(),output:'',url:''};
    const server=http.createServer(async(req,res)=>{
      try{if(!/^127\.0\.0\.1:\d+$/.test(req.headers.host||''))throw new Error('Host không hợp lệ.');
        const input=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname).replace(/^\//,'')||entry;
        let target=await scopedPath(session.folder,input);if((await fsp.stat(target)).isDirectory())target=await scopedPath(session.folder,path.join(input,'index.html'));
        const stat=await fsp.stat(target);if(stat.size>25*1024*1024)throw new Error('File quá lớn.');
        const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'}[path.extname(target)]||'application/octet-stream';
        if(/\.html?$/i.test(target)){let html=await fsp.readFile(target,'utf8');const bridge=`<script>(()=>{const report=e=>parent.postMessage({type:'atelier-preview-error',text:String(e).slice(0,1500)},'*');addEventListener('error',e=>report(e.message||('Không tải được '+(e.target?.src||e.target?.href||'tài nguyên'))),true);addEventListener('unhandledrejection',e=>report(e.reason?.message||e.reason));})();</script>`;html=html.includes('<head>')?html.replace('<head>','<head>'+bridge):bridge+html;res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(html);return;}
        res.writeHead(200,{'content-type':mime,'cache-control':'no-store','x-content-type-options':'nosniff'});fs.createReadStream(target).pipe(res);
      }catch{item.output=(item.output+'\nHTTP 404 '+String(req.url).slice(0,300)).slice(-100000);this.emit({type:'preview',sessionId:session.id});res.writeHead(404,{'content-type':'text/plain'});res.end('File unavailable.');}
    });
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    item.server=server;item.url='http://127.0.0.1:'+server.address().port+'/'+entry.split('/').map(encodeURIComponent).join('/');this.items.set(session.id,item);this.emit({type:'preview',sessionId:session.id});return this.state(session.id);
  }
  async start(session,{command,url}){
    if(typeof command!=='string'||!command.trim()||command.length>10000)throw new Error('Nhập lệnh chạy dự án.');url=localPreviewURL(url);await scopedPath(session.folder,'.');await this.stop(session.id);this.watch(session);
    // Only child trees created here are eligible for Stop; no broad process-name killing.
    const child=spawn('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-OutputFormat','Text','-EncodedCommand',Buffer.from("$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new(); "+command,'utf16le').toString('base64')],{cwd:session.folder,windowsHide:true,env:cleanEnv(),stdio:['ignore','pipe','pipe']});
    const item={kind:'process',status:'starting',child,command,url,startedAt:Date.now(),output:''};this.items.set(session.id,item);
    const append=b=>{item.output=(item.output+b.toString()).slice(-100000);this.emit({type:'preview',sessionId:session.id});};const stderr=powerShellOutput(text=>append(Buffer.from(text)));child.stdout.on('data',append);child.stderr.on('data',chunk=>stderr.write(chunk));
    child.on('error',e=>{item.status='error';item.error=e.message;this.emit({type:'preview',sessionId:session.id});});child.on('close',code=>{stderr.end();item.status=code===0?'stopped':'error';item.exitCode=code;this.emit({type:'preview',sessionId:session.id});});
    let attempts=0,checking=false;
    item.timer=setInterval(async()=>{
      if(checking)return;
      if(child.exitCode!==null||this.items.get(session.id)!==item){clearInterval(item.timer);return;}
      if(++attempts>120){clearInterval(item.timer);item.status='error';item.error='Server chưa trả HTTP thành công sau 60 giây. Kiểm tra lệnh và URL trong log.';this.emit({type:'preview',sessionId:session.id});return;}
      checking=true;
      try{const response=await fetch(url,{signal:AbortSignal.timeout(1000),redirect:'manual'});await response.body?.cancel();if(response.status>=200&&response.status<400&&child.exitCode===null&&this.items.get(session.id)===item){clearInterval(item.timer);item.status='running';this.emit({type:'preview',sessionId:session.id});}}catch{}finally{checking=false;}
    },500);item.timer.unref();this.emit({type:'preview',sessionId:session.id});return this.state(session.id);
  }
  async stop(id){const item=this.items.get(id);if(!item)return;clearInterval(item.timer);if(item.server)await new Promise(resolve=>{item.server.close(resolve);item.server.closeAllConnections();});if(item.child&&item.child.exitCode===null){const pid=item.child.pid;await new Promise(resolve=>{const kill=spawn('taskkill.exe',['/pid',String(pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});kill.on('error',resolve);kill.on('close',resolve);});}this.items.delete(id);this.emit({type:'preview',sessionId:id});}
  unwatch(id){this.watchers.get(id)?.watcher.close();this.watchers.delete(id);}
  async close(){for(const {watcher}of this.watchers.values())watcher.close();this.watchers.clear();await Promise.all([...this.items.keys()].map(id=>this.stop(id)));}
}
