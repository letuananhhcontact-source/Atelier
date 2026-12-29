import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {connectionConfig,validateCredential} from './snowflake.mjs';
import {replaceFileSync} from './store.mjs';

// Metadata stays in workspace.json; secrets are encrypted individually by Windows.
export class SnowflakeProfiles {
  constructor({store,encrypt,decrypt}) { Object.assign(this,{store,encrypt,decrypt}); store.state.snowflakeProfiles ||= []; }
  list() { return this.store.state.snowflakeProfiles.map(p=>({...p,hasKey:!!this.key(p.id)})); }
  find(id) { const p=this.store.state.snowflakeProfiles.find(p=>p.id===id);if(!p)throw new Error('Không tìm thấy hồ sơ Snowflake.');return p; }
  file(id) { if(!/^[a-z0-9-]{1,80}$/i.test(id))throw new Error('ID hồ sơ không hợp lệ.');return path.join(this.store.dir,'snowflake-accounts',id+'.enc'); }
  key(id) {
    const p=this.find(id),file=this.file(id);
    for(const candidate of [file,file+'.bak']) { if(!fs.existsSync(candidate))continue;try{const v=JSON.parse(this.decrypt(fs.readFileSync(candidate)));if(v.host===p.snowflakeHost&&v.profileId===id)return v.token;}catch{} }
    return '';
  }
  put({id,name,connection,key}) {
    const config=connectionConfig({...connection,provider:'snowflake'});
    let previous=id?this.find(id):null;
    if(previous&&previous.snowflakeHost!==config.snowflakeHost)throw new Error('Account URL của hồ sơ đã lưu không được đổi. Hãy thêm tài khoản mới.');
    id ||= randomUUID();
    const label=String(name||previous?.name||new URL(config.snowflakeHost).hostname.split('.')[0]).trim();
    if(!label||label.length>100)throw new Error('Tên tài khoản cần từ 1 đến 100 ký tự.');
    if(key?.trim()) {
      key=validateCredential(key,'snowflake');const file=this.file(id);fs.mkdirSync(path.dirname(file),{recursive:true});
      const encrypted=this.encrypt(JSON.stringify({profileId:id,host:config.snowflakeHost,token:key}));
      fs.writeFileSync(file+'.tmp',encrypted,{mode:0o600});if(fs.existsSync(file))fs.copyFileSync(file,file+'.bak');replaceFileSync(file+'.tmp',file);
    } else if(!previous) throw new Error('Cần nhập PAT cho tài khoản mới.');
    const profile={id,name:label,...config,updatedAt:Date.now()};
    if(previous)Object.assign(previous,profile);else this.store.state.snowflakeProfiles.push(profile);
    this.store.save();return profile;
  }
  removeKey(id) { const file=this.file(id);for(const suffix of ['','.bak','.tmp'])if(fs.existsSync(file+suffix))fs.unlinkSync(file+suffix); }
  config(session) {
    const id=session?session.snowflakeProfileId:this.store.state.settings.snowflakeProfileId;
    if(id&&(session?.provider||this.store.state.settings.provider)==='snowflake')return connectionConfig(this.find(id));
    return connectionConfig({...this.store.state.settings,...(session?{provider:session.provider||'anthropic',...(session.provider==='databricks'?{databricksHost:session.databricksHost}:{}),...(session.provider==='alibaba'?{alibabaWorkspaceId:session.alibabaWorkspaceId}:{}),...(session.provider==='snowflake'?{snowflakeHost:session.snowflakeHost}:{})}:{})});
  }
  select(id) { const p=this.find(id);Object.assign(this.store.state.settings,connectionConfig(p),{snowflakeProfileId:id,webSearch:false});this.store.save();return p; }
  migrate() {
    const settings=this.store.state.settings;
    if(!settings.snowflakeHost)return;
    const file=path.join(this.store.dir,'snowflake-pat.enc');let legacy;
    for(const candidate of [file,file+'.bak']){try{legacy=JSON.parse(this.decrypt(fs.readFileSync(candidate)));if(legacy?.host&&legacy?.token)break;}catch{}}
    if(!legacy?.host||!legacy?.token)return;
    let p=this.store.state.snowflakeProfiles.find(p=>p.snowflakeHost===legacy.host);
    if(!p)p=this.put({connection:{...settings,snowflakeHost:legacy.host},key:legacy.token});
    if(settings.provider==='snowflake'&&settings.snowflakeHost===p.snowflakeHost&&!settings.snowflakeProfileId)settings.snowflakeProfileId=p.id;
    for(const s of this.store.state.sessions)if(s.provider==='snowflake'&&s.snowflakeHost===p.snowflakeHost&&!s.snowflakeProfileId)s.snowflakeProfileId=p.id;
    // Keep the original encrypted file for rollback. Never rewrite chat messages.
    this.store.save();
  }
}
