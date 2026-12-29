import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {Store} from '../electron/store.mjs';
import {SnowflakeProfiles} from '../electron/snowflake-profiles.mjs';
import {Engine} from '../electron/engine.mjs';
import {mockAPI} from './mock-api.mjs';
import {mockSQL} from './mock-snowflake.mjs';

const secret=randomBytes(32);
const encrypt=text=>{const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',secret,iv);return Buffer.concat([iv,c.update(text,'utf8'),c.final(),c.getAuthTag()]);};
const decrypt=b=>{const c=createDecipheriv('aes-256-gcm',secret,b.subarray(0,12));c.setAuthTag(b.subarray(-16));return Buffer.concat([c.update(b.subarray(12,-16)),c.final()]).toString();};
function fixture(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'atelier-profiles-')),store=new Store(dir);store.state.settings.autoFolders=false;const profiles=new SnowflakeProfiles({store,encrypt,decrypt});return {dir,store,profiles};}
const config=host=>({provider:'snowflake',snowflakeHost:`https://${host}.snowflakecomputing.com`,snowflakeTransport:'native',snowflakeRole:'PUBLIC',snowflakeWarehouse:''});
const tokenA='FIXTURE_PAT_ACCOUNT_A_123456789',tokenB='FIXTURE_PAT_ACCOUNT_B_123456789';

test('Legacy credential migrates without changing chat history, artifacts or the rollback credential',()=>{
  const {dir,store,profiles}=fixture();Object.assign(store.state.settings,config('old-account'));
  const s=store.createSession('chat');s.messages=[{id:'preserve',role:'user',text:'Keep my real work'}];s.apiMessages=[{role:'user',content:'Keep protocol'}];s.artifacts=[{id:'file',path:'report.xlsx'}];
  const before=JSON.stringify([s.messages,s.apiMessages,s.artifacts]);const legacy=encrypt(JSON.stringify({host:s.snowflakeHost,token:tokenA}));fs.writeFileSync(path.join(dir,'snowflake-pat.enc'),legacy);
  profiles.migrate();assert.equal(profiles.list().length,1);assert.equal(profiles.key(s.snowflakeProfileId),tokenA);assert.equal(before,JSON.stringify([s.messages,s.apiMessages,s.artifacts]));assert.deepEqual(fs.readFileSync(path.join(dir,'snowflake-pat.enc')),legacy);
  profiles.migrate();assert.equal(profiles.list().length,1);
  const restored=new Store(dir),p2=new SnowflakeProfiles({store:restored,encrypt,decrypt});assert.equal(p2.key(restored.state.sessions[0].snowflakeProfileId),tokenA);assert.equal(JSON.stringify([restored.state.sessions[0].messages,restored.state.sessions[0].apiMessages,restored.state.sessions[0].artifacts]),before);
});
test('Different accounts and multiple PATs on one account stay encrypted and independently recoverable',()=>{
  const {dir,store,profiles}=fixture();const a=profiles.put({name:'A',connection:config('account-a'),key:tokenA}),b=profiles.put({name:'B',connection:config('account-b'),key:tokenB}),c=profiles.put({name:'A second PAT',connection:config('account-a'),key:tokenB});
  profiles.select(a.id);const s=store.createSession('chat');profiles.select(b.id);assert.equal(s.snowflakeProfileId,a.id);assert.equal(profiles.config(s).snowflakeHost,a.snowflakeHost);assert.equal(profiles.key(c.id),tokenB);
  for(const p of [a,b,c])assert.ok(!fs.readFileSync(profiles.file(p.id)).includes(Buffer.from(tokenA)));
  assert.ok(!JSON.stringify(profiles.list()).includes('FIXTURE_PAT'));assert.ok(!fs.readFileSync(store.file,'utf8').includes('FIXTURE_PAT'));
  profiles.put({id:a.id,name:'Renamed',connection:config('account-a'),key:tokenB});fs.writeFileSync(profiles.file(a.id),'corrupted');assert.equal(profiles.key(a.id),tokenA);assert.equal(profiles.key(b.id),tokenB);
  profiles.removeKey(a.id);assert.equal(profiles.key(a.id),'');assert.equal(profiles.key(b.id),tokenB);assert.equal(s.messages.length,0);
  assert.throws(()=>profiles.put({id:b.id,connection:config('foreign-account')}),/không được đổi/);assert.throws(()=>profiles.file('../escape'));
});
test('Two native REST chats run concurrently with distinct PATs and persist after default-account changes',async()=>{
  const api=await mockAPI();try{
    const {store,profiles}=fixture(),a=profiles.put({connection:config('account-a'),key:tokenA}),b=profiles.put({connection:config('account-b'),key:tokenB});
    profiles.select(a.id);const sa=store.createSession('chat');profiles.select(b.id);const sb=store.createSession('chat');
    const engine=new Engine({store,getKey:s=>profiles.key(s.snowflakeProfileId),getConnection:s=>profiles.config(s),testBaseURL:api.url,emit:()=>{}});
    const first=engine.run(sa.id,'Hello A');const second=engine.run(sb.id,'Hello B');assert.equal(engine.runs.size,2);profiles.select(a.id);await Promise.all([first,second]);
    assert.equal(sa.status,'done');assert.equal(sb.status,'done');assert.equal(api.httpRequests[0].headers.authorization,'Bearer '+tokenA);assert.equal(api.httpRequests[1].headers.authorization,'Bearer '+tokenB);assert.ok(api.httpRequests.every(r=>r.path==='/v1/messages'));assert.equal(sa.transportUsed,'native');assert.equal(sb.transportUsed,'native');
    await engine.run(sb.id,'Follow-up on B');assert.equal(api.httpRequests.at(-1).headers.authorization,'Bearer '+tokenB);assert.ok(api.requests.at(-1).messages.length>=3);
    const restored=new Store(store.dir);assert.equal(restored.state.sessions.length,2);assert.ok(restored.session(sb.id).messages.length>=4);assert.equal(restored.session(sb.id).snowflakeProfileId,b.id);
  }finally{await api.close();}
});
test('REST-only profiles fail transparently on account 003001 and never use the SQL endpoint',async()=>{
  const api=await mockSQL();try{const {store,profiles}=fixture(),a=profiles.put({connection:config('blocked-account'),key:tokenA});profiles.select(a.id);const s=store.createSession('chat');const engine=new Engine({store,getKey:s=>profiles.key(s.snowflakeProfileId),getConnection:s=>profiles.config(s),testBaseURL:api.url,emit:()=>{}});await engine.run(s.id,'Hello');assert.equal(s.status,'error');assert.match(s.error,/003001/);assert.equal(api.calls.length,1);assert.equal(api.calls[0].path,'/v1/messages');assert.ok(!api.calls.some(r=>r.path.includes('statements')));assert.ok(s.messages.length>=1);assert.ok(!s.error.includes(tokenA));}finally{await api.close();}
});
