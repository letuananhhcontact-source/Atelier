import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { connectionDefaults, snowflakeModels } from './snowflake.mjs';
import {runtimeDefaults,allocateFolder} from './workspace-runtime.mjs';

export const uid = () => randomUUID();
export function replaceFileSync(source, destination, rename = fs.renameSync) {
  try { rename(source, destination); }
  catch (error) {
    if (error.code !== 'EXDEV') throw error;
    // Some redirected Windows directories reject rename even within one parent.
    // Keep the complete staging file until its copied replacement is flushed and verified.
    const staged = fs.readFileSync(source);
    fs.copyFileSync(source, destination);
    const fd = fs.openSync(destination, 'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (!fs.readFileSync(destination).equals(staged)) throw new Error('Không thể xác nhận dữ liệu đã lưu. Bản tạm được giữ lại.');
    fs.unlinkSync(source);
  }
}
export const defaults = {
  ...connectionDefaults,
  ...runtimeDefaults,
  model: 'claude-opus-5-5', effort: 'high', maxTokens: 128000,
  maxSteps: 40, theme: 'light', system: '', webSearch: false,
  mcpServers: {}, userName: 'Bạn',
};
export const modelList = [
  { id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5' },
  { id: 'claude-fable-5-1', display_name: 'Claude Fable 5.1' },
  { id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', display_name: 'Claude Haiku 5.5' },
];
export class Store {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'workspace.json');
    this.state = { version: 1, settings: { ...defaults }, sessions: [], projects: [], schedules: [], models: modelList };
    let recovered = false;
    for (const file of [this.file, this.file + '.bak', this.file + '.tmp']) {
      if (!fs.existsSync(file)) continue;
      try {
        const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (saved.version !== 1 || !Array.isArray(saved.sessions)) throw new Error('Invalid workspace');
        this.state = { ...this.state, ...saved, settings: { ...defaults, ...saved.settings } };
        recovered = file !== this.file;
        break;
      } catch {
        fs.copyFileSync(file, file + '.recovered-' + Date.now());
        recovered = true;
      }
    }
    if(this.state.settings.capabilityEnvironmentVersion!==1){this.state.settings.maxTokens=128000;this.state.settings.capabilityEnvironmentVersion=1;}
    if(this.state.settings.provider==='snowflake') {
      if(this.state.settings.snowflakeAutoRoutingVersion!==1) {
        this.state.settings.snowflakeTransport='auto';this.state.settings.snowflakeAutoRoutingVersion=1;
      }
      const known=new Set(snowflakeModels.map(m=>m.id));
      this.state.models=[...snowflakeModels,...this.state.models.filter(m=>!known.has(m.id))];
    }
    this.recovered = recovered;
    for (const s of this.state.sessions) if (s.status === 'running' || s.status === 'approval') {
      for(const m of s.messages||[]){if(m.progress?.status==='running'){m.progress.status='stopped';m.progress.label='Phiên trước bị gián đoạn';m.progress.finishedAt=Date.now();}for(const t of m.tools||[])if(t.status==='running'){t.status='stopped';t.finishedAt=Date.now();}}
      s.status = 'interrupted'; s.error = 'Phiên trước bị gián đoạn. Bạn có thể tiếp tục hoặc thử lại.';
      const last=s.apiMessages?.at(-1);
      if(last?.role==='assistant'&&Array.isArray(last.content)){
        const unfinished=last.content.filter(b=>b.type==='tool_use');
        if(unfinished.length)s.apiMessages.push({role:'user',content:unfinished.map(b=>({type:'tool_result',tool_use_id:b.id,is_error:true,content:'Application closed before the tool result was saved. Inspect actual files before continuing; the operation may or may not have completed.'}))});
      }
    }
    for (const s of this.state.schedules) if (s.running) { s.running = false; s.lastError = 'Ứng dụng đóng trong lúc chạy.'; }
    this.save();
  }
  save() {
    const temp = this.file + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
    // Flush before replacing so a sudden shutdown retains the previous complete workspace.
    const fd = fs.openSync(temp, 'r+'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak');
    replaceFileSync(temp, this.file);
  }
  session(id) {
    const s = this.state.sessions.find(s => s.id === id);
    if (!s) throw new Error('Không tìm thấy phiên làm việc.');
    return s;
  }
  createSession(mode = 'chat', projectId = '') {
    const project = this.state.projects.find(p => p.id === projectId);
    const s = { id: uid(), title: 'Cuộc trò chuyện mới', mode, projectId, folder: project?.folder || '',
      snowflakeProfileId:this.state.settings.provider==='snowflake'?this.state.settings.snowflakeProfileId:undefined,
      alibabaWorkspaceId:this.state.settings.provider==='alibaba'?this.state.settings.alibabaWorkspaceId:undefined,
      databricksHost:this.state.settings.provider==='databricks'?this.state.settings.databricksHost:undefined,
      provider: this.state.settings.provider, snowflakeHost: this.state.settings.provider === 'snowflake' ? this.state.settings.snowflakeHost : '',
      createdAt: Date.now(), updatedAt: Date.now(), messages: [], apiMessages: [],
      model: this.state.settings.model, effort: this.state.settings.effort, speed:this.state.settings.speed,permissionMode:this.state.settings.permissionMode,
      status: 'idle', pinned: false, archived: false, usage: { input: 0, output: 0 }, todos: [], revisions: [] };
    if(mode!=='chat'&&!s.folder&&this.state.settings.autoFolders)s.folder=allocateFolder(this.state.settings,s.id,mode);
    this.state.sessions.unshift(s); this.save(); return s;
  }
  publicState(hasKey) {
    return { ...this.state, hasKey, recovered: this.recovered, dataDirectory: this.dir,
      sessions: this.state.sessions.map(({ apiMessages, sqlPending, ...s }) => ({...s,...(sqlPending?{sqlPending:{requestId:sqlPending.requestId,handle:sqlPending.handle,state:sqlPending.state,startedAt:sqlPending.startedAt}}:{})})) };
  }
}
