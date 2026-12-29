import {authoringEnv} from './authoring-runtime.mjs';
import {qualityToolDefs,executeQualityTool} from './artifact-quality.mjs';
import {powerShellOutput} from './powershell-output.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { uid, replaceFileSync } from './store.mjs';
import {documentBuffer,editSpreadsheet} from './documents.mjs';

const ignored = new Set(['node_modules', '.git', '.atelier', 'dist', 'build', '.next', '$RECYCLE.BIN']);
const privateName = /^(\.env(?:\..*)?|credentials(?:\..*)?|id_(?:rsa|ed25519)|.*\.(?:pem|key|pfx|p12))$/i;
const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const str = { type: 'string' };
export const toolDefs = [
  ...qualityToolDefs,
  {name:'edit_spreadsheet',description:'Edit cells in an existing XLSX while preserving sheets, formulas, styles and validation. changes={sheets:[{name:"Chấm công",cells:{E6:"X",C6:"Nguyễn An"},columnWidths:[8,15,25]}]}. Use read_file first to inspect actual sheet names and cells. Unsupported charts/pivot/macro workbooks are rejected to preserve data. Permission follows selected mode.',input_schema:schema({path:str,changes:{type:'object',additionalProperties:true}},['path','changes'])},
  {name:'app_launch',description:'Open a Windows application with arguments. Prefer background=true; GUI apps may still display a window. No keyboard/mouse automation. Permission follows app settings.',input_schema:schema({application:str,args:{type:'array',items:str},background:{type:'boolean'}},['application'])},
  {name:'preview_start',description:'Preview a workspace HTML file (entry), or run a background dev server (command and localhost url). Output and live preview appear in Atelier.',input_schema:schema({entry:str,command:str,url:str})},
  {name:'preview_stop',description:'Stop only the preview/server launched by Atelier for this session.',input_schema:schema({})},
  { name: 'browser_navigate', description: 'Open a URL in Atelier isolated browser. User approval required. User can sign in manually in this browser.', input_schema: schema({ url: str }, ['url']) },
  { name: 'browser_read', description: 'Read visible page text and actionable CSS selectors in the isolated browser. Never reads password values.', input_schema: schema({}) },
  { name: 'browser_click', description: 'Click an element by CSS selector. Always requires approval because a click may submit a form or take an external action.', input_schema: schema({ selector: str }, ['selector']) },
  { name: 'browser_type', description: 'Fill an input by CSS selector. Always requires user approval. Do not request passwords or API keys.', input_schema: schema({ selector: str, text: str }, ['selector','text']) },
  { name: 'browser_screenshot', description: 'Capture the current isolated browser viewport.', input_schema: schema({}) },
  { name: 'list_files', description: 'List files in the selected workspace, relative paths only.', input_schema: schema({ path: str, recursive: { type: 'boolean' } }) },
  { name: 'read_file', description: 'Read a UTF-8 text file, or extract text from DOCX/XLSX/PPTX. Use line ranges for large text files.', input_schema: schema({ path: str, start_line: { type: 'integer' }, end_line: { type: 'integer' } }, ['path']) },
  { name: 'search_files', description: 'Find literal text in workspace text files (not regex).', input_schema: schema({ query: str, path: str }, ['query']) },
  { name: 'write_file', description: 'Create or replace a UTF-8 file. Requires user approval. Existing content is backed up.', input_schema: schema({ path: str, content: str }, ['path', 'content']) },
  { name: 'edit_file', description: 'Replace an exact unique substring in a text file. Requires user approval and creates a backup.', input_schema: schema({ path: str, old_text: str, new_text: str }, ['path', 'old_text', 'new_text']) },
  { name: 'run_command', description: 'Run a PowerShell command in the selected workspace. Requires explicit approval. Max 120 seconds. Read-only sandboxing is NOT provided for shell commands.', input_schema: schema({ command: str, timeout_seconds: { type: 'integer' } }, ['command']) },
  { name: 'update_plan', description: 'Publish a task plan and update progress. States: pending, running, done.', input_schema: schema({ tasks: { type: 'array', maxItems: 30, items: schema({ title: str, status: { type: 'string', enum: ['pending', 'running', 'done'] } }, ['title', 'status']) } }, ['tasks']) },
  { name: 'create_document', description: 'Create a real downloadable DOCX, XLSX, PPTX or PDF using a basic editable template. For bespoke visual slides use PptxGenJS from a workspace script with shared design components, then inspect_artifact and render_artifact. For a timesheet use XLSX data={template:"timesheet",year:2026,month:11,employees:20}; missing year/month use current month. Generic XLSX data={sheets:[{name,rows:array[],columns:[{header,key,width}],cells:{A1:{formula:"SUM(B1:B3)",result:0}},freeze:{rows:1},validations:[{range,type,formulae}]}]}. DOCX/PDF data={title,paragraphs:[string|{text,heading}],tables:[{rows:array[]}]}. PPTX data={title,slides:[{title,body:string|string[]}]}. Use native requested format, not renamed text. Permission follows selected mode.', input_schema: schema({ path: str, format: { type: 'string', enum: ['docx', 'xlsx', 'pptx','pdf'] }, data: { type: 'object', additionalProperties: true } }, ['path', 'format', 'data']) },
];
export function inside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}
export async function scopedPath(root, input = '.', writing = false) {
  if (!root) throw new Error('Hãy chọn thư mục làm việc trước.');
  if (typeof input !== 'string' || input.includes('\0')) throw new Error('Đường dẫn không hợp lệ.');
  const realRoot = await fs.realpath(root);
  const target = path.resolve(realRoot, input);
  if (!inside(realRoot, target)) throw new Error('Đường dẫn nằm ngoài thư mục được chọn.');
  const parts = path.relative(realRoot, target).split(path.sep);
  if (parts.some(p => p === '.git' || p === '.atelier' || privateName.test(p))) throw new Error('File bí mật hoặc dữ liệu nội bộ được bảo vệ.');
  let existing = target;
  while (true) {
    try { const actual = await fs.realpath(existing); if (!inside(realRoot, actual)) throw new Error('Liên kết dẫn ra ngoài thư mục làm việc.'); break; }
    catch (e) { if (e.code !== 'ENOENT' || !writing || existing === realRoot) throw e; existing = path.dirname(existing); }
  }
  return target;
}
export async function walk(root, input = '.', recursive = false, max = 800) {
  const start = await scopedPath(root, input); const entries = [];
  const visit = async (dir, depth) => {
    for (const item of (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))) {
      if (ignored.has(item.name) || privateName.test(item.name) || item.isSymbolicLink()) continue;
      const absolute = path.join(dir, item.name);
      entries.push({ path: path.relative(root, absolute).replaceAll('\\', '/'), name: item.name, directory: item.isDirectory() });
      if (entries.length >= max) return;
      if (recursive && item.isDirectory() && depth < 7) await visit(absolute, depth + 1);
      if (entries.length >= max) return;
    }
  };
  await visit(start, 0); return entries;
}
export async function extractText(file) {
  const stat = await fs.stat(file);
  if (stat.size > 20 * 1024 * 1024) throw new Error('File vượt giới hạn 20 MB.');
  const ext = path.extname(file).toLowerCase();
  if (ext === '.docx') {
    const mammoth = (await import('mammoth')).default;
    return (await mammoth.extractRawText({ path: file })).value;
  }
  if (ext === '.xlsx') {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(file);
    return wb.worksheets.map(sheet => { const lines = [];let formulas=0;sheet.eachRow(row => {row.eachCell(cell=>{if(cell.formula)formulas++;});lines.push(JSON.stringify({row:row.number,cells:row.values.map((value,index)=>{if(!index)return value;const cell=row.getCell(index);return cell.isMerged&&cell.master.address!==cell.address?null:value;})}));});const rules=Object.entries(sheet.dataValidations.model);return `# ${sheet.name}\n`+JSON.stringify({rows:sheet.rowCount,columns:sheet.columnCount,formulas,validationRuleCount:rules.length,validationExamples:rules.slice(0,12).map(([range,rule])=>({range,...rule})),views:sheet.views})+'\n'+lines.join('\n'); }).join('\n\n');
  }
  if (ext === '.pptx') {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(await fs.readFile(file));
    const files = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a,b)=>Number(a.match(/slide(\d+)/)[1])-Number(b.match(/slide(\d+)/)[1]));
    const slides = [];
    for (const n of files) { const xml = await zip.files[n].async('string'); slides.push([...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map(m=>m[1].replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>')).join('\n')); }
    return slides.join('\n\n---\n\n');
  }
  const buffer = await fs.readFile(file);
  if (buffer.subarray(0, 8192).includes(0)) throw new Error('File nhị phân không thể mở bằng trình đọc văn bản.');
  return buffer.toString('utf8');
}
export async function backupWrite(store, session, file, buffer) {
  const id = uid(); const dest = path.join(store.dir, 'revisions', id);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  let existed = false;
  try { await fs.copyFile(file, dest); existed = true; } catch (e) { if (e.code !== 'ENOENT') throw e; }
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = file + '.atelier-' + id + '.tmp';
  await fs.writeFile(temporary, buffer); replaceFileSync(temporary, file);
  const revision = { id, path: path.relative(session.folder, file).replaceAll('\\','/'), folder:session.folder, existed, time: Date.now() };
  session.revisions.push(revision); store.save();
  return { saved: revision.path, revision: id, bytes: Buffer.byteLength(buffer) };
}
export async function runCommand(command, cwd, signal, timeoutSeconds = 60, onChunk = () => {}) {
  if (typeof command !== 'string' || !command.trim() || command.length > 50000) throw new Error('Lệnh không hợp lệ.');
  return await new Promise((resolve, reject) => {
    const encoded = Buffer.from("$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); " + command, 'utf16le').toString('base64');
    const child = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-OutputFormat', 'Text', '-EncodedCommand', encoded], { cwd, windowsHide: true, env: authoringEnv() });
    let output = ''; let stopped = false;
    const kill = () => { stopped = true; if (child.pid) spawn('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); };
    const timer = setTimeout(kill, Math.min(120, Math.max(1, timeoutSeconds)) * 1000);
    const append = data => { const text = data.toString(); output = (output + text).slice(-150000); onChunk(text.slice(-10000)); };
    const stderr=powerShellOutput(text=>append(Buffer.from(text)));child.stdout.on('data', append); child.stderr.on('data', chunk=>stderr.write(chunk));
    signal?.addEventListener('abort', kill, { once: true });
    if (signal?.aborted) kill();
    child.on('error', error => { clearTimeout(timer); signal?.removeEventListener('abort', kill); reject(error); });
    child.on('close', code => { stderr.end(); clearTimeout(timer); signal?.removeEventListener('abort', kill); resolve({ exitCode: code, output, interrupted: stopped }); });
  });
}
export async function executeTool(name, args, ctx) {
  const { store, session, approve, signal, emit } = ctx;
  if (signal?.aborted) throw new Error('Đã dừng tác vụ.');
  if(qualityToolDefs.some(t=>t.name===name))return executeQualityTool(name,args,ctx);
  if (!args || typeof args !== 'object') throw new Error('Tham số công cụ không hợp lệ.');
  if(name==='app_launch'){if(!ctx.launchApp)throw new Error('Khả năng mở ứng dụng chưa sẵn sàng.');await approve({name,input:args,description:'Mở ứng dụng Windows',command:args.application});return ctx.launchApp({...args,background:args.background??store.state.settings.preferBackground},session.folder);}
  if(name==='preview_start'){if(!ctx.preview)throw new Error('Preview chưa sẵn sàng.');await approve({name,input:args,description:'Chạy preview trong nền',command:args.command});return args.command?ctx.preview.start(session,args):ctx.preview.staticPreview(session,args.entry||'index.html');}
  if(name==='preview_stop'){await ctx.preview?.stop(session.id);return{stopped:true};}
  if (name.startsWith('browser_')) {
    if (!ctx.browser) throw new Error('Trình duyệt chưa khả dụng.');
    if (['browser_navigate','browser_click','browser_type'].includes(name)) await approve({ name,input:args,description:name==='browser_navigate'?'Mở trang trong trình duyệt Atelier':'Thao tác trên trang web; có thể gửi dữ liệu hoặc thay đổi nội dung.' });
    return ctx.browser(name,args);
  }
  if (name === 'update_plan') {
    if (!Array.isArray(args.tasks) || args.tasks.length > 30 || args.tasks.some(t => typeof t.title !== 'string' || !['pending','running','done'].includes(t.status))) throw new Error('Kế hoạch không hợp lệ.');
    session.todos = args.tasks; store.save(); emit({ type: 'plan', todos: session.todos }); return { updated: true };
  }
  if (name === 'list_files') return walk(session.folder, args.path || '.', !!args.recursive);
  if (name === 'read_file') {
    const file=await scopedPath(session.folder,args.path);const ext=path.extname(file).toLowerCase();
    if(ctx.readAttachment){const extracted=await ctx.readAttachment(file,ctx.sqlMode);if(extracted)return extracted;}
    if(['.pdf','.png','.jpg','.jpeg','.gif','.webp'].includes(ext)){
      if((await fs.stat(file)).size>20*1024*1024)throw new Error('File vượt 20 MB.');
      const data=(await fs.readFile(file)).toString('base64');
      if(ext==='.pdf')return{__document:data,path:args.path};
      return{__image:data,__mime:ext==='.jpg'||ext==='.jpeg'?'image/jpeg':'image/'+ext.slice(1),url:args.path};
    }
    const text = await extractText(file);
    const lines = text.split('\n'); const from = Math.max(1, args.start_line || 1); const end = Math.max(from, Math.min(lines.length, args.end_line || from + 500));
    return { totalLines: lines.length, text: lines.slice(from-1,end).map((l,i)=>`${from+i}: ${l}`).join('\n').slice(0,80000) };
  }
  if (name === 'search_files') {
    if (typeof args.query !== 'string' || !args.query.length) throw new Error('Cần nội dung tìm kiếm.');
    const files = await walk(session.folder, args.path || '.', true); const matches = [];
    for (const f of files.filter(f=>!f.directory)) {
      if (signal?.aborted) break;
      try { const text = await extractText(await scopedPath(session.folder, f.path)); text.split('\n').forEach((line,i)=> { if (matches.length < 100 && line.toLowerCase().includes(args.query.toLowerCase())) matches.push({ path: f.path, line: i+1, text: line.slice(0,400) }); }); } catch {}
      if (matches.length >= 100) break;
    }
    return { matches, scannedFiles: files.length, truncated: matches.length >= 100 };
  }
  if (name === 'run_command') {
    await scopedPath(session.folder, '.');
    await approve({ name, input: args, description: 'Chạy lệnh PowerShell với quyền người dùng. Lệnh có thể truy cập ngoài thư mục làm việc.', command: args.command, folder: session.folder });
    emit({type:'terminal',text:'\n❯ '+args.command+'\n'});
    const result=await runCommand(args.command, session.folder, signal, args.timeout_seconds, text => emit({ type: 'terminal', text }));
    emit({type:'terminal',text:'\n[exit '+result.exitCode+(result.interrupted?' · đã dừng':'')+']\n'});
    return result;
  }
  if (['write_file', 'edit_file', 'create_document','edit_spreadsheet'].includes(name)) {
    const file = await scopedPath(session.folder, args.path, true);
    if(!['create_document','edit_spreadsheet'].includes(name)&&/\.(?:docx|xlsx|pptx|pdf|png|jpg|jpeg|gif|webp|zip|exe|dll)$/i.test(file))throw new Error('Công cụ văn bản không ghi đè file nhị phân. Dùng create_document hoặc edit_spreadsheet cho tài liệu Office.');
    if (file === path.resolve(session.folder)) throw new Error('Cần đường dẫn file.');
    let old = ''; let originalBuffer=null;try { if((await fs.stat(file)).size>25*1024*1024)throw new Error('File quá lớn để sửa an toàn.');originalBuffer=await fs.readFile(file);old=originalBuffer.toString('utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    let buffer;
    if(name==='edit_spreadsheet'){
      if(path.extname(file).toLowerCase()!=='.xlsx'||!originalBuffer)throw new Error('Cần file XLSX đã tồn tại.');
      buffer=await editSpreadsheet(originalBuffer,args.changes);
    } else if (name === 'create_document') {
      if (path.extname(file).toLowerCase() !== '.' + args.format) throw new Error('Phần mở rộng phải khớp định dạng tài liệu.');
      buffer = args.format==='pdf'?(ctx.createPDF?await ctx.createPDF(args.data):(()=>{throw new Error('PDF renderer chưa sẵn sàng.');})()):await documentBuffer(args.format, args.data);
    } else {
      let text = args.content;
      if (name === 'edit_file') {
        if (typeof args.old_text !== 'string' || !args.old_text || old.split(args.old_text).length !== 2) throw new Error('Đoạn cần sửa phải xuất hiện đúng một lần.');
        text = old.replace(args.old_text, args.new_text);
      }
      if (typeof text !== 'string' || Buffer.byteLength(text) > 5*1024*1024) throw new Error('Nội dung không hợp lệ hoặc vượt 5 MB.');
      buffer = Buffer.from(text);
    }
    await approve({ name, input: args, description: `Ghi ${path.relative(session.folder,file)}`, before: ['create_document','edit_spreadsheet'].includes(name)?(originalBuffer?'File gốc '+originalBuffer.length+' byte':'(File mới)'):old.slice(0,30000), after: ['create_document','edit_spreadsheet'].includes(name) ? JSON.stringify(args.data||args.changes,null,2).slice(0,30000) : buffer.toString('utf8').slice(0,30000), folder: session.folder });
    // Recheck after approval: a symlink may have changed while waiting.
    await scopedPath(session.folder, args.path, true);
    let current=null;try{current=await fs.readFile(file);}catch(e){if(e.code!=='ENOENT')throw e;}
    if((current===null)!==(originalBuffer===null)||(current&&originalBuffer&&!current.equals(originalBuffer)))throw new Error('File đã thay đổi trong lúc chờ duyệt. Đọc lại file trước khi sửa để giữ thay đổi mới.');
    const result=await backupWrite(store, session, file, buffer);emit({type:'file-changed',path:args.path});return result;
  }
  throw new Error('Công cụ không tồn tại: ' + name);
}
