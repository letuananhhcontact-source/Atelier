import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import JSZip from 'jszip';
import {runtimePaths} from './distribution-runtime.cjs';

export const attachmentLimits={fileBytes:200*1024*1024,batchBytes:500*1024*1024,count:30,entries:1000,expandedBytes:100*1024*1024,text:240000};
const images=new Set(['.png','.jpg','.jpeg','.webp','.gif','.bmp','.tif','.tiff','.ico','.avif','.heic','.heif']);
const audio=new Set(['.wav','.mp3','.m4a','.ogg','.oga','.flac','.aac','.opus','.wma','.aiff','.amr']);
const video=new Set(['.mp4','.webm','.mov','.mkv','.avi','.m4v','.wmv','.mpeg','.mpg','.3gp']);
const office=new Set(['.docx','.xlsx','.pptx']);
const sensitive=name=>/^\.env(?:\.|$)|^(?:id_rsa|id_ed25519|credentials|\.git|node_modules)$/i.test(name)||/\.(?:enc|pem|pfx|p12|key)$/i.test(name);
const within=(base,target)=>target===base||target.startsWith(base+path.sep);
const safeName=name=>{name=path.basename(String(name||'attachment')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,180);return !name||/^\.+$/.test(name)?'attachment':name;};
const idValid=id=>/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
export function attachmentKind(name){const ext=path.extname(name).toLowerCase();return images.has(ext)?'image':ext==='.pdf'?'pdf':audio.has(ext)?'audio':video.has(ext)?'video':ext==='.zip'?'archive':'file';}
function bounded(text){return text.length>attachmentLimits.text?text.slice(0,attachmentLimits.text)+'\n[Content truncated at local attachment limit; original file is preserved.]':text;}

export class AttachmentRegistry {
  constructor({dir,extractText,mediaPython=process.env.ATELIER_MEDIA_PYTHON||runtimePaths().mediaPython||'D:\\App\\Atelier\\MediaTools\\venv\\Scripts\\python.exe',modelPath=process.env.ATELIER_WHISPER_MODEL||runtimePaths().whisperModel||'D:\\App\\Atelier\\MediaTools\\models\\whisper-base',onProgress=()=>{}}){
    Object.assign(this,{dir:path.join(dir,'attachments'),extractText,mediaPython,modelPath,onProgress});this.records=new Map();
  }
  async media(file,kind){
    const helpers=path.join(this.dir,'helpers');await fs.mkdir(helpers,{recursive:true});
    for(const name of ['attachment-media.py','attachment-ocr.ps1'])await fs.copyFile(new URL(name,import.meta.url),path.join(helpers,name));
    const request={file,kind,ocrHelper:path.join(helpers,'attachment-ocr.ps1'),modelPath:this.modelPath};
    return new Promise((resolve,reject)=>{
      const child=spawn(this.mediaPython,[path.join(helpers,'attachment-media.py')],{windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,PYTHONIOENCODING:'utf-8',OMP_NUM_THREADS:'2',HF_HUB_OFFLINE:'1'}});
      let stdout='',size=0;const timer=setTimeout(()=>child.kill(),360000);
      child.stdout.on('data',b=>{size+=b.length;if(size>24*1024*1024){child.kill();return;}stdout+=b;});child.stderr.resume();child.stdin.on('error',()=>{});
      child.once('error',()=>{clearTimeout(timer);reject(new Error('Bộ xử lý media cục bộ chưa được cài hoặc không khởi động được.'));});
      child.once('close',code=>{clearTimeout(timer);if(code!==0)return reject(new Error('Xử lý media vượt thời hạn hoặc không thành công. File gốc vẫn được giữ.'));try{resolve(JSON.parse(stdout));}catch{reject(new Error('Bộ xử lý media trả dữ liệu không hợp lệ.'));}});child.stdin.end(JSON.stringify(request));
    });
  }
  async describe(file,kind){
    if(['image','pdf','audio','video'].includes(kind))return this.media(file,kind);
    if(office.has(path.extname(file).toLowerCase()))return {text:await this.extractText(file),notes:[],images:[]};
    const stat=await fs.stat(file);const handle=await fs.open(file,'r');let head;
    try{head=Buffer.alloc(Math.min(stat.size,8192));await handle.read(head,0,head.length,0);}finally{await handle.close();}
    if(head.subarray(0,2).equals(Buffer.from([255,254])))return {text:bounded((await fs.readFile(file)).subarray(2).toString('utf16le')),notes:[],images:[]};
    if(head.includes(0))return {text:'',notes:['Đã lưu file nhị phân; chưa có bộ giải mã nội dung cho định dạng này. Không được khẳng định đã đọc nội dung.'],images:[]};
    const buffer=Buffer.alloc(Math.min(stat.size,1024*1024));const reader=await fs.open(file,'r');try{await reader.read(buffer,0,buffer.length,0);}finally{await reader.close();}
    const text=buffer.toString('utf8');if((text.match(/\uFFFD/g)||[]).length>Math.max(3,text.length/100))return {text:'',notes:['Không nhận diện được mã hóa văn bản. File gốc đã được lưu.'],images:[]};
    return {text:bounded(text),notes:stat.size>buffer.length?['Chỉ đọc phần đầu file; file gốc được giữ nguyên.']:[],images:[]};
  }
  async copyTree(source,destination){
    const files=[],skipped=[];let bytes=0;
    const visit=async(src,dst,relative='')=>{
      for(const entry of await fs.readdir(src,{withFileTypes:true})){
        const rel=relative?relative+'/'+entry.name:entry.name;if(sensitive(entry.name)){skipped.push(rel);continue;}
        const original=path.join(src,entry.name),target=path.join(dst,entry.name);const stat=await fs.lstat(original);
        if(stat.isSymbolicLink()){skipped.push(rel+' (link)');continue;}
        if(stat.isDirectory()){await fs.mkdir(target,{recursive:true});await visit(original,target,rel);continue;}
        if(!stat.isFile())continue;
        if(files.length>=attachmentLimits.entries||bytes+stat.size>attachmentLimits.expandedBytes)throw new Error('Thư mục vượt giới hạn 1.000 file hoặc 100 MB. Hãy chọn thư mục nhỏ hơn.');
        bytes+=stat.size;await fs.copyFile(original,target);files.push({name:rel,size:stat.size,file:target});
      }
    };await fs.mkdir(destination,{recursive:true});await visit(source,destination);return {files,skipped,bytes};
  }
  async unzip(file,destination){
    const zip=await JSZip.loadAsync(await fs.readFile(file));const files=[],skipped=[];let bytes=0;
    for(const entry of Object.values(zip.files)){
      const raw=entry.unsafeOriginalName||entry.name;const segments=raw.replaceAll('\\','/').split('/');
      if(path.isAbsolute(raw)||/^[a-z]:/i.test(raw)||segments.some(s=>s==='..')||raw.includes('\0')||((entry.unixPermissions||0)&0o170000)===0o120000)throw new Error('ZIP chứa đường dẫn hoặc liên kết không an toàn; không giải nén.');
      if(segments.some(s=>sensitive(s))){skipped.push(raw);continue;}if(entry.dir)continue;
      const target=path.resolve(destination,...segments);if(!within(path.resolve(destination),target))throw new Error('Đường dẫn ZIP vượt thư mục đích.');
      const expanded=Number(entry._data?.uncompressedSize)||0;
      if(files.length>=attachmentLimits.entries||expanded>attachmentLimits.expandedBytes||bytes+expanded>attachmentLimits.expandedBytes)throw new Error('ZIP vượt giới hạn giải nén 1.000 file hoặc 100 MB.');
      await fs.mkdir(path.dirname(target),{recursive:true});const data=await entry.async('nodebuffer');bytes+=data.length;if(bytes>attachmentLimits.expandedBytes)throw new Error('ZIP vượt dung lượng giải nén cho phép.');await fs.writeFile(target,data);files.push({name:segments.join('/'),size:data.length,file:target});
    }return {files,skipped,bytes};
  }
  async treeText(tree){
    let text='File manifest:\n'+tree.files.map(f=>`${f.name} (${f.size} bytes)`).join('\n');let read=0;
    for(const f of tree.files){if(read>=60||text.length>210000)break;const kind=attachmentKind(f.name);if(kind!=='file')continue;try{const data=await this.describe(f.file,'file');if(data.text){text+=`\n\n--- ${f.name} ---\n`+data.text.slice(0,30000);read++;}}catch{}}
    text+='\n\nExtracted text from '+read+' files; other file contents have NOT been analyzed.';
    if(tree.skipped.length)text+='\nExcluded secret/configuration files or links: '+tree.skipped.slice(0,25).join(', ');return bounded(text);
  }
  async ingest({paths=[],buffers=[]}={}){
    if(!Array.isArray(paths)||!Array.isArray(buffers)||paths.length+buffers.length>attachmentLimits.count)throw new Error('Tối đa 30 mục đính kèm mỗi lượt.');
    const attachments=[],errors=[];let total=0;
    for(const input of [...paths.map(file=>({file})),...buffers]){
      let id,record;
      try{
        id=randomUUID();const base=path.join(this.dir,id);await fs.mkdir(base,{recursive:true});
        let stat,name,originalKind;
        if(input.file){stat=await fs.lstat(input.file);if(stat.isSymbolicLink())throw new Error('Không nhập symlink hoặc junction.');name=safeName(path.basename(input.file));originalKind=stat.isDirectory()?'folder':attachmentKind(name);if(!stat.isDirectory()&&!stat.isFile())throw new Error('Đường dẫn không phải file hoặc thư mục.');}
        else{if(typeof input.data!=='string'||input.data.length>Math.ceil(attachmentLimits.fileBytes*4/3)+8||!/^[A-Za-z0-9+/]*={0,2}$/.test(input.data))throw new Error('Dữ liệu clipboard/ghi âm không hợp lệ hoặc quá lớn.');name=safeName(input.name);stat={size:Buffer.byteLength(input.data,'base64')};originalKind=input.mime?.startsWith('audio/')?'audio':input.mime?.startsWith('image/')?'image':input.mime?.startsWith('video/')?'video':input.mime==='application/pdf'?'pdf':attachmentKind(name);}
        if(stat.size>attachmentLimits.fileBytes)throw new Error('File vượt 200 MB.');total+=stat.size;if(total>attachmentLimits.batchBytes)throw new Error('Tổng file vượt 500 MB.');
        this.onProgress({id,name,stage:'Đang xử lý '+name});
        record={id,name,size:stat.size,originalKind,kind:'text',text:'',notes:[],images:[],status:'ready',createdAt:Date.now()};
        const original=path.join(base,name);record.original=original;
        if(originalKind==='folder'){const tree=await this.copyTree(input.file,original);total+=tree.bytes-stat.size;if(total>attachmentLimits.batchBytes)throw new Error('Tổng file vượt 500 MB.');record.size=tree.bytes;record.text=await this.treeText(tree);record.status='partial';record.notes.push('Thư mục đã được sao chép; nội dung trích xuất có giới hạn, xem danh sách file.');}
        else{
          if(input.file)await fs.copyFile(input.file,original);else await fs.writeFile(original,Buffer.from(input.data,'base64'));
          if(originalKind==='archive'){const expanded=path.join(base,'expanded');try{const tree=await this.unzip(original,expanded);record.expanded=expanded;record.text=await this.treeText(tree);record.notes.push('ZIP đã được giải nén cục bộ.');}catch(e){record.status='stored';record.notes.push(e.message);}}
          else{try{const data=await this.describe(original,originalKind);record.text=bounded(data.text||'');record.notes.push(...(data.notes||[]));record.images=data.images||[];record.duration=data.duration;if(originalKind==='image'&&record.images[0]){record.kind='image';Object.assign(record,record.images[0]);record.images=[];}else if(originalKind==='pdf'&&stat.size<=20*1024*1024){record.kind='pdf';record.mime='application/pdf';record.data=(await fs.readFile(original)).toString('base64');}if(data.failed||!record.text.trim())record.status='stored';else if(record.notes.length)record.status='partial';}catch(e){record.status='stored';record.notes.push(e.message);}}
        }
        if(record.kind==='image'||record.originalKind==='pdf')record.sqlText=`Local ${originalKind==='image'?'OCR':'PDF'} extraction:\n${record.text||'[No readable text found.]'}\n${record.notes.join('\n')}\nThis is extracted text, NOT full visual understanding. Original file is preserved.`;
        if(record.status==='stored'&&!record.notes.length)record.notes.push('Đã lưu file; chưa trích xuất được nội dung.');
        this.records.set(id,record);await fs.writeFile(path.join(base,'record.json'),JSON.stringify(record));attachments.push(this.public(record));
      }catch(e){errors.push({name:input.name||path.basename(input.file||'file'),message:e.message});}
    }return {attachments,errors};
  }
  public(r){const {original,expanded,text,sqlText,images,...metadata}=r;return {...metadata,preview:r.kind==='image'&&r.data?'data:'+r.mime+';base64,'+r.data:undefined};}
  async get(id){
    if(!idValid(id))throw new Error('ID đính kèm không hợp lệ.');if(this.records.has(id))return this.records.get(id);
    const r=JSON.parse(await fs.readFile(path.join(this.dir,id,'record.json'),'utf8'));const base=path.resolve(this.dir,id);
    if(r.id!==id||!within(base,path.resolve(r.original))||r.expanded&&!within(base,path.resolve(r.expanded)))throw new Error('Kho đính kèm không hợp lệ.');this.records.set(id,r);return r;
  }
  async prepare(items,session,{ensureFolder,scopedPath}){
    if(items.length>attachmentLimits.count)throw new Error('Tối đa 30 file đính kèm.');const output=[];
    for(const item of items){
      const r=await this.get(item.id);const actual=await fs.realpath(r.original);if(!within(path.resolve(this.dir,r.id),actual))throw new Error('File đính kèm không còn nằm trong kho.');await ensureFolder(session);const relative=path.join('uploads',r.id,r.name).replaceAll('\\','/');const copy=await scopedPath(session.folder,relative,true);await fs.mkdir(path.dirname(copy),{recursive:true});
      if(r.originalKind==='folder')await this.copyTree(r.original,copy);else await fs.copyFile(r.original,copy);
      if(r.expanded){const target=await scopedPath(session.folder,path.join('uploads',r.id,'expanded'),true);await this.copyTree(r.expanded,target);}
      let text=`Original attachment saved at ${relative}.\n`+r.text+'\n'+r.notes.join('\n');if(r.status==='stored')text+='\nThe content has not been fully analyzed. Do not claim to have read or heard it.';
      output.push({...this.public(r),text:bounded(text),sqlText:r.sqlText?`Original attachment: ${relative}\n`+r.sqlText:undefined,workspacePath:relative,images:r.images});
    }return output;
  }
  async open(id,open){const r=await this.get(id);const actual=await fs.realpath(r.original);if(!within(path.resolve(this.dir,r.id),actual))throw new Error('File đính kèm không còn nằm trong kho.');return open(actual);}
}
