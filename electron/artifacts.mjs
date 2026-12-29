import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {scopedPath,extractText} from './tools.mjs';

export const publicArtifact=({folder,...file})=>file;
export async function registerArtifact(session,input){
  const file=await scopedPath(session.folder,input),stat=await fs.stat(file);
  if(!stat.isFile()||stat.size>25*1024*1024)throw new Error('File đầu ra không tồn tại hoặc lớn hơn 25 MB.');
  const relative=path.relative(session.folder,file).replaceAll('\\','/');
  const artifacts=session.artifacts??=[];
  let record=artifacts.find(a=>a.folder===session.folder&&a.path===relative);
  if(!record){record={id:randomUUID(),folder:session.folder,path:relative,createdAt:Date.now()};artifacts.push(record);}
  Object.assign(record,{name:path.basename(file),size:stat.size,format:path.extname(file).slice(1).toLowerCase()||'file',updatedAt:Date.now()});
  return publicArtifact(record);
}
export async function artifactPath(session,id){
  const record=session.artifacts?.find(a=>a.id===id);if(!record)throw new Error('File chưa được ứng dụng xác nhận.');
  const file=await scopedPath(record.folder,record.path),stat=await fs.stat(file);if(!stat.isFile()||stat.size>25*1024*1024)throw new Error('File không còn khả dụng hoặc quá lớn.');return {file,record};
}
function displayCell(cell){if(cell.isMerged&&cell.master.address!==cell.address)return null;const value=cell.value;if(value===null||value===undefined)return null;if(value instanceof Date)return value.toLocaleDateString('vi-VN');if(typeof value==='object'){if('formula'in value||'sharedFormula'in value)return value.result??'='+ (cell.formula||value.formula||'');if(value.richText)return value.richText.map(x=>x.text).join('');if(value.text)return value.text;if(value.error)return value.error;}return typeof value==='string'||typeof value==='number'||typeof value==='boolean'?value:cell.text;}
export async function inspectArtifact(session,id){
  const {file,record}=await artifactPath(session,id);const metadata=publicArtifact(record);
  if(record.format==='xlsx'){
    const buffer=await fs.readFile(file),JSZip=(await import('jszip')).default;const zip=await JSZip.loadAsync(buffer);let expanded=0;
    for(const item of Object.values(zip.files)){expanded+=item._data?.uncompressedSize||0;if(expanded>80*1024*1024)throw new Error('Bảng tính quá lớn để xem trước. Hãy mở bằng Excel.');}
    const ExcelJS=(await import('exceljs')).default,workbook=new ExcelJS.Workbook();await workbook.xlsx.load(buffer);
    return {kind:'spreadsheet',name:record.name,file:metadata,sheets:workbook.worksheets.map(sheet=>({name:sheet.name,rowCount:sheet.rowCount,columnCount:sheet.columnCount,rows:Array.from({length:Math.min(sheet.rowCount,80)},(_,r)=>Array.from({length:Math.min(sheet.columnCount,45)},(_,c)=>displayCell(sheet.getCell(r+1,c+1))))}))};
  }
  if(['html','htm','svg'].includes(record.format))return{kind:'html',name:record.name,file:metadata,text:(await fs.readFile(file,'utf8')).slice(0,1000000)};
  if(['png','jpg','jpeg','gif','webp'].includes(record.format)&&record.size<=5*1024*1024){const bytes=await fs.readFile(file);const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255,gif=/^GIF8[79]a$/.test(bytes.subarray(0,6).toString()),webp=bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';if((record.format==='png'&&png)||(['jpg','jpeg'].includes(record.format)&&jpeg)||(record.format==='gif'&&gif)||(record.format==='webp'&&webp))return{kind:'image',name:record.name,file:metadata,dataURL:'data:image/'+(record.format==='jpg'?'jpeg':record.format)+';base64,'+bytes.toString('base64')};throw new Error('Nội dung file không đúng định dạng ảnh.');}
  if(['pdf','zip','exe','dll'].includes(record.format))return{kind:'text',name:record.name,file:metadata,text:'File đã được tạo và lưu trên máy. Dùng Mở file hoặc Lưu bản sao để sử dụng trong ứng dụng phù hợp.'};
  return {kind:'text',name:record.name,file:metadata,text:(await extractText(file)).slice(0,500000)};
}
export function artifactForLink(session,href){
  if(typeof href!=='string')return null;
  const direct=href.match(/^atelier-artifact:(?:\/\/)?([a-f0-9-]{36})$/i);if(direct)return session.artifacts?.find(a=>a.id===direct[1])?.id||null;
  let input;try{input=decodeURIComponent(href);}catch{return null;}
  input=input.replace(/^sandbox:\/mnt\/data\//,'').replace(/^\/mnt\/data\//,'').replace(/^\.\//,'').replaceAll('\\','/');
  return session.artifacts?.find(a=>a.path===input)?.id||null;
}
